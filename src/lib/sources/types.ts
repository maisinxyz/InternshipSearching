import type { Conditional } from '../http.ts';

/** One posting as an adapter reports it, before evaluation. */
export type Listing = {
  identity: string; title: string; url: string; text: string; locations: string[]; posted: string | null;
  employmentType?: string | null; workplace?: string | null; compensation?: string | null;
  company?: string; // set by sources that list many companies (lead lists, aggregators)
};

export type AdapterResult = { listings: Listing[]; raw: number; etag: string | null; lastModified: string | null; notModified: boolean };
/** `board` is the source's identifier (ATS slug, "owner/repo", config key). Adapters return every posting; filtering happens later. */
export type Adapter = (board: string, cond: Conditional) => Promise<AdapterResult>;

/** Thrown when a source needs a key or opt-in that isn't set: skipped quietly, not counted as a failure. */
export class NotConfigured extends Error {}

export const fresh = (listings: Listing[]): AdapterResult => ({ listings, raw: listings.length, etag: null, lastModified: null, notModified: false });
