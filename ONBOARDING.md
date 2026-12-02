# Getting started

This is your personal job tracker for internships, co-ops and new-grad roles. It checks employers' career sites on a
schedule, keeps the roles that fit you, and notifies you when new ones appear in Vancouver or remotely in Canada.

It's single-user. You sign in with one password (`APP_PASSWORD`), and everything you save stays in your own database.

---

## 1. Start it

```bash
npm install
npm run collect              # first check of every source (a few minutes)
npm run build && npm start   # the site, at http://127.0.0.1:3002
npm run worker               # keeps checking sources and sending alerts; leave it running
```

Settings go in `.env.local` (copy `.env.example`). Only `APP_PASSWORD` is required.

**Alerts run on GitHub, for free.** A scheduled GitHub Actions workflow checks the sources every 15 minutes and sends
your alerts, even with your laptop off (`docs/github-actions.md`). Your data is stored there encrypted. To browse the
board on your laptop:

```bash
npm run db:pull               # get the latest jobs from GitHub (your old local copy is backed up)
npm run build && npm start    # http://127.0.0.1:3002
npm run db:push               # only if you changed things locally (saved jobs, tracker, alerts) and want GitHub to have them
```

Don't run `npm run worker` at the same time as GitHub Actions; it would keep a separate copy.

---

## 2. Where the jobs come from

| Source | Examples | Checked every |
| --- | --- | --- |
| Employer career boards (Greenhouse, Lever, Ashby, Workable, SmartRecruiters) | Astera Labs, Dropbox, Stripe, Databricks, Hootsuite, Trulioo, Klue… (~90 companies) | 30 min |
| Workday career sites | NVIDIA, Intel, Marvell, Salesforce | 1 h |
| Amazon (incl. AWS) | amazon.jobs | 30 min |
| Google (incl. DeepMind, Waymo) | Google careers | 1 h |
| Microsoft, Qualcomm | their career sites | 2 h (they limit request rates) |
| Curated GitHub lists | SimplifyJobs, vanshb03 | 30 min |
| Optional: Adzuna, Jooble, your Discord channels | need keys, see `.env.example` | 5 min – 12 h |

The big-tech sites only pull roles in Canada, which includes "Canada, Remote".

**About "unannounced" jobs:** checking the career sites directly usually finds a posting hours to days before it shows up
on LinkedIn or the job boards. That's the head start you get. A role the company hasn't published can't be seen by anyone.

**Not covered:** Tesla, Apple and Meta block or hide their listings from automated tools. Sign up for their own job alerts.

The **Data sources** page (`/sources`) shows each source's status, when it was last checked, and any errors.

---

## 3. The website

| Page | What it's for |
| --- | --- |
| **Internships** (`/internships`) | The job board: search, filter, sort, save searches |
| Job page | Details, why it matched, Apply, Save, Track, Hide, Mark applied |
| **Saved Jobs** (`/saved`) | Jobs you bookmarked |
| **Job Tracker** (`/tracker`) | Kanban board of your applications by stage |
| **Alerts** (`/searches`) | Build alerts, see notification status, manage saved searches |
| Bell icon (top right) | Your latest alert matches |
| **Resume / Cover Builder** | AI-drafted documents (needs `ANTHROPIC_API_KEY`) |
| **My Contacts**, **Profile** | Recruiters you've met; your background for the builders |

### Reading the board

- **"Posted"** is the date the employer gives. **"Found"** is when this app first saw the job, used when the employer gives no date.
- Anything the posting doesn't state (term, pay, work mode) shows as **Not specified**. It's never guessed.
- Badges say why a job fits: **Local** (Metro Vancouver), **Remote** (open to Canada), **Relocation support**,
  **Visa sponsor**, or **Worth relocating** (a top company, or pay above your bar).
- **Refresh now** checks every source immediately instead of waiting for the schedule.

---

## 4. Choosing which jobs you see

There are two levels: quick filters on the website, and your permanent criteria in one config file.

