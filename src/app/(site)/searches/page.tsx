import type { Metadata } from 'next';
import Link from 'next/link';
import { Bell, Mail, Smartphone } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { openJobs } from '@/lib/jobs';
import { lastRun } from '@/lib/health';
import { timeAgo } from '@/lib/format';
import { pushConfig, topicUrl } from '@/lib/notify';
import { describe, matches, parseFilters } from '@/lib/search';
import { BIG_TECH_SEEDS } from '@/lib/sources';
import { slugify } from '@/lib/taxonomy';
import { PageHeader } from '@/components/page-header';
import { SearchRow } from '@/components/search-row';
import { AlertBuilder, TestPushButton } from '@/components/alert-builder';

export const metadata: Metadata = { title: 'Alerts' };

// Big-tech career sites plus a few hardware names that list on shared boards.
const BIG_TECH = [...BIG_TECH_SEEDS.map((s) => slugify(s.name)), 'astera-labs', 'tenstorrent', 'cerebras', 'sambanova'];

export default async function SearchesPage() {
  const user = await requireUser('/searches');
  const rows = db().prepare('SELECT id, name, query, alerts, created_at FROM saved_searches WHERE user_id = ? ORDER BY created_at DESC').all(user.id) as { id: string; name: string; query: string; alerts: string; created_at: string }[];
  const jobs = openJobs();
  const openBy = new Map<string, number>();
  for (const j of jobs) openBy.set(j.company_slug, (openBy.get(j.company_slug) ?? 0) + 1);
  const companies = (db().prepare("SELECT slug, name FROM companies WHERE slug NOT LIKE 'src-%' ORDER BY name COLLATE NOCASE").all() as { slug: string; name: string }[])
    .map((c) => ({ ...c, open: openBy.get(c.slug) ?? 0 }));
  const known = new Set(companies.map((c) => c.slug));
  const push = pushConfig();
  const emailOn = Boolean(process.env.RESEND_API_KEY && process.env.ALERT_FROM_EMAIL && process.env.ALERT_TO_EMAIL);
  const run = lastRun();

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <PageHeader title="Alerts" intro={<>Pick the job types, places and companies you care about. New matches reach you under the bell{push ? ', as a push to your phone and laptop' : ''}{emailOn ? ' and by email' : ''}.{run ? ` Last check ${timeAgo(run.endedAt)}.` : ''}</>} />

      <section aria-label="Delivery" className="card mb-6 grid gap-4 p-5 sm:grid-cols-3">
        <div className="flex gap-3"><Bell className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden /><div><div className="font-semibold">In-app bell</div><p className="text-sm text-muted">Always on.</p></div></div>
        <div className="flex gap-3">
          <Smartphone className={`mt-0.5 size-5 shrink-0 ${push ? 'text-brand' : 'text-muted'}`} aria-hidden />
          <div className="min-w-0 space-y-1.5">
            <div className="font-semibold">Phone &amp; laptop push {push ? <span className="text-sm font-medium text-mint">on</span> : <span className="text-sm font-medium text-muted">off</span>}</div>
            {push ? (
              <>
                <p className="text-sm text-muted">Subscribe to <a href={topicUrl(push)} className="break-all font-semibold text-brand underline" target="_blank" rel="noreferrer">{topicUrl(push).replace(/^https?:\/\//, '')}</a> in the ntfy app or a browser.</p>
                <TestPushButton />
              </>
            ) : <p className="text-sm text-muted">Set <code>NTFY_TOPIC</code> on the server. Setup takes two minutes: see <code>docs/notifications.md</code>.</p>}
          </div>
        </div>
        <div className="flex gap-3">
          <Mail className={`mt-0.5 size-5 shrink-0 ${emailOn ? 'text-brand' : 'text-muted'}`} aria-hidden />
          <div><div className="font-semibold">Email {emailOn ? <span className="text-sm font-medium text-mint">on</span> : <span className="text-sm font-medium text-muted">off</span>}</div>
            <p className="text-sm text-muted">{emailOn ? `Sent to ${process.env.ALERT_TO_EMAIL}.` : <>Set <code>RESEND_API_KEY</code>, <code>ALERT_FROM_EMAIL</code> and <code>ALERT_TO_EMAIL</code>.</>}</p></div>
        </div>
      </section>

      <AlertBuilder companies={companies} bigTech={BIG_TECH.filter((s) => known.has(s))} />

      <h2 className="mb-3 mt-10 font-display text-lg font-bold">Your alerts</h2>
      {rows.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="font-display font-bold">No alerts yet</p>
          <p className="mt-1 text-sm text-muted">Create one above, or set filters on the <Link href="/internships" className="font-semibold text-brand">board</Link> and click “Save Search”.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => {
            const f = parseFilters(new URLSearchParams(r.query));
            return <SearchRow key={r.id} id={r.id} name={r.name} summary={describe(f)} href={`/internships${r.query ? `?${r.query}` : ''}`} alerts={r.alerts} count={jobs.filter((j) => matches(j, f)).length} />;
          })}
        </ul>
      )}
    </div>
  );
}
