// Collects internships from public employer boards into SQLite, closes postings that
// disappeared, and records alert notifications for saved searches with new matches.
// Imported by the Next app and by scripts/collect.ts (plain Node), so: relative imports only.
import { existsSync } from 'node:fs';
import { db, id, now } from './db.ts';
import { BIG_TECH_SEEDS, SOURCE_SEEDS, type SourceType } from './sources.ts';
import {
  deadlineOf, employmentTypeOf, majorsOf, parsePlace, payOf, qualificationsOf, skillsOf, slugify,
  summaryOf, termOf, workModeOf, type Place,
} from './taxonomy.ts';
import { matches, parseFilters, type JobRow } from './search.ts';
import { criteria } from '../../config/criteria.ts';
import { htmlToText } from './text.ts';
import { discordChannels } from './sources/discord.ts';
import { adapters, LEAD_SOURCES, NotConfigured, type Listing } from './sources/index.ts';
import { getRates } from './facts/fx.ts';
import type { Rates } from './facts/pay.ts';
import { contentHash, dedupeKey, normalizeUrl } from './pipeline/dedupe.ts';
import { evaluate, roleKindOf } from './pipeline/evaluate.ts';
import { evalColumns } from './pipeline/columns.ts';
import { enrichJobs, EVAL_COLS, evaluateStored, JOB_FOR_EVAL, storedContext, type StoredJob } from './pipeline/enrich.ts';

export { htmlToText };
export type { Listing };

export function normalize(l: Listing) {
  const places: Place[] = (l.locations.length ? l.locations : ['Not specified']).map(parsePlace);
  const primary = places.find((p) => p.country) ?? places[0];
  const pay = l.compensation ? { pay: 'paid' as const, payText: l.compensation } : payOf(l.text);
  return {
    title: l.title.trim(), url: l.url, locations: l.locations, places,
    country: primary.country, city: primary.city, remote: places.some((p) => p.remote) ? 1 : 0,
    work_mode: workModeOf(l.text, places, l.workplace), employment_type: employmentTypeOf(l.title, l.text) ?? (/intern/i.test(l.employmentType ?? '') ? 'Internship' : null),
    term: termOf(l.title, l.text), pay: pay.pay, pay_text: pay.payText, deadline: deadlineOf(l.text),
    posted_at: l.posted, description: l.text, summary: summaryOf(l.text),
    skills: skillsOf(`${l.title}\n${l.text}`), majors: majorsOf(l.title, l.text), qualifications: qualificationsOf(l.text),
  };
}

export function seedSources() {
  const conn = db();
  const upCompany = conn.prepare(`INSERT INTO companies (slug, name, domain, industry, size, logo) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(slug) DO UPDATE SET name = excluded.name, domain = excluded.domain, industry = excluded.industry, size = excluded.size, logo = excluded.logo`);
  // Intervals come from config on every seed so edits to criteria.ts take effect.
  const upSource = conn.prepare(`INSERT INTO sources (id, company_slug, type, board, interval_min) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET interval_min = excluded.interval_min, company_slug = excluded.company_slug`);
  for (const s of [...SOURCE_SEEDS, ...BIG_TECH_SEEDS]) {
    const slug = slugify(s.name);
    upCompany.run(slug, s.name, s.domain, s.industry, s.size, existsSync(`public/logos/${slug}.svg`) ? `/logos/${slug}.svg` : null);
    upSource.run(`${s.type}:${s.board}`, slug, s.type, s.board, criteria.schedule.perType[s.type] ?? criteria.schedule.defaultIntervalMin);
  }
  // Multi-company sources hang off placeholder companies (slug src-*); the real company is set per posting.
  const interval = (t: SourceType) => criteria.schedule.perType[t] ?? criteria.schedule.defaultIntervalMin;
  const placeholder = (slug: string, name: string) => { conn.prepare('INSERT OR IGNORE INTO companies (slug, name) VALUES (?, ?)').run(slug, name); return slug; };
  for (const g of criteria.sources.github) upSource.run(`github:${g.repo}`, placeholder('src-lists', 'Curated lists'), 'github', g.repo, interval('github'));
  upSource.run('adzuna:all', placeholder('src-adzuna', 'Adzuna'), 'adzuna', 'all', interval('adzuna'));
  upSource.run('jooble:all', placeholder('src-jooble', 'Jooble'), 'jooble', 'all', interval('jooble'));
  for (const ch of discordChannels()) upSource.run(`discord:${ch}`, placeholder('src-discord', 'Discord job feeds'), 'discord', ch, interval('discord'));
  // Workday tenants used to hang off placeholder companies; drop any that nothing points at any more.
  conn.prepare("DELETE FROM companies WHERE slug LIKE 'src-workday-%' AND slug NOT IN (SELECT company_slug FROM sources) AND slug NOT IN (SELECT company_slug FROM jobs)").run();
}

