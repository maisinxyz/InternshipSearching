// Usage: npm run collect          (one pass over every source, ignoring intervals)
//        npm run collect:due      (one pass over sources whose interval has elapsed; what GitHub Actions runs)
//        npm run worker           (keeps running; each minute, collects sources whose interval has elapsed)
// Every pass first syncs config/alerts.json into the saved alerts.
import { collectDue } from '../src/lib/collect.ts';
import { deliverAlerts } from '../src/lib/alerts.ts';
import { syncFileAlerts } from '../src/lib/alert-config.ts';

const watch = process.argv.includes('--watch'), due = process.argv.includes('--due');
const log = (m: string) => console.log(`[${new Date().toLocaleTimeString()}] ${m}`);

async function pass(force: boolean) {
  const a = syncFileAlerts('config/alerts.json', log);
  if (a.synced) log(`alerts.json: ${a.synced} alert${a.synced === 1 ? '' : 's'} synced`);
  const r = await collectDue(force, log, watch ? 'worker' : 'cli');
  if (r.skipped) return;
  const sent = await deliverAlerts(log);
  log(`checked ${r.checked} sources: ${r.added} new, ${r.updated} updated, ${r.closed} closed, ${r.failed} failed; ${r.alerts} alert matches, ${sent.pushed} pushed, ${sent.emailed} emailed; AI: ${r.aiNote ?? `${r.embedded} embedded, ${r.reviewed} reviewed, ${r.tokens} tokens`}`);
  if (sent.errors.length && due) process.exitCode = 1; // a scheduled run that couldn't notify should show up as failed
}

await pass(!watch && !due);
if (watch) setInterval(() => pass(false).catch((e) => log(`pass failed: ${e}`)), 60_000);
