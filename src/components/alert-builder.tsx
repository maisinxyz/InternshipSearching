'use client';
import { useActionState, useMemo, useState, useTransition } from 'react';
import { BellPlus, Send } from 'lucide-react';
import { createAlert, sendTestPush, type FormState } from '@/lib/actions';

type Company = { slug: string; name: string; open: number };
const KINDS = [['internship', 'Internship'], ['co-op', 'Co-op'], ['new_grad', 'New grad / entry-level']] as const;
const WHERE = [['local', 'Metro Vancouver'], ['remote', 'Remote (open to Canada)'], ['relocation', 'Elsewhere, with relocation support']] as const;
const FIELDS = [['firmware', 'Firmware'], ['embedded', 'Embedded'], ['robotics', 'Robotics'], ['hardware', 'Hardware / FPGA / ASIC'], ['low-level', 'Low-level / systems'], ['software', 'Software'], ['engineering', 'Other engineering'], ['other', 'Other technical']] as const;

const chip = 'flex cursor-pointer items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-soft has-[:checked]:text-brand';

function Checks({ name, options, defaults = [] }: { name: string; options: readonly (readonly [string, string])[]; defaults?: string[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(([value, label]) => (
        <label key={value} className={chip}><input type="checkbox" name={name} value={value} defaultChecked={defaults.includes(value)} className="accent-brand" />{label}</label>
      ))}
    </div>
  );
}

export function AlertBuilder({ companies, bigTech }: { companies: Company[]; bigTech: string[] }) {
  const [state, action, pending] = useActionState(createAlert, undefined);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState('');
  const shown = useMemo(() => companies.filter((c) => c.name.toLowerCase().includes(filter.trim().toLowerCase())), [companies, filter]);
  const toggle = (slug: string) => setPicked((p) => { const n = new Set(p); if (n.has(slug)) n.delete(slug); else n.add(slug); return n; });

  return (
    <form action={action} className="card space-y-6 p-6">
      <div className="flex items-center gap-2"><BellPlus className="size-5 text-brand" aria-hidden /><h2 className="font-display text-lg font-bold">New alert</h2></div>

      <fieldset>
        <legend className="label">Job types</legend>
        <Checks name="kind" options={KINDS} defaults={['internship', 'co-op', 'new_grad']} />
      </fieldset>

      <fieldset>
        <legend className="label">Where</legend>
        <Checks name="where" options={WHERE} defaults={['local', 'remote']} />
        <p className="mt-1.5 text-xs text-muted">Leave all unticked to hear about any location.</p>
      </fieldset>

      <fieldset>
        <legend className="label">Fields <span className="font-normal text-muted">(none ticked = any technical role)</span></legend>
        <Checks name="cat" options={FIELDS} />
      </fieldset>

      <fieldset>
        <legend className="label">Companies <span className="font-normal text-muted">(none ticked = any company · {picked.size} selected)</span></legend>
        <div className="mb-2 flex flex-wrap gap-2">
          <button type="button" className="btn-ghost py-1.5" onClick={() => setPicked((p) => new Set([...p, ...bigTech]))}>Add big tech</button>
          <button type="button" className="btn-ghost py-1.5" onClick={() => setPicked(new Set())} disabled={!picked.size}>Clear</button>
          <input aria-label="Filter companies" placeholder="Filter companies…" value={filter} onChange={(e) => setFilter(e.target.value)} className="field max-w-60 py-1.5" />
        </div>
        <div className="grid max-h-64 gap-1 overflow-y-auto rounded-xl border border-line p-2 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((c) => (
            <label key={c.slug} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-sm hover:bg-canvas">
              <input type="checkbox" checked={picked.has(c.slug)} onChange={() => toggle(c.slug)} className="accent-brand" />
              <span className="truncate">{c.name}</span>
              {c.open > 0 && <span className="ml-auto text-xs text-muted">{c.open}</span>}
            </label>
          ))}
          {!shown.length && <p className="p-2 text-sm text-muted">No company matches “{filter}”.</p>}
        </div>
        {[...picked].map((slug) => <input key={slug} type="hidden" name="company" value={slug} />)}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="al-kw">Keywords <span className="font-normal text-muted">(any of, comma-separated)</span></label>
          <input id="al-kw" name="kw" className="field" placeholder="e.g. firmware, FPGA, embedded Linux, ROS" />
        </div>
        <div>
          <label className="label" htmlFor="al-name">Name <span className="font-normal text-muted">(optional)</span></label>
          <input id="al-name" name="name" className="field" placeholder="e.g. Big tech hardware, Vancouver" />
        </div>
        <div>
          <label className="label" htmlFor="al-freq">Notify me</label>
          <select id="al-freq" name="alerts" className="field" defaultValue="instant">
            <option value="instant">Right away (next check, every 30–120 min)</option>
            <option value="daily">Daily digest (8 am Vancouver time)</option>
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={pending}>{pending ? 'Creating…' : 'Create alert'}</button>
        {state?.ok && <p role="status" className="text-sm text-mint">{state.ok}</p>}
        {state?.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      </div>
    </form>
  );
}

export function TestPushButton() {
  const [pending, start] = useTransition();
  const [state, setState] = useState<FormState>();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="btn-ghost py-1.5" disabled={pending} onClick={() => start(async () => setState(await sendTestPush()))}>
        <Send className="size-4" aria-hidden /> {pending ? 'Sending…' : 'Send test push'}
      </button>
      {state?.ok && <span role="status" className="text-sm text-mint">{state.ok}</span>}
      {state?.error && <span role="alert" className="text-sm text-red-600">{state.error}</span>}
    </div>
  );
}
