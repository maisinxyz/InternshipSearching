import type { EvalInput } from '../../src/lib/pipeline/evaluate.ts';

const NOW = Date.parse('2026-11-06T12:00:00Z');
export const ctx = { rates: { CAD: 1, USD: 1.4, EUR: 1.5 }, now: NOW };

const base = { employmentType: null, posted: '2026-11-01T00:00:00Z' };
const fw = 'You will write C firmware for STM32 microcontrollers, bring up boards, and debug SPI and I2C drivers on an RTOS.';

// The five acceptance cases from the spec.
export const surreyOnsite: EvalInput = { ...base, title: 'Embedded Firmware Engineer Intern', company: 'Northwind Devices', locations: ['Surrey, BC'], text: fw };
export const canadaRemote: EvalInput = { ...base, title: 'Software Engineer Intern', company: 'Contoso', locations: ['Remote - Canada'], text: 'Build backend services in Go and Python.' };
export const usRelocation: EvalInput = {
  ...base, title: 'Hardware Engineer Co-op', company: 'Fabrikam', locations: ['Austin, TX'],
  text: 'On-site in Austin. We offer relocation assistance and a housing stipend for co-op students.',
};
export const usLowPayNoSupport: EvalInput = {
  ...base, title: 'Software Engineer Intern', company: 'Initech', locations: ['Chicago, IL'],
  text: 'On-site in Chicago. Pay: $20 per hour. Work on internal dashboards.',
};
export const topTierOutOfArea: EvalInput = { ...base, title: 'Firmware Engineer Intern', company: 'Tenstorrent', locations: ['Santa Clara, CA'], text: fw };

// Edge cases.
export const remoteUsOnly: EvalInput = { ...base, title: 'Software Engineer Intern', company: 'Contoso', locations: ['Remote - US'], text: 'Python services.' };
export const tier2HighPay: EvalInput = { ...base, title: 'Software Engineer Intern', company: 'Airbnb', locations: ['San Francisco, CA'], text: 'Hourly rate $55 per hour. Backend in Java.' };
export const tier2LowPay: EvalInput = { ...base, title: 'Software Engineer Intern', company: 'Airbnb', locations: ['San Francisco, CA'], text: 'Hourly rate $22 per hour. Backend in Java.' };
export const seniorRole: EvalInput = { ...base, title: 'Senior Firmware Engineer', company: 'Northwind Devices', locations: ['Burnaby, BC'], text: fw };
export const nonTechnical: EvalInput = { ...base, title: 'Marketing Intern', company: 'Northwind Devices', locations: ['Burnaby, BC'], text: 'Social media.' };
export const newGradLocal: EvalInput = { ...base, title: 'New Grad Robotics Software Engineer', company: 'Northwind Devices', locations: ['Vancouver, BC'], text: 'Work on ROS motion planning in C++.' };
export const staleLocal: EvalInput = { ...base, posted: '2026-01-01T00:00:00Z', title: 'Software Intern', company: 'Contoso', locations: ['Vancouver, BC'], text: 'Python.' };
export const visaOnly: EvalInput = { ...base, title: 'Software Engineer Intern', company: 'Globex', locations: ['Boston, MA'], text: 'We offer visa sponsorship for international students.' };
export const noSponsor: EvalInput = { ...base, title: 'Software Engineer Intern', company: 'Globex', locations: ['Boston, MA'], text: 'We are unable to offer visa sponsorship. Pay $18 per hour.' };
export const remoteUnknown: EvalInput = { ...base, title: 'Software Engineer Intern', company: 'Contoso', locations: ['Remote'], text: 'Python services.' };
