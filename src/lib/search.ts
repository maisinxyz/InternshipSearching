// Board filters: one shape shared by the URL, saved searches, alert matching and the UI.

export type Filters = {
  q: string;
  kw: string[]; // any of these keywords, in the title, summary, skills or description (alerts use this)
  preset: 'mine' | 'all'; // "My Criteria" applies every location, role and pay rule from config/criteria.ts
  location: string[]; // country names, city names, or "Remote"
  posted: '' | '1' | '3' | '7' | '30'; // days
  major: string[];
  company: string[]; // company slugs
  term: string[];
  size: string[];
  mode: string[]; // remote | hybrid | onsite
  type: string[]; // Internship | Co-op | Part-time | New Grad
  pay: '' | 'paid';
  // Criteria toggles (narrow within the preset, or stand alone with preset = all)
  where: string[]; // why it matched: local | remote | relocation | visa | worth_relocating
  kind: string[]; // internship | co-op | new_grad
  cat: string[]; // firmware | embedded | robotics | low-level | hardware | software | engineering | other
  tier: string[]; // "1" | "2"
  minpay: number; // CAD per month; 0 = any
  src: string[]; // ats | lists | aggregator
  sort: 'score' | 'recent';
  hidden: boolean; // include jobs you hid
};

export type JobRow = {
  id: string; source_id: string; company_slug: string; company_name: string; company_size: string | null; industry: string | null;
  title: string; city: string | null; country: string | null; remote: number; places: string; locations: string;
  work_mode: string | null; employment_type: string | null; term: string | null; pay: string | null; pay_text: string | null;
  deadline: string | null; posted_at: string | null; first_seen_at: string; updated_at: string | null; closed_at: string | null;
  summary: string; skills: string; majors: string; url: string; logo: string | null; domain: string | null; description?: string;
  role_kind: string | null; category: string | null; passes: number | null; score: number | null; badges: string; pay_cad_month: number | null; tier: number | null;
};

export const PREFERRED = ['firmware', 'embedded', 'robotics', 'low-level', 'hardware'];
export const CATEGORIES = [...PREFERRED, 'software', 'engineering', 'other'];
export const WHERE_LABELS: Record<string, string> = { local: 'Local', remote: 'Remote', relocation: 'Relocation support', visa: 'Visa sponsor', worth_relocating: 'Worth relocating' };
export const KIND_LABELS: Record<string, string> = { internship: 'Internship', 'co-op': 'Co-op', new_grad: 'New grad' };
export const SRC_LABELS: Record<string, string> = { ats: 'Employer career pages', lists: 'Curated lists', aggregator: 'Job aggregators' };

export const sourceGroup = (sourceId: string): string => {
  const type = sourceId.split(':')[0];
  return type === 'github' || type === 'discord' ? 'lists' : type === 'adzuna' || type === 'jooble' ? 'aggregator' : 'ats';
};

export const EMPTY: Filters = {
  q: '', kw: [], preset: 'mine', location: [], posted: '', major: [], company: [], term: [], size: [], mode: [], type: [], pay: '',
  where: [], kind: [], cat: [], tier: [], minpay: 0, src: [], sort: 'score', hidden: false,
};
const LISTS = ['kw', 'location', 'major', 'company', 'term', 'size', 'mode', 'type', 'where', 'kind', 'cat', 'tier', 'src'] as const;

export function parseFilters(params: URLSearchParams | Record<string, string | string[] | undefined>): Filters {
  const get = (k: string): string[] => {
    if (params instanceof URLSearchParams) return params.getAll(k).flatMap((v) => v.split('|')).filter(Boolean);
    const v = params[k];
    return (Array.isArray(v) ? v : v ? [v] : []).flatMap((x) => x.split('|')).filter(Boolean);
  };
  const posted = get('posted')[0] ?? '';
  const minpay = Number(get('minpay')[0]);
  return {
    q: (get('q')[0] ?? '').slice(0, 200),
    kw: get('kw').map((k) => k.trim().slice(0, 60)).filter(Boolean).slice(0, 30),
    preset: get('preset')[0] === 'all' ? 'all' : 'mine',
    location: get('location'), major: get('major'), company: get('company'), term: get('term'),
    size: get('size'), mode: get('mode'), type: get('type'),
    posted: (['1', '3', '7', '30'].includes(posted) ? posted : '') as Filters['posted'],
    pay: get('pay')[0] === 'paid' ? 'paid' : '',
    where: get('where'), kind: get('kind'), cat: get('cat'), tier: get('tier'), src: get('src'),
    minpay: Number.isFinite(minpay) && minpay > 0 ? Math.min(minpay, 100_000) : 0,
    sort: get('sort')[0] === 'recent' ? 'recent' : 'score',
    hidden: get('hidden')[0] === '1',
  };
}

export function toQuery(f: Filters): string {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.preset === 'all') p.set('preset', 'all');
  for (const k of LISTS) if (f[k].length) p.set(k, f[k].join('|'));
  if (f.posted) p.set('posted', f.posted);
  if (f.pay) p.set('pay', f.pay);
  if (f.minpay) p.set('minpay', String(f.minpay));
  if (f.sort === 'recent') p.set('sort', 'recent');
  if (f.hidden) p.set('hidden', '1');
  return p.toString();
}

