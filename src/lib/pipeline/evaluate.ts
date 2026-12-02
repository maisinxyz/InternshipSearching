// Stages 2 and 3: deterministic filters, location rules and keyword scoring. Pure: no I/O.
import { criteria } from '../../../config/criteria.ts';
import { locationFacts, type RemoteScope } from '../facts/location.ts';
import { bestPay, parsePay, toCadMonth, type PayParse, type Rates } from '../facts/pay.ts';
import { relocationSupport, visaSupport, type Support } from '../facts/text.ts';
import { parsePlace } from '../taxonomy.ts';
import { tierOf } from './tiers.ts';

const { roles, scoring, pay: payCfg, schedule } = criteria;
const rx = (list: string[]) => new RegExp(list.join('|'), 'i');
const typeRe = { internship: rx(roles.types.internship), coop: rx(roles.types.coop), newGrad: rx(roles.types.newGrad) };
const technicalRe = rx(roles.technicalTitle);
const excludeRe = rx(roles.excludeTitle);
const keywords = scoring.keywords.map((k) => ({ ...k, re: new RegExp(k.term, 'i') }));
const negatives = scoring.negativeKeywords.map((k) => ({ ...k, re: new RegExp(k.term, 'i') }));
export const PREFERRED_CATEGORIES = new Set(['firmware', 'embedded', 'robotics', 'low-level', 'hardware']);

export type RoleKind = 'internship' | 'co-op' | 'new_grad';
export type BadgeKind = 'local' | 'remote' | 'relocation' | 'visa' | 'worth_relocating';
export type Badge = { kind: BadgeKind; label: string; detail?: string };
export type EvalInput = { title: string; company: string; locations: string[]; text: string; employmentType?: string | null; posted: string | null };
/** Facts a reviewer (the LLM stage) extracted for ambiguous postings. It only fills gaps; it never overrides a clear regex result. */
export type Review = {
  remote: 'yes' | 'no' | 'unclear'; // can someone in Canada work it remotely
  relocation: 'yes' | 'no' | 'unclear';
  visa: 'yes' | 'no' | 'unclear';
  pay: { min: number | null; max: number | null; currency: string | null; period: 'hour' | 'week' | 'month' | 'year' | null } | null;
  relevance: number | null; // 0-10 fit with firmware/embedded/robotics/low-level roles
  note: string;
};
export type EvalContext = { rates: Rates; now?: number; semPoints?: number; review?: Review | null };
export type KeywordHit = { term: string; where: 'title' | 'description'; points: number };

export type Evaluation = {
  roleKind: RoleKind | null;
  passes: boolean;
  excluded: string | null; // why a job failed, in plain words
  category: string | null;
  score: number; // keyword-based score; the semantic stage adds to it later
  badges: Badge[];
  pay: PayParse | null;
  payAmbiguous: boolean;
  remote: RemoteScope | null;
  ambiguity: string[]; // things a reviewer (LLM) could resolve
  reasons: {
    tier: 1 | 2 | null;
    hits: KeywordHit[];
    negatives: KeywordHit[];
    local: string | null;
    remoteNote: string | null;
    relocation: Support;
    visa: Support;
    worth: { ok: boolean; detail: string } | null;
    semPoints: number;
    reviewAdjust: number;
    reviewed: boolean;
  };
};

export function roleKindOf(title: string, employmentType?: string | null): RoleKind | null {
  if (typeRe.coop.test(title)) return 'co-op';
  if (typeRe.internship.test(title)) return 'internship';
  if (typeRe.newGrad.test(title)) return 'new_grad';
  return /intern/i.test(employmentType ?? '') ? 'internship' : null;
}

