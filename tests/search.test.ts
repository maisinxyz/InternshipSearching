import { describe, expect, it } from 'vitest';
import { EMPTY, matches, parseFilters, sortJobs, sourceGroup, toQuery, type JobRow } from '../src/lib/search.ts';

const job: JobRow = {
  id: 'greenhouse:acme:1', source_id: 'greenhouse:acme', updated_at: null,
  role_kind: 'internship', category: 'firmware', passes: 1, score: 55, tier: 2, pay_cad_month: 7000,
  badges: JSON.stringify([{ kind: 'local', label: 'Local' }, { kind: 'relocation', label: 'Relocation support' }]),
  company_slug: 'stripe', company_name: 'Stripe', company_size: 'Large (1,001–10,000)', industry: 'Financial Technology',
  title: 'Software Engineer Intern', city: 'Toronto', country: 'Canada', remote: 0,
  places: JSON.stringify([{ city: 'Toronto', country: 'Canada', remote: false }]), locations: '["Toronto, ON"]',
  work_mode: 'hybrid', employment_type: 'Internship', term: 'Summer 2027', pay: 'paid', pay_text: null, deadline: null,
  posted_at: null, first_seen_at: '2026-11-05T00:00:00Z', closed_at: null, summary: '', skills: '["Python"]',
  majors: '["Computer Science"]', url: '', logo: null, domain: null,
};
const at = Date.parse('2026-11-06T00:00:00Z');

describe('filters', () => {
  it('round-trips through the URL', () => {
    const f = { ...EMPTY, q: 'stripe', preset: 'all' as const, location: ['Canada', 'Remote'], term: ['Summer 2027'], posted: '7' as const, where: ['local', 'visa'], cat: ['firmware'], minpay: 6500, sort: 'recent' as const, hidden: true };
    expect(parseFilters(new URLSearchParams(toQuery(f)))).toEqual(f);
  });
  it('applies My Criteria by default and lets All roles show the rest', () => {
    const failing = { ...job, passes: 0 };
    expect(matches(failing, EMPTY, at)).toBe(false);
    expect(matches(failing, { ...EMPTY, preset: 'all' }, at)).toBe(true);
    expect(parseFilters(new URLSearchParams('preset=all')).preset).toBe('all');
    expect(toQuery(EMPTY)).toBe(''); // the default view needs no URL parameters
  });
  it('narrows with the criteria toggles', () => {
    expect(matches(job, { ...EMPTY, where: ['local'] }, at)).toBe(true);
    expect(matches(job, { ...EMPTY, where: ['remote', 'visa'] }, at)).toBe(false);
    expect(matches(job, { ...EMPTY, kind: ['co-op'] }, at)).toBe(false);
    expect(matches(job, { ...EMPTY, cat: ['firmware', 'robotics'] }, at)).toBe(true);
    expect(matches(job, { ...EMPTY, tier: ['1'] }, at)).toBe(false);
    expect(matches(job, { ...EMPTY, tier: ['2'] }, at)).toBe(true);
    expect(matches(job, { ...EMPTY, minpay: 6500 }, at)).toBe(true);
    expect(matches(job, { ...EMPTY, minpay: 8000 }, at)).toBe(false);
    expect(matches({ ...job, pay_cad_month: null }, { ...EMPTY, minpay: 1000 }, at)).toBe(false);
    expect(matches(job, { ...EMPTY, src: ['lists'] }, at)).toBe(false);
    expect(sourceGroup('github:x/y')).toBe('lists');
    expect(sourceGroup('adzuna:all')).toBe('aggregator');
    expect(sourceGroup('lever:kepler')).toBe('ats');
  });
  it('matches any of several keywords as whole words', () => {
    const fw = { ...job, title: 'Embedded Software Intern', description: 'You will write C++ drivers and bring up FPGA boards.' };
    expect(matches(fw, { ...EMPTY, kw: ['fpga', 'robotics'] }, at)).toBe(true);
    expect(matches(fw, { ...EMPTY, kw: ['c++'] }, at)).toBe(true);
    expect(matches(fw, { ...EMPTY, kw: ['ML'] }, at)).toBe(false); // not inside "HTML" or other words
    expect(matches({ ...fw, description: 'HTML and XML' }, { ...EMPTY, kw: ['ML'] }, at)).toBe(false);
    expect(matches(fw, { ...EMPTY, kw: ['bring up'] }, at)).toBe(true);
    expect(parseFilters(new URLSearchParams(toQuery({ ...EMPTY, kw: ['FPGA', 'embedded Linux'] }))).kw).toEqual(['FPGA', 'embedded Linux']);
  });
  it('hides jobs you hid unless asked', () => {
    const hidden = new Set([job.id]);
    expect(matches(job, EMPTY, at, { hidden })).toBe(false);
    expect(matches(job, { ...EMPTY, hidden: true }, at, { hidden })).toBe(true);
  });
  it('sorts by score then recency, or by recency alone', () => {
    const a = { ...job, id: 'a', score: 40, first_seen_at: '2026-11-05T00:00:00Z' }, b = { ...job, id: 'b', score: 70, first_seen_at: '2026-11-01T00:00:00Z' }, c = { ...job, id: 'c', score: 70, first_seen_at: '2026-11-04T00:00:00Z' };
    expect(sortJobs([a, b, c], 'score').map((j) => j.id)).toEqual(['c', 'b', 'a']);
    expect(sortJobs([a, b, c], 'recent').map((j) => j.id)).toEqual(['a', 'c', 'b']);
  });
  it('matches on every dimension', () => {
    expect(matches(job, EMPTY, at)).toBe(true);
    expect(matches(job, { ...EMPTY, q: 'stripe python' }, at)).toBe(true);
    expect(matches(job, { ...EMPTY, q: 'google' }, at)).toBe(false);
    expect(matches(job, { ...EMPTY, location: ['Toronto'] }, at)).toBe(true);
    expect(matches(job, { ...EMPTY, location: ['Remote'] }, at)).toBe(false);
    expect(matches(job, { ...EMPTY, posted: '1' }, at)).toBe(true);
    expect(matches(job, { ...EMPTY, posted: '1' }, at + 3 * 86_400_000)).toBe(false);
    expect(matches(job, { ...EMPTY, term: ['Fall 2027'] }, at)).toBe(false);
    expect(matches(job, { ...EMPTY, major: ['Computer Science'], mode: ['hybrid'], pay: 'paid' }, at)).toBe(true);
  });
});
