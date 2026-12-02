import { beforeEach, describe, expect, it, vi } from 'vitest';

process.env.DATABASE_PATH = ':memory:';
const { db, resetDbForTests } = await import('../src/lib/db.ts');
const { collectSource, acquireLock, releaseLock, effectiveIntervalMin, matchAlerts } = await import('../src/lib/collect.ts');
const { criteria } = await import('../config/criteria.ts');

const rates = { CAD: 1, USD: 1.4 };
const job = (id: number, title: string, where: string, content = 'Write C firmware for STM32 microcontrollers.') =>
  ({ id, title, absolute_url: `https://boards.example/acme/jobs/${id}`, content, location: { name: where } });
const board = (...jobs: ReturnType<typeof job>[]) => new Response(JSON.stringify({ jobs }), { headers: { etag: '"v1"' } });
const src = (id = 'greenhouse:acme') => db().prepare('SELECT * FROM sources WHERE id = ?').get(id) as Parameters<typeof collectSource>[0];
const open = () => (db().prepare('SELECT id, miss_count, closed_at, status FROM jobs ORDER BY id').all() as { id: string; miss_count: number; closed_at: string | null; status: string }[]);

beforeEach(() => {
  resetDbForTests();
  db().prepare("INSERT INTO companies (slug, name) VALUES ('acme', 'Acme')").run();
  db().prepare("INSERT INTO sources (id, company_slug, type, board) VALUES ('greenhouse:acme', 'acme', 'greenhouse', 'acme'), ('greenhouse:acme2', 'acme', 'greenhouse', 'acme2')").run();
  vi.unstubAllGlobals();
});

describe('collectSource', () => {
  it('stores jobs with their evaluation', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => board(job(1, 'Embedded Firmware Intern', 'Surrey, BC'), job(2, 'Senior Engineer', 'Surrey, BC'))));
    const r = await collectSource(src(), rates);
    expect(r).toMatchObject({ found: 1, added: 1 }); // the senior role is not an internship
    const row = db().prepare('SELECT passes, category, badges, score, dedupe_key FROM jobs').get() as { passes: number; category: string; badges: string; score: number; dedupe_key: string };
    expect(row).toMatchObject({ passes: 1, category: 'firmware' });
    expect(JSON.parse(row.badges)[0]).toMatchObject({ kind: 'local' });
    expect(row.dedupe_key).toHaveLength(16);
  }, 30_000);

  it('closes a job only after the configured number of consecutive misses', async () => {
    const both = () => board(job(1, 'Firmware Intern', 'Surrey, BC'), job(2, 'Robotics Intern', 'Surrey, BC'));
    const one = () => board(job(1, 'Firmware Intern', 'Surrey, BC'));
    const f = vi.fn(async () => both());
    vi.stubGlobal('fetch', f);
    await collectSource(src(), rates);
    f.mockImplementation(async () => one());
    for (let miss = 1; miss < criteria.schedule.closeAfterMisses; miss++) {
      await collectSource(src(), rates);
      expect(open().find((j) => j.id.endsWith(':2'))).toMatchObject({ closed_at: null, miss_count: miss });
    }
    const last = await collectSource(src(), rates);
    expect(last.closed).toBe(1);
    expect(open().find((j) => j.id.endsWith(':2'))).toMatchObject({ status: 'closed' });
    expect(open().find((j) => j.id.endsWith(':1'))).toMatchObject({ closed_at: null, miss_count: 0 });
    // Reappearing reopens it and clears the count.
    f.mockImplementation(async () => both());
    await collectSource(src(), rates);
    expect(open().find((j) => j.id.endsWith(':2'))).toMatchObject({ closed_at: null, miss_count: 0, status: 'open' });
  }, 60_000);

  it('uses ETag and treats 304 as "nothing changed", not as a miss', async () => {
    const f = vi.fn(async (_url: string, init?: RequestInit) =>
      (init?.headers as Record<string, string>)['if-none-match'] === '"v1"' ? new Response(null, { status: 304 }) : board(job(1, 'Firmware Intern', 'Surrey, BC')));
    vi.stubGlobal('fetch', f);
    await collectSource(src(), rates);
    expect(src().etag).toBe('"v1"');
    const r = await collectSource(src(), rates);
    expect(r.notModified).toBe(true);
    expect(open()[0]).toMatchObject({ closed_at: null, miss_count: 0 });
  }, 30_000);

  it('treats an empty board as a glitch and keeps existing jobs', async () => {
    const f = vi.fn(async () => board(job(1, 'Firmware Intern', 'Surrey, BC'), job(2, 'Robotics Intern', 'Surrey, BC'), job(3, 'Hardware Intern', 'Surrey, BC')));
    vi.stubGlobal('fetch', f);
    await collectSource(src(), rates);
    f.mockImplementation(async () => board());
    await expect(collectSource(src(), rates)).rejects.toThrow(/no postings/);
    expect(open().every((j) => j.closed_at === null && j.miss_count === 0)).toBe(true);
    expect(src()).toMatchObject({ last_status: 'error', fail_count: 1 });
  }, 30_000);

  it('keeps one record for a job two sources list, and keeps it open while either lists it', async () => {
    const f = vi.fn(async () => board(job(1, 'Firmware Intern (Summer 2027)', 'Surrey, BC')));
    vi.stubGlobal('fetch', f);
    await collectSource(src('greenhouse:acme'), rates);
    f.mockImplementation(async () => board(job(99, 'Firmware Internship - Summer 2027', 'Surrey, BC')));
    const r = await collectSource(src('greenhouse:acme2'), rates);
    expect(r.added).toBe(0);
    expect(open()).toHaveLength(1);
    expect((db().prepare('SELECT COUNT(*) n FROM job_sources').get() as { n: number }).n).toBe(2);
    // The first source drops it; the second still lists it, so it stays open however many runs pass.
    f.mockImplementation(async () => board());
    for (let i = 0; i < criteria.schedule.closeAfterMisses + 1; i++) await collectSource(src('greenhouse:acme'), rates);
    expect(open()[0]).toMatchObject({ closed_at: null });
  }, 60_000);
});

