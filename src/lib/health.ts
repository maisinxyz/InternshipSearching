// Read-only views over runs and sources for the UI.
import { criteria } from '../../config/criteria.ts';
import { db } from './db.ts';

export type SourceHealth = { id: string; name: string; type: string; status: 'ok' | 'error' | 'stale' | 'never' | 'unconfigured'; lastRunAt: string | null; error: string | null; count: number | null };

export function sourceHealth(at = Date.now()): SourceHealth[] {
  const rows = db().prepare(`SELECT s.id, c.name, s.type, s.interval_min, s.last_run_at, s.last_status, s.last_error, s.last_count
    FROM sources s JOIN companies c ON c.slug = s.company_slug WHERE s.enabled = 1 ORDER BY c.name`).all() as {
    id: string; name: string; type: string; interval_min: number; last_run_at: string | null; last_status: string | null; last_error: string | null; last_count: number | null }[];
  return rows.map((r) => {
    const stale = r.last_run_at && at - Date.parse(r.last_run_at) > r.interval_min * criteria.schedule.staleAfterIntervals * 60_000;
    const status = !r.last_run_at ? 'never' : r.last_status === 'unconfigured' ? 'unconfigured' : r.last_status === 'error' ? 'error' : stale ? 'stale' : 'ok';
    return { id: r.id, name: r.name, type: r.type, status, lastRunAt: r.last_run_at, error: status === 'error' || status === 'unconfigured' ? r.last_error : null, count: r.last_count };
  });
}

export type RunInfo = { startedAt: string; endedAt: string; trigger: string; added: number; updated: number; closed: number; errors: number };
export function lastRun(): RunInfo | null {
  const r = db().prepare('SELECT started_at, ended_at, trigger, added, updated, closed, errors FROM run_log WHERE ended_at IS NOT NULL ORDER BY ended_at DESC LIMIT 1').get() as
    { started_at: string; ended_at: string; trigger: string; added: number; updated: number; closed: number; errors: number } | undefined;
  return r ? { startedAt: r.started_at, endedAt: r.ended_at, trigger: r.trigger, added: r.added, updated: r.updated, closed: r.closed, errors: r.errors } : null;
}
