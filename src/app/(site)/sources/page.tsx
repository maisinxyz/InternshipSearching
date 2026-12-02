import type { Metadata } from 'next';
import { lastRun, sourceHealth } from '@/lib/health';
import { timeAgo } from '@/lib/format';
import { UNAVAILABLE_SOURCES } from '@/lib/sources/unavailable';

export const metadata: Metadata = { title: 'Data sources' };
export const dynamic = 'force-dynamic';

const TONE: Record<string, string> = { ok: 'bg-mint/10 text-mint', error: 'bg-red-50 text-red-700', stale: 'bg-amber-50 text-amber-700', never: 'bg-canvas text-muted', unconfigured: 'bg-canvas text-muted' };
const LABEL: Record<string, string> = { ok: 'OK', error: 'Failed', stale: 'Stale', never: 'Not checked', unconfigured: 'Needs setup' };

export default function SourcesPage() {
  const rows = sourceHealth();
  const run = lastRun();
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
      <h1 className="font-display text-3xl font-extrabold tracking-tight">Data sources</h1>
      <p className="mt-2 max-w-2xl text-muted">Every listing comes from one of these public employer job boards, curated lists or aggregator APIs. Intervals are set in <code>config/criteria.ts</code>.</p>
      {run && <p className="mt-3 text-sm text-muted" suppressHydrationWarning>Last run {timeAgo(run.endedAt)} ({run.trigger}): {run.added} new, {run.updated} updated, {run.closed} closed{run.errors ? `, ${run.errors} failed` : ''}.</p>}
      <div className="card mt-6 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
            <tr><th className="px-4 py-3">Source</th><th className="px-4 py-3">Platform</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Postings</th><th className="px-4 py-3">Last checked</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id} className="align-top">
                <td className="px-4 py-2.5 font-semibold">{r.name}{r.error && <span className="mt-0.5 block max-w-md text-xs font-normal text-muted">{r.error}</span>}</td>
                <td className="px-4 py-2.5 capitalize text-muted">{r.type}</td>
                <td className="px-4 py-2.5"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[r.status]}`}>{LABEL[r.status]}</span></td>
                <td className="px-4 py-2.5">{r.count ?? '—'}</td>
                <td className="px-4 py-2.5 text-muted" suppressHydrationWarning>{r.lastRunAt ? timeAgo(r.lastRunAt) : 'Never'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2 className="mt-10 font-display text-xl font-bold">Not available</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">These sites have no legitimate access route, so nothing is scraped from them.</p>
      <ul className="mt-4 divide-y divide-line rounded-2xl border border-line">
        {UNAVAILABLE_SOURCES.map((s) => <li key={s.name} className="px-4 py-3 text-sm"><strong>{s.name}</strong><span className="block text-muted">{s.reason}</span></li>)}
      </ul>
    </div>
  );
}
