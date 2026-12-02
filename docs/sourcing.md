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
| Discord channels | Your own bot via the Discord REST API (`docs/discord.md`); follow other servers' job channels into yours | Skipped until `DISCORD_BOT_TOKEN` + `DISCORD_CHANNEL_IDS` are set. Self-botting with a user token breaks Discord's terms and isn't supported |
| Workday (NVIDIA, Intel, Marvell, Salesforce) | JSON the public career pages load, filtered to the site's Canadian locations | Hourly. Add tenants in `criteria.sources.workday.tenants` |
| Microsoft, Qualcomm (Eightfold) | `/api/pcsx/search` that their career pages load; Canada, student / early-career queries | Every 2 h with pauses: both rate-limit hard (HTTP 429) |
| Amazon (incl. AWS) | `amazon.jobs/en/search.json`, Canadian postings | Every 30 min |
| Google (incl. DeepMind, Waymo) | Job data embedded in the public results page, Canada, intern + early levels | Hourly. A page redesign makes the source fail loudly (shown on Data sources) instead of silently returning nothing |
| Astera Labs, Dropbox, AbCellera, Trulioo, Klue, Thinkific, Procurify, Visier | Greenhouse / Ashby boards in `config/companies.json` | Every 30 min |

## "Unannounced" roles
Polling career sites directly finds a posting as soon as the employer publishes it, usually hours to days before it
reaches LinkedIn, aggregators or the GitHub lists. That's the real head start. No public method sees roles a company
hasn't published, and this app doesn't try.

## Not available
Tesla (bot protection refuses automated requests), Apple (session-token API; its "Vancouver" is Vancouver, WA) and Meta
(private GraphQL) can't be read reliably. Use their own job-alert emails.

LinkedIn, Indeed and Glassdoor (no public job API; scraping breaks their terms, covered indirectly via Adzuna/Jooble),
iCIMS (no stable public feed), Handshake/MyExperience (login-gated; export manually, credentials are never stored).
`negarprh/Canadian-Tech-Internships-2027` has no structured listings file, so it isn't read.