type SourceRow = { id: string; company_slug: string; type: SourceType; board: string; interval_min: number; last_run_at: string | null; etag?: string | null; last_modified?: string | null; fail_count?: number; last_count?: number | null };


export async function collectSource(src: SourceRow, rates?: Rates): Promise<{ found: number; added: number; updated: number; closed: number; notModified?: boolean; skipped?: boolean; message?: string }> {
  const conn = db();
  const at = now();
  try {
    const fx = rates ?? (await getRates()).rates;
    const company = (conn.prepare('SELECT name FROM companies WHERE slug = ?').get(src.company_slug) as { name: string }).name;
    const board = await adapters[src.type](src.board, { etag: src.etag, lastModified: src.last_modified });
    const lead = LEAD_SOURCES.has(src.type);
    const ensureCompany = (name: string) => {
      const slug = slugify(name) || 'unknown';
      conn.prepare('INSERT OR IGNORE INTO companies (slug, name) VALUES (?, ?)').run(slug, name);
      return slug;
    };
    if (board.notModified) {
      // Nothing changed upstream: every open job counts as seen, no misses.
      conn.prepare("UPDATE jobs SET last_seen_at = ?, miss_count = 0 WHERE source_id = ? AND closed_at IS NULL").run(at, src.id);
      conn.prepare("UPDATE sources SET last_run_at = ?, last_status = 'ok', last_error = NULL, fail_count = 0 WHERE id = ?").run(at, src.id);
      return { found: 0, added: 0, updated: 0, closed: 0, notModified: true };
    }
    const listings = board.listings.filter((l) => roleKindOf(l.title, l.employmentType));
    type Prev = Pick<StoredJob, 'content_hash' | 'sem_points' | 'sem_hash' | 'review' | 'review_hash'>;
    const existing = new Map((conn.prepare('SELECT id, content_hash, sem_points, sem_hash, review, review_hash FROM jobs WHERE source_id = ?').all(src.id) as (Prev & { id: string })[]).map((r) => [r.id, r as Prev]));
    // A source's first successful pass only records what is already open: those jobs aren't "new", so they never alert.
    const baseline = src.last_count == null && existing.size === 0 ? 1 : 0;
    const aliases = new Set((conn.prepare('SELECT s.job_id FROM job_sources s JOIN jobs j ON j.id = s.job_id WHERE s.source_id = ? AND j.source_id != ?').all(src.id, src.id) as { job_id: string }[]).map((r) => r.job_id));
    const upsert = conn.prepare(`INSERT INTO jobs (id, source_id, company_slug, title, url, locations, places, country, city, remote, work_mode,
      employment_type, term, pay, pay_text, deadline, posted_at, first_seen_at, last_seen_at, description, summary, skills, majors, qualifications,
      dedupe_key, content_hash, updated_at, baseline, ${EVAL_COLS.join(', ')})
      VALUES (${Array(24 + 4 + EVAL_COLS.length).fill('?').join(', ')})
      ON CONFLICT(id) DO UPDATE SET title = excluded.title, url = excluded.url, locations = excluded.locations, places = excluded.places,
      country = excluded.country, city = excluded.city, remote = excluded.remote, work_mode = excluded.work_mode,
      employment_type = excluded.employment_type, term = excluded.term, pay = excluded.pay, pay_text = excluded.pay_text,
      deadline = excluded.deadline, posted_at = COALESCE(excluded.posted_at, jobs.posted_at), last_seen_at = excluded.last_seen_at,
      closed_at = NULL, miss_count = 0, status = 'open', description = excluded.description, summary = excluded.summary, skills = excluded.skills,
      majors = excluded.majors, qualifications = excluded.qualifications, dedupe_key = excluded.dedupe_key, content_hash = excluded.content_hash,
      updated_at = COALESCE(excluded.updated_at, jobs.updated_at), ${EVAL_COLS.map((c) => `${c} = excluded.${c}`).join(', ')}`);
    const addRef = conn.prepare('INSERT INTO job_sources (job_id, source_id, url, last_seen_at) VALUES (?, ?, ?, ?) ON CONFLICT(job_id, source_id) DO UPDATE SET url = excluded.url, last_seen_at = excluded.last_seen_at');
    const findDup = conn.prepare('SELECT id FROM jobs WHERE dedupe_key = ? AND source_id != ? ORDER BY first_seen_at LIMIT 1');
    const findByUrl = conn.prepare('SELECT job_id FROM job_sources WHERE url = ? AND source_id != ? LIMIT 1');
    const touch = conn.prepare("UPDATE jobs SET last_seen_at = ?, closed_at = NULL, status = 'open' WHERE id = ?");
    const seen = new Set<string>(), seenAliases = new Set<string>();
    let added = 0, updated = 0;
    conn.exec('BEGIN');
    for (const l of listings) {
      const jobId = `${src.id}:${l.identity}`;
      if (seen.has(jobId)) continue;
      const n = normalize(l);
      const companyName = l.company?.trim() || company;
      const hash = contentHash(n.title, n.locations, n.description);
      // Keep the semantic score and review only while the posting's content is unchanged.
      const prev = existing.get(jobId);
      const carried = prev ? storedContext({ ...prev, content_hash: prev.content_hash === hash ? hash : null }) : {};
      const ev = evaluate({ title: n.title, company: companyName, locations: n.locations, text: n.description, employmentType: l.employmentType, posted: n.posted_at }, { rates: fx, ...carried });
      if (lead && !ev.passes && !criteria.sources.keepAllLeads) continue; // unless keepAllLeads, lead lists keep only what passes; a job that stops passing closes after N misses
      seen.add(jobId);
      const companySlug = l.company?.trim() ? ensureCompany(companyName) : src.company_slug;
      const key = dedupeKey(companyName, n.title, n.locations);
      const urlKey = normalizeUrl(n.url);
      if (!existing.has(jobId)) {
        // Already listed by another source? Keep one record and remember this source also lists it.
        const dup = (findDup.get(key, src.id) as { id: string } | undefined)?.id ?? (findByUrl.get(urlKey, src.id) as { job_id: string } | undefined)?.job_id;
        if (dup) { addRef.run(dup, src.id, urlKey, at); touch.run(at, dup); seenAliases.add(dup); continue; }
        added++;
      }
      const changed = Boolean(prev && prev.content_hash !== null && prev.content_hash !== hash);
      if (changed) updated++;
      const cols = evalColumns(ev);
      const employmentType = ev.roleKind === 'new_grad' ? 'New Grad' : n.employment_type;
      upsert.run(jobId, src.id, companySlug, n.title, n.url, JSON.stringify(n.locations), JSON.stringify(n.places), n.country, n.city,
        n.remote, n.work_mode, employmentType, n.term, n.pay, n.pay_text, n.deadline, n.posted_at, at, at, n.description, n.summary,
        JSON.stringify(n.skills), JSON.stringify(n.majors), JSON.stringify(n.qualifications), key, hash, changed ? at : null, baseline,
        ...EVAL_COLS.map((c) => cols[c]));
      addRef.run(jobId, src.id, urlKey, at);
    }
    // A posting closes only after no source has listed it for `closeAfterMisses` successful runs in a row.
    // An empty board for a source that had jobs is treated as a glitch, not mass closure.
    if (board.raw === 0 && existing.size >= 3) throw new Error('Board returned no postings; keeping existing jobs');
    const dropRef = conn.prepare('DELETE FROM job_sources WHERE job_id = ? AND source_id = ?');
    const stillListed = conn.prepare('SELECT 1 FROM job_sources WHERE job_id = ? LIMIT 1');
    const miss = conn.prepare("UPDATE jobs SET miss_count = miss_count + 1 WHERE id = ? AND closed_at IS NULL");
    const close = conn.prepare("UPDATE jobs SET closed_at = ?, status = 'closed' WHERE id = ? AND closed_at IS NULL AND miss_count >= ?");
    let closed = 0;
    for (const old of [...existing.keys(), ...aliases]) {
      if (seen.has(old) || seenAliases.has(old)) continue;
      dropRef.run(old, src.id);
      if (stillListed.get(old)) continue;
      miss.run(old);
      closed += Number(close.run(at, old, criteria.schedule.closeAfterMisses).changes);
    }
    conn.prepare("UPDATE sources SET last_run_at = ?, last_status = 'ok', last_error = NULL, last_count = ?, etag = ?, last_modified = ?, fail_count = 0 WHERE id = ?")
      .run(at, seen.size, board.etag, board.lastModified, src.id);
    conn.exec('COMMIT');
    return { found: seen.size, added, updated, closed };
  } catch (e) {
    if (conn.isTransaction) conn.exec('ROLLBACK');
    if (e instanceof NotConfigured) {
      // Needs a key or opt-in: not a failure, so no backoff and no error count.
      conn.prepare("UPDATE sources SET last_run_at = ?, last_status = 'unconfigured', last_error = ? WHERE id = ?").run(at, e.message, src.id);
      return { found: 0, added: 0, updated: 0, closed: 0, skipped: true, message: e.message };
    }
    conn.prepare("UPDATE sources SET last_run_at = ?, last_status = 'error', last_error = ?, fail_count = fail_count + 1 WHERE id = ?").run(at, String((e as Error).message).slice(0, 500), src.id);
    throw e;
  }
}

