// Alerts defined in config/alerts.json, for running headless (GitHub Actions), where there's no website to create them.
// Each check syncs the file into saved_searches for the owner, under ids "file:<name>". Alerts made on the website are
// left alone. Runs under plain Node too (scripts/collect.ts), so: relative imports only.
import { readFileSync } from 'node:fs';
import { db, now } from './db.ts';
import { EMPTY, toQuery, type Filters } from './search.ts';

export type FileAlert = {
  name: string; kinds?: string[]; where?: string[]; locations?: string[]; fields?: string[]; companies?: string[]; keywords?: string[];
  notify?: 'instant' | 'daily' | 'off';
};

const KINDS = ['internship', 'co-op', 'new_grad'];
const WHERE = ['local', 'remote', 'relocation', 'visa', 'worth_relocating'];
const FIELDS = ['firmware', 'embedded', 'robotics', 'low-level', 'hardware', 'software', 'engineering', 'other'];
const OWNER = 'owner';

/** Turns one file entry into board filters. Unknown values are reported, not silently dropped into a broader alert. */
export function fileAlertFilters(a: FileAlert): { filters: Filters; problems: string[] } {
  const problems: string[] = [];
  const pick = (label: string, values: string[] | undefined, allowed: string[] | null) => {
    const list = (values ?? []).map((v) => String(v).trim()).filter(Boolean);
    const bad = allowed ? list.filter((v) => !allowed.includes(v)) : [];
    if (bad.length) problems.push(`${label}: unknown ${bad.map((b) => `"${b}"`).join(', ')}`);
    return list;
  };
  const companies = pick('companies', a.companies, null).map((c) => c.toLowerCase());
  const badSlugs = companies.filter((c) => !/^[a-z0-9-]+$/.test(c));
  if (badSlugs.length) problems.push(`companies: use slugs like "astera-labs", not ${badSlugs.map((b) => `"${b}"`).join(', ')}`);
  return {
    problems,
    filters: {
      ...EMPTY, preset: 'all', kind: pick('kinds', a.kinds, KINDS), where: pick('where', a.where, WHERE), cat: pick('fields', a.fields, FIELDS),
      location: pick('locations', a.locations, null), company: companies, kw: pick('keywords', a.keywords, null).map((k) => k.replace(/\|/g, ' ')),
    },
  };
}

/** Upserts the file's alerts and removes file alerts that were deleted from it. Returns problems to log. */
export function syncFileAlerts(path = 'config/alerts.json', log: (m: string) => void = () => {}): { synced: number; problems: string[] } {
  let alerts: FileAlert[];
  try {
    alerts = (JSON.parse(readFileSync(path, 'utf8')) as { alerts?: FileAlert[] }).alerts ?? [];
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { synced: 0, problems: [] };
    const msg = `${path} could not be read: ${(e as Error).message}. Keeping the alerts already stored.`;
    log(msg);
    return { synced: 0, problems: [msg] };
  }
  const conn = db();
  const at = now();
  conn.prepare("INSERT OR IGNORE INTO users (id, email, name, password_hash, created_at) VALUES (?, 'owner@local', 'Me', 'unused', ?)").run(OWNER, at);
  const problems: string[] = [];
  const keep = new Set<string>();
  // A new alert starts its clock now, so it only reports jobs found from here on.
  const upsert = conn.prepare(`INSERT INTO saved_searches (id, user_id, name, query, alerts, last_checked_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET name = excluded.name, query = excluded.query, alerts = excluded.alerts`);
  for (const a of alerts) {
    const name = String(a?.name ?? '').trim();
    if (!name) { problems.push('an alert has no "name"; skipped'); continue; }
    const notify = a.notify ?? 'instant';
    if (!['instant', 'daily', 'off'].includes(notify)) { problems.push(`"${name}": notify must be instant, daily or off`); continue; }
    const { filters, problems: p } = fileAlertFilters(a);
    problems.push(...p.map((x) => `"${name}": ${x}`));
    const id = `file:${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
    keep.add(id);
    upsert.run(id, OWNER, name.slice(0, 80), toQuery(filters), notify, at, at);
  }
  const stale = (conn.prepare("SELECT id FROM saved_searches WHERE user_id = ? AND id LIKE 'file:%'").all(OWNER) as { id: string }[]).filter((r) => !keep.has(r.id));
  for (const r of stale) conn.prepare('DELETE FROM saved_searches WHERE id = ?').run(r.id);
  for (const p of problems) log(`alerts.json: ${p}`);
  return { synced: keep.size, problems };
}
