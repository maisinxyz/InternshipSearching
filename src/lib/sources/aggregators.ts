// Official aggregator APIs (free keys in .env.local). Many companies per source; descriptions are snippets only.
import { criteria } from '../../../config/criteria.ts';
import { fetchJson } from '../http.ts';
import { NotConfigured, type Adapter, type Listing } from './types.ts';

type AdzunaResult = { id: string | number; title: string; description?: string; created?: string; redirect_url: string; location?: { display_name?: string }; company?: { display_name?: string }; salary_min?: number; salary_max?: number; salary_is_predicted?: string | number; contract_time?: string };
type JoobleResult = { id?: string | number; title: string; location?: string; snippet?: string; salary?: string; type?: string; link: string; company?: string; updated?: string };

const strip = (s: string) => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const CURRENCY: Record<string, string> = { ca: 'CA$', us: 'US$', gb: '£', au: 'AU$' };

export const adzuna: Adapter = async () => {
  const id = process.env.ADZUNA_APP_ID, key = process.env.ADZUNA_APP_KEY;
  if (!id || !key) throw new NotConfigured('Set ADZUNA_APP_ID and ADZUNA_APP_KEY in .env.local (free at developer.adzuna.com)');
  const { country, maxDaysOld, pages, queries } = criteria.sources.adzuna;
  const byId = new Map<string, Listing>();
  for (const q of queries) {
    for (let page = 1; page <= pages; page++) {
      const params = new URLSearchParams({ app_id: id, app_key: key, results_per_page: '50', what: q.what, where: q.where, max_days_old: String(maxDaysOld), sort_by: 'date', 'content-type': 'application/json' });
      const res = await fetchJson(`https://api.adzuna.com/v1/api/jobs/${country}/search/${page}?${params}`);
      if (res.notModified) break;
      const results = ((res.data as { results?: AdzunaResult[] }).results ?? []);
      for (const r of results) {
        const predicted = String(r.salary_is_predicted ?? '0') === '1';
        const salary = !predicted && r.salary_min ? `Salary: ${CURRENCY[country] ?? '$'}${Math.round(r.salary_min).toLocaleString('en-US')}${r.salary_max ? ` - ${CURRENCY[country] ?? '$'}${Math.round(r.salary_max).toLocaleString('en-US')}` : ''} per year.` : '';
        byId.set(String(r.id), {
          identity: String(r.id), title: strip(r.title), company: r.company?.display_name, url: r.redirect_url,
          text: [strip(r.description ?? ''), salary].filter(Boolean).join('\n'), locations: r.location?.display_name ? [r.location.display_name] : [],
          posted: r.created ?? null, employmentType: r.contract_time ?? null,
        });
      }
      if (results.length < 50) break;
    }
  }
  const listings = [...byId.values()].filter((l) => l.company);
  return { listings, raw: byId.size, etag: null, lastModified: null, notModified: false };
};

export const jooble: Adapter = async () => {
  const key = process.env.JOOBLE_API_KEY;
  if (!key) throw new NotConfigured('Set JOOBLE_API_KEY in .env.local (free at jooble.org/api/about)');
  const byLink = new Map<string, Listing>();
  for (const q of criteria.sources.jooble.queries) {
    const res = await fetchJson(`https://jooble.org/api/${key}`, {}, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ keywords: q.keywords, location: q.location, page: '1' }) });
    if (res.notModified) continue;
    for (const r of (res.data as { jobs?: JoobleResult[] }).jobs ?? []) {
      if (!r.company || !r.link) continue;
      byLink.set(r.link, {
        identity: String(r.id ?? r.link), title: strip(r.title), company: r.company, url: r.link,
        text: [strip(r.snippet ?? ''), r.salary && `Salary: ${r.salary}`].filter(Boolean).join('\n'), locations: r.location ? [r.location] : [], posted: r.updated ?? null, employmentType: r.type ?? null,
      });
    }
  }
  return { listings: [...byLink.values()], raw: byLink.size, etag: null, lastModified: null, notModified: false };
};
