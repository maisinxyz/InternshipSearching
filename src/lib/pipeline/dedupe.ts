// Stage 1: one record per real job, even when several sources list it.
import { createHash } from 'node:crypto';

const TRACKING = /^(utm_|gh_src$|ref$|source$|src$|lever-(source|origin)$|fbclid$|gclid$)/i;

export function normalizeUrl(raw: string): string {
  try {
    const u = new URL(raw);
    const params = [...u.searchParams].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => a.localeCompare(b));
    const query = params.length ? `?${params.map(([k, v]) => `${k}=${v}`).join('&')}` : '';
    return `${u.hostname.replace(/^www\./, '').toLowerCase()}${u.pathname.replace(/\/+$/, '').toLowerCase()}${query}`;
  } catch {
    return raw.trim().toLowerCase();
  }
}

export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[\[(][^\])]*\b(winter|spring|summer|fall|autumn|20\d{2})\b[^\])]*[\])]/g, ' ') // "(Summer 2027)"
    .replace(/\b(winter|spring|summer|fall|autumn|term)\b|\b20\d{2}\b/g, ' ')
    .replace(/\binternships?\b/g, 'intern')
    .replace(/\bco-?ops?\b/g, 'coop')
    .replace(/\bengineering\b/g, 'engineer')
    .replace(/\bdevelopment\b/g, 'developer')
    .replace(/[^a-z0-9+#]+/g, ' ')
    .trim();
}

const cityOf = (location: string) => location.toLowerCase().replace(/^(remote|hybrid|onsite|on-site)\W+/, '').split(',')[0].replace(/[^a-z ]/g, '').trim();

/** Same company + normalized title + set of cities => same job. */
export function dedupeKey(company: string, title: string, locations: string[]): string {
  const cities = [...new Set(locations.map(cityOf).filter(Boolean))].sort().join('|');
  return createHash('sha1').update(`${company.toLowerCase().trim()}\n${normalizeTitle(title)}\n${cities}`).digest('hex').slice(0, 16);
}

/** Changes when anything a person would care about changes. */
export const contentHash = (title: string, locations: string[], text: string): string =>
  createHash('sha1').update(`${title}\n${locations.join('|')}\n${text}`).digest('hex').slice(0, 16);
