// Curated GitHub internship lists with a structured listings.json (SimplifyJobs-style). Many companies per source.
import { criteria } from '../../../config/criteria.ts';
import { fetchJson } from '../http.ts';
import { NotConfigured, type Adapter, type Listing } from './types.ts';

type Entry = { id: string; company_name: string; title: string; url: string; locations?: string[]; active?: boolean; is_visible?: boolean; date_posted?: number; sponsorship?: string; category?: string; terms?: string[]; season?: string };

// The lists carry a sponsorship tag instead of a description; turn it into the sentences the visa rules read.
const SPONSORSHIP: Record<string, string> = {
  'Offers Sponsorship': 'Visa sponsorship is available for this role.',
  'Does Not Offer Sponsorship': 'We are unable to offer visa sponsorship for this role.',
  'U.S. Citizenship is Required': 'U.S. citizenship is required. Visa sponsorship is not available.',
};

export const github: Adapter = async (board, cond) => {
  const cfg = criteria.sources.github.find((g) => g.repo === board);
  if (!cfg?.enabled) throw new NotConfigured(`GitHub list ${board} is not enabled in config/criteria.ts`);
  const res = await fetchJson(`https://raw.githubusercontent.com/${cfg.repo}/${cfg.branch}/.github/scripts/listings.json`, cond);
  if (res.notModified) return { listings: [], raw: 0, etag: res.etag, lastModified: res.lastModified, notModified: true };
  const rows = (res.data as Entry[]).filter((e) => e.active && e.is_visible !== false && e.company_name && e.title && e.url);
  const listings: Listing[] = rows.map((e) => ({
    identity: e.id, title: e.title, company: e.company_name, url: e.url, locations: e.locations ?? [],
    posted: e.date_posted ? new Date(e.date_posted * 1000).toISOString() : null,
    text: [e.category && `Category: ${e.category}.`, e.terms?.length && `Terms: ${e.terms.join(', ')}.`, e.sponsorship && SPONSORSHIP[e.sponsorship]].filter(Boolean).join('\n'),
  }));
  return { listings, raw: rows.length, etag: res.etag, lastModified: res.lastModified, notModified: false };
};
