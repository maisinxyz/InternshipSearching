# Deployment (Fly.io)

One always-on machine runs the site and the collector worker (`scripts/start.sh`). SQLite lives on a Fly volume at `/data`.
Cost is roughly $5–6/month (shared-cpu-1x, 1 GB RAM, 1 GB volume).

## First deploy
```bash
brew install flyctl
fly auth login
fly launch --no-deploy --copy-config --name <your-app-name>   # keeps fly.toml; pick a unique name
fly volumes create intern_data --region sea --size 1
fly secrets set APP_PASSWORD='<a long password>'
# optional: GEMINI_API_KEY ANTHROPIC_API_KEY RESEND_API_KEY ALERT_FROM_EMAIL APP_URL ADZUNA_APP_ID ADZUNA_APP_KEY
#           JOOBLE_API_KEY DISCORD_BOT_TOKEN DISCORD_CHANNEL_IDS
fly deploy
```
The site is at `https://<your-app-name>.fly.dev`. The first collector pass starts on boot and takes about a minute.

## Bring your local data (saved jobs, tracker, "Found" dates)
```bash
sqlite3 .data/intern-external.sqlite ".backup /tmp/ie.sqlite"   # consistent copy, WAL included
fly ssh sftp shell   # then: put /tmp/ie.sqlite /data/import.sqlite
fly apps restart <your-app-name>   # start.sh swaps import.sqlite in at boot
```

## Day to day
- Redeploy after changes: `fly deploy`. Logs (worker included): `fly logs`.
- Refresh intervals are in `config/criteria.ts` (`schedule.perType`): ATS boards 30 min, GitHub lists 30 min, Discord 5 min.
- Backups: `fly ssh sftp get /data/intern-external.sqlite`, or volume snapshots (`fly volumes snapshots list`).
