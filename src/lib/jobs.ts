import 'server-only';
import { db, now } from './db';
import { JOB_SELECT } from './collect';
import { MAJORS } from './taxonomy';
import { COMPANY_SIZES } from './sources';
import { CATEGORIES, matches, postedTime, sortJobs, sourceGroup, type Filters, type JobRow } from './search';
import { lastRun, sourceHealth } from './health';

export type JobDetail = JobRow & { description: string; qualifications: string; deadline: string | null; reasons: string; review: string | null; pay_parse: string | null };

export function openJobs(): JobRow[] {
  return db().prepare(`${JOB_SELECT} WHERE j.closed_at IS NULL`).all() as JobRow[];
}

export function searchJobs(f: Filters, hidden: Set<string> = new Set()) {
  const all = openJobs();
  const results = sortJobs(all.filter((j) => matches(j, f, Date.now(), { hidden })), f.sort);
  return { results, total: all.length, matchingCriteria: all.filter((j) => j.passes === 1).length };
}

export function getJob(jobId: string): JobDetail | null {
  return (db().prepare(`${JOB_SELECT} WHERE j.id = ?`).get(jobId) as JobDetail | undefined) ?? null;
}

export function facets(all = openJobs()) {
  const count = (values: (string | null)[]) => {
    const m = new Map<string, number>();
    for (const v of values) if (v) m.set(v, (m.get(v) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]);
  };
  const places = all.flatMap((j) => JSON.parse(j.places) as { city: string | null; country: string | null }[]);
  const companies = new Map(all.map((j) => [j.company_slug, j.company_name]));
  return {
    countries: count(places.map((p) => p.country)),
    cities: count(places.map((p) => p.city)).filter(([, n]) => n >= 2).slice(0, 30),
    companies: count(all.map((j) => j.company_slug)).map(([slug, n]) => ({ slug, name: companies.get(slug)!, n })),
    terms: count(all.map((j) => j.term ?? 'Not specified')),
    majors: Object.keys(MAJORS),
    sizes: COMPANY_SIZES,
    remote: all.filter((j) => j.remote || j.work_mode === 'remote').length,
    categories: CATEGORIES.map((c) => [c, all.filter((j) => j.category === c).length] as [string, number]).filter(([, n]) => n > 0),
    sources: (['ats', 'lists', 'aggregator'] as const).map((g) => [g, all.filter((j) => sourceGroup(j.source_id) === g).length] as [string, number]).filter(([, n]) => n > 0),
  };
}

export const hiddenIds = (userId: string): Set<string> => new Set((db().prepare('SELECT job_id FROM hidden_jobs WHERE user_id = ?').all(userId) as { job_id: string }[]).map((r) => r.job_id));

/** Jobs you've applied to: any tracked application past "saved" (and not rejected). */
export const appliedIds = (userId: string): Set<string> =>
  new Set((db().prepare("SELECT job_id FROM applications WHERE user_id = ? AND job_id IS NOT NULL AND stage IN ('applied', 'interview', 'offer')").all(userId) as { job_id: string }[]).map((r) => r.job_id));

/**
 * The time of your previous visit, for "new since last visit". A visit is a run of page views with gaps under 30 minutes;
 * returns null on the very first visit (nothing is marked new then).
 */
export function previousVisit(userId: string): string | null {
  const conn = db();
  const get = (k: string) => (conn.prepare('SELECT value FROM kv WHERE key = ?').get(k) as { value: string } | undefined)?.value ?? null;
  const set = (k: string, v: string) => conn.prepare('INSERT INTO kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').run(k, v, now());
  const cur = get(`visit_cur:${userId}`);
  if (cur && Date.now() - Date.parse(cur) > 30 * 60_000) set(`visit_prev:${userId}`, cur);
  set(`visit_cur:${userId}`, now());
  return get(`visit_prev:${userId}`);
}

/** Last refresh and any source problems, for the board header. */
export function feedStatus() {
  const problems = sourceHealth().filter((s) => s.status === 'error' || s.status === 'stale' || s.status === 'never');
  return { lastRun: lastRun(), problems };
}

export function savedIds(userId: string): Set<string> {
  return new Set((db().prepare('SELECT job_id FROM saved_jobs WHERE user_id = ?').all(userId) as { job_id: string }[]).map((r) => r.job_id));
}

export function stats() {
  const all = openJobs();
  const dayAgo = Date.now() - 86_400_000;
  return {
    open: all.length,
    today: all.filter((j) => Date.parse(postedTime(j)) > dayAgo).length,
    companies: new Set(all.map((j) => j.company_slug)).size,
    cities: facets(all).cities.slice(0, 16),
  };
}
