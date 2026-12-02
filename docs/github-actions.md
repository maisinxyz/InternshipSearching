# Free hosting on GitHub Actions

GitHub runs the job checker and sends your alerts on a schedule. It's free for public repositories, and nothing needs
to run on your laptop.

```
every 15 min ──► GitHub Actions ──► download encrypted database ──► check due sources ──► send ntfy / email alerts
                                    (release "db-snapshot")                                 │
                                                       ◄──────── upload encrypted database ◄┘
```

- **Workflow:** `.github/workflows/collect.yml`. It runs at :07, :22, :37 and :52 past each hour. Each source is only
  fetched when its own interval in `config/criteria.ts` is due, so employer boards are checked about every 30 min,
  Microsoft and Qualcomm every 2 h. GitHub can start scheduled runs 5–20 minutes late when it's busy.
- **Data:** the SQLite database is stored as a single file in the `db-snapshot` release, gzipped and encrypted with
  AES-256-GCM. The repository is public, so this matters: without `DB_KEY` the file is unreadable.
- **Alerts:** without a hosted website, alerts come from **`config/alerts.json`**. Each run syncs it into the database.
  Edit it on github.com, from your phone too (open the file → pencil icon → *Commit changes*); the next run uses it.
  Alerts you create on the local website also work once you `npm run db:push` (see below).

## Secrets (repo → Settings → Secrets and variables → Actions)

| Secret | Needed | Purpose |
| --- | --- | --- |
| `DB_KEY` | yes | Encrypts the database. Also in your `.env.local`. **Lose it and the stored data is gone** (the checker would need a fresh `db:push`) |
| `NTFY_TOPIC` | for push | Your private ntfy topic (`docs/notifications.md`) |
| `GEMINI_API_KEY` | optional | AI similarity scoring |
| `RESEND_API_KEY`, `ALERT_FROM_EMAIL`, `ALERT_TO_EMAIL` | optional | Email alerts |
| `NTFY_SERVER`, `NTFY_TOKEN`, `ADZUNA_*`, `JOOBLE_API_KEY`, `DISCORD_*` | optional | As in `.env.example` |

Set one from the terminal: `gh secret set NAME` (it prompts for the value).

## Day to day

| You want to… | Do this |
| --- | --- |
| Change what you're alerted about | Edit `config/alerts.json` on GitHub and commit |
| Run a check right now | Actions tab → *Check jobs and send alerts* → *Run workflow*, or `gh workflow run collect.yml` |
| See what a run did | Actions tab → the run → *Check sources and send alerts* step |
| Browse the board on your laptop | `npm run db:pull`, then `npm run build && npm start` (or `npm run dev`) |
| Push changes made locally (saved jobs, tracker, alerts made on the website) | `npm run db:push` |
| Pause everything | Actions tab → the workflow → ⋯ → *Disable workflow* |

**One copy wins.** `db:pull` replaces your local database; it backs up the old one first, to
`.data/intern-external-backup-<time>.sqlite`. `db:push` replaces the one GitHub uses. Anything GitHub found between your
pull and your push is lost from the database, though the alerts were already sent. Pull, make your changes, and push
soon after.

## Things to know

- **Failure emails.** GitHub emails you when a run fails, for example when ntfy is unreachable or a decrypt fails.
  One failing company doesn't fail the run; it shows on the Data sources page.
- **60-day pause.** GitHub pauses scheduled workflows in repos with no commits for 60 days. The workflow makes a tiny
  commit (`.github/keepalive`) every ~50 quiet days to prevent this. If it's ever paused anyway, re-enable it in the
  Actions tab.
- **Your laptop's worker.** Don't run `npm run worker` alongside GitHub Actions unless you `db:push` afterwards; the two
  would keep separate copies.
- **A website online** would need an always-on server. Fly.io is about $5/month (`docs/deployment.md`). Free options
  are VMs like Oracle Cloud's Always Free tier, which need your own account.
