import tiers from '../../../config/top_companies.json' with { type: 'json' };

const byName = new Map<string, 1 | 2>([...tiers.tier2.map((n): [string, 2] => [n.toLowerCase(), 2]), ...tiers.tier1.map((n): [string, 1] => [n.toLowerCase(), 1])]);

/** Company tier from top_companies.json; null when the company isn't listed. */
export const tierOf = (company: string): 1 | 2 | null => byName.get(company.trim().toLowerCase()) ?? null;
