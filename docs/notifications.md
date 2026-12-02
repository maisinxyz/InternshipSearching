# Notifications

New jobs that match one of your alerts reach you three ways:

| Channel | Needs | Notes |
| --- | --- | --- |
| Bell in the app | nothing | Always on |
| Push to phone and laptop | `NTFY_TOPIC` | Through [ntfy](https://ntfy.sh): free, no account |
| Email | `RESEND_API_KEY`, `ALERT_FROM_EMAIL`, `ALERT_TO_EMAIL` | Through [Resend](https://resend.com) |

Create alerts on the **Alerts** page (`/searches`). For each one you choose job types (internship, co-op, new grad),
where (Metro Vancouver, remote roles open to Canada, elsewhere with relocation support), fields (firmware, embedded,
robotics...), companies (the **Add big tech** button ticks NVIDIA, Microsoft, Google, Amazon, Qualcomm, Intel, Astera
Labs and others), optional keywords, and **Right away** or a **Daily digest** at 8 am Vancouver time.

## Push to your phone and laptop (ntfy)

1. Pick a topic name that's hard to guess, for example `jobs-` plus 20 random characters
   (`openssl rand -hex 10`). ntfy.sh topics are public to anyone who knows the name, so don't use something like `my-jobs`.
2. Set it on the server: `NTFY_TOPIC=jobs-...` in `.env.local`, or `fly secrets set NTFY_TOPIC=jobs-...` on Fly.
3. Subscribe:
   - **Phone:** install ntfy ([iOS](https://apps.apple.com/app/ntfy/id1625396347), [Android](https://play.google.com/store/apps/details?id=io.heckel.ntfy)),
     tap **+**, enter the topic. On iOS, allow notifications when asked.
   - **Laptop:** open `https://ntfy.sh/<your-topic>` in Chrome, Edge or Firefox, click **Subscribe** and allow notifications.
     You can also install it as an app from the browser menu so it keeps working with the tab closed.
4. On the Alerts page, click **Send test push**.

Each job arrives as its own notification ("NVIDIA: Firmware Intern", location, which alert matched). Tapping it opens the
employer's apply page. If one check finds more than 5 new matches (`criteria.alerts.maxPushesPerPass`), you get a
single summary instead. Set `APP_URL` to add an **Open in app** button.

Self-hosting ntfy instead: set `NTFY_SERVER` to your server and, with access control on, `NTFY_TOKEN` to an access token.

## Email (Resend)

1. Create a Resend account and verify a sending domain (or use `onboarding@resend.dev` for testing; it can only send to
   your own Resend account address).
2. Set `RESEND_API_KEY`, `ALERT_FROM_EMAIL` (e.g. `Job alerts <alerts@yourdomain.com>`) and `ALERT_TO_EMAIL` (your inbox).

## When alerts fire

- Sources are re-checked on their own schedule (`criteria.schedule.perType`): employer boards and Amazon every 30 min,
  Workday sites (NVIDIA, Intel, Marvell, Salesforce) and Google hourly, Microsoft and Qualcomm every 2 h (they rate-limit).
- A job alerts once, the first time it's seen, if it matches an alert that existed then. It doesn't alert again when
  another source lists it too.
- The first time a source is checked, everything it lists is recorded without alerts (they're not new). This stops a
  flood when you add a company.
- Matches older than 48 hours are never pushed or emailed (`criteria.alerts.maxAgeHours`). That covers the case where a
  channel was off and you turn it on later. They still show under the bell.

## It must be running

Alerts only go out while something is checking. **GitHub Actions** (`docs/github-actions.md`) does it for free, every
15 minutes, with nothing running on your laptop. Alerts then come from `config/alerts.json`. Alternatives: `npm run worker`
on your laptop (only while it's awake), or Fly.io (`docs/deployment.md`, about $5/month, also hosts the website).
