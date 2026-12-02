// Stated pay, normalized to CAD per month so postings in any currency and period can be compared.
import { criteria } from '../../../config/criteria.ts';

export type Period = 'hour' | 'week' | 'month' | 'year';
export type PayParse = {
  raw: string; // exact text matched
  currency: string; // ISO code, possibly assumed from the job's country
  currencyAssumed: boolean;
  period: Period;
  periodAssumed: boolean;
  min: number;
  max: number;
  cadMonthMin: number;
  cadMonthMax: number;
  cadMonth: number; // midpoint, used for comparisons
  rateToCad: number;
};
export type Rates = Record<string, number>; // CAD per 1 unit of currency

const AMOUNT = String.raw`(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)(\s?[kK])?`;
const SYMBOL = String.raw`(?:CA|C|US|AU|A)?\$|€|£`;
const CODE = String.raw`CAD|USD|EUR|GBP|AUD|CHF|SGD|HKD|JPY|INR`;
const PERIOD = String.raw`(?:\s?(?:/|per|a|an|each)\s?(hour|hr|h|year|yr|annum|month|mo|week|wk)\b|\s(hourly|annually|monthly|weekly)\b)`;
const DASH = String.raw`\s?(?:-|–|—|to)\s?`;
const RANGE = new RegExp(
  String.raw`(${SYMBOL})?\s?${AMOUNT}(?:${DASH}(${SYMBOL})?\s?${AMOUNT})?(?:\s?(${CODE}))?(${PERIOD})?(?:\s?(${CODE}))?`,
  'g',
);

const SYMBOL_CURRENCY: Record<string, string> = { '$': '', 'CA$': 'CAD', 'C$': 'CAD', 'US$': 'USD', 'AU$': 'AUD', 'A$': 'AUD', '€': 'EUR', '£': 'GBP' };
const PERIOD_WORD: Record<string, Period> = { hour: 'hour', hr: 'hour', h: 'hour', hourly: 'hour', year: 'year', yr: 'year', annum: 'year', annually: 'year', month: 'month', mo: 'month', monthly: 'month', week: 'week', wk: 'week', weekly: 'week' };
const PLAUSIBLE: Record<Period, [number, number]> = { hour: [10, 250], week: [400, 9000], month: [1500, 40000], year: [18000, 500000] };

export function toCadMonth(amount: number, period: Period, rate: number): number {
  const { hoursPerWeek, weeksPerYear } = criteria.pay;
  const perMonth = period === 'hour' ? (amount * hoursPerWeek * weeksPerYear) / 12 : period === 'week' ? (amount * weeksPerYear) / 12 : period === 'year' ? amount / 12 : amount;
  return Math.round(perMonth * rate);
}

/**
 * Finds stated pay ranges. `defaultCurrency` applies to a bare "$" (CAD for Canadian postings, USD otherwise).
 * Amounts without a period are only trusted when the size makes the period obvious.
 */
export function parsePay(text: string, defaultCurrency: string, rates: Rates): PayParse[] {
  const out: PayParse[] = [];
  for (const m of text.matchAll(RANGE)) {
    const [raw, sym1, a1, k1, sym2, a2, k2, codeA, periodGroup, pWord1, pWord2, codeB] = m;
    const at = m.index ?? 0;
    const sym = sym1 || sym2 || '';
    const code = codeA || codeB || '';
    if (!sym && !code) continue; // a number alone is not pay
    const before = text.slice(Math.max(0, at - 45), at);
    if (/relocat|bonus|stipend|reimburs|signing|equity|housing|allowance|raised|funding|valuation|revenue|up to \$?$|\bfor (up to )?$/i.test(before)) continue;
    const after = text.slice(at + raw.length, at + raw.length + 30);
    if (/^\s*(relocation|signing|sign-on|bonus|stipend|equity|housing|towards|million|billion|in (funding|revenue|sales)|valuation|for (housing|relocation|travel))/i.test(after)) continue;
    const num = (a: string, k?: string) => Number(a.replace(/,/g, '')) * (k ? 1000 : 1);
    const min = num(a1, k1), max = a2 ? num(a2, k2) : min;
    if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) continue;

    let period: Period | null = PERIOD_WORD[(pWord1 || pWord2 || '').toLowerCase()] ?? null;
    let periodAssumed = false;
    if (!period && periodGroup) continue;
    if (!period) {
      // Only a clearly annual-sized amount is trusted without a period; hourly or monthly amounts must say so.
      if (min >= 20000) period = 'year';
      else continue;
      periodAssumed = true;
    }
    const [lo, hi] = PLAUSIBLE[period];
    if (min < lo || max > hi) continue;

    const symbolCurrency = SYMBOL_CURRENCY[sym] ?? '';
    const currency = code || symbolCurrency || defaultCurrency;
    const rate = rates[currency];
    if (!rate) continue;
    const cadMonthMin = toCadMonth(min, period, rate), cadMonthMax = toCadMonth(max, period, rate);
    out.push({
      raw: raw.trim(), currency, currencyAssumed: !code && !symbolCurrency, period, periodAssumed, min, max,
      cadMonthMin, cadMonthMax, cadMonth: Math.round((cadMonthMin + cadMonthMax) / 2), rateToCad: rate,
    });
  }
  return out;
}

/** Picks the range that applies to the job: one in the job's own currency if several are listed. */
export function bestPay(all: PayParse[], preferCurrency: string): PayParse | null {
  return all.find((p) => p.currency === preferCurrency && !p.currencyAssumed) ?? all.find((p) => p.currency === preferCurrency) ?? all[0] ?? null;
}
