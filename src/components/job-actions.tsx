'use client';
import { Bookmark, CheckCircle2, EyeOff } from 'lucide-react';
import { useState, useTransition } from 'react';
import { markApplied, setHidden, toggleSave } from '@/lib/actions';

type State = { saved: boolean; applied: boolean; hidden: boolean };

/** Save / mark applied / hide, with immediate feedback. Sits above the card's stretched link. */
export function JobActions({ jobId, initial }: { jobId: string; initial: State }) {
  const [s, setS] = useState(initial);
  const [pending, start] = useTransition();
  const run = (key: keyof State, call: () => Promise<boolean>) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setS((v) => ({ ...v, [key]: !v[key] }));
    start(async () => { const next = await call(); setS((v) => ({ ...v, [key]: next })); });
  };
  const btn = (on: boolean, tone: string) => `relative z-10 inline-flex size-8 items-center justify-center rounded-full border transition ${on ? tone : 'border-line bg-white text-muted hover:text-ink'}`;
  return (
    <div className="flex shrink-0 items-center gap-1.5" role="group" aria-label="Job actions">
      <button disabled={pending} aria-pressed={s.saved} aria-label={s.saved ? 'Unsave job' : 'Save job'} title={s.saved ? 'Saved' : 'Save'} onClick={run('saved', () => toggleSave(jobId))} className={btn(s.saved, 'border-brand bg-brand-soft text-brand')}>
        <Bookmark className="size-4" fill={s.saved ? 'currentColor' : 'none'} />
      </button>
      <button disabled={pending} aria-pressed={s.applied} aria-label={s.applied ? 'Applied (click to undo)' : 'Mark as applied'} title={s.applied ? 'Applied' : 'Mark applied'} onClick={run('applied', () => markApplied(jobId, !s.applied))} className={btn(s.applied, 'border-mint bg-mint/10 text-mint')}>
        <CheckCircle2 className="size-4" />
      </button>
      <button disabled={pending} aria-pressed={s.hidden} aria-label={s.hidden ? 'Unhide job' : 'Hide job'} title={s.hidden ? 'Hidden (click to unhide)' : 'Hide'} onClick={run('hidden', () => setHidden(jobId, !s.hidden))} className={btn(s.hidden, 'border-ink/30 bg-canvas text-ink')}>
        <EyeOff className="size-4" />
      </button>
    </div>
  );
}