function scoreKeywords(title: string, text: string) {
  const body = text.slice(0, scoring.descriptionCharsScanned);
  const hits: KeywordHit[] = [], neg: KeywordHit[] = [];
  for (const k of keywords) {
    if (k.re.test(title)) hits.push({ term: k.term, where: 'title', points: k.weight * scoring.titleWeightMultiplier });
    else if (k.re.test(body)) hits.push({ term: k.term, where: 'description', points: k.weight });
  }
  for (const k of negatives) {
    if (k.re.test(title)) neg.push({ term: k.term, where: 'title', points: k.weight * scoring.titleWeightMultiplier });
    else if (k.re.test(body)) neg.push({ term: k.term, where: 'description', points: k.weight });
  }
  const sum = [...hits, ...neg].reduce((n, h) => n + h.points, 0);
  const top = [...hits].sort((a, b) => b.points - a.points)[0];
  const category = top ? keywords.find((k) => k.term === top.term)!.category : /software|developer|programmer|full[- ]?stack|backend|frontend/i.test(title) ? 'software' : /engineer/i.test(title) ? 'engineering' : 'other';
  return { hits, neg, sum, category };
}

/** "Worth relocating": tier 1 always; otherwise pay clearing the bar; tier 2 with no stated pay needs a preferred role. */
function worthRelocating(tier: 1 | 2 | null, pay: PayParse | null, category: string): { ok: boolean; detail: string } {
  const bar = payCfg.minCadPerMonth;
  if (tier === 1) return { ok: true, detail: 'Top-tier company' };
  if (pay) {
    const ok = pay.cadMonth >= bar;
    return { ok, detail: `Pay ≈ CAD ${pay.cadMonth.toLocaleString('en-CA')}/mo ${ok ? 'clears' : 'is below'} the CAD ${bar.toLocaleString('en-CA')} bar` };
  }
  if (tier === 2 && PREFERRED_CATEGORIES.has(category)) return { ok: true, detail: 'Tier 2 company, preferred role (pay not listed)' };
  return { ok: false, detail: tier === 2 ? 'Tier 2 company, pay not listed' : 'No tier, pay not listed' };
}

const blank = (reason: string, roleKind: RoleKind | null, support: Support): Evaluation => ({
  roleKind, passes: false, excluded: reason, category: null, score: 0, badges: [], pay: null, payAmbiguous: false, remote: null, ambiguity: [],
  reasons: { tier: null, hits: [], negatives: [], local: null, remoteNote: null, relocation: support, visa: support, worth: null, semPoints: 0, reviewAdjust: 0, reviewed: false },
});

