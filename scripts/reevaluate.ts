// Re-scores stored jobs against config/criteria.ts without refetching. Run after tuning the config.
import { reevaluateAll } from '../src/lib/collect.ts';

const r = await reevaluateAll();
console.log(`re-evaluated ${r.total} open jobs; ${r.passing} pass My Criteria`);
