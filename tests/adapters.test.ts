import { afterEach, describe, expect, it, vi } from 'vitest';
import { criteria } from '../config/criteria.ts';
import { adapters, NotConfigured } from '../src/lib/sources/index.ts';
import { workdayPosted } from '../src/lib/sources/workday.ts';
import { parsePay } from '../src/lib/facts/pay.ts';

const json = (data: unknown) => Response.json(data);
const stub = (routes: (url: string, init?: RequestInit) => Response) => vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => routes(String(url), init)));
afterEach(() => { vi.unstubAllGlobals(); delete process.env.ADZUNA_APP_ID; delete process.env.ADZUNA_APP_KEY; delete process.env.JOOBLE_API_KEY; criteria.sources.workday.enabled = true; });

describe('ATS adapters', () => {
  it('workable: maps locations, remote and description', async () => {
    stub(() => json({ jobs: [{ title: 'Firmware Intern', shortcode: 'AB12', url: 'https://apply.workable.com/semios/j/AB12/', published_on: '2026-11-01', employment_type: 'Internship', telecommuting: true, country: 'Canada', locations: [{ city: 'Vancouver', region: 'British Columbia', country: 'Canada' }], description: '<p>Write C firmware &amp; drivers.</p><ul><li>RTOS</li></ul>' }] }));
    const r = await adapters.workable('semios', {});
    expect(r.listings[0]).toMatchObject({ identity: 'AB12', locations: ['Remote (Canada)', 'Vancouver, British Columbia, Canada'], posted: '2026-11-01', workplace: 'remote' });
    expect(r.listings[0].text).toBe('Write C firmware & drivers.\n\n- RTOS');
  }, 20_000);

  it('smartrecruiters: expands only role-matching titles', async () => {
    const detail = vi.fn();
    stub((url) => {
      if (url.includes('/postings?')) return json({ content: [
        { id: '1', name: 'Software Engineer Intern', ref: 'https://api.sr/1', releasedDate: '2026-11-02T00:00:00Z', location: { city: 'Vancouver', region: 'BC', country: 'ca' } },
        { id: '2', name: 'Senior Sales Manager', ref: 'https://api.sr/2', location: { city: 'Paris', country: 'fr' } },
      ] });
      detail(url);
      return json({ postingUrl: 'https://jobs.sr/1', jobAd: { sections: { jobDescription: { text: '<p>Build things.</p>' }, qualifications: { text: '<p>C++</p>' } } } });
    });
    const r = await adapters.smartrecruiters('acme', {});
    expect(r.raw).toBe(2);
    expect(detail).toHaveBeenCalledTimes(1);
    expect(r.listings).toHaveLength(1);
    expect(r.listings[0]).toMatchObject({ identity: '1', url: 'https://jobs.sr/1', locations: ['Vancouver, BC, Canada'], text: 'Build things.\n\nC++' });
  }, 30_000);
});

