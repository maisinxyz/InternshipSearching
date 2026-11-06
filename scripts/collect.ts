// Usage: npm run collect          (one pass over every source, ignoring intervals)
//        npm run worker           (keeps running; each minute, collects sources whose interval has elapsed)
import { collectDue } from '../src/lib/collect.ts';
import { sendAlertEmails } from '../src/lib/alerts.ts';

const watch = process.argv.includes('--watch');
const log = (m: string) => console.log(`[${new Date().toLocaleTimeString()}] ${m}`);

async function pass(force: boolean) {
  const r = await collectDue(force, log, watch ? 'worker' : 'cli');
  if (r.skipped) return;
  const emailed = await sendAlertEmails(log);
  log(`checked ${r.checked} sources: ${r.added} new, ${r.updated} updated, ${r.closed} closed, ${r.failed} failed; ${r.alerts} alert matches, ${emailed} emails; AI: ${r.aiNote ?? `${r.embedded} embedded, ${r.reviewed} reviewed, ${r.tokens} tokens`}`);
}

await pass(!watch);
if (watch) setInterval(() => pass(false).catch((e) => log(`pass failed: ${e}`)), 60_000);
