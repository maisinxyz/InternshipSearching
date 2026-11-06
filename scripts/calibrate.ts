// Shows how similarity scores spread across your jobs, to pick semanticFloor / semanticCeiling in config/criteria.ts.
// Uses the embedding cache, so repeat runs are free. Usage: npm run calibrate
import { db } from '../src/lib/db.ts';
import { newUsage, similarities, embedText } from '../src/lib/pipeline/semantic.ts';

const rows = db().prepare(`SELECT j.id, j.title, j.description, j.category, j.passes FROM jobs j WHERE j.closed_at IS NULL AND j.role_kind IS NOT NULL ORDER BY random() LIMIT 300`).all() as
  { id: string; title: string; description: string; category: string | null; passes: number }[];
const usage = newUsage();
const sims = await similarities(rows.map((r) => ({ key: r.id, text: embedText(r.title, r.description) })), usage);
if (!sims) { console.log('GEMINI_API_KEY is not set'); process.exit(1); }
const byCat = new Map<string, number[]>();
for (const r of rows) byCat.set(r.category ?? 'none', [...(byCat.get(r.category ?? 'none') ?? []), sims.get(r.id)!]);
const q = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
console.log(`embedded ${usage.embeddings} new texts (${rows.length} jobs)\ncategory            n    p10   median  p90`);
for (const [c, a] of [...byCat].sort((x, y) => y[1].length - x[1].length)) console.log(`${c.padEnd(18)} ${String(a.length).padStart(4)}  ${q(a, 0.1).toFixed(3)}  ${q(a, 0.5).toFixed(3)}  ${q(a, 0.9).toFixed(3)}`);
const sorted = rows.map((r) => ({ ...r, sim: sims.get(r.id)! })).sort((a, b) => b.sim - a.sim);
console.log('\nhighest:'); for (const r of sorted.slice(0, 5)) console.log(`  ${r.sim.toFixed(3)} ${r.title.slice(0, 70)}`);
console.log('lowest:'); for (const r of sorted.slice(-5)) console.log(`  ${r.sim.toFixed(3)} ${r.title.slice(0, 70)}`);
