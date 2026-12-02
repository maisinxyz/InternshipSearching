import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

process.env.DATABASE_PATH = ':memory:';
const { db, resetDbForTests } = await import('../src/lib/db.ts');
const { deliverAlerts, localClock } = await import('../src/lib/alerts.ts');
const { pushConfig } = await import('../src/lib/notify.ts');
const { criteria } = await import('../config/criteria.ts');

// 2026-12-02 17:00 UTC is 09:00-10:00 in Vancouver (after the digest hour); 14:00 UTC is 06:00-07:00 (before it).
const MORNING = new Date('2026-12-02T17:00:00Z'), DAWN = new Date('2026-12-02T14:00:00Z');

function seed(jobs: number, alerts: 'instant' | 'daily' = 'instant', createdAt = '2026-12-02T13:00:00.000Z') {
  const conn = db();
  conn.prepare("INSERT INTO users (id, email, name, password_hash, created_at) VALUES ('owner', 'owner@local', 'Me', 'x', '2026-01-01')").run();
  conn.prepare("INSERT INTO companies (slug, name) VALUES ('nvidia', 'NVIDIA')").run();
  conn.prepare("INSERT INTO saved_searches (id, user_id, name, query, alerts, last_checked_at, created_at) VALUES ('s1', 'owner', 'Big tech', 'preset=all', ?, '2026-01-01', '2026-01-01')").run(alerts);
  for (let i = 1; i <= jobs; i++) {
    conn.prepare(`INSERT INTO jobs (id, source_id, company_slug, title, url, locations, places, first_seen_at, last_seen_at, description, summary, skills, majors, qualifications, work_mode)
      VALUES (?, 'workday:nvidia', 'nvidia', ?, ?, '["Vancouver, BC, Canada"]', '[]', ?, ?, '', '', '[]', '[]', '[]', ?)`).run(`j${i}`, `Firmware Intern ${i}`, `https://nv.example/job/${i}`, createdAt, createdAt, i === 1 ? 'remote' : null);
    conn.prepare("INSERT INTO notifications (id, user_id, saved_search_id, job_id, created_at) VALUES (?, 'owner', 's1', ?, ?)").run(`n${i}`, `j${i}`, createdAt);
  }
}
const sent = () => { const calls: { url: string; body: Record<string, unknown> }[] = []; const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => { calls.push({ url: String(url), body: JSON.parse(String(init?.body)) }); return new Response('{}'); }); return { calls, f: f as unknown as typeof fetch }; };
const stamped = (col: string) => (db().prepare(`SELECT COUNT(*) AS n FROM notifications WHERE ${col} IS NOT NULL`).get() as { n: number }).n;

beforeEach(() => { resetDbForTests(); process.env.NTFY_TOPIC = 'test-topic-abc'; delete process.env.RESEND_API_KEY; delete process.env.ALERT_FROM_EMAIL; delete process.env.ALERT_TO_EMAIL; delete process.env.APP_URL; });
afterEach(() => { delete process.env.NTFY_TOPIC; });

