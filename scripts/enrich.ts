// Runs the Gemini stages (semantic similarity, borderline review) without collecting. Usage: npm run enrich [-- --all]
import { enrichJobs } from '../src/lib/pipeline/enrich.ts';

const all = process.argv.includes('--all');
const r = await enrichJobs({ maxEmbeddings: all ? Infinity : undefined, log: (m) => console.log(m) });
console.log(r.skipped ?? `embedded ${r.usage.embeddings} new texts, reviewed ${r.reviewed} postings in ${r.usage.llmCalls} calls (${r.usage.tokens} tokens)`);
