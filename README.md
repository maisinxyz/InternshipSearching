# Intern External

An internship board modeled on Intern Insider's features and layout, with its own name, wordmark,
copy and data. Listings come straight from employers' career sites: public Greenhouse, Lever and Ashby boards, plus
NVIDIA, Intel, Marvell and Salesforce (Workday), Microsoft and Qualcomm, Amazon and Google, all limited to Canada.
Alerts for the job types, places and companies you pick reach your phone and laptop by push (ntfy) and by email.

## Run it

```bash
npm install
npm run collect        # first pass over every employer board → .data/intern-external.sqlite
npm run build && npm start   # http://127.0.0.1:3002
npm run worker         # keep running: re-checks due boards every minute (30-min cycle per board)
```

Free, no server: GitHub Actions checks sources and sends alerts every 15 min (`docs/github-actions.md`; `npm run db:pull` to
browse locally). Paid always-on site + worker on Fly.io: `docs/deployment.md`. Phone/laptop/email alerts: `docs/notifications.md`.
Discord job feeds: `docs/discord.md`.

`.env.local` (see `.env.example`); `APP_PASSWORD` is required:

| Variable | Enables |
| --- | --- |
| `APP_PASSWORD` | The password that unlocks the app |
| `ANTHROPIC_API_KEY` (`ANTHROPIC_MODEL`, default `claude-opus-5-5`) | AI Resume / Cover builders |
| `NTFY_TOPIC` (+ `NTFY_SERVER`, `NTFY_TOKEN`) | Push alerts to phone and laptop through ntfy |
| `RESEND_API_KEY` + `ALERT_FROM_EMAIL` + `ALERT_TO_EMAIL` | Alert emails |
| `APP_URL` | "Open in app" links in alerts |
| `DATABASE_PATH` | SQLite location |

## What's here

| Area | Route |
| --- | --- |
| Landing (live stats, city counts, tools, FAQ) | `/` |
| Board: search + Location / Posted / Major / Company / Term / Company Size / More, Save Search, Clear Filters | `/internships` |
| Job detail with attributes, Apply, Save, Track, "Improve your chances" | `/internships/[id]` |
| SEO landing pages | `/internships/{location,role,company,term}/[slug]` |
| Saved Jobs · Job Tracker (kanban) | `/saved` `/tracker` |
| Alerts: build by job type, place, field, company and keyword; push / email / bell; saved searches | `/searches` |
| AI Resume Builder · Cover Builder (edit + print to PDF) | `/resume-builder` `/cover-builder` |
| My Contacts · Profile | `/contacts` `/profile` |
| Features, Blog, Resources, FAQ, For Higher Ed, About, Companies, Data sources, Privacy, Terms | |

Code layout: `src/lib` (db, collectors, taxonomy, search, auth, actions, ai), `src/components`, `src/app`.
Add employers in `src/lib/sources.ts`, then `node --experimental-strip-types scripts/logos.ts` and `npm run collect`.

## My Criteria
`config/criteria.ts` is the one place to tune locations (Metro Vancouver), keywords, the "worth relocating" pay bar, refresh
intervals and the AI budget; `config/companies.json` lists boards and `config/top_companies.json` the tiers. After editing,
run `npm run reevaluate` (no network). Other commands: `npm run enrich` (Gemini similarity and borderline review; needs
`GEMINI_API_KEY`, optional), `npm run calibrate`, `npm run worker`. Sourcing details: `docs/sourcing.md`.

## Checks

`npm run typecheck`, `npm test` (taxonomy, collector normalization, filters), `npm run build`.

## Deliberate limits

- Single-owner mode: no accounts, one password set in `.env.local` as `APP_PASSWORD` (5 wrong tries lock sign-in for a minute). Add real accounts before sharing this publicly.
- Single-file SQLite: hosted on one Fly.io machine with a volume (`fly.toml`); move to Postgres before serverless hosting.
- No recruiter email finder: there's no licensed data source, so contacts are entered by hand.
- Coverage is the employer list in `config/companies.json` (about 90 boards) plus the big-tech sites in `config/criteria.ts`.
  Tesla, Apple and Meta can't be read reliably (`docs/sourcing.md`); use their own job alerts.
- Big-tech sites are read through the JSON their public career pages load. If one changes, that source shows an error
  on the Data sources page until its adapter is updated.
- Legal pages are plain-language placeholders and need review before a public launch.

The previous Co-op Desk app is preserved at git tag `coop-desk-archive`.
