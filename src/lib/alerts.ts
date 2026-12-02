// Delivers new saved-search matches (rows in `notifications`) outside the app:
//  - push to phone / laptop through ntfy when NTFY_TOPIC is set (src/lib/notify.ts)
//  - email through Resend when RESEND_API_KEY, ALERT_FROM_EMAIL and ALERT_TO_EMAIL are set
// The in-app bell needs nothing. Each channel stamps its own column, so turning one on later doesn't resend the other.
// "Instant" searches go out on the next check; "daily" ones are held for one digest a day (criteria.alerts).
import { criteria } from '../../config/criteria.ts';
import { db, now } from './db.ts';
import { pushConfig, sendPush, type Push } from './notify.ts';

type Channel = 'push' | 'email';
type Pending = {
  id: string; created_at: string; search: string; alerts: 'instant' | 'daily'; job_id: string; title: string; url: string;
  locations: string; remote: number; work_mode: string | null; company: string;
};
const COLUMN: Record<Channel, 'pushed_at' | 'emailed_at'> = { push: 'pushed_at', email: 'emailed_at' };

/** Local calendar date and hour in the alerts timezone (the server may run in UTC). */
export function localClock(at = new Date(), timeZone = criteria.alerts.timezone): { date: string; hour: number } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(at).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

/** True once per local day, on the first check at or after digestHour; records that the digest went out. */
function digestDue(channel: Channel, at: Date): boolean {
  const { date, hour } = localClock(at);
  if (hour < criteria.alerts.digestHour) return false;
  const key = `digest:${channel}`;
  const last = (db().prepare('SELECT value FROM kv WHERE key = ?').get(key) as { value: string } | undefined)?.value;
  if (last === date) return false;
  db().prepare('INSERT INTO kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').run(key, date, now());
  return true;
}

export const whereText = (r: Pick<Pending, 'locations' | 'remote' | 'work_mode'>) => {
  const locs = (JSON.parse(r.locations || '[]') as string[]).slice(0, 2).join(' / ') || 'Location not specified';
  return r.work_mode === 'remote' && !/remote/i.test(locs) ? `${locs} · Remote` : locs;
};
const appUrl = () => (process.env.APP_URL || '').replace(/\/+$/, '');
const jobPage = (jobId: string) => (appUrl() ? `${appUrl()}/internships/${encodeURIComponent(jobId)}` : null);

/** One push per job when there are few; one summary when a check finds many. Each push lists the jobs it covers. */
export function buildPushes(items: Pending[], max = criteria.alerts.maxPushesPerPass): { push: Push; jobIds: string[] }[] {
  if (items.length <= max) {
    return items.map((r) => {
      const page = jobPage(r.job_id);
      return { jobIds: [r.job_id], push: {
        title: `${r.company}: ${r.title}`, message: `${whereText(r)}\nMatched "${r.search}"`, click: r.url, tags: ['briefcase'],
        priority: r.alerts === 'instant' ? 4 : 3, actions: [{ label: 'Apply page', url: r.url }, ...(page ? [{ label: 'Open in app', url: page }] : [])],
      } };
    });
  }
  const lines = items.slice(0, 10).map((r) => `• ${r.company}: ${r.title} (${whereText(r)})`);
  if (items.length > 10) lines.push(`…and ${items.length - 10} more`);
  return [{ jobIds: items.map((r) => r.job_id), push: {
    title: `${items.length} new jobs match your alerts`, message: lines.join('\n'), tags: ['briefcase'], priority: 3,
    click: appUrl() ? `${appUrl()}/internships?sort=recent` : items[0].url,
  } }];
}

