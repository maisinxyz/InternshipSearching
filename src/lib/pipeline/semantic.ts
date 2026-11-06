// Stage 4: how close is a job, by meaning, to the roles described in criteria.scoring.idealRoles?
// Embeddings are cached by content hash, so unchanged jobs are never embedded twice.
import { createHash } from 'node:crypto';
import { criteria } from '../../../config/criteria.ts';
import { db, now } from '../db.ts';
import { dot, embedTexts, embeddingModel, geminiKey } from '../ai/gemini.ts';

export type Usage = { tokens: number; llmCalls: number; embeddings: number };
export const newUsage = (): Usage => ({ tokens: 0, llmCalls: 0, embeddings: 0 });

const sha = (s: string) => createHash('sha1').update(s).digest('hex');
const TASK = { doc: 'RETRIEVAL_DOCUMENT', query: 'RETRIEVAL_QUERY' } as const;

/** Title plus the start of the description: what the model compares. Truncated to keep embedding input small. */
export const embedText = (title: string, description: string) => `${title}\n${description.replace(/\s+/g, ' ').slice(0, criteria.ai.embedChars)}`;

/** Vectors for texts, from cache where possible. Only cache misses call the API (counted in usage.embeddings). */
async function vectors(texts: string[], task: keyof typeof TASK, usage: Usage): Promise<number[][]> {
  const conn = db(), model = embeddingModel();
  const hashes = texts.map((t) => sha(`${task}\n${t}`));
  const get = conn.prepare('SELECT vector FROM embedding_cache WHERE hash = ? AND model = ?');
  const out: (number[] | null)[] = hashes.map((h) => { const r = get.get(h, model) as { vector: string } | undefined; return r ? JSON.parse(r.vector) : null; });
  const missing = out.flatMap((v, i) => (v ? [] : [i]));
  if (missing.length) {
    const fresh = await embedTexts(missing.map((i) => texts[i]), TASK[task]);
    const put = conn.prepare('INSERT OR REPLACE INTO embedding_cache (hash, model, vector, created_at) VALUES (?, ?, ?, ?)');
    missing.forEach((i, k) => { out[i] = fresh[k]; put.run(hashes[i], model, JSON.stringify(fresh[k]), now()); });
    usage.embeddings += missing.length;
  }
  return out as number[][];
}

/** Highest cosine similarity to any ideal role, per item. Returns null when no Gemini key is configured. */
export async function similarities(items: { key: string; text: string }[], usage: Usage): Promise<Map<string, number> | null> {
  if (!geminiKey() || !items.length) return geminiKey() ? new Map() : null;
  const ideals = await vectors(criteria.scoring.idealRoles, 'query', usage);
  const docs = await vectors(items.map((i) => i.text), 'doc', usage);
  return new Map(items.map((it, i) => [it.key, Math.max(...ideals.map((v) => dot(v, docs[i])))]));
}

/** Similarity -> score points, between the configured floor and ceiling. */
export function semanticPoints(sim: number): number {
  const { semanticFloor: lo, semanticCeiling: hi, semanticMaxPoints: max } = criteria.scoring;
  return Math.round(Math.max(0, Math.min(1, (sim - lo) / (hi - lo))) * max * 10) / 10;
}