/** Re-run the pipeline over stored jobs (no network). Use after editing config/criteria.ts. */
export async function reevaluateAll(): Promise<{ total: number; passing: number }> {
  const conn = db();
  const { rates } = await getRates();
  const rows = conn.prepare(`${JOB_FOR_EVAL} WHERE j.closed_at IS NULL`).all() as StoredJob[];
  const set = conn.prepare(`UPDATE jobs SET ${EVAL_COLS.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`);
  let passing = 0;
  conn.exec('BEGIN');
  for (const r of rows) {
    const cols = evalColumns(evaluateStored(r, rates)); // keeps stored semantic scores and reviews for unchanged content
    passing += cols.passes;
    set.run(...EVAL_COLS.map((c) => cols[c]), r.id);
  }
  conn.exec('COMMIT');
  return { total: rows.length, passing };
}

export const JOB_SELECT = `SELECT j.*, c.name AS company_name, c.size AS company_size, c.industry, c.logo, c.domain
  FROM jobs j JOIN companies c ON c.slug = j.company_slug`;

/** Create in-app notifications for saved searches with alerts on; returns how many were created. */
export function matchAlerts(): number {
  const conn = db();
  const searches = conn.prepare("SELECT * FROM saved_searches WHERE alerts != 'off'").all() as { id: string; user_id: string; query: string; last_checked_at: string }[];
  const insert = conn.prepare('INSERT OR IGNORE INTO notifications (id, user_id, saved_search_id, job_id, created_at) VALUES (?, ?, ?, ?, ?)');
  const fresh = conn.prepare(`${JOB_SELECT} WHERE j.closed_at IS NULL AND j.baseline = 0 AND j.first_seen_at > ?`);
  let created = 0;
  const at = now();
  for (const s of searches) {
    const filters = parseFilters(new URLSearchParams(s.query));
    for (const job of fresh.all(s.last_checked_at) as JobRow[]) {
      if (matches(job, filters)) created += Number(insert.run(id(), s.user_id, s.id, job.id, at).changes);
    }
    conn.prepare('UPDATE saved_searches SET last_checked_at = ? WHERE id = ?').run(at, s.id);
  }
  return created;
}

