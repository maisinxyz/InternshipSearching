import { describe, expect, it } from 'vitest';
import { locationFacts } from '../src/lib/facts/location.ts';
import { relocationSupport, visaSupport } from '../src/lib/facts/text.ts';
import { bestPay, parsePay } from '../src/lib/facts/pay.ts';

const loc = (locations: string[], text = '', title = 'Software Intern') => locationFacts({ locations, title, text });

describe('location', () => {
  it('matches Metro Vancouver places and aliases', () => {
    expect(loc(['Surrey, BC']).local).toBe('Surrey');
    expect(loc(['Burnaby']).local).toBe('Burnaby');
    expect(loc(['Vancouver']).local).toBe('Vancouver');
    expect(loc(['Greater Vancouver Area']).local).toBe('Greater Vancouver');
    expect(loc([], 'Location: Vancouver, BC or Toronto, ON (Hybrid)').local).toContain('Vancouver');
    expect(loc(['Somewhere'], '', 'Firmware Intern (North Vancouver)').local).toBe('North Vancouver');
  });
  it('does not confuse places with namesakes elsewhere', () => {
    expect(loc(['Surrey, UK']).local).toBeNull();
    expect(loc(['Richmond, VA']).local).toBeNull();
    expect(loc(['Richmond, BC']).local).toBe('Richmond');
    expect(loc(['Vancouver, WA']).local).toBeNull();
    expect(loc(['Langley, Virginia']).local).toBeNull();
    expect(loc(['Toronto, ON']).local).toBeNull();
  });
  it('classifies who a remote role is open to', () => {
    expect(loc(['Remote - Canada']).remote).toBe('open');
    expect(loc(['Remote (United States | Canada)']).remote).toBe('open');
    expect(loc(['Remote - US']).remote).toBe('restricted');
    expect(loc(['Remote - AZ']).remote).toBe('restricted');
    expect(loc(['Remote - Germany']).remote).toBe('restricted');
    expect(loc(['Remote']).remote).toBe('unknown');
    expect(loc(['Work from anywhere']).remote).toBe('open');
  });
  it('reads remote from the description only with strong phrases', () => {
    expect(loc(['Toronto'], 'This role is fully remote within Canada.').remote).toBe('open');
    expect(loc(['Seattle, WA'], 'You will build distributed systems.').remote).toBeNull();
    expect(loc(['Remote'], 'Candidates must be located in the United States.').remote).toBe('restricted');
    expect(loc(['New York, NY'], 'We support remote work and are remote-first in spirit. Anywhere in North America.').remote).toBeNull();
    expect(loc(['Flexible - Any Site'], 'This role is fully remote within Canada.').remote).toBe('open');
  });
});

describe('relocation and visa', () => {
  it('detects support, denial and unclear mentions', () => {
    expect(relocationSupport('We offer relocation assistance and a housing stipend.').value).toBe('yes');
    expect(relocationSupport('No relocation assistance is provided.').value).toBe('no');
    expect(relocationSupport('Relocation required for this position.').value).toBe('unclear');
    expect(relocationSupport('Great team.').value).toBe('none');
    expect(visaSupport('We offer visa sponsorship for international students.').value).toBe('yes');
    expect(visaSupport('We are unable to offer visa sponsorship.').value).toBe('no');
    expect(visaSupport('Open to TN visa holders.').value).toBe('yes');
    expect(visaSupport('Must be legally authorized to work in the US.').value).toBe('no');
    expect(visaSupport('Free snacks').value).toBe('none');
  });
  it('does not read denials or ordinary words as support', () => {
    expect(relocationSupport('This position does not offer housing or relocation assistance.').value).toBe('no');
    expect(relocationSupport('We cannot provide relocation support at this time.').value).toBe('no');
    expect(visaSupport('You can cancel any time. Opt-Out by replying STOP. Many opt-in events.').value).toBe('none');
    expect(visaSupport('Please note that visa sponsorship is not available for this role.').value).toBe('no');
    expect(visaSupport('We may not be able to employ candidates who have U.S. work authorization related to certain U.S. visa categories, or support future H-1B sponsorship.').value).toBe('no');
    expect(visaSupport('Students on CPT or STEM OPT are welcome to apply.').value).toBe('yes');
  });
  it('keeps the matched sentence for auditing', () => {
    expect(relocationSupport('Perks: relocation assistance up to $5,000.').excerpt).toContain('relocation assistance');
  });
});

describe('pay', () => {
  const rates = { CAD: 1, USD: 1.4, EUR: 1.5 };
  it('normalizes hourly, yearly and monthly pay to CAD per month', () => {
    const [h] = parsePay('Pay: $40 - $55 per hour', 'USD', rates);
    expect(h).toMatchObject({ currency: 'USD', period: 'hour', min: 40, max: 55 });
    expect(h.cadMonthMin).toBe(Math.round((40 * 40 * 52) / 12 * 1.4)); // 9707
    const [y] = parsePay('$53,800—$64,600 CAD', 'USD', rates);
    expect(y).toMatchObject({ currency: 'CAD', period: 'year', periodAssumed: true, cadMonthMin: 4483, cadMonthMax: 5383, cadMonth: 4933 });
    const [m] = parsePay('Salary: €4,000 per month', 'CAD', rates);
    expect(m).toMatchObject({ currency: 'EUR', period: 'month', cadMonth: 6000 });
    expect(parsePay('$80k - $100k a year', 'CAD', rates)[0].cadMonth).toBe(7500);
  });
  it('uses the default currency for a bare $ and ignores non-pay amounts', () => {
    expect(parsePay('$30 an hour', 'CAD', rates)[0].currency).toBe('CAD');
    expect(parsePay('A $5,000 relocation stipend and a $50,000 signing bonus', 'CAD', rates)).toEqual([]);
    expect(parsePay('Raised $200 million in funding, 5000 employees', 'CAD', rates)).toEqual([]);
    expect(parsePay('$9,000', 'CAD', rates)).toEqual([]); // period too ambiguous to guess
    expect(parsePay('$45 - $60', 'CAD', rates)).toEqual([]); // hourly pay must say so
  });
  it('picks the range in the job currency when several are listed', () => {
    const all = parsePay('US: $50 per hour. Canada: $40 per hour CAD.', 'USD', rates);
    expect(bestPay(all, 'CAD')?.currency).toBe('CAD');
    expect(bestPay([], 'CAD')).toBeNull();
  });
});