describe('multi-company sources', () => {
  const entry = (id: string, company: string, title: string, where: string[], extra = {}) => ({ id, company_name: company, title, url: `https://x/${id}`, locations: where, active: true, is_visible: true, date_posted: Math.floor(Date.now() / 1000) - 86_400, ...extra });
  const listSrc = () => src('github:vanshb03/Summer2027-Internships');

  const seedList = () => {
    db().prepare("INSERT INTO companies (slug, name) VALUES ('src-lists', 'Curated lists'), ('tenstorrent', 'Tenstorrent')").run();
    db().prepare("INSERT INTO sources (id, company_slug, type, board) VALUES ('github:vanshb03/Summer2027-Internships', 'src-lists', 'github', 'vanshb03/Summer2027-Internships')").run();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json([
      entry('1', 'Northwind', 'Firmware Engineer Intern', ['Burnaby, BC']),
      entry('2', 'Initech', 'Software Engineer Intern', ['Chicago, IL']), // out of area, untiered
      entry('3', 'Tenstorrent', 'Firmware Engineer Intern', ['Santa Clara, CA']), // tier 1: stored under the existing company
      entry('4', 'Contoso', 'Marketing Intern', ['Burnaby, BC']), // not technical
    ])));
  };
  const stored = () => db().prepare('SELECT company_slug, passes FROM jobs ORDER BY company_slug').all() as { company_slug: string; passes: number }[];

  it('with keepAllLeads off, stores only passing postings, under their own companies', async () => {
    seedList();
    criteria.sources.keepAllLeads = false;
    try {
      const r = await collectSource(listSrc(), rates);
      expect(r).toMatchObject({ found: 2, added: 2 });
      expect(stored()).toEqual([{ company_slug: 'northwind', passes: 1 }, { company_slug: 'tenstorrent', passes: 1 }]);
      expect((db().prepare("SELECT name FROM companies WHERE slug = 'northwind'").get() as { name: string }).name).toBe('Northwind');
    } finally { criteria.sources.keepAllLeads = true; }
  }, 30_000);

  it('with keepAllLeads on, stores every posting and marks which pass', async () => {
    seedList();
    const r = await collectSource(listSrc(), rates);
    expect(r).toMatchObject({ found: 4, added: 4 });
    expect(stored()).toEqual([{ company_slug: 'contoso', passes: 0 }, { company_slug: 'initech', passes: 0 }, { company_slug: 'northwind', passes: 1 }, { company_slug: 'tenstorrent', passes: 1 }]);
  }, 30_000);

  it('skips a source that needs a key without counting a failure', async () => {
    db().prepare("INSERT INTO companies (slug, name) VALUES ('src-adzuna', 'Adzuna')").run();
    db().prepare("INSERT INTO sources (id, company_slug, type, board) VALUES ('adzuna:all', 'src-adzuna', 'adzuna', 'all')").run();
    delete process.env.ADZUNA_APP_ID;
    const r = await collectSource(src('adzuna:all'), rates);
    expect(r).toMatchObject({ skipped: true });
    expect(src('adzuna:all')).toMatchObject({ last_status: 'unconfigured', fail_count: 0 });
  });
});

describe('alert matching', () => {
  it('never alerts on what a source lists the first time it is checked, only on later additions', async () => {
    db().prepare("INSERT INTO users (id, email, name, password_hash, created_at) VALUES ('owner', 'owner@local', 'Me', 'x', '2026-01-01')").run();
    db().prepare("INSERT INTO saved_searches (id, user_id, name, query, alerts, last_checked_at, created_at) VALUES ('s1', 'owner', 'All', 'preset=all', 'instant', '2000-01-01', '2000-01-01')").run();
    vi.stubGlobal('fetch', vi.fn(async () => board(job(1, 'Firmware Intern', 'Surrey, BC'))));
    await collectSource(src(), rates);
    expect(matchAlerts()).toBe(0);
    // Rewind the search's clock: job 1 must stay quiet because it was recorded on the first pass, not because of timing.
    db().prepare("UPDATE saved_searches SET last_checked_at = '2000-01-01'").run();
    vi.stubGlobal('fetch', vi.fn(async () => board(job(1, 'Firmware Intern', 'Surrey, BC'), job(2, 'Robotics Co-op', 'Burnaby, BC'))));
    await collectSource(src(), rates);
    expect(matchAlerts()).toBe(1);
    expect(db().prepare('SELECT job_id FROM notifications').all()).toEqual([{ job_id: 'greenhouse:acme:2' }]);
  }, 30_000);
});

describe('scheduling helpers', () => {
  it('lets one run at a time and recovers when released', () => {
    expect(acquireLock()).toBe(true);
    expect(acquireLock()).toBe(false);
    releaseLock();
    expect(acquireLock()).toBe(true);
  });
  it('backs failing sources off exponentially, capped at 16x', () => {
    expect(effectiveIntervalMin({ interval_min: 60, fail_count: 0 })).toBe(60);
    expect(effectiveIntervalMin({ interval_min: 60, fail_count: 3 })).toBe(480);
    expect(effectiveIntervalMin({ interval_min: 60, fail_count: 9 })).toBe(960);
  });
});