export function evaluate(job: EvalInput, ctx: EvalContext): Evaluation {
  const none: Support = { value: 'none', excerpt: null };
  const roleKind = roleKindOf(job.title, job.employmentType);
  if (!roleKind) return blank('Not an internship, co-op or new-grad role', null, none);
  if (excludeRe.test(job.title)) return blank('Title excluded (senior or non-technical function)', roleKind, none);
  if (!technicalRe.test(job.title)) return blank('Title does not look technical', roleKind, none);
  const ageDays = job.posted ? ((ctx.now ?? Date.now()) - Date.parse(job.posted)) / 86_400_000 : 0;
  if (ageDays > schedule.staleJobDays) return blank(`Posted more than ${schedule.staleJobDays} days ago`, roleKind, none);

  const loc = locationFacts({ locations: job.locations, title: job.title, text: job.text });
  const review = ctx.review ?? null;
  // A review fills only what the text left unclear.
  const settle = (found: Support, said: 'yes' | 'no' | 'unclear' | undefined): Support =>
    found.value === 'unclear' && said && said !== 'unclear' ? { value: said, excerpt: `Reviewed: ${review?.note ?? ''}`.trim() } : found;
  const relocation = settle(relocationSupport(job.text), review?.relocation);
  const visa = settle(visaSupport(job.text), review?.visa);
  if (loc.remote === 'unknown' && review?.remote && review.remote !== 'unclear') loc.remote = review.remote === 'yes' ? 'open' : 'restricted';
  const inCanada = job.locations.some((l) => parsePlace(l).country === 'Canada') || Boolean(loc.local);
  const currency = inCanada ? 'CAD' : 'USD';
  const allPay = parsePay(job.text, currency, ctx.rates);
  let pay = bestPay(allPay, currency);
  const rp = review?.pay;
  if (!pay && rp?.min && rp.period && rp.currency && ctx.rates[rp.currency]) {
    const rate = ctx.rates[rp.currency], max = rp.max ?? rp.min;
    const lo = toCadMonth(rp.min, rp.period, rate), hi = toCadMonth(max, rp.period, rate);
    pay = { raw: 'Reviewed', currency: rp.currency, currencyAssumed: false, period: rp.period, periodAssumed: false, min: rp.min, max, cadMonthMin: lo, cadMonthMax: hi, cadMonth: Math.round((lo + hi) / 2), rateToCad: rate };
  }
  const payAmbiguous = !pay && /\$\s?\d|salary|compensation|pay range|hourly/i.test(job.text);
  const kw = scoreKeywords(job.title, job.text);
  const tier = tierOf(job.company);

  // Why it passes (Section 3): any of local / remote / relocation / visa, else "worth relocating".
  const badges: Badge[] = [];
  if (loc.local) badges.push({ kind: 'local', label: 'Local', detail: loc.local });
  if (loc.remote === 'open') badges.push({ kind: 'remote', label: 'Remote', detail: review?.remote === 'yes' && !/canada|worldwide|anywhere/i.test(loc.remoteNote ?? '') ? 'Canada-eligible (reviewed)' : /canada/i.test(loc.remoteNote ?? '') ? 'Canada-eligible' : 'Worldwide' });
  if (loc.remote === 'unknown') badges.push({ kind: 'remote', label: 'Remote', detail: 'Scope unclear' });
  if (relocation.value === 'yes') badges.push({ kind: 'relocation', label: 'Relocation support' });
  if (visa.value === 'yes') badges.push({ kind: 'visa', label: 'Visa sponsor' });
  let worth: Evaluation['reasons']['worth'] = null;
  if (!badges.length) {
    worth = worthRelocating(tier, pay, kw.category);
    if (worth.ok) badges.push({ kind: 'worth_relocating', label: 'Worth relocating', detail: worth.detail });
  }

  const semPoints = ctx.semPoints ?? 0;
  const reviewAdjust = review?.relevance != null ? Math.round((review.relevance - 5) * 1.5 * 10) / 10 : 0;
  const score = Math.max(0, Math.min(100, Math.round((scoring.technicalTitleBase + Math.max(-30, Math.min(60, kw.sum)) + (tier === 1 ? scoring.tierBoost.tier1 : tier === 2 ? scoring.tierBoost.tier2 : 0) + semPoints + reviewAdjust) * 10) / 10));
  const ambiguity: string[] = [];
  if (loc.remote === 'unknown') ambiguity.push('remote_scope');
  if (relocation.value === 'unclear') ambiguity.push('relocation');
  if (visa.value === 'unclear') ambiguity.push('visa');
  if (payAmbiguous) ambiguity.push('pay');

  let excluded: string | null = null;
  if (!badges.length) excluded = loc.remote === 'restricted' ? `Remote but restricted to other regions (${loc.remoteNote ?? 'see posting'})` : `Out of area with no support. ${worth?.detail ?? ''}`.trim();
  else if (score < scoring.minScore) excluded = `Score ${score} is below the minimum ${scoring.minScore}`;

  return {
    roleKind, passes: excluded === null, excluded, category: kw.category, score, badges, pay, payAmbiguous, remote: loc.remote, ambiguity,
    reasons: { tier, hits: kw.hits, negatives: kw.neg, local: loc.local, remoteNote: loc.remoteNote, relocation, visa, worth, semPoints, reviewAdjust, reviewed: Boolean(review) },
  };
}
