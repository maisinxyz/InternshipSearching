// Big-tech career sites that don't use a shared ATS: Amazon (amazon.jobs), Eightfold "PCSX" sites (Microsoft, Qualcomm)
// and Google careers. Each reads what the company's own public careers page loads, restricted to Canada and to student /
// early-career searches, so the volume stays small. See criteria.sources for the switches.
import { criteria } from '../../../config/criteria.ts';
import { fetchJson, fetchText, HttpError } from '../http.ts';
import { roleKindOf } from '../pipeline/evaluate.ts';
import { htmlToText } from '../text.ts';
import { fresh, NotConfigured, type Adapter, type Listing } from './types.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const COUNTRY: Record<string, string> = { CAN: 'Canada', CA: 'Canada', USA: 'United States', US: 'United States', GBR: 'United Kingdom', IND: 'India' };
const join = (...parts: (string | null | undefined)[]) => parts.map((p) => p?.trim()).filter(Boolean).join(', ');

// ---- Amazon ---------------------------------------------------------------------------------------------------------
type AmazonJob = {
  id_icims?: string; id?: string; title: string; job_path?: string; posted_date?: string; description?: string; basic_qualifications?: string;
  preferred_qualifications?: string; locations?: string[]; normalized_location?: string; city?: string; state?: string; country_code?: string; job_schedule_type?: string;
};