describe('lead lists and aggregators', () => {
  it('github: keeps active entries and turns sponsorship tags into visa sentences', async () => {
    stub(() => json([
      { id: 'a', company_name: 'Acme', title: 'Firmware Intern', url: 'https://x/a', locations: ['Burnaby, BC'], active: true, is_visible: true, date_posted: 1_762_000_000, sponsorship: 'Does Not Offer Sponsorship', category: 'Hardware' },
      { id: 'b', company_name: 'Old Co', title: 'Intern', url: 'https://x/b', locations: [], active: false },
      { id: 'c', company_name: 'Hidden', title: 'Intern', url: 'https://x/c', locations: [], active: true, is_visible: false },
    ]));
    const r = await adapters.github('vanshb03/Summer2027-Internships', {});
    expect(r.raw).toBe(1);
    expect(r.listings[0]).toMatchObject({ company: 'Acme', locations: ['Burnaby, BC'], posted: new Date(1_762_000_000_000).toISOString() });
    expect(r.listings[0].text).toContain('unable to offer visa sponsorship');
    await expect(adapters.github('someone/else', {})).rejects.toBeInstanceOf(NotConfigured);
  }, 20_000);

  it('adzuna: needs keys, drops predicted salaries, and emits parseable pay', async () => {
    await expect(adapters.adzuna('all', {})).rejects.toBeInstanceOf(NotConfigured);
    process.env.ADZUNA_APP_ID = 'id'; process.env.ADZUNA_APP_KEY = 'key';
    stub(() => json({ results: [
      { id: 1, title: 'Embedded <b>Intern</b>', description: 'Firmware work', created: '2026-11-03T00:00:00Z', redirect_url: 'https://az/1', location: { display_name: 'Vancouver, BC' }, company: { display_name: 'Acme' }, salary_min: 60000, salary_max: 70000, salary_is_predicted: '0' },
      { id: 2, title: 'Robotics Intern', description: 'ROS', redirect_url: 'https://az/2', location: { display_name: 'Toronto' }, company: { display_name: 'Beta' }, salary_min: 50000, salary_is_predicted: '1' },
    ] }));
    const r = await adapters.adzuna('all', {});
    const acme = r.listings.find((l) => l.identity === '1')!;
    expect(acme).toMatchObject({ title: 'Embedded Intern', company: 'Acme' });
    expect(parsePay(acme.text, 'CAD', { CAD: 1 })[0]).toMatchObject({ currency: 'CAD', period: 'year', cadMonthMin: 5000 });
    expect(r.listings.find((l) => l.identity === '2')!.text).not.toMatch(/Salary/);
  }, 60_000);

  it('jooble: needs a key and posts the query', async () => {
    await expect(adapters.jooble('all', {})).rejects.toBeInstanceOf(NotConfigured);
    process.env.JOOBLE_API_KEY = 'k';
    const f = vi.fn(async () => json({ jobs: [{ id: 9, title: 'Co-op Engineer', location: 'Surrey, BC', snippet: 'Build', link: 'https://jb/9', company: 'Acme', salary: '$30 per hour' }] }));
    vi.stubGlobal('fetch', f);
    const r = await adapters.jooble('all', {});
    expect(r.listings[0]).toMatchObject({ company: 'Acme', locations: ['Surrey, BC'] });
    expect((f.mock.calls[0] as unknown as [string, RequestInit])[1].method).toBe('POST');
  }, 30_000);
});

describe('workday', () => {
  it('can be switched off', async () => {
    criteria.sources.workday.enabled = false;
    await expect(adapters.workday('nvidia', {})).rejects.toBeInstanceOf(NotConfigured);
  });
  it('searches only Canadian locations, then expands matching postings', async () => {
    criteria.sources.workday.enabled = true;
    const bodies: { appliedFacets: Record<string, string[]>; searchText: string; limit: number }[] = [];
    stub((url, init) => {
      if (init?.method !== 'POST') return json({ jobPostingInfo: { jobDescription: '<p>Design for test.</p>', location: 'Canada, Toronto', externalUrl: 'https://nv/job/JR1', jobReqId: 'JR1', timeType: 'Full time' } });
      const body = JSON.parse(String(init.body));
      bodies.push(body);
      if (body.limit === 1) return json({ total: 900, facets: [{ facetParameter: 'locationHierarchy1', values: [{ descriptor: 'Canada', id: 'CA1', count: 18 }, { descriptor: 'United States', id: 'US1' }] }] });
      return json({ total: 2, jobPostings: [{ title: 'DFT Intern - 2027', externalPath: '/job/CA-Toronto/DFT-Intern_JR1', locationsText: 'Canada, Toronto', postedOn: 'Posted 3 Days Ago' }, { title: 'Director, Tax', externalPath: '/job/x/Director_JR2', locationsText: 'Canada, Toronto' }] });
    });
    const r = await adapters.workday('nvidia', {});
    expect(bodies[1]).toMatchObject({ appliedFacets: { locationHierarchy1: ['CA1'] }, searchText: '' });
    expect(r.listings).toHaveLength(1);
    expect(r.listings[0]).toMatchObject({ identity: 'JR1', company: 'NVIDIA', url: 'https://nv/job/JR1', text: 'Design for test.' });
  }, 30_000);
  it('turns relative posting dates into dates, or null when unknown', () => {
    const now = Date.parse('2026-11-06T12:00:00Z');
    expect(workdayPosted('Posted 3 Days Ago', now)).toBe('2026-11-03T12:00:00.000Z');
    expect(workdayPosted('Posted Today', now)).toBe('2026-11-06T12:00:00.000Z');
    expect(workdayPosted('Posted 30+ Days Ago', now)).toBeNull();
    expect(workdayPosted(undefined, now)).toBeNull();
  });
});