### Quick: filters on the board

- **My Criteria / All roles:** *My Criteria* (the default) shows only jobs that pass your rules (section 4, below).
  *All roles* shows everything collected.
- **Filters:** Location, Posted, Major, Company, Term, Company Size, plus More (work mode, job type, paid only).
- **Criteria button:** narrow by why it matched (Local / Remote / Relocation / Visa), job type (internship / co-op / new
  grad), field (firmware, embedded, robotics, hardware, low-level, software…), company tier, minimum pay (CAD/month),
  and source.
- **Sort:** Best match (score) or Newest first.
- **Hide** a job to remove it from your board. Tick **Show jobs I hid** under the Criteria filters to see them again.

### Permanent: `config/criteria.ts`

This file decides what counts as a match. After editing it, run `npm run reevaluate` to re-score stored jobs (no
network needed). Restart the worker so it uses the new settings.

| Setting | What it controls |
| --- | --- |
| `roles.types` | Title words that mark an internship, co-op or new-grad role |
| `roles.technicalTitle` / `roles.excludeTitle` | What counts as technical; what's ruled out (senior, sales, recruiting…) |
| `location.home.places` | Your "local" cities (Vancouver, Burnaby, Richmond, Surrey…) |
| `location.remote` | How remote roles are judged open to Canada vs restricted to the US/UK/etc. |
| `pay.minCadPerMonth` | Your pay bar for "worth relocating" (default 6,500 CAD/month) |
| `scoring.keywords` | Skills that raise a job's score (firmware, RTOS, ROS, FPGA…) and their weights |
| `scoring.negativeKeywords` | Things that lower it ("5+ years", unpaid, commission) |
| `scoring.minScore` | Jobs below this are hidden from My Criteria |
| `scoring.idealRoles` | Plain-English descriptions of roles you want (used for AI similarity if `GEMINI_API_KEY` is set) |
| `schedule.perType` | How often each kind of source is checked |
| `alerts` | Digest hour, time zone, how many pushes before a summary, how old a match can be and still be sent |

**Companies:**
- **`config/companies.json`:** employer boards to check. Add `{ "type": "greenhouse", "board": "<slug>", "name": …, "domain": …, "industry": …, "size": … }`.
  The slug is in the company's job-board URL, e.g. `boards.greenhouse.io/asteralabs` → `asteralabs`.
- **`criteria.sources.workday.tenants`:** add a Workday company. Its `*.myworkdayjobs.com` careers URL gives you the host, tenant and site.
- **`config/top_companies.json`:** tier 1 and tier 2 companies. Tiers boost the score, and a tier 1 company always counts as "worth relocating".
- To turn a big-tech source off, set `enabled: false` under `criteria.sources.workday`, `eightfold`, `amazon` or `google`.

After adding companies, run `npm run collect`.

---

## 5. Notifications

### Alerts in `config/alerts.json` (the ones GitHub uses)

Because GitHub runs without a website, your alerts live in **`config/alerts.json`**. Edit it on github.com, which works
from your phone too (open the file → pencil → *Commit changes*). The next check, within 15 minutes, uses it:

```json
{
  "name": "Big tech hardware, Vancouver",
  "kinds": ["internship", "co-op", "new_grad"],
  "where": ["local", "remote"],
  "locations": [],
  "fields": ["firmware", "embedded", "hardware"],
  "companies": ["nvidia", "qualcomm", "intel", "astera-labs"],
  "keywords": ["FPGA", "RTOS"],
  "notify": "instant"
}
```

The values are the same as the Alerts page below. `where`: `local`, `remote`, `relocation`, `visa`. `locations`: country
or city names, or `Remote`. Companies are slugs: lowercase with dashes, as in the board's company URLs, e.g.
`astera-labs`. An empty list means "any". Mistakes are reported in the run's log. If the file isn't valid JSON, the previous
alerts stay in effect. Two alerts ship by default: Vancouver + remote student roles (instant), and big tech anywhere in Canada
(daily digest).

