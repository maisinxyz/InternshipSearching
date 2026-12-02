// Boards to poll live in config/companies.json (probed 2026-11-06). Industry and size buckets are
// approximate and only power the Company / Company Size filters. Add a board there, then `npm run collect`.
// Big-tech career sites (Workday, Eightfold, Amazon, Google) are configured in config/criteria.ts → sources.
import companies from '../../config/companies.json' with { type: 'json' };
import { criteria } from '../../config/criteria.ts';

export type SourceType = 'greenhouse' | 'lever' | 'ashby' | 'workable' | 'smartrecruiters' | 'workday' | 'eightfold' | 'amazon' | 'google' | 'github' | 'adzuna' | 'jooble' | 'discord';
export type CompanySize = 'Startup (1–200)' | 'Mid-size (201–1,000)' | 'Large (1,001–10,000)' | 'Enterprise (10,000+)';
export const COMPANY_SIZES: CompanySize[] = ['Startup (1–200)', 'Mid-size (201–1,000)', 'Large (1,001–10,000)', 'Enterprise (10,000+)'];

export type SourceSeed = { type: SourceType; board: string; name: string; domain: string; industry: string; size: CompanySize };

export const SOURCE_SEEDS = companies as SourceSeed[];

/** One source per big-tech career site; each belongs to a real company row so the Company filters can see it. */
export const BIG_TECH_SEEDS: SourceSeed[] = [
  ...criteria.sources.workday.tenants.map((t) => ({ type: 'workday' as const, board: t.key, name: t.name, domain: t.domain, industry: t.industry, size: t.size as CompanySize })),
  ...criteria.sources.eightfold.tenants.map((t) => ({ type: 'eightfold' as const, board: t.key, name: t.name, domain: t.domain, industry: t.industry, size: t.size as CompanySize })),
  { type: 'amazon', board: 'all', name: 'Amazon', domain: 'amazon.com', industry: 'E-commerce & Cloud', size: 'Enterprise (10,000+)' },
  { type: 'google', board: 'all', name: 'Google', domain: 'google.com', industry: 'Internet', size: 'Enterprise (10,000+)' },
];
