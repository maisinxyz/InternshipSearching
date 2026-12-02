// Polite HTTP for source adapters: per-host spacing with jitter, conditional requests, retries with backoff.
import { criteria } from '../../config/criteria.ts';

const { perDomainDelayMs, jitterMs, maxRetries, requestTimeoutMs } = criteria.schedule;
const UA = 'InternExternal/0.2 (personal job board; respects rate limits)';

const gates = new Map<string, Promise<void>>();
/** Serializes requests per host and spaces them by perDomainDelayMs + jitter. */
async function throttle(host: string) {
  const prev = gates.get(host) ?? Promise.resolve();
  let release!: () => void;
  gates.set(host, prev.then(() => new Promise<void>((r) => (release = r))));
  await prev;
  setTimeout(release, perDomainDelayMs + Math.random() * jitterMs);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export class HttpError extends Error {
  status: number; // declared explicitly: Node's type-stripping doesn't support parameter properties
  constructor(status: number, url: string) {
    super(`HTTP ${status} for ${new URL(url).hostname}`);
    this.status = status;
  }
}

export type Conditional = { etag?: string | null; lastModified?: string | null };
export type JsonResult = { notModified: true; etag: string | null; lastModified: string | null } | { notModified: false; data: unknown; etag: string | null; lastModified: string | null };

/** Like fetchJson, for pages that embed their data in HTML. Same spacing, retries and backoff; no conditional requests. */
export async function fetchText(url: string, init: RequestInit = {}, fetchImpl: typeof fetch = fetch): Promise<string> {
  const res = await fetchJson(url, {}, { ...init, headers: { accept: 'text/html,*/*', ...(init.headers as Record<string, string> | undefined) } }, fetchImpl, 'text');
  return res.notModified ? '' : (res.data as string);
}

export async function fetchJson(url: string, cond: Conditional = {}, init: RequestInit = {}, fetchImpl: typeof fetch = fetch, as: 'json' | 'text' = 'json'): Promise<JsonResult> {
  const host = new URL(url).host;
  const headers: Record<string, string> = { 'user-agent': UA, accept: 'application/json', ...(init.headers as Record<string, string> | undefined) };
  if (cond.etag) headers['if-none-match'] = cond.etag;
  if (cond.lastModified) headers['if-modified-since'] = cond.lastModified;
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    await throttle(host);
    try {
      const res = await fetchImpl(url, { ...init, headers, signal: AbortSignal.timeout(requestTimeoutMs) });
      const etag = res.headers.get('etag'), lastModified = res.headers.get('last-modified');
      if (res.status === 304) return { notModified: true, etag: etag ?? cond.etag ?? null, lastModified: lastModified ?? cond.lastModified ?? null };
      if (res.status === 429 || res.status >= 500) {
        // Honor the server's hint: Retry-After, or Google's "retryDelay": "32s" in the error body.
        const body = res.status === 429 ? await res.text().catch(() => '') : '';
        const hinted = Math.max(Number(res.headers.get('retry-after')) || 0, Number(body.match(/"retryDelay":\s*"(\d+(?:\.\d+)?)s"/)?.[1]) || 0);
        lastError = new HttpError(res.status, url);
        if (attempt < maxRetries) { await sleep(hinted > 0 ? Math.min(hinted, 90) * 1000 + Math.random() * 500 : 1000 * 2 ** attempt + Math.random() * 500); continue; }
        throw lastError;
      }
      if (!res.ok) throw new HttpError(res.status, url); // 4xx other than 429 is permanent: don't retry
      return { notModified: false, data: as === 'text' ? await res.text() : await res.json(), etag, lastModified };
    } catch (e) {
      if (e instanceof HttpError && e.status < 500 && e.status !== 429) throw e;
      lastError = e;
      if (attempt < maxRetries) await sleep(1000 * 2 ** attempt + Math.random() * 500);
    }
  }
  throw lastError;
}
