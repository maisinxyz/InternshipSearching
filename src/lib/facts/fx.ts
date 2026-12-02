// Exchange rates to CAD, cached in the database; falls back to the static table in config.
import { criteria } from '../../../config/criteria.ts';
import { db, now } from '../db.ts';
import type { Rates } from './pay.ts';

const KEY = 'fx_rates_cad';

export async function getRates(fetchImpl: typeof fetch = fetch): Promise<{ rates: Rates; source: 'cache' | 'live' | 'fallback' }> {
  const { fxUrl, fxTtlHours, fallbackRatesToCad } = criteria.pay;
  const row = db().prepare('SELECT value, updated_at FROM kv WHERE key = ?').get(KEY) as { value: string; updated_at: string } | undefined;
  if (row && Date.now() - Date.parse(row.updated_at) < fxTtlHours * 3_600_000) return { rates: JSON.parse(row.value), source: 'cache' };
  try {
    const res = await fetchImpl(fxUrl, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { rates?: Record<string, number> };
    // The API returns units of each currency per 1 CAD; we want CAD per 1 unit.
    const rates: Rates = { CAD: 1, ...fallbackRatesToCad };
    for (const [code, perCad] of Object.entries(body.rates ?? {})) if (perCad > 0) rates[code] = 1 / perCad;
    db().prepare('INSERT INTO kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').run(KEY, JSON.stringify(rates), now());
    return { rates, source: 'live' };
  } catch {
    // Prefer a stale cached table over the static one.
    return row ? { rates: JSON.parse(row.value), source: 'cache' } : { rates: { ...fallbackRatesToCad }, source: 'fallback' };
  }
}