describe('push delivery (ntfy)', () => {
  it('reads its settings from the environment', () => {
    expect(pushConfig({ NTFY_TOPIC: ' my-topic ' })).toEqual({ server: 'https://ntfy.sh', topic: 'my-topic', token: null });
    expect(pushConfig({ NTFY_TOPIC: 't', NTFY_SERVER: 'https://push.example.com/', NTFY_TOKEN: 'tk' })).toEqual({ server: 'https://push.example.com', topic: 't', token: 'tk' });
    expect(pushConfig({})).toBeNull();
  });

  it('sends one push per new job, opening the apply page, and never twice', async () => {
    seed(2);
    const { calls, f } = sent();
    expect(await deliverAlerts(() => {}, MORNING, f)).toMatchObject({ pushed: 2, emailed: 0 });
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toBe('https://ntfy.sh');
    expect(calls[0].body).toMatchObject({ topic: 'test-topic-abc', title: 'NVIDIA: Firmware Intern 1', click: 'https://nv.example/job/1', priority: 4 });
    expect(String(calls[0].body.message)).toContain('Remote');
    expect(stamped('pushed_at')).toBe(2);
    expect((await deliverAlerts(() => {}, MORNING, f)).pushed).toBe(0);
    expect(calls).toHaveLength(2);
  });

  it('sums up a burst in a single push', async () => {
    seed(criteria.alerts.maxPushesPerPass + 2);
    const { calls, f } = sent();
    await deliverAlerts(() => {}, MORNING, f);
    expect(calls).toHaveLength(1);
    expect(calls[0].body.title).toBe(`${criteria.alerts.maxPushesPerPass + 2} new jobs match your alerts`);
    expect(stamped('pushed_at')).toBe(criteria.alerts.maxPushesPerPass + 2);
  });

  it('holds daily alerts until the digest hour in Vancouver, then sends once a day', async () => {
    seed(1, 'daily');
    const { calls, f } = sent();
    await deliverAlerts(() => {}, DAWN, f);
    expect(calls).toHaveLength(0);
    await deliverAlerts(() => {}, MORNING, f);
    expect(calls).toHaveLength(1);
    db().prepare(`INSERT INTO jobs (id, source_id, company_slug, title, url, locations, places, first_seen_at, last_seen_at, description, summary, skills, majors, qualifications)
      VALUES ('j9', 'workday:nvidia', 'nvidia', 'Robotics Co-op', 'https://nv.example/job/9', '[]', '[]', '2026-12-02T18:00:00Z', '2026-12-02T18:00:00Z', '', '', '[]', '[]', '[]')`).run();
    db().prepare("INSERT INTO notifications (id, user_id, saved_search_id, job_id, created_at) VALUES ('n9', 'owner', 's1', 'j9', '2026-12-02T18:00:00.000Z')").run();
    await deliverAlerts(() => {}, new Date('2026-12-02T20:00:00Z'), f);
    expect(calls).toHaveLength(1); // already had today's digest
    await deliverAlerts(() => {}, new Date('2026-12-03T17:00:00Z'), f);
    expect(calls).toHaveLength(2);
  });

  it('skips matches that are too old instead of pushing them late', async () => {
    seed(1, 'instant', '2026-11-20T00:00:00.000Z');
    const { calls, f } = sent();
    await deliverAlerts(() => {}, MORNING, f);
    expect(calls).toHaveLength(0);
    expect(stamped('pushed_at')).toBe(1);
  });

  it('keeps a failed push for the next check', async () => {
    seed(1);
    const fail = vi.fn(async () => new Response('', { status: 500 })) as unknown as typeof fetch;
    const r = await deliverAlerts(() => {}, MORNING, fail);
    expect(r.errors[0]).toMatch(/HTTP 500/);
    expect(stamped('pushed_at')).toBe(0);
  });
});

describe('email delivery', () => {
  it('sends to ALERT_TO_EMAIL (the owner account has no real address)', async () => {
    delete process.env.NTFY_TOPIC;
    seed(1);
    const { calls, f } = sent();
    expect((await deliverAlerts(() => {}, MORNING, f)).emailed).toBe(0); // not configured: nothing sent, nothing stamped
    expect(stamped('emailed_at')).toBe(0);
    Object.assign(process.env, { RESEND_API_KEY: 're_x', ALERT_FROM_EMAIL: 'alerts@example.com', ALERT_TO_EMAIL: 'me@example.com' });
    expect((await deliverAlerts(() => {}, MORNING, f)).emailed).toBe(1);
    expect(calls[0]).toMatchObject({ url: 'https://api.resend.com/emails', body: { to: 'me@example.com', subject: '1 new job matches your alerts' } });
  });
});

describe('localClock', () => {
  it('reports the date and hour in the alerts timezone', () => {
    expect(localClock(new Date('2026-12-02T20:30:00Z'), 'Asia/Tokyo')).toEqual({ date: '2026-12-03', hour: 5 });
    expect(localClock(new Date('2026-12-02T00:15:00Z'), 'UTC')).toEqual({ date: '2026-12-02', hour: 0 });
    // Vancouver is UTC-8 or UTC-7 depending on the tz database (BC's permanent daylight time); either way these hold:
    expect(localClock(MORNING, 'America/Vancouver').hour).toBeGreaterThanOrEqual(criteria.alerts.digestHour);
    expect(localClock(DAWN, 'America/Vancouver').hour).toBeLessThan(criteria.alerts.digestHour);
  });
});