/** How many filters (beyond the default preset and sort) are active. */
export function activeCount(f: Filters): number {
  return LISTS.reduce((n, k) => n + f[k].length, 0) + (f.posted ? 1 : 0) + (f.pay ? 1 : 0) + (f.q ? 1 : 0) + (f.minpay ? 1 : 0) + (f.hidden ? 1 : 0) + (f.preset === 'all' ? 1 : 0);
}
/** Only the "My Criteria" toggles (shown as a count on the Criteria button). */
export const criteriaCount = (f: Filters) => f.where.length + f.kind.length + f.cat.length + f.tier.length + f.src.length + (f.minpay ? 1 : 0);

/** When the posting was published, or when we first saw it if the employer gives no date. */
export const postedTime = (j: Pick<JobRow, 'posted_at' | 'first_seen_at'>) => j.posted_at ?? j.first_seen_at;

export const badgeKinds = (job: Pick<JobRow, 'badges'>): string[] => (JSON.parse(job.badges || '[]') as { kind: string }[]).map((b) => b.kind);

export function matches(job: JobRow, f: Filters, at = Date.now(), ctx: { hidden?: Set<string> } = {}): boolean {
  if (f.preset === 'mine' && job.passes !== 1) return false;
  if (!f.hidden && ctx.hidden?.has(job.id)) return false;
  if (f.q) {
    const hay = `${job.title} ${job.company_name} ${job.locations} ${job.skills} ${job.industry ?? ''}`.toLowerCase();
    if (!f.q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w))) return false;
  }
  if (f.kw.length) {
    const hay = `${job.title}\n${job.summary}\n${job.skills}\n${job.description ?? ''}`;
    if (!f.kw.some((k) => keywordRe(k).test(hay))) return false;
  }
  if (f.location.length) {
    const places: { city: string | null; country: string | null; remote: boolean }[] = JSON.parse(job.places);
    const ok = f.location.some((loc) =>
      loc === 'Remote' ? job.remote === 1 || job.work_mode === 'remote' : places.some((p) => p.city === loc || p.country === loc),
    );
    if (!ok) return false;
  }
  if (f.posted && at - Date.parse(postedTime(job)) > Number(f.posted) * 86_400_000) return false;
  if (f.major.length && !f.major.some((m) => (JSON.parse(job.majors) as string[]).includes(m))) return false;
  if (f.company.length && !f.company.includes(job.company_slug)) return false;
  if (f.term.length && !f.term.includes(job.term ?? 'Not specified')) return false;
  if (f.size.length && !f.size.includes(job.company_size ?? '')) return false;
  if (f.mode.length && !f.mode.includes(job.work_mode ?? '')) return false;
  if (f.type.length && !f.type.includes(job.employment_type ?? '')) return false;
  if (f.pay && job.pay !== 'paid') return false;
  if (f.where.length && !badgeKinds(job).some((k) => f.where.includes(k))) return false;
  if (f.kind.length && !f.kind.includes(job.role_kind ?? '')) return false;
  if (f.cat.length && !f.cat.includes(job.category ?? '')) return false;
  if (f.tier.length && !f.tier.includes(String(job.tier ?? ''))) return false;
  if (f.minpay && (job.pay_cad_month ?? 0) < f.minpay) return false;
  if (f.src.length && !f.src.includes(sourceGroup(job.source_id))) return false;
  return true;
}

/** A keyword as a whole word or phrase, case-insensitive ("ML" doesn't match "HTML"; "C++" works). */
const kwCache = new Map<string, RegExp>();
export function keywordRe(term: string): RegExp {
  let re = kwCache.get(term);
  if (!re) kwCache.set(term, (re = new RegExp(`(?<![a-z0-9])${term.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}(?![a-z0-9])`, 'i')));
  return re;
}

export function describe(f: Filters): string {
  const parts = [f.q && `"${f.q}"`, f.kw.length > 0 && f.kw.slice(0, 3).join(' / '), f.preset === 'all' ? 'All roles' : 'My Criteria', ...f.kind.map((k) => KIND_LABELS[k] ?? k), f.company.length > 0 && `${f.company.length} compan${f.company.length === 1 ? 'y' : 'ies'}`, ...f.location, ...f.term, ...f.major, ...f.mode, ...f.type, ...f.where.map((w) => WHERE_LABELS[w] ?? w), ...f.cat].filter(Boolean);
  return parts.slice(0, 6).join(' · ');
}

/** Best match first, then newest; or newest first when sort = recent. */
export function sortJobs(jobs: JobRow[], sort: Filters['sort']): JobRow[] {
  const recent = (a: JobRow, b: JobRow) => postedTime(b).localeCompare(postedTime(a));
  return [...jobs].sort(sort === 'recent' ? recent : (a, b) => (b.score ?? 0) - (a.score ?? 0) || recent(a, b));
}
