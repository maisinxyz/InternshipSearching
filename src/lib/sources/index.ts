import type { SourceType } from '../sources.ts';
import { adzuna, jooble } from './aggregators.ts';
import { ashby, greenhouse, lever, smartrecruiters, workable } from './ats.ts';
import { amazon, eightfold, google } from './bigtech.ts';
import { discord } from './discord.ts';
import { github } from './lists.ts';
import type { Adapter } from './types.ts';
import { workday } from './workday.ts';

export const adapters: Record<SourceType, Adapter> = { greenhouse, lever, ashby, workable, smartrecruiters, workday, eightfold, amazon, google, github, adzuna, jooble, discord };

/** Sources that list many companies: only postings that pass My Criteria are stored, to keep noise out of the database. */
export const LEAD_SOURCES = new Set<SourceType>(['github', 'adzuna', 'jooble', 'discord']);

export * from './types.ts';