### How an alert works on the website

1. Open **Alerts** (`/searches`) → **New alert**.
2. Choose:
   - **Job types:** internship, co-op, new grad.
   - **Where:** Metro Vancouver, Remote (open to Canada), Elsewhere with relocation support. Untick all three for anywhere.
   - **Fields:** firmware, embedded, robotics, hardware… Leave all unticked for any technical role.
   - **Companies:** tick some, or click **Add big tech**. Leave all unticked for any company.
   - **Keywords:** comma-separated. A job matches if it contains **any** of them, as whole words ("ML" won't match "HTML").
   - **Notify me:** *Right away* (next check) or *Daily digest* (8 am Vancouver time).
3. **Create alert.**

You can also set filters on the board and click **Save Search**. That becomes an alert too.

Each saved alert shows how many open jobs match it today. Change its frequency or turn it off from the list.

### Where alerts arrive

| Channel | Setup |
| --- | --- |
| **Bell** in the app | Always on |
| **Phone and laptop push** (ntfy) | Set `NTFY_TOPIC` |
| **Email** (Resend) | Set `RESEND_API_KEY`, `ALERT_FROM_EMAIL`, `ALERT_TO_EMAIL` |

**Push setup (about 2 minutes):**
1. Make a topic name nobody could guess: `jobs-` followed by the output of `openssl rand -hex 10`.
   Anyone who knows the name can read your alerts.
2. Put `NTFY_TOPIC=<that name>` in `.env.local`, or run `fly secrets set NTFY_TOPIC=…` if deployed.
3. Phone: install the **ntfy** app, tap **+**, and enter the topic. Allow notifications.
4. Laptop: open `https://ntfy.sh/<topic>` in your browser and click **Subscribe**. You can also install it as an app.
5. On the Alerts page, click **Send test push**.
6. Optional: set `APP_URL` to your site's address to add an "Open in app" button to each push.

### What you get

- One notification per job: **"NVIDIA: Firmware Intern"**, the location, and which alert matched. Tap it to open the apply page.
- More than 5 new matches in one check (`criteria.alerts.maxPushesPerPass`) arrive as one summary instead.
- Each job notifies you **once**, even if several sources list it or several alerts match it.
- The first time a company's site is checked, its existing jobs are recorded without alerts, so a newly added company doesn't flood you.
- Matches more than 48 hours old are never pushed or emailed. That covers turning a channel on later. They still appear under the bell.

---

## 6. Everyday routine

1. Let the worker (or your Fly deployment) run.
2. When a push arrives, tap it and apply, then **Mark applied** or **Track** the job so it lands in the Job Tracker.
3. Glance at the board sorted by **Newest first** now and then for roles outside your alerts.
4. Getting too many alerts? Add fields, companies or keywords, or switch to a daily digest.
   Too few? Untick fields or companies, or try the board's **All roles** view.
5. Check **Data sources** occasionally. A red source means that company isn't being checked.

---

## 7. Troubleshooting

| Problem | Fix |
| --- | --- |
| No pushes | Check the latest run in the repo's **Actions** tab. Is the topic in the ntfy app exactly the `NTFY_TOPIC` secret? |
| The board on my laptop is out of date | `npm run db:pull` |
| No emails | All three email settings need to be set. Resend's test sender only delivers to your Resend account's own address |
| A company never shows jobs | Check its row on **Data sources**. It may simply have nothing in Canada right now |
| Microsoft/Qualcomm show an error | They rate-limit. The app retries with longer gaps automatically |
| Changed `criteria.ts` but nothing changed | Run `npm run reevaluate` and restart the worker |
| Commands are extremely slow | The repo is in iCloud-synced Desktop and files were offloaded. Move it to a folder like `~/Developer` |

More detail: `docs/notifications.md` (alerts), `docs/sourcing.md` (sources), `docs/deployment.md` (hosting),
`docs/discord.md` (Discord job channels).
