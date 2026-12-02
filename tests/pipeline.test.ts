import { describe, expect, it } from 'vitest';
import { evaluate } from '../src/lib/pipeline/evaluate.ts';
import { contentHash, dedupeKey, normalizeUrl } from '../src/lib/pipeline/dedupe.ts';
import * as f from './fixtures/postings.ts';

const run = (job: Parameters<typeof evaluate>[0]) => evaluate(job, f.ctx);
const kinds = (job: Parameters<typeof evaluate>[0]) => run(job).badges.map((b) => b.kind);

describe('acceptance cases', () => {
  it('Surrey on-site role passes as Local and is ranked as firmware', () => {
    const e = run(f.surreyOnsite);
    expect(e.passes).toBe(true);
    expect(kinds(f.surreyOnsite)).toEqual(['local']);
    expect(e.category).toBe('firmware');
    expect(e.score).toBeGreaterThan(40);
  });
  it('Canada-remote role passes as Remote (Canada-eligible)', () => {
    expect(run(f.canadaRemote).passes).toBe(true);
    expect(run(f.canadaRemote).badges[0]).toMatchObject({ kind: 'remote', detail: 'Canada-eligible' });
  });
  it('US on-site role with relocation support passes with that badge', () => {
    expect(run(f.usRelocation).passes).toBe(true);
    expect(kinds(f.usRelocation)).toEqual(['relocation']);
  });
  it('US on-site role with no support and low pay is excluded, with a reason and the parsed pay kept', () => {
    const e = run(f.usLowPayNoSupport);
    expect(e.passes).toBe(false);
    expect(e.excluded).toMatch(/below the CAD 6,500/);
    expect(e.pay).toMatchObject({ currency: 'USD', cadMonth: 4853 }); // $20/h * 40h * 52 / 12 * 1.4
  });
  it('top-tier company out of area is included as Worth relocating', () => {
    const e = run(f.topTierOutOfArea);
    expect(e.passes).toBe(true);
    expect(e.badges[0]).toMatchObject({ kind: 'worth_relocating', detail: 'Top-tier company' });
  });
});

describe('other rules', () => {
  it('rejects remote roles restricted to other regions', () => {
    const e = run(f.remoteUsOnly);
    expect(e.passes).toBe(false);
    expect(e.excluded).toMatch(/restricted/);
  });
  it('tier 2 needs pay above the bar', () => {
    expect(run(f.tier2HighPay).passes).toBe(true);
    expect(run(f.tier2HighPay).badges[0].kind).toBe('worth_relocating');
    expect(run(f.tier2LowPay).passes).toBe(false);
  });
  it('filters out senior, non-technical and stale postings', () => {
    expect(run(f.seniorRole).passes).toBe(false);
    expect(run(f.seniorRole).excluded).toMatch(/Not an internship|Title excluded/);
    expect(run(f.nonTechnical).excluded).toMatch(/Title excluded|not look technical/);
    expect(run(f.staleLocal).excluded).toMatch(/days ago/);
  });
  it('includes new-grad roles', () => {
    const e = run(f.newGradLocal);
    expect(e).toMatchObject({ roleKind: 'new_grad', passes: true, category: 'robotics' });
  });
  it('passes on visa sponsorship and fails on an explicit refusal', () => {
    expect(kinds(f.visaOnly)).toEqual(['visa']);
    expect(run(f.noSponsor).passes).toBe(false);
  });
  it('passes remote of unclear scope but flags it for review', () => {
    const e = run(f.remoteUnknown);
    expect(e.passes).toBe(true);
    expect(e.badges[0].detail).toBe('Scope unclear');
    expect(e.ambiguity).toContain('remote_scope');
  });
  it('ranks preferred firmware above generic software', () => {
    expect(run(f.surreyOnsite).score).toBeGreaterThan(run(f.canadaRemote).score);
  });
});

describe('dedupe', () => {
  it('treats the same job from two sources as one key', () => {
    const a = dedupeKey('Acme', 'Software Engineering Intern (Summer 2027)', ['Vancouver, BC']);
    const b = dedupeKey('ACME', 'Software Engineer Internship - Summer 2027', ['Vancouver, Canada']);
    expect(a).toBe(b);
    expect(dedupeKey('Acme', 'Software Engineer Intern', ['Toronto, ON'])).not.toBe(a);
    expect(dedupeKey('Acme', 'Firmware Engineer Intern', ['Vancouver, BC'])).not.toBe(a);
  });
  it('normalizes URLs but keeps meaningful query params', () => {
    expect(normalizeUrl('https://www.Acme.com/jobs/1/?utm_source=x&gh_jid=42')).toBe('acme.com/jobs/1?gh_jid=42');
    expect(normalizeUrl('https://acme.com/jobs/1')).toBe('acme.com/jobs/1');
  });
  it('changes the content hash only when content changes', () => {
    expect(contentHash('t', ['a'], 'x')).toBe(contentHash('t', ['a'], 'x'));
    expect(contentHash('t', ['a'], 'x')).not.toBe(contentHash('t', ['a'], 'y'));
  });
});
