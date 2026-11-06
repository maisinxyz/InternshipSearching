// Boards to poll live in config/companies.json (probed 2026-11-06). Industry and size buckets are
// approximate and only power the Company / Company Size filters. Add a board there, then `npm run collect`.
import companies from '../../config/companies.json' with { type: 'json' };


export type SourceType = 'greenhouse' | 'lever' | 'ashby' | 'workable' | 'smartrecruiters' | 'workday' | 'github' | 'adzuna' | 'jooble';
export type CompanySize = 'Startup (1–200)' | 'Mid-size (201–1,000)' | 'Large (1,001–10,000)' | 'Enterprise (10,000+)';
export const COMPANY_SIZES: CompanySize[] = ['Startup (1–200)', 'Mid-size (201–1,000)', 'Large (1,001–10,000)', 'Enterprise (10,000+)'];

export type SourceSeed = { type: SourceType; board: string; name: string; domain: string; industry: string; size: CompanySize };

export const SOURCE_SEEDS = companies as SourceSeed[];