/** "September 30, 2026" -> ISO date at UTC midnight; anything unparseable -> null. */
export function amazonPosted(text: string | undefined): string | null {
  const t = text ? Date.parse(`${text.replace(/\s+/g, ' ').trim()} UTC`) : NaN;
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

function amazonLocations(j: AmazonJob): string[] {
  const out = (j.locations ?? []).flatMap((raw) => {
    try {
      const l = JSON.parse(raw) as { normalizedCityName?: string; city?: string; normalizedStateName?: string; region?: string; normalizedCountryCode?: string; countryIso3a?: string };
      const code = l.normalizedCountryCode ?? l.countryIso3a ?? '';
      return [join(l.normalizedCityName ?? l.city, l.normalizedStateName ?? l.region, COUNTRY[code] ?? code)];
    } catch { return []; }
  }).filter(Boolean);
  if (out.length) return [...new Set(out)];
  const fallback = join(j.city, j.state, COUNTRY[j.country_code ?? ''] ?? j.country_code);
  return fallback ? [fallback] : j.normalized_location ? [j.normalized_location] : [];
}

export const amazon: Adapter = async () => {
  const cfg = criteria.sources.amazon;
  if (!cfg.enabled) throw new NotConfigured('Amazon is off (criteria.sources.amazon.enabled = false)');
  const byId = new Map<string, Listing>();
  let raw = 0;
  for (const q of cfg.queries) {
    for (let page = 0; page < cfg.maxPages; page++) {
      const params = new URLSearchParams({ base_query: q, 'normalized_country_code[]': cfg.country, result_limit: String(cfg.pageSize), offset: String(page * cfg.pageSize), sort: 'recent' });
      const res = await fetchJson(`https://www.amazon.jobs/en/search.json?${params}`);
      if (res.notModified) break;
      const jobs = (res.data as { jobs?: AmazonJob[] }).jobs ?? [];
      raw += jobs.length;
      for (const j of jobs) {
        const identity = j.id_icims ?? j.id;
        if (!identity || !roleKindOf(j.title, j.job_schedule_type)) continue;
        byId.set(identity, {
          identity, title: j.title.trim(), company: 'Amazon', url: `https://www.amazon.jobs${j.job_path ?? `/en/jobs/${identity}`}`,
          text: [j.description, j.basic_qualifications && `Basic qualifications\n${j.basic_qualifications}`, j.preferred_qualifications && `Preferred qualifications\n${j.preferred_qualifications}`]
            .filter(Boolean).map((s) => htmlToText(s!)).join('\n\n'),
          locations: amazonLocations(j), posted: amazonPosted(j.posted_date), employmentType: j.job_schedule_type ?? null,
        });
      }
      if (jobs.length < cfg.pageSize) break;
    }
  }
  return { ...fresh([...byId.values()]), raw };
};

// ---- Eightfold PCSX (Microsoft, Qualcomm) -------------------------------------------------------------------------------
type PcsxPosition = {
  id: number | string; displayJobId?: string; name: string; locations?: string[]; standardizedLocations?: string[]; postedTs?: number; creationTs?: number;
  department?: string; workLocationOption?: string; positionUrl?: string;
};
type PcsxDetail = { jobDescription?: string; description?: string; publicUrl?: string; positionUrl?: string; efcustomTextEmploymentType?: string };

export const eightfold: Adapter = async (board) => {
  const cfg = criteria.sources.eightfold;
  if (!cfg.enabled) throw new NotConfigured('Eightfold sites are off (criteria.sources.eightfold.enabled = false)');
  const t = cfg.tenants.find((x) => x.key === board);
  if (!t) throw new NotConfigured(`Unknown Eightfold site "${board}"`);
  const base = `https://${t.host}/api/pcsx`;
  const found = new Map<string, PcsxPosition>();
  let raw = 0;
  for (const query of cfg.queries) {
    for (let page = 0; page < cfg.maxPages; page++) {
      const params = new URLSearchParams({ domain: t.domain, query, location: cfg.location, start: String(page * cfg.pageSize), num: String(cfg.pageSize), sort_by: 'timestamp' });
      const res = await fetchJson(`${base}/search?${params}`);
      await sleep(cfg.requestGapMs);
      if (res.notModified) break;
      const positions = (res.data as { data?: { positions?: PcsxPosition[] } }).data?.positions ?? [];
      raw += positions.length;
      for (const p of positions) found.set(String(p.id), p);
      if (positions.length < cfg.pageSize) break;
    }
  }
  const listings: Listing[] = [];
  for (const p of found.values()) {
    if (!roleKindOf(p.name)) continue;
    // The description needs one more request; a failure there keeps the posting with an empty description.
    let detail: PcsxDetail = {};
    try {
      const d = await fetchJson(`${base}/position_details?${new URLSearchParams({ position_id: String(p.id), domain: t.domain, hl: 'en' })}`);
      if (!d.notModified) detail = (d.data as { data?: PcsxDetail }).data ?? {};
    } catch (e) {
      if (!(e instanceof HttpError) && !(e instanceof SyntaxError)) throw e;
    }
    await sleep(cfg.requestGapMs);
    const path = detail.publicUrl ?? detail.positionUrl ?? p.positionUrl ?? `/careers/job/${p.id}`;
    const ts = p.postedTs ?? p.creationTs;
    const locations = p.standardizedLocations?.length ? p.standardizedLocations : (p.locations ?? []);
    listings.push({
      identity: p.displayJobId ?? String(p.id), title: p.name.trim(), company: t.name, url: path.startsWith('http') ? path : `https://${t.host}${path}`,
      text: htmlToText(detail.jobDescription ?? detail.description ?? ''),
      // "Vancouver, BC, CA" reads as a place; a remote option is added as its own location so the remote rules see it.
      locations: [...locations.map((l) => l.replace(/,\s*CA$/, ', Canada')), ...(/remote/i.test(p.workLocationOption ?? '') ? ['Remote (Canada)'] : [])],
      posted: ts ? new Date(ts * 1000).toISOString() : null, employmentType: detail.efcustomTextEmploymentType ?? null,
      workplace: /remote/i.test(p.workLocationOption ?? '') ? 'remote' : /hybrid/i.test(p.workLocationOption ?? '') ? 'hybrid' : null,
    });
  }
  return { ...fresh(listings), raw };
};

// ---- Google careers --------------------------------------------------------------------------------------------------
type GoogleJob = unknown[];

/** Pulls the job list out of the results page. Returns null when the page no longer has the expected shape. */
export function parseGoogleResults(html: string): { jobs: GoogleJob[]; total: number } | null {
  const m = html.match(/AF_initDataCallback\(\{key: 'ds:1',[\s\S]*?data:([\s\S]*?), sideChannel: \{\}\}\);<\/script>/);
  if (!m) return null;
  try {
    const data = JSON.parse(m[1]) as [GoogleJob[] | null, unknown, number, number];
    return { jobs: data[0] ?? [], total: Number(data[2]) || 0 };
  } catch { return null; }
}

const htmlAt = (j: GoogleJob, i: number) => { const v = j[i]; return Array.isArray(v) && typeof v[1] === 'string' ? htmlToText(v[1]) : ''; };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function googleListing(j: GoogleJob): Listing | null {
  const [id, title] = [j[0], j[1]];
  if (typeof id !== 'string' || typeof title !== 'string') return null;
  const locations = Array.isArray(j[9]) ? (j[9] as unknown[]).map((l) => (Array.isArray(l) && typeof l[0] === 'string' ? l[0] : null)).filter((x): x is string => Boolean(x)) : [];
  const ts = Array.isArray(j[12]) && typeof j[12][0] === 'number' ? j[12][0] : null;
  return {
    identity: id, title: title.trim(), company: typeof j[7] === 'string' && j[7] ? j[7] : 'Google',
    url: `https://www.google.com/about/careers/applications/jobs/results/${id}-${slug(title)}`,
    text: [htmlAt(j, 10), htmlAt(j, 3), htmlAt(j, 4), htmlAt(j, 19), htmlAt(j, 18)].filter(Boolean).join('\n\n'),
    locations, posted: ts ? new Date(ts * 1000).toISOString() : null,
  };
}

export const google: Adapter = async () => {
  const cfg = criteria.sources.google;
  if (!cfg.enabled) throw new NotConfigured('Google careers is off (criteria.sources.google.enabled = false)');
  const listings = new Map<string, Listing>();
  let raw = 0;
  for (let page = 1; page <= cfg.maxPages; page++) {
    const params = new URLSearchParams({ location: cfg.location, page: String(page) });
    for (const level of cfg.levels) params.append('target_level', level);
    const parsed = parseGoogleResults(await fetchText(`https://www.google.com/about/careers/applications/jobs/results?${params}`));
    if (!parsed) throw new Error('Google careers page changed shape; the adapter needs updating');
    raw += parsed.jobs.length;
    for (const j of parsed.jobs) { const l = googleListing(j); if (l) listings.set(l.identity, l); }
    if (!parsed.jobs.length || raw >= parsed.total) break;
  }
  return { ...fresh([...listings.values()]), raw };
};
