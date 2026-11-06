import { describe, expect, it, vi } from 'vitest';
import { fetchJson, HttpError } from '../src/lib/http.ts';

describe('fetchJson', () => {
  it('sends conditional headers and reports 304', async () => {
    const f = vi.fn(async () => new Response(null, { status: 304 }));
    const r = await fetchJson('https://a.example/x', { etag: '"abc"', lastModified: 'Wed, 01 Jan 2026 00:00:00 GMT' }, {}, f as unknown as typeof fetch);
    expect(r.notModified).toBe(true);
    const headers = (f.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>;
    expect(headers['if-none-match']).toBe('"abc"');
    expect(headers['if-modified-since']).toBe('Wed, 01 Jan 2026 00:00:00 GMT');
  });
  it('retries 429/5xx with backoff but not other 4xx', async () => {
    const f = vi.fn().mockResolvedValueOnce(new Response('', { status: 503 })).mockResolvedValueOnce(Response.json({ ok: 1 }));
    const r = await fetchJson('https://b.example/x', {}, {}, f as unknown as typeof fetch);
    expect(r).toMatchObject({ notModified: false, data: { ok: 1 } });
    expect(f).toHaveBeenCalledTimes(2);
    const gone = vi.fn(async () => new Response('', { status: 404 }));
    await expect(fetchJson('https://c.example/x', {}, {}, gone as unknown as typeof fetch)).rejects.toBeInstanceOf(HttpError);
    expect(gone).toHaveBeenCalledTimes(1);
  }, 20_000);
  it('spaces requests to the same host', async () => {
    const f = vi.fn(async () => Response.json({}));
    const t0 = Date.now();
    await Promise.all([1, 2, 3].map(() => fetchJson('https://d.example/x', {}, {}, f as unknown as typeof fetch)));
    expect(Date.now() - t0).toBeGreaterThanOrEqual(2 * 380); // 3 requests => 2 gaps of >= perDomainDelayMs
  }, 20_000);
});