function emailHtml(items: Pending[]): string {
  const base = appUrl();
  const li = items.slice(0, 40).map((r) => `<li><a href="${esc(r.url)}">${esc(r.title)}</a> at <b>${esc(r.company)}</b> · ${esc(whereText(r))}`
    + `${base ? ` · <a href="${esc(`${base}/internships/${encodeURIComponent(r.job_id)}`)}">details</a>` : ''} <small>(${esc(r.search)})</small></li>`);
  return `<p>New roles matching your alerts:</p><ul>${li.join('')}</ul>${items.length > 40 ? `<p>…and ${items.length - 40} more.</p>` : ''}`;
}

export type Delivery = { pushed: number; emailed: number; errors: string[] };

export async function deliverAlerts(log: (m: string) => void = () => {}, at = new Date(), fetchImpl: typeof fetch = fetch): Promise<Delivery> {
  const conn = db();
  const out: Delivery = { pushed: 0, emailed: 0, errors: [] };
  const push = pushConfig();
  const email = process.env.RESEND_API_KEY && process.env.ALERT_FROM_EMAIL && process.env.ALERT_TO_EMAIL
    ? { key: process.env.RESEND_API_KEY, from: process.env.ALERT_FROM_EMAIL, to: process.env.ALERT_TO_EMAIL } : null;
  const oldest = new Date(at.getTime() - criteria.alerts.maxAgeHours * 3_600_000).toISOString();

  for (const channel of ['push', 'email'] as const) {
    if (channel === 'push' ? !push : !email) continue; // not configured: leave unstamped; stale ones are skipped once it is
    const col = COLUMN[channel];
    const stamp = conn.prepare(`UPDATE notifications SET ${col} = ? WHERE id = ?`);
    const rows = conn.prepare(`SELECT n.id, n.created_at, s.name AS search, s.alerts, j.id AS job_id, j.title, j.url, j.locations, j.remote, j.work_mode, c.name AS company
      FROM notifications n JOIN saved_searches s ON s.id = n.saved_search_id JOIN jobs j ON j.id = n.job_id JOIN companies c ON c.slug = j.company_slug
      WHERE n.${col} IS NULL AND s.alerts != 'off' ORDER BY n.created_at`).all() as Pending[];
    const stale = rows.filter((r) => r.created_at < oldest);
    for (const r of stale) stamp.run(`skipped ${now()}`, r.id);
    const live = rows.filter((r) => r.created_at >= oldest);
    // One job can match several searches: deliver it once, under the first (instant beats daily).
    const sendDaily = live.some((r) => r.alerts === 'daily') && digestDue(channel, at);
    const ready = live.filter((r) => r.alerts === 'instant' || sendDaily);
    const byJob = new Map<string, Pending>();
    for (const r of ready) if (!byJob.has(r.job_id) || (r.alerts === 'instant' && byJob.get(r.job_id)!.alerts !== 'instant')) byJob.set(r.job_id, r);
    const unique = [...byJob.values()];
    if (!unique.length) continue;
    // Stamp every matching row for a job (it may match several searches) once that job has gone out.
    const done = (jobIds: string[]) => { const t = now(); for (const r of ready) if (jobIds.includes(r.job_id)) stamp.run(t, r.id); };
    try {
      if (channel === 'push') {
        for (const p of buildPushes(unique)) { await sendPush(push!, p.push, fetchImpl); done(p.jobIds); out.pushed += p.jobIds.length; }
      } else {
        const res = await fetchImpl('https://api.resend.com/emails', {
          method: 'POST', headers: { authorization: `Bearer ${email!.key}`, 'content-type': 'application/json' },
          body: JSON.stringify({ from: email!.from, to: email!.to, subject: `${unique.length} new job${unique.length === 1 ? ' matches' : 's match'} your alerts`, html: emailHtml(unique) }),
          signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) throw new Error(`Resend answered HTTP ${res.status}`);
        done(unique.map((r) => r.job_id));
        out.emailed += unique.length;
      }
    } catch (e) {
      const msg = `${channel} delivery failed: ${(e as Error).message}`;
      out.errors.push(msg);
      log(msg);
    }
  }
  return out;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
