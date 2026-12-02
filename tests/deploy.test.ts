import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

process.env.DATABASE_PATH = ':memory:';
const { db, resetDbForTests } = await import('../src/lib/db.ts');
const { fileAlertFilters, syncFileAlerts } = await import('../src/lib/alert-config.ts');
const { parseFilters } = await import('../src/lib/search.ts');
const { encrypt, decrypt } = await import('../scripts/db-sync.ts');

const dir = mkdtempSync(join(tmpdir(), 'ie-alerts-'));
const file = (alerts: unknown) => { const p = join(dir, `${Math.random()}.json`); writeFileSync(p, JSON.stringify({ alerts })); return p; };
const searches = () => db().prepare('SELECT id, name, query, alerts, last_checked_at FROM saved_searches ORDER BY id').all() as { id: string; name: string; query: string; alerts: string; last_checked_at: string }[];

beforeEach(() => resetDbForTests());

describe('config/alerts.json', () => {
  it('turns an entry into the same filters the Alerts page builds', () => {
    const { filters, problems } = fileAlertFilters({ name: 'x', kinds: ['internship'], where: ['local', 'remote'], fields: ['firmware'], companies: ['NVIDIA', 'astera-labs'], keywords: ['FPGA'], locations: ['Canada'] });
    expect(problems).toEqual([]);
    expect(filters).toMatchObject({ preset: 'all', kind: ['internship'], where: ['local', 'remote'], cat: ['firmware'], company: ['nvidia', 'astera-labs'], kw: ['FPGA'], location: ['Canada'] });
  });

  it('reports values it does not know instead of guessing', () => {
    const { problems } = fileAlertFilters({ name: 'x', kinds: ['intern'], where: ['vancouver'], companies: ['Astera Labs'] });
    expect(problems.join('\n')).toMatch(/kinds: unknown "intern"/);
    expect(problems.join('\n')).toMatch(/where: unknown "vancouver"/);
    expect(problems.join('\n')).toMatch(/slugs like "astera-labs"/);
  });

  it('syncs into saved searches, keeps each alert\'s clock, and removes deleted ones', () => {
    db().prepare("INSERT INTO users (id, email, name, password_hash, created_at) VALUES ('owner', 'owner@local', 'Me', 'x', '2026-01-01')").run();
    db().prepare("INSERT INTO saved_searches (id, user_id, name, query, alerts, last_checked_at, created_at) VALUES ('web1', 'owner', 'Made on the site', '', 'daily', '2026-01-01', '2026-01-01')").run();
    syncFileAlerts(file([{ name: 'Big tech!', companies: ['nvidia'], notify: 'instant' }, { name: 'Robotics', fields: ['robotics'], notify: 'daily' }]));
    const first = searches();
    expect(first.map((s) => s.id)).toEqual(['file:big-tech', 'file:robotics', 'web1']);
    expect(parseFilters(new URLSearchParams(first[0].query)).company).toEqual(['nvidia']);

    db().prepare("UPDATE saved_searches SET last_checked_at = '2026-06-01' WHERE id = 'file:big-tech'").run();
    syncFileAlerts(file([{ name: 'Big tech!', companies: ['nvidia', 'google'], notify: 'daily' }]));
    const second = searches();
    expect(second.map((s) => s.id)).toEqual(['file:big-tech', 'web1']); // Robotics removed, the site's alert untouched
    expect(second[0]).toMatchObject({ alerts: 'daily', last_checked_at: '2026-06-01' });
    expect(parseFilters(new URLSearchParams(second[0].query)).company).toEqual(['nvidia', 'google']);
  });

  it('keeps the stored alerts when the file is broken', () => {
    const p = join(dir, 'broken.json');
    writeFileSync(p, '{ "alerts": [ oops');
    const r = syncFileAlerts(p);
    expect(r.synced).toBe(0);
    expect(r.problems[0]).toMatch(/could not be read/);
  });
});

describe('database snapshot encryption', () => {
  it('round-trips, and refuses a different key', () => {
    process.env.DB_KEY = 'correct horse battery staple 123';
    const data = Buffer.from('SQLite format 3\u0000'.repeat(1000));
    const enc = encrypt(data);
    expect(enc.length).toBeLessThan(data.length);
    expect(enc.includes(Buffer.from('SQLite format 3'))).toBe(false);
    expect(decrypt(enc).equals(data)).toBe(true);
    process.env.DB_KEY = 'a different key, also long enough';
    expect(() => decrypt(enc)).toThrow(/DB_KEY is different/);
    process.env.DB_KEY = 'short';
    expect(() => encrypt(data)).toThrow(/at least 20 characters/);
    delete process.env.DB_KEY;
  });
});
