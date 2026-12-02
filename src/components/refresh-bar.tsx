'use client';
import Link from 'next/link';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { refreshNow } from '@/lib/actions';
import { timeAgo } from '@/lib/format';

type Problem = { name: string; status: string; error: string | null };

export function RefreshBar({ lastRefreshed, problems }: { lastRefreshed: string | null; problems: Problem[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const run = () => start(async () => {
    setNote(null);
    const r = await refreshNow();
    setNote(r.error ? { ok: false, text: r.error } : { ok: true, text: r.message ?? 'Refreshed.' });
    router.refresh();
  });
  return (
    <div className="mb-4 space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
        <span suppressHydrationWarning>Last refreshed: <strong className="font-semibold text-ink">{lastRefreshed ? timeAgo(lastRefreshed) : 'never'}</strong></span>
        <button onClick={run} disabled={pending} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1 font-semibold text-ink hover:bg-canvas disabled:opacity-60">
          <RefreshCw className={`size-3.5 ${pending ? 'animate-spin' : ''}`} aria-hidden /> {pending ? 'Refreshing…' : 'Refresh now'}
        </button>
        {note && <span role="status" className={note.ok ? 'text-mint' : 'text-red-600'}>{note.text}</span>}
      </div>
      {problems.length > 0 && (
        <div role="alert" className="flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            {problems.length} source{problems.length === 1 ? '' : 's'} need attention: {problems.slice(0, 3).map((p) => `${p.name} (${p.status === 'error' ? 'failed' : p.status === 'stale' ? 'stale' : 'not checked yet'})`).join(', ')}
            {problems.length > 3 ? `, and ${problems.length - 3} more` : ''}. <Link href="/sources" className="font-semibold underline">Details</Link>
          </p>
        </div>
      )}
    </div>
  );
}
