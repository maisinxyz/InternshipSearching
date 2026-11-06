import { beforeEach, describe, expect, it, vi } from 'vitest';

process.env.DATABASE_PATH = ':memory:';
const { db, resetDbForTests } = await import('../src/lib/db.ts');
const { collectSource } = await import('../src/lib/collect.ts');
const { enrichJobs } = await import('../src/lib/pipeline/enrich.ts');
const { reviewSnippet } = await import('../src/lib/pipeline/review.ts');
const { criteria } = await import('../config/criteria.ts');

const rates = { CAD: 1, USD: 1.4 };
const rich = 'Write C firmware for STM32 microcontrollers on an RTOS, bring up boards and debug SPI and I2C drivers.';
let jobs: { id: number; title: string; where: string; text: string }[] = [];
const calls = { embed: 0, embedTexts: 0, generate: 0 };

/** Fake Greenhouse + Gemini. "firmware" texts point along x; other ideal roles along y; other documents along z (similarity 0). */
function stubNetwork() {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.includes('batchEmbedContents')) {
      const reqs = (JSON.parse(String(init?.body)) as { requests: { taskType: string; content: { parts: { text: string }[] } }[] }).requests;
      calls.embed++; calls.embedTexts += reqs.length;
      return Response.json({ embeddings: reqs.map((r) => ({ values: /firmware/i.test(r.content.parts[0].text) ? [1, 0, 0] : r.taskType === 'RETRIEVAL_QUERY' ? [0, 1, 0] : [0, 0, 1] })) });
    }
    if (u.includes(':generateContent')) {
      calls.generate++;
      const ids = [...String(init?.body).matchAll(/\(id: ([^)]+)\)/g)].map((m) => m[1]);
      const items = ids.map((id) => ({ id, remote_canada: 'yes', relocation: 'unclear', visa: 'unclear', pay: null, relevance: 8, note: 'Remote open to Canada' }));
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(items) }] } }], usageMetadata: { totalTokenCount: 1000 } });
    }
    return Response.json({ jobs: jobs.map((j) => ({ id: j.id, title: j.title, absolute_url: `https://b/${j.id}`, content: j.text, location: { name: j.where } })) });
  }));
}
const row = (n: number) => db().prepare('SELECT passes, score, sem_points, sem_hash, content_hash, review_hash, badges FROM jobs WHERE id LIKE ?').get(`%:${n}`) as
  { passes: number; score: number; sem_points: number; sem_hash: string | null; content_hash: string; review_hash: string | null; badges: string };
const source = () => db().prepare('SELECT * FROM sources WHERE id = ?').get('greenhouse:acme') as Parameters<typeof collectSource>[0];

beforeEach(() => {
  resetDbForTests();
  vi.unstubAllGlobals();
  Object.assign(calls, { embed: 0, embedTexts: 0, generate: 0 });
  criteria.ai.generateMinGapMs = 0;
  process.env.GEMINI_API_KEY = 'test-key';
  db().prepare("INSERT INTO companies (slug, name) VALUES ('acme', 'Acme')").run();
  db().prepare("INSERT INTO sources (id, company_slug, type, board) VALUES ('greenhouse:acme', 'acme', 'greenhouse', 'acme')").run();
  jobs = [
    { id: 1, title: 'Firmware Engineer Intern', where: 'Remote', text: 'Write C firmware.' }, // remote scope unclear => review
    { id: 2, title: 'Software Engineer Intern', where: 'Burnaby, BC', text: 'Build web services.' }, // generic => score in the uncertain band
    { id: 3, title: 'Embedded Firmware Engineer Intern', where: 'Burnaby, BC', text: rich }, // clear, high score => no review
  ];
  stubNetwork();
});

