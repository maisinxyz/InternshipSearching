// Runs stages 4 and 5 over stored jobs: semantic similarity for passing jobs, LLM review for borderline ones.
// Both are optional (need GEMINI_API_KEY) and cached by content hash, so a repeat run on unchanged data costs nothing.
import { criteria } from '../../../config/criteria.ts';
import { db } from '../db.ts';
import { getRates } from '../facts/fx.ts';
import { geminiKey } from '../ai/gemini.ts';
import { evalColumns } from './columns.ts';
import { evaluate, type EvalContext, type Evaluation, type Review } from './evaluate.ts';
import { reviewJobs, type ReviewJob } from './review.ts';
import { embedText, newUsage, semanticPoints, similarities, type Usage } from './semantic.ts';

export const EVAL_COLS = ['role_kind', 'category', 'passes', 'score', 'badges', 'reasons', 'pay_cad_month', 'pay_parse', 'remote_scope', 'tier'] as const;

export type StoredJob = {
  id: string; title: string; locations: string; description: string; posted_at: string | null; employment_type: string | null; company: string;
  content_hash: string | null; sem_points: number; sem_hash: string | null; review: string | null; review_hash: string | null;
};
export const JOB_FOR_EVAL = `SELECT j.id, j.title, j.locations, j.description, j.posted_at, j.employment_type, c.name AS company,
  j.content_hash, j.sem_points, j.sem_hash, j.review, j.review_hash FROM jobs j JOIN companies c ON c.slug = j.company_slug`;

/** Semantic points and review stored for the job's *current* content; stale ones are ignored. */
export function storedContext(row: Pick<StoredJob, 'content_hash' | 'sem_points' | 'sem_hash' | 'review' | 'review_hash'>): Pick<EvalContext, 'semPoints' | 'review'> {
  return {
    semPoints: row.sem_hash && row.sem_hash === row.content_hash ? row.sem_points : 0,
    review: row.review && row.review_hash === row.content_hash ? (JSON.parse(row.review) as Review) : null,
  };
}

export const evaluateStored = (row: StoredJob, rates: EvalContext['rates'], extra: Partial<EvalContext> = {}): Evaluation =>
  evaluate({ title: row.title, company: row.company, locations: JSON.parse(row.locations), text: row.description, employmentType: row.employment_type, posted: row.posted_at }, { rates, ...storedContext(row), ...extra });

type Reason = 'location' | 'remote' | 'band';
/** Why a job deserves an LLM look, or null. Only cases where an unclear fact could change the outcome. */
export function reviewReason(ev: Evaluation): Reason | null {
  const factsUnclear = ev.ambiguity.some((a) => a === 'relocation' || a === 'visa' || a === 'pay');
  if (!ev.passes && /^Out of area/.test(ev.excluded ?? '') && factsUnclear) return 'location';
  if (ev.passes && ev.ambiguity.includes('remote_scope') && ev.badges.length === 1 && ev.badges[0].kind === 'remote') return 'remote';
  const [lo, hi] = criteria.scoring.uncertainBand;
  if (ev.passes && !ev.reasons.reviewed && ev.score >= lo && ev.score <= hi) return 'band';
  return null;
}
const PRIORITY: Record<Reason, number> = { location: 0, remote: 1, band: 2 };

export type EnrichResult = { usage: Usage; embedded: number; reviewed: number; skipped: string | null };

export async function enrichJobs(opts: { maxEmbeddings?: number; log?: (m: string) => void } = {}): Promise<EnrichResult> {
  const log = opts.log ?? (() => {});
  const usage = newUsage();
  if (!geminiKey()) return { usage, embedded: 0, reviewed: 0, skipped: 'GEMINI_API_KEY is not set; using keyword scoring only' };
  const conn = db();
  const { rates } = await getRates();
  const set = conn.prepare(`UPDATE jobs SET ${EVAL_COLS.map((c) => `${c} = ?`).join(', ')}, sem_points = ?, sem_hash = ?, review = ?, review_hash = ? WHERE id = ?`);
  const write = (row: StoredJob, ev: Evaluation, sem: { points: number; hash: string | null }, review: { json: string | null; hash: string | null }) => {
    const c = evalColumns(ev);
    set.run(...EVAL_COLS.map((k) => c[k]), sem.points, sem.hash, review.json, review.hash, row.id);
  };
  const load = (where: string) => conn.prepare(`${JOB_FOR_EVAL} WHERE j.closed_at IS NULL AND j.role_kind IS NOT NULL AND ${where}`).all() as StoredJob[];

  // Stage 4: similarity for passing jobs that lack it for their current content.
  const pending = load('j.passes = 1 AND (j.sem_hash IS NULL OR j.sem_hash != j.content_hash)').slice(0, opts.maxEmbeddings ?? criteria.ai.embedMaxPerRun);
  let embedded = 0;
  if (pending.length) {
    try {
      const sims = await similarities(pending.map((r) => ({ key: r.id, text: embedText(r.title, r.description) })), usage);
      embedded = usage.embeddings;
      conn.exec('BEGIN');
      for (const r of pending) {
        const pts = semanticPoints(sims!.get(r.id)!);
        write(r, evaluateStored(r, rates, { semPoints: pts }), { points: pts, hash: r.content_hash }, { json: r.review, hash: r.review_hash });
      }
      conn.exec('COMMIT');
    } catch (e) {
      if (conn.isTransaction) conn.exec('ROLLBACK');
      log(`semantic stage failed: ${(e as Error).message}`); // keyword scores stand
    }
  }

  // Stage 5: LLM review for borderline jobs not yet reviewed at their current content.
  const candidates = load('(j.review_hash IS NULL OR j.review_hash != j.content_hash)')
    .map((r) => ({ r, ev: evaluateStored(r, rates) }))
    .map((x) => ({ ...x, why: reviewReason(x.ev) }))
    .filter((x): x is typeof x & { why: Reason } => x.why !== null)
    .sort((a, b) => PRIORITY[a.why] - PRIORITY[b.why] || b.ev.score - a.ev.score);
  let reviewed = 0;
  if (candidates.length) {
    const jobs: ReviewJob[] = candidates.map(({ r }) => ({ id: r.id, title: r.title, company: r.company, locations: JSON.parse(r.locations), description: r.description }));
    const results = await reviewJobs(jobs, usage, log);
    conn.exec('BEGIN');
    for (const { r } of candidates) {
      const review = results.get(r.id);
      if (!review) continue;
      const sem = storedContext(r);
      write(r, evaluateStored(r, rates, { review, semPoints: sem.semPoints }), { points: sem.semPoints ?? 0, hash: r.sem_hash }, { json: JSON.stringify(review), hash: r.content_hash });
      reviewed++;
    }
    conn.exec('COMMIT');
  }
  return { usage, embedded, reviewed, skipped: null };
}