export type RunTrigger = 'worker' | 'cli' | 'manual';
const LOCK_KEY = 'run_lock', LOCK_TTL_MS = 15 * 60_000;

/** Atomic: only one run at a time across the worker, the CLI and "Refresh now". A crashed run's lock expires. */
export function acquireLock(): boolean {
  const at = now();
  const stale = new Date(Date.now() - LOCK_TTL_MS).toISOString();
  return Number(db().prepare(`INSERT INTO kv (key, value, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at WHERE kv.updated_at < ?`).run(LOCK_KEY, at, at, stale).changes) === 1;
}
export const releaseLock = () => { db().prepare('DELETE FROM kv WHERE key = ?').run(LOCK_KEY); };

/** A failing source waits 2x, 4x, 8x, 16x its interval before the next try. */
export const effectiveIntervalMin = (s: Pick<SourceRow, 'interval_min' | 'fail_count'>) => s.interval_min * 2 ** Math.min(s.fail_count ?? 0, 4);

export type RunSummary = { skipped: boolean; runId: string | null; checked: number; added: number; updated: number; closed: number; failed: number; alerts: number; embedded: number; reviewed: number; tokens: number; aiNote: string | null };

/** Collect every source whose interval has elapsed (or all, with force). */
export async function collectDue(force = false, log: (m: string) => void = () => {}, trigger: RunTrigger = 'cli'): Promise<RunSummary> {
  seedSources();
  if (!acquireLock()) { log('another run is in progress; skipping'); return { skipped: true, runId: null, checked: 0, added: 0, updated: 0, closed: 0, failed: 0, alerts: 0, embedded: 0, reviewed: 0, tokens: 0, aiNote: null }; }
  const conn = db();
  const runId = id();
  conn.prepare('INSERT INTO run_log (id, started_at, trigger) VALUES (?, ?, ?)').run(runId, now(), trigger);
  try {
    const all = conn.prepare('SELECT * FROM sources WHERE enabled = 1').all() as SourceRow[];
    const due = all.filter((s) => force || !s.last_run_at || Date.now() - Date.parse(s.last_run_at) >= effectiveIntervalMin(s) * 60_000);
    const { rates } = await getRates();
    let added = 0, updated = 0, closed = 0, found = 0, failed = 0;
    const detail: { id: string; skipped?: boolean; found?: number; added?: number; updated?: number; closed?: number; notModified?: boolean; error?: string }[] = [];
    // Modest concurrency; per-host spacing in http.ts keeps each ATS polite.
    const queue = [...due];
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let s = queue.shift(); s; s = queue.shift()) {
        try {
          const r = await collectSource(s, rates);
          if (r.skipped) { detail.push({ id: s.id, skipped: true }); log(`${s.id}: skipped (${r.message})`); continue; }
          added += r.added; updated += r.updated; closed += r.closed; found += r.found;
          detail.push({ id: s.id, ...r });
          log(r.notModified ? `${s.id}: unchanged` : `${s.id}: ${r.found} postings (${r.added} new, ${r.updated} updated, ${r.closed} closed)`);
        } catch (e) {
          failed++;
          detail.push({ id: s.id, error: (e as Error).message });
          log(`${s.id}: failed: ${(e as Error).message}`);
        }
      }
    }));
    // Stages 4 and 5 (Gemini). Optional: any failure leaves keyword scores in place.
    let ai = { embedded: 0, reviewed: 0, tokens: 0, llmCalls: 0, embeddings: 0, note: null as string | null };
    try {
      const e = await enrichJobs({ log });
      ai = { embedded: e.embedded, reviewed: e.reviewed, tokens: e.usage.tokens, llmCalls: e.usage.llmCalls, embeddings: e.usage.embeddings, note: e.skipped };
      if (e.skipped) log(e.skipped); else log(`ai: ${e.usage.embeddings} embedded, ${e.reviewed} reviewed in ${e.usage.llmCalls} calls, ${e.usage.tokens} tokens`);
    } catch (e) {
      log(`ai stages failed: ${(e as Error).message}`);
    }
    const alerts = matchAlerts();
    conn.prepare('UPDATE run_log SET ended_at = ?, found = ?, added = ?, updated = ?, closed = ?, errors = ?, tokens = ?, llm_calls = ?, embeddings = ?, detail = ? WHERE id = ?')
      .run(now(), found, added, updated, closed, failed, ai.tokens, ai.llmCalls, ai.embeddings, JSON.stringify(detail), runId);
    return { skipped: false, runId, checked: due.length, added, updated, closed, failed, alerts, embedded: ai.embedded, reviewed: ai.reviewed, tokens: ai.tokens, aiNote: ai.note };
  } finally {
    releaseLock();
  }
}
