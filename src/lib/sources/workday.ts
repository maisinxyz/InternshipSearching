// Workday career sites. They expose undocumented JSON endpoints that the sites' own pages call; off unless criteria.sources.workday.enabled.
import { criteria } from '../../../config/criteria.ts';
import { fetchJson } from '../http.ts';
import { roleKindOf } from '../pipeline/evaluate.ts';
import { htmlToText } from '../text.ts';
import { NotConfigured, type Adapter, type Listing } from './types.ts';

type WdList = { total?: number; jobPostings?: { title: string; externalPath: string; locationsText?: string; postedOn?: string }[] };
type WdDetail = { jobPostingInfo?: { jobDescription?: string; location?: string; additionalLocations?: string[]; externalUrl?: string; jobReqId?: string; remoteType?: string; startDate?: string; timeType?: string } };

/** "Posted Today", "Posted 3 Days Ago" -> ISO date; "Posted 30+ Days Ago" and anything else -> null (unknown rather than guessed). */
export function workdayPosted(text: string | undefined, now = Date.now()): string | null {
  if (!text) return null;
  if (/today/i.test(text)) return new Date(now).toISOString();
  if (/yesterday/i.test(text)) return new Date(now - 86_400_000).toISOString();
  const m = text.match(/(\d+)\s+days?\s+ago/i);
  return m && !/\+/.test(text) ? new Date(now - Number(m[1]) * 86_400_000).toISOString() : null;
}

export const workday: Adapter = async (board) => {
  const cfg = criteria.sources.workday;
  if (!cfg.enabled) throw new NotConfigured('Workday is off (criteria.sources.workday.enabled = false)');
  const t = cfg.tenants.find((x) => x.key === board);
  if (!t) throw new NotConfigured(`Unknown Workday tenant "${board}"`);
  const base = `https://${t.host}/wday/cxs/${t.tenant}/${t.site}`;
  const found = new Map<string, NonNullable<WdList['jobPostings']>[number]>();
  let raw = 0;
  for (const searchText of cfg.searches) {
    for (let page = 0; page < cfg.maxPages; page++) {
      const res = await fetchJson(`${base}/jobs`, {}, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ appliedFacets: {}, limit: 20, offset: page * 20, searchText }) });
      if (res.notModified) break;
      const rows = (res.data as WdList).jobPostings ?? [];
      raw += rows.length;
      for (const r of rows) found.set(r.externalPath, r);
      if (rows.length < 20) break;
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
