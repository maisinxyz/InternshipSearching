// Workday career sites (NVIDIA, Intel, Marvell, Salesforce...). They expose JSON endpoints that the sites' own public pages
// call. Each run first asks for the site's location filters, then lists only postings in Canadian locations, so a big
// tenant costs a few requests instead of paging through thousands of postings.
import { criteria } from '../../../config/criteria.ts';
import { fetchJson } from '../http.ts';
import { roleKindOf } from '../pipeline/evaluate.ts';
import { htmlToText } from '../text.ts';
import { NotConfigured, type Adapter, type Listing } from './types.ts';

type WdFacetValue = { descriptor?: string; id?: string; count?: number; facetParameter?: string; values?: WdFacetValue[] };
export type WdFacet = { facetParameter?: string; descriptor?: string; values?: WdFacetValue[] };
type WdPosting = { title: string; externalPath: string; locationsText?: string; postedOn?: string };
type WdList = { total?: number; jobPostings?: WdPosting[]; facets?: WdFacet[] };
type WdDetail = { jobPostingInfo?: { jobDescription?: string; location?: string; additionalLocations?: string[]; externalUrl?: string; jobReqId?: string; remoteType?: string; startDate?: string; timeType?: string } };

/** "Posted Today", "Posted 3 Days Ago" -> ISO date; "Posted 30+ Days Ago" and anything else -> null (unknown rather than guessed). */
export function workdayPosted(text: string | undefined, now = Date.now()): string | null {
  if (!text) return null;
  if (/today/i.test(text)) return new Date(now).toISOString();
  if (/yesterday/i.test(text)) return new Date(now - 86_400_000).toISOString();
  const m = text.match(/(\d+)\s+days?\s+ago/i);
  return m && !/\+/.test(text) ? new Date(now - Number(m[1]) * 86_400_000).toISOString() : null;
}

/**
 * Picks the location filter to apply. Values under one facet are OR-ed; different facets are AND-ed, so exactly one facet
 * is used. A country-level value ("Canada") is preferred because it also covers remote roles filed under Canada;
 * otherwise every matching city value under the facet with the most matches ("Canada, Toronto", "Canada - Vancouver"...).
 */
export function canadaFacet(facets: WdFacet[], pattern = new RegExp(criteria.sources.workday.locationPattern, 'i')): { param: string; ids: string[] } | null {
  const byParam = new Map<string, { descriptor: string; id: string }[]>();
  const walk = (param: string | undefined, values: WdFacetValue[] = []) => {
    for (const v of values) {
      if (v.values) { walk(v.facetParameter ?? param, v.values); continue; }
      if (!param || !v.id || !pattern.test(v.descriptor ?? '')) continue;
      byParam.set(param, [...(byParam.get(param) ?? []), { descriptor: v.descriptor!, id: v.id }]);
    }
  };
  for (const f of facets) walk(f.facetParameter, f.values);
  for (const [param, values] of byParam) {
    const country = values.find((v) => /^canada$/i.test(v.descriptor.trim()));
    if (country) return { param, ids: [country.id] };
  }
  const best = [...byParam].sort((a, b) => b[1].length - a[1].length)[0];
  return best ? { param: best[0], ids: best[1].map((v) => v.id) } : null;
}

export const workday: Adapter = async (board) => {
  const cfg = criteria.sources.workday;
  if (!cfg.enabled) throw new NotConfigured('Workday is off (criteria.sources.workday.enabled = false)');
  const t = cfg.tenants.find((x) => x.key === board);
  if (!t) throw new NotConfigured(`Unknown Workday tenant "${board}"`);
  const base = `https://${t.host}/wday/cxs/${t.tenant}/${t.site}`;
  const list = async (body: object) => {
    const res = await fetchJson(`${base}/jobs`, {}, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ limit: 20, ...body }) });
    return res.notModified ? {} : (res.data as WdList);
  };

  const facet = canadaFacet((await list({ appliedFacets: {}, limit: 1, offset: 0, searchText: '' })).facets ?? []);
  const found = new Map<string, WdPosting>();
  let raw = 0;
  // With a Canada filter: every posting there (the role filter below narrows it). Without one: role searches worldwide.
  const searches = facet ? [''] : cfg.fallbackSearches;
  for (const searchText of searches) {
    for (let page = 0; page < cfg.maxPages; page++) {
      const rows = (await list({ appliedFacets: facet ? { [facet.param]: facet.ids } : {}, offset: page * 20, searchText })).jobPostings ?? [];
      const before = found.size;
      for (const r of rows) found.set(r.externalPath, r);
      raw += found.size - before;
      if (rows.length < 20 || found.size === before) break; // last page, or the site repeated a page
    }
  }

  const listings: Listing[] = [];
  for (const r of found.values()) {
    if (!roleKindOf(r.title)) continue; // one request per posting for the description, so only expand matching titles
    const d = await fetchJson(`${base}${r.externalPath}`);
    const info = d.notModified ? {} : ((d.data as WdDetail).jobPostingInfo ?? {});
    listings.push({
      identity: info.jobReqId ?? r.externalPath, title: r.title, company: t.name, url: info.externalUrl ?? `https://${t.host}/${t.site}${r.externalPath}`,
      text: htmlToText(info.jobDescription ?? ''), locations: [info.location ?? r.locationsText, ...(info.additionalLocations ?? [])].filter((x): x is string => Boolean(x)),
      posted: workdayPosted(r.postedOn), employmentType: info.timeType ?? null, workplace: /remote/i.test(info.remoteType ?? '') ? 'remote' : null,
    });
  }
  return { listings, raw, etag: null, lastModified: null, notModified: false };
};