describe('semantic and review stages', () => {
  it('does nothing without a Gemini key', async () => {
    delete process.env.GEMINI_API_KEY;
    await collectSource(source(), rates);
    const r = await enrichJobs();
    expect(r.skipped).toMatch(/GEMINI_API_KEY/);
    expect(calls.embed + calls.generate).toBe(0);
  }, 30_000);

  it('scores similarity for passing jobs and reviews only the borderline ones', async () => {
    await collectSource(source(), rates);
    const base = row(3).score;
    const r = await enrichJobs();
    expect(r.usage.embeddings).toBe(3 + criteria.scoring.idealRoles.length);
    expect(row(3).sem_points).toBe(criteria.scoring.semanticMaxPoints); // similarity 1.0 is above the ceiling
    expect(row(3).score).toBeGreaterThan(base);
    expect(row(2).sem_points).toBeLessThan(row(3).sem_points);
    expect(r.reviewed).toBe(2);
    expect(row(3).review_hash).toBeNull(); // clear and high-scoring: never sent to the model
    expect(JSON.parse(row(1).badges)[0]).toMatchObject({ kind: 'remote', detail: 'Canada-eligible (reviewed)' });
    expect(calls.generate).toBe(1); // both borderline jobs in one batch
    expect(r.usage.tokens).toBe(1000);
  }, 60_000);

  it('makes zero embeddings and zero LLM calls when nothing changed', async () => {
    await collectSource(source(), rates);
    await enrichJobs();
    const before = { ...calls };
    await collectSource(source(), rates); // re-collect: same content
    const again = await enrichJobs();
    expect(calls).toEqual(before);
    expect(again.usage).toMatchObject({ embeddings: 0, llmCalls: 0, tokens: 0 });
    // The earlier results survive re-evaluation.
    expect(row(3).sem_points).toBe(criteria.scoring.semanticMaxPoints);
    expect(JSON.parse(row(1).badges)[0].detail).toBe('Canada-eligible (reviewed)');
  }, 90_000);

  it('re-embeds and re-reviews only the posting whose content changed', async () => {
    await collectSource(source(), rates);
    await enrichJobs();
    const before = { ...calls };
    jobs[1].text = 'Build web services in Go. Hybrid role.';
    await collectSource(source(), rates);
    expect(row(2).sem_hash).not.toBe(row(2).content_hash); // stale until enriched
    await enrichJobs();
    expect(calls.embedTexts - before.embedTexts).toBe(1);
    expect(calls.generate - before.generate).toBe(1);
  }, 90_000);

  it('stops reviewing once the token budget is spent', async () => {
    jobs = Array.from({ length: 12 }, (_, i) => ({ id: 10 + i, title: 'Software Engineer Intern', where: 'Burnaby, BC', text: `Build service number ${i}.` }));
    const saved = [criteria.ai.tokenBudgetPerRun, criteria.ai.reviewBatchSize];
    criteria.ai.tokenBudgetPerRun = 1000; criteria.ai.reviewBatchSize = 4;
    try {
      await collectSource(source(), rates);
      const r = await enrichJobs();
      expect(calls.generate).toBe(1); // first batch spends 1000 tokens; the budget is then reached
      expect(r.reviewed).toBe(4);
    } finally { [criteria.ai.tokenBudgetPerRun, criteria.ai.reviewBatchSize] = saved; }
  }, 90_000);
});

describe('review snippets', () => {
  it('send only the sentences that matter, capped', () => {
    const description = `${'We love puppies and offices with snacks. '.repeat(60)}Pay is $40 per hour. This role is hybrid in Burnaby. We offer relocation assistance. Visa sponsorship is not available.`;
    const s = reviewSnippet({ id: 'x', title: 'Firmware Intern', company: 'Acme', locations: ['Burnaby, BC'], description });
    expect(s.length).toBeLessThanOrEqual(criteria.ai.snippetChars);
    expect(s).toMatch(/\$40 per hour/);
    expect(s).toMatch(/relocation assistance/);
    expect(s).not.toMatch(/puppies/);
  });
});

describe('review parsing', () => {
  it('accepts replies that omit null fields', async () => {
    const { reviewJobs } = await import('../src/lib/pipeline/review.ts');
    const { newUsage } = await import('../src/lib/pipeline/semantic.ts');
    process.env.GEMINI_API_KEY = 'test-key';
    criteria.ai.generateMinGapMs = 0;
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      candidates: [{ content: { parts: [{ text: JSON.stringify([{ id: 'j1', remote_canada: 'no', relocation: 'unclear', visa: 'yes', pay: { min: 40, currency: 'USD', period: 'hour' }, note: 'pay but no max, no relevance' }]) }] } }],
      usageMetadata: { totalTokenCount: 50 },
    })));
    const out = await reviewJobs([{ id: 'j1', title: 'Intern', company: 'Acme', locations: ['X'], description: 'Pay $40 per hour.' }], newUsage());
    expect(out.get('j1')).toMatchObject({ visa: 'yes', pay: { min: 40, max: null, currency: 'USD', period: 'hour' }, relevance: null });
  }, 20_000);
});
