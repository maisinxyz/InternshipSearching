import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { criteria } from '../config/criteria.ts';
import { adapters } from '../src/lib/sources/index.ts';
import { canadaFacet } from '../src/lib/sources/workday.ts';
import { amazonPosted, googleListing, parseGoogleResults } from '../src/lib/sources/bigtech.ts';

const json = (data: unknown) => Response.json(data);
const stub = (routes: (url: string, init?: RequestInit) => Response) => vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => routes(String(url), init)));
beforeAll(() => { criteria.sources.eightfold.requestGapMs = 0; });
afterEach(() => vi.unstubAllGlobals());

describe('workday location filter', () => {
  it('prefers a country-level "Canada" value', () => {
    expect(canadaFacet([
      { facetParameter: 'locationMainGroup', values: [{ facetParameter: 'locations', values: [{ descriptor: 'Canada, Toronto', id: 't' }, { descriptor: 'Canada, Remote', id: 'r' }] }] },
      { facetParameter: 'Country', values: [{ descriptor: 'Canada', id: 'ca' }, { descriptor: 'India', id: 'in' }] },
    ])).toEqual({ param: 'Country', ids: ['ca'] });
  });
  it('otherwise uses every Canadian city value under one facet', () => {
    expect(canadaFacet([{ facetParameter: 'locationMainGroup', values: [{ facetParameter: 'locations', values: [
      { descriptor: 'Canada - Vancouver', id: 'v' }, { descriptor: 'British Columbia - Remote', id: 'bc' }, { descriptor: 'USA - Seattle', id: 's' },
    ] }] }])).toEqual({ param: 'locations', ids: ['v', 'bc'] });
  });
  it('returns null when the site has no Canadian locations', () => {
    expect(canadaFacet([{ facetParameter: 'locations', values: [{ descriptor: 'USA - Austin', id: 'a' }] }])).toBeNull();
  });
});

describe('amazon', () => {
  it('keeps student / early-career roles in Canada with readable locations', async () => {
    const urls: string[] = [];
    stub((url) => {
      urls.push(url);
      return json({ hits: 2, jobs: [
        { id_icims: '3100001', title: 'Software Development Engineer Intern - Summer 2027 (CAN)', job_path: '/en/jobs/3100001/sde-intern', posted_date: 'September 18, 2026',
          description: 'Build services.<br/>Ship code.', basic_qualifications: '- Enrolled in CS', locations: ['{"normalizedCityName":"Vancouver","normalizedStateName":"British Columbia","normalizedCountryCode":"CAN"}'], job_schedule_type: 'full-time' },
        { id_icims: '3100002', title: 'Area Manager', job_path: '/en/jobs/3100002/am', posted_date: 'October  1, 2026', city: 'Delta', state: 'BC', country_code: 'CAN' },
      ] });
    });
    const r = await adapters.amazon('all', {});
    expect(urls[0]).toContain('normalized_country_code%5B%5D=CAN');
    expect(r.raw).toBeGreaterThanOrEqual(2);
    expect(r.listings).toHaveLength(1);
    expect(r.listings[0]).toMatchObject({ identity: '3100001', company: 'Amazon', url: 'https://www.amazon.jobs/en/jobs/3100001/sde-intern', locations: ['Vancouver, British Columbia, Canada'], posted: '2026-09-18T00:00:00.000Z' });
    expect(r.listings[0].text).toContain('Basic qualifications');
  }, 60_000);
  it('reads dates without guessing', () => {
    expect(amazonPosted('October  9, 2026')).toBe('2026-10-09T00:00:00.000Z');
    expect(amazonPosted('soon')).toBeNull();
    expect(amazonPosted(undefined)).toBeNull();
  });
});

describe('eightfold (Microsoft, Qualcomm)', () => {
  it('searches Canada, expands matching titles, and survives a failed detail request', async () => {
    const urls: string[] = [];
    stub((url) => {
      urls.push(url);
      if (url.includes('/position_details')) {
        return url.includes('position_id=2') ? new Response('nope', { status: 404 }) : json({ data: { jobDescription: '<p>Work on <b>Azure</b> networking.</p>' } });
      }
      return json({ status: 200, data: { positions: [
        { id: 1, displayJobId: '200068205', name: 'Software Engineer Intern', standardizedLocations: ['Vancouver, BC, CA'], postedTs: 1795131908, workLocationOption: 'onsite' },
        { id: 2, displayJobId: '200068206', name: 'Hardware Engineering Co-op', standardizedLocations: ['Burnaby, BC, CA'], postedTs: 1795131908, workLocationOption: 'remote' },
        { id: 3, displayJobId: '200068207', name: 'Principal Software Engineer', standardizedLocations: ['Vancouver, BC, CA'] },
      ] } });
    });
    criteria.sources.eightfold.queries = ['intern'];
    const r = await adapters.eightfold('microsoft', {});
    expect(urls[0]).toMatch(/^https:\/\/apply\.careers\.microsoft\.com\/api\/pcsx\/search\?domain=microsoft\.com&query=intern&location=Canada/);
    expect(r.listings.map((l) => l.identity)).toEqual(['200068205', '200068206']);
    expect(r.listings[0]).toMatchObject({ company: 'Microsoft', url: 'https://apply.careers.microsoft.com/careers/job/1', locations: ['Vancouver, BC, Canada'], text: 'Work on Azure networking.' });
    expect(r.listings[1]).toMatchObject({ locations: ['Burnaby, BC, Canada', 'Remote (Canada)'], workplace: 'remote', text: '' });
  }, 60_000);
});

describe('google careers', () => {
  const job = ['111', 'Software Engineering Intern, BS, Summer 2027', 'https://signin', [null, '<ul><li>Write code.</li></ul>'], [null, '<p>Pursuing a BS.</p>'], 'projects/x', null, 'Google', 'en-US',
    [['Vancouver, BC, Canada', ['Vancouver, BC, Canada'], 'Vancouver', null, 'BC', 'CA']], [null, '<p>About the job.</p>'], [4], [1789391903, 0]];
  const page = (jobs: unknown[], total: number) => `<html><script>AF_initDataCallback({key: 'ds:0', hash: '1', data:[[]], sideChannel: {}});</script>`
    + `<script>AF_initDataCallback({key: 'ds:1', hash: '2', data:${JSON.stringify([jobs, null, total, 20])}, sideChannel: {}});</script></html>`;

  it('parses the embedded job list', () => {
    expect(parseGoogleResults(page([job], 1))).toEqual({ jobs: [job], total: 1 });
    expect(parseGoogleResults('<html>redesigned</html>')).toBeNull();
    expect(googleListing(job)).toMatchObject({
      identity: '111', company: 'Google', locations: ['Vancouver, BC, Canada'], posted: new Date(1789391903000).toISOString(),
      url: 'https://www.google.com/about/careers/applications/jobs/results/111-software-engineering-intern-bs-summer-2027',
    });
    expect(googleListing(job)!.text).toContain('Write code.');
  });
  it('fails loudly when the page changes shape, instead of reporting an empty board', async () => {
    stub(() => new Response('<html>new design</html>'));
    await expect(adapters.google('all', {})).rejects.toThrow(/changed shape/);
    stub(() => new Response(page([job], 1)));
    expect((await adapters.google('all', {})).listings).toHaveLength(1);
  }, 30_000);
});
