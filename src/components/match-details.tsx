import type { JobDetail } from '@/lib/jobs';

type Reasons = {
  tier: number | null; hits: { term: string; where: string; points: number }[]; negatives: { term: string; where: string; points: number }[];
  local: string | null; remoteNote: string | null; relocation: { value: string; excerpt: string | null }; visa: { value: string; excerpt: string | null };
  worth: { ok: boolean; detail: string } | null; semPoints: number; reviewAdjust: number; reviewed: boolean; excluded: string | null; ambiguity: string[];
};
type Pay = { raw: string; currency: string; currencyAssumed: boolean; period: string; periodAssumed: boolean; cadMonth: number; cadMonthMin: number; cadMonthMax: number; rateToCad: number };
type Badge = { kind: string; label: string; detail?: string };

const term = (t: string) => t.split('|')[0].replace(/\\b|\\\+|\\/g, '').replace(/[?()]/g, '').trim();
const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex justify-between gap-3 py-1.5"><dt className="shrink-0 text-muted">{label}</dt><dd className="text-right text-ink">{children}</dd></div>
);

/** The audit trail: why the job passed or failed, with the evidence it was based on. */
export function MatchDetails({ job }: { job: JobDetail }) {
  if (!job.reasons || job.reasons === '{}' || job.passes === null) return null;
  const r: Reasons = JSON.parse(job.reasons);
  const badges: Badge[] = JSON.parse(job.badges || '[]');
  const pay: Pay | null = job.pay_parse ? JSON.parse(job.pay_parse) : null;
  const review: { note?: string } | null = job.review ? JSON.parse(job.review) : null;
  const kw = r.hits.reduce((n, h) => n + h.points, 0) + r.negatives.reduce((n, h) => n + h.points, 0);
  return (
    <details className="card p-5 text-sm" open>
      <summary className="cursor-pointer font-semibold">
        {job.passes === 1 ? 'Why this matched' : 'Why this didn’t match'}
        {job.score !== null && <span className="ml-2 rounded-full bg-canvas px-2 py-0.5 text-xs font-bold text-muted">Match {Math.round(job.score)}</span>}
      </summary>
      {job.passes === 1 ? (
        <ul className="mt-3 space-y-1.5">
          {badges.map((b) => <li key={b.kind}><strong>{b.label}</strong>{b.detail ? `: ${b.detail}` : ''}</li>)}
        </ul>
      ) : (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-amber-900">{r.excluded ?? 'Does not meet My Criteria.'}</p>
      )}
      <dl className="mt-3 divide-y divide-line border-t border-line">
        {pay && <Row label="Stated pay">{pay.raw} → ≈ CAD {pay.cadMonth.toLocaleString('en-CA')}/mo<span className="block text-xs text-muted">{pay.period}ly{pay.periodAssumed ? ' (assumed)' : ''}, {pay.currency}{pay.currencyAssumed ? ' (assumed)' : ''} × {pay.rateToCad.toFixed(3)}</span></Row>}
        {r.tier && <Row label="Company tier">Tier {r.tier}</Row>}
        {r.local && <Row label="Local">{r.local}</Row>}
        {r.remoteNote && <Row label="Remote evidence"><span className="text-xs">“{r.remoteNote.slice(0, 140)}”</span></Row>}
        {r.relocation.value !== 'none' && <Row label="Relocation">{r.relocation.value}{r.relocation.excerpt && <span className="block text-xs text-muted">“{r.relocation.excerpt.slice(0, 160)}”</span>}</Row>}
        {r.visa.value !== 'none' && <Row label="Visa">{r.visa.value}{r.visa.excerpt && <span className="block text-xs text-muted">“{r.visa.excerpt.slice(0, 160)}”</span>}</Row>}
        {r.worth && <Row label="Worth relocating">{r.worth.ok ? 'Yes' : 'No'}<span className="block text-xs text-muted">{r.worth.detail}</span></Row>}
        <Row label="Score">keywords {kw >= 0 ? '+' : ''}{kw} · similarity +{r.semPoints}{r.reviewAdjust ? ` · review ${r.reviewAdjust >= 0 ? '+' : ''}${r.reviewAdjust}` : ''}</Row>
        {r.hits.length > 0 && <Row label="Keywords"><span className="text-xs">{r.hits.slice(0, 8).map((h) => `${term(h.term)} (${h.where === 'title' ? 'title' : 'text'})`).join(', ')}</span></Row>}
        {review?.note && <Row label="AI review"><span className="text-xs">{review.note}</span></Row>}
      </dl>
    </details>
  );
}
