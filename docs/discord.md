# Discord job feeds

The collector can read job posts from Discord channels with **your own bot**. A bot only sees servers it has been
invited to, and reading Discord with a personal account token ("self-botting") breaks Discord's terms, so it isn't supported.

## Reading another community's job bot
If the job bot posts in an **announcement channel**, click **Follow** on that channel and choose a channel in a server you
own. Discord mirrors each new post there, and your bot reads it. If the channel can't be followed, ask that server's admins
to invite your bot, or skip it. Many job bots repost the GitHub lists this app already reads.

## Setup (about 5 minutes)
1. Create a server you own (or use one), and a channel such as `#job-feed`. Follow the job channel(s) into it.
2. discord.com/developers/applications → **New Application** → **Bot**: click **Reset Token** and copy the token.
   On the same page turn on **Message Content Intent** (it's required to read embeds and text).
3. **OAuth2 → URL Generator**: scope `bot`, permissions **View Channels** and **Read Message History**. Open the URL and
   add the bot to your server.
4. Turn on Developer Mode (User Settings → Advanced), right-click the channel → **Copy Channel ID**.
5. Set `DISCORD_BOT_TOKEN` and `DISCORD_CHANNEL_IDS` (comma-separated) in `.env.local`, or on Fly:
   `fly secrets set DISCORD_BOT_TOKEN=... DISCORD_CHANNEL_IDS=123,456`.

Each channel is checked every 5 minutes (`criteria.schedule.perType.discord`). Messages from the last 30 days are read
(`criteria.sources.discord.maxAgeDays`). Each message with an external link becomes one posting. The title, company and
location are read from embed fields (Role / Company / Location), from "Role at Company" or "Company | Role" text, or else
left unknown. Posts appear on the board under "Curated lists" and on `/sources` as `discord:<channel id>`.
