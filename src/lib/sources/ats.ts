// Public applicant-tracking-system boards: one company per source.
import { fetchJson } from '../http.ts';
import { roleKindOf } from '../pipeline/evaluate.ts';
import { htmlToText } from '../text.ts';
import { fresh, type Adapter, type Listing } from './types.ts';

type Gh = { jobs: { id: number; title: string; absolute_url: string; content?: string; location?: { name: string }; first_published?: string }[] };
type Lv = { id: string; text: string; hostedUrl: string; descriptionPlain?: string; additionalPlain?: string; lists?: { text: string; content: string }[]; categories?: { location?: string; allLocations?: string[]; commitment?: string }; workplaceType?: string; createdAt?: number }[];
type Ab = { jobs: { id: string; title: string; jobUrl: string; descriptionPlain?: string; descriptionHtml?: string; location?: string; secondaryLocations?: { location: string }[]; publishedAt?: string; employmentType?: string; workplaceType?: string; isRemote?: boolean; isListed?: boolean; compensation?: { compensationTierSummary?: string } }[] };
type Wk = { jobs: { title: string; shortcode: string; url: string; published_on?: string; employment_type?: string; telecommuting?: boolean; city?: string; state?: string; country?: string; locations?: { city?: string; region?: string; country?: string }[]; description?: string }[] };
type SrList = { content: { id: string; name: string; ref: string; releasedDate?: string; typeOfEmployment?: { label?: string }; location?: { city?: string; region?: string; country?: string; remote?: boolean } }[]; totalFound?: number };
type SrDetail = { postingUrl?: string; applyUrl?: string; jobAd?: { sections?: Record<string, { text?: string }> } };

const COUNTRIES: Record<string, string> = { ca: 'Canada', us: 'United States', gb: 'United Kingdom', de: 'Germany', fr: 'France', nl: 'Netherlands', ie: 'Ireland', in: 'India', au: 'Australia', sg: 'Singapore' };
const place = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(', ');

export const greenhouse: Adapter = async (board, cond) => {
  const res = await fetchJson(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs?content=true`, cond);
  if (res.notModified) return { listings: [], raw: 0, etag: res.etag, lastModified: res.lastModified, notModified: true };
  const rows = (res.data as Gh).jobs;
  const listings: Listing[] = rows.map((j) => ({
    identity: String(j.id), title: j.title, url: j.absolute_url, text: htmlToText(j.content ?? ''),
    locations: j.location?.name ? [...new Set(j.location.name.split(/;\s*|\s+\|\s+/))] : [], posted: j.first_published ?? null,
  }));
  return { listings, raw: rows.length, etag: res.etag, lastModified: res.lastModified, notModified: false };
};

export const lever: Adapter = async (board, cond) => {
  const res = await fetchJson(`https://api.lever.co/v0/postings/${board}?mode=json`, cond);
  if (res.notModified) return { listings: [], raw: 0, etag: res.etag, lastModified: res.lastModified, notModified: true };
  const rows = res.data as Lv;
  const listings: Listing[] = rows.map((j) => ({
    identity: j.id, title: j.text, url: j.hostedUrl,
    text: [j.descriptionPlain, ...(j.lists ?? []).map((l) => `${l.text}\n${htmlToText(l.content)}`), j.additionalPlain].filter(Boolean).join('\n\n'),
    locations: j.categories?.allLocations ?? (j.categories?.location ? [j.categories.location] : []),
    posted: j.createdAt ? new Date(j.createdAt).toISOString() : null, employmentType: j.categories?.commitment ?? null, workplace: j.workplaceType ?? null,
  }));
  return { listings, raw: rows.length, etag: res.etag, lastModified: res.lastModified, notModified: false };
};

export const ashby: Adapter = async (board, cond) => {
  const res = await fetchJson(`https://api.ashbyhq.com/posting-api/job-board/${board}?includeCompensation=true`, cond);
  if (res.notModified) return { listings: [], raw: 0, etag: res.etag, lastModified: res.lastModified, notModified: true };
  const rows = (res.data as Ab).jobs.filter((j) => j.isListed !== false);
  const listings: Listing[] = rows.map((j) => ({
    identity: j.id, title: j.title, url: j.jobUrl, text: j.descriptionPlain ?? htmlToText(j.descriptionHtml ?? ''),
    locations: [j.location, ...(j.secondaryLocations ?? []).map((l) => l.location)].filter((x): x is string => Boolean(x)),
    posted: j.publishedAt ?? null, employmentType: j.employmentType ?? null, workplace: j.isRemote ? 'remote' : (j.workplaceType ?? null),
    compensation: j.compensation?.compensationTierSummary ?? null,
  }));
  return { listings, raw: rows.length, etag: res.etag, lastModified: res.lastModified, notModified: false };
};

export const workable: Adapter = async (board, cond) => {
  const res = await fetchJson(`https://apply.workable.com/api/v1/widget/accounts/${board}?details=true`, cond);
  if (res.notModified) return { listings: [], raw: 0, etag: res.etag, lastModified: res.lastModified, notModified: true };
  const rows = (res.data as Wk).jobs ?? [];
  const listings: Listing[] = rows.map((j) => {
    const where = j.locations?.length ? j.locations.map((l) => place(l.city, l.region, l.country)) : [place(j.city, j.state, j.country)];
    // Telecommuting postings get an explicit "Remote (country)" location so the remote rules can see them.
    const locations = j.telecommuting ? [`Remote${where[0] ? ` (${j.country ?? where[0]})` : ''}`, ...where.filter(Boolean)] : where.filter(Boolean);
    return { identity: j.shortcode, title: j.title, url: j.url, text: htmlToText(j.description ?? ''), locations, posted: j.published_on ?? null, employmentType: j.employment_type ?? null, workplace: j.telecommuting ? 'remote' : null };
  });
  return { listings, raw: rows.length, etag: res.etag, lastModified: res.lastModified, notModified: false };
};

/** SmartRecruiters lists titles cheaply but needs one request per posting for the description, so only role-matching titles are expanded. */
export const smartrecruiters: Adapter = async (board) => {
  const listings: Listing[] = [];
  let raw = 0;
  for (let offset = 0; offset < 500; offset += 100) {
    const res = await fetchJson(`https://api.smartrecruiters.com/v1/companies/${board}/postings?limit=100&offset=${offset}`);
    if (res.notModified) break;
    const page = res.data as SrList;
    raw += page.content.length;
    for (const j of page.content) {
      if (!roleKindOf(j.name, j.typeOfEmployment?.label)) continue;
      const d = await fetchJson(`https://api.smartrecruiters.com/v1/companies/${board}/postings/${j.id}`);
      const sections = d.notModified ? {} : ((d.data as SrDetail).jobAd?.sections ?? {});
      const text = Object.values(sections).map((s) => htmlToText(s.text ?? '')).filter(Boolean).join('\n\n');
      const l = j.location ?? {};
      const country = COUNTRIES[(l.country ?? '').toLowerCase()] ?? l.country;
      listings.push({
        identity: j.id, title: j.name, url: d.notModified ? j.ref : ((d.data as SrDetail).postingUrl ?? j.ref), text,
        locations: [l.remote ? `Remote${country ? ` (${country})` : ''}` : place(l.city, l.region, country)].filter(Boolean),
        posted: j.releasedDate ?? null, employmentType: j.typeOfEmployment?.label ?? null, workplace: l.remote ? 'remote' : null,
      });
    }
    if (page.content.length < 100) break;
  }
  return { ...fresh(listings), raw };
};
