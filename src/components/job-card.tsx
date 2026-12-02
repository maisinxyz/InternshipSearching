import Link from 'next/link';
import { MapPin, Star } from 'lucide-react';
import { PREFERRED, type JobRow } from '@/lib/search';
import { MODE_LABEL, placeLabel, postedLabel } from '@/lib/format';
import { CompanyLogo } from './company-logo';
import { JobActions } from './job-actions';

const BADGE_TONE: Record<string, string> = {
  local: 'bg-mint/10 text-mint', remote: 'bg-brand-soft text-brand', relocation: 'bg-amber-50 text-amber-700',
  visa: 'bg-violet-50 text-violet-700', worth_relocating: 'bg-slate-100 text-slate-700',
};
type Badge = { kind: string; label: string; detail?: string };

export function JobCard({ job, state, prevVisit }: { job: JobRow; state: { saved: boolean; applied: boolean; hidden: boolean }; prevVisit: string | null }) {
  const skills: string[] = JSON.parse(job.skills);
  const badges: Badge[] = JSON.parse(job.badges || '[]');
  const href = `/internships/${encodeURIComponent(job.id)}`;
  const isNew = prevVisit !== null && job.first_seen_at > prevVisit;
  const isUpdated = !isNew && prevVisit !== null && job.updated_at !== null && job.updated_at > prevVisit;
  const preferred = job.category !== null && PREFERRED.includes(job.category);
  return (
    <article className={`card group relative flex gap-4 p-4 transition hover:border-ink/20 hover:shadow-lg hover:shadow-ink/5 sm:p-5 ${state.hidden ? 'opacity-60' : ''}`}>
      <CompanyLogo name={job.company_name} logo={job.logo} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display text-base font-bold leading-snug text-ink group-hover:text-brand">
              <Link href={href} className="after:absolute after:inset-0">{job.title}</Link>
            </h3>
            <p className="mt-0.5 text-sm text-muted">
              <span className="font-semibold text-ink/80">{job.company_name}</span> · {postedLabel(job)}
              {job.score !== null && job.passes === 1 && <span title="Match score from keywords, similarity to your ideal roles and company tier"> · Match {Math.round(job.score)}</span>}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {isNew && <span className="rounded-full bg-mint/10 px-2 py-0.5 text-xs font-bold text-mint">New</span>}
            {isUpdated && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700">Updated</span>}
            <JobActions jobId={job.id} initial={state} />
          </div>
        </div>
        <p className="mt-2 flex items-center gap-1 text-sm text-ink/80">
          <MapPin className="size-3.5 shrink-0 text-muted" aria-hidden /> <span className="truncate">{placeLabel(job.locations)}</span>
        </p>
        <div className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Why this matched">
          {badges.map((b) => (
            <span key={b.kind} title={b.detail} className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ${BADGE_TONE[b.kind] ?? 'bg-canvas text-muted'}`}>
              {b.label}{b.detail && b.kind !== 'worth_relocating' ? ` · ${b.detail}` : ''}
            </span>
          ))}
          {preferred && <span className="inline-flex items-center gap-1 rounded-md bg-ink px-2 py-0.5 text-xs font-semibold capitalize text-white"><Star className="size-3" aria-hidden />{job.category}</span>}
        </div>
        <p className="mt-2 line-clamp-2 text-sm text-muted">{job.summary}</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {job.term && <span className="tag bg-brand-soft text-brand">{job.term}</span>}
          {job.role_kind === 'new_grad' && <span className="tag">New grad</span>}
          {job.work_mode && <span className="tag">{MODE_LABEL[job.work_mode]}</span>}
          {job.pay_cad_month ? <span className="tag" title="Stated pay converted to CAD per month">≈ CAD {job.pay_cad_month.toLocaleString('en-CA')}/mo</span> : job.pay === 'paid' && <span className="tag">Paid</span>}
          {skills.slice(0, 3).map((s) => <span key={s} className="tag">{s}</span>)}
        </div>
      </div>
    </article>
  );
}
