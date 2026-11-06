# Sourcing

How postings reach the board, what was built, and what couldn't be done legitimately.

## How sites like Intern Insider likely source listings
Their internals aren't public, so this is inference from common practice: (1) employers' public ATS boards
(Greenhouse, Lever, Ashby, Workable, SmartRecruiters), (2) curated GitHub lists, (3) aggregator APIs, (4) direct
employer submissions and career-page monitoring. We implemented 1 to 3.

## Implemented
| Source | Method | Notes |
| --- | --- | --- |
| Greenhouse, Lever, Ashby, Workable, SmartRecruiters | Public JSON endpoints, one company per source (`config/companies.json`) | ETag-aware, rate-limited |
| GitHub lists (SimplifyJobs, vanshb03) | `listings.json` on the raw file host | Simplify repos declare no license: only company, title, location, date and link are used, for personal use. vanshb03 is MIT |
| Adzuna, Jooble | Official APIs | Skipped until `ADZUNA_APP_ID/KEY` or `JOOBLE_API_KEY` are set |
| Workday | Per-company JSON endpoints the career sites call | Gray area under their terms: off unless `criteria.sources.workday.enabled` |

## Not available
LinkedIn, Indeed and Glassdoor (no public job API; scraping breaks their terms, covered indirectly via Adzuna/Jooble),
iCIMS (no stable public feed), Handshake/MyExperience (login-gated; export manually, credentials are never stored).
`negarprh/Canadian-Tech-Internships-2027` has no structured listings file, so it isn't read.
