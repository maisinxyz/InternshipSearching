// Minimal Gemini REST client (embeddings + strict-JSON generation). The key stays server-side, read from the environment.
import { criteria } from '../../../config/criteria.ts';
import { fetchJson } from '../http.ts';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const geminiKey = (): string | null => process.env.GEMINI_API_KEY?.trim() || null;
export const reviewModel = () => process.env.GEMINI_MODEL?.trim() || criteria.ai.reviewModel;
export const embeddingModel = () => process.env.GEMINI_EMBEDDING_MODEL?.trim() || criteria.ai.embeddingModel;

const post = (url: string, key: string, body: unknown) =>
  fetchJson(url, {}, { method: 'POST', headers: { 'x-goog-api-key': key, 'content-type': 'application/json' }, body: JSON.stringify(body) });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const recent: { at: number; tokens: number }[] = [];
/** Blocks until sending `tokens` more would keep the last 60 seconds under the per-minute token budget. */
async function paceTokens(tokens: number) {
  for (;;) {
    const cutoff = Date.now() - 60_000;
    while (recent.length && recent[0].at < cutoff) recent.shift();
    const used = recent.reduce((n, r) => n + r.tokens, 0);
    if (!recent.length || used + tokens <= criteria.ai.embedTokensPerMinute) break;
    await sleep(Math.max(250, recent[0].at + 60_000 - Date.now()));
  }
  recent.push({ at: Date.now(), tokens });
}
let lastGenerate = 0;

const normalize = (v: number[]) => { const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1; return v.map((x) => x / n); };

/** Embeds texts (batched). Vectors are L2-normalized, so a dot product is the cosine similarity. */
export async function embedTexts(texts: string[], taskType: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY' | 'SEMANTIC_SIMILARITY'): Promise<number[][]> {
  const key = geminiKey();
  if (!key) throw new Error('GEMINI_API_KEY is not set');
  const model = embeddingModel();
  const out: number[][] = [];
  const size = criteria.ai.embedBatchSize;
  for (let i = 0; i < texts.length; i += size) {
    const requests = texts.slice(i, i + size).map((text) => ({ model: `models/${model}`, content: { parts: [{ text }] }, taskType, outputDimensionality: criteria.ai.embeddingDims }));
    await paceTokens(Math.ceil(texts.slice(i, i + size).reduce((n, t) => n + t.length, 0) / 3.5));
    const res = await post(`${BASE}/models/${model}:batchEmbedContents`, key, { requests });
    if (res.notModified) throw new Error('Unexpected 304 from embeddings API');
    const embeddings = (res.data as { embeddings?: { values: number[] }[] }).embeddings ?? [];
    if (embeddings.length !== requests.length) throw new Error('Embeddings API returned the wrong number of vectors');
    out.push(...embeddings.map((e) => normalize(e.values)));
  }
  return out;
}

export const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);

/** One generateContent call constrained to a JSON schema. Returns the parsed JSON and the tokens spent. */
export async function generateJson(prompt: string, responseSchema: unknown): Promise<{ data: unknown; tokens: number }> {
  const key = geminiKey();
  if (!key) throw new Error('GEMINI_API_KEY is not set');
  await sleep(Math.max(0, lastGenerate + criteria.ai.generateMinGapMs - Date.now()));
  lastGenerate = Date.now();
  const res = await post(`${BASE}/models/${reviewModel()}:generateContent`, key, {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema },
  });
  if (res.notModified) throw new Error('Unexpected 304 from generate API');
  const body = res.data as { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[]; usageMetadata?: { totalTokenCount?: number } };
  const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  if (!text) throw new Error(`Model returned no content (${body.candidates?.[0]?.finishReason ?? 'unknown'})`);
  return { data: JSON.parse(text), tokens: body.usageMetadata?.totalTokenCount ?? 0 };
}
