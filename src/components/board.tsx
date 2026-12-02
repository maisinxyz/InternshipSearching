import Link from 'next/link';
import { currentUser } from '@/lib/auth';
import { appliedIds, facets, feedStatus, hiddenIds, previousVisit, savedIds, searchJobs } from '@/lib/jobs';
import { toQuery, type Filters } from '@/lib/search';
import { FilterBar } from './filter-bar';
import { JobCard } from './job-card';
import { RefreshBar } from './refresh-bar';

const PAGE = 30;

export async function Board({ filters, page, title, intro, basePath }: { filters: Filters; page: number; title: string; intro?: string; basePath?: string }) {
  const user = (await currentUser())!; // the site layout guarantees a signed-in owner
  const hidden = hiddenIds(user.id), saved = savedIds(user.id), applied = appliedIds(user.id);
  const prevVisit = previousVisit(user.id);
  const { results, total, matchingCriteria } = searchJobs(filters, hidden);
  const status = feedStatus();
  const shown = results.slice(0, page * PAGE);
  const newCount = prevVisit ? results.filter((j) => j.first_seen_at > prevVisit).length : 0;
  const qs = toQuery(filters);

  return (
    <div className="bg-canvas/60">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
            {intro && <p className="mt-1 text-muted">{intro}</p>}
          </div>
          <Link href="/faq" className="text-sm font-semibold text-brand hover:underline">FAQ</Link>
        </div>
        <RefreshBar lastRefreshed={status.lastRun?.endedAt ?? null} problems={status.problems.map((p) => ({ name: p.name, status: p.status, error: p.error }))} />
        <FilterBar filters={filters} facets={facets()} signedIn basePath={basePath} />
        <p className="mb-3 mt-5 text-sm text-muted" aria-live="polite">
          <span className="font-semibold text-ink">{results.length.toLocaleString()}</span> {filters.preset === 'mine' ? 'roles match My Criteria' : 'roles'}
          {filters.preset === 'mine' ? ` (${matchingCriteria.toLocaleString()} of ${total.toLocaleString()} open meet it)` : ` of ${total.toLocaleString()} open`}
          {newCount > 0 && <> · <span className="font-semibold text-mint">{newCount} new since your last visit</span></>}
        </p>
        {results.length === 0 ? (
          <div className="card p-10 text-center">
            <p className="font-display text-lg font-bold">Nothing matches right now</p>
            <p className="mt-1 text-muted">Loosen a filter, or save this search and we’ll alert you when something fits.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {shown.map((j) => <JobCard key={j.id} job={j} prevVisit={prevVisit} state={{ saved: saved.has(j.id), applied: applied.has(j.id), hidden: hidden.has(j.id) }} />)}
          </div>
        )}
        {results.length > shown.length && (
          <div className="mt-6 text-center">
            <Link scroll={false} href={`?${qs ? `${qs}&` : ''}page=${page + 1}`} className="btn-ghost">Show more roles</Link>
          </div>
        )}
      </div>
    </div>
  );
}
