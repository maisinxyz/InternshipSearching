// Job posts in Discord channels, read by the owner's own bot (Discord REST API, bot token).
// The bot only sees servers it was invited to. To read another community's job feed (e.g. a job bot's announcement
// channel), "Follow" that channel into a server you own and list the destination channel here. Never use a user token.
import { criteria } from '../../../config/criteria.ts';
import { fetchJson } from '../http.ts';
import { NotConfigured, type Adapter, type Listing } from './types.ts';

type Field = { name?: string; value?: string };
type Embed = { title?: string; url?: string; description?: string; author?: { name?: string }; fields?: Field[]; timestamp?: string };
type Component = { type: number; url?: string; label?: string; components?: Component[] };
export type DiscordMessage = { id: string; content?: string; timestamp: string; embeds?: Embed[]; components?: Component[] };

const API = 'https://discord.com/api/v10';

/** Channel ids come from DISCORD_CHANNEL_IDS (comma-separated) so no ids live in the repo. */
export const discordChannels = (): string[] => (process.env.DISCORD_CHANNEL_IDS ?? '').split(',').map((s) => s.trim()).filter((s) => /^\d{5,}$/.test(s));

const URL_RE = /https?:\/\/[^\s<>()*`|]+[^\s<>()*`|.,;:!?'"\]]/g;
const isDiscordUrl = (u: string) => /^https?:\/\/([a-z0-9-]+\.)?(discord\.com|discord\.gg|discordapp\.com|discordapp\.net)\//i.test(u);
/** Drop markdown decoration and Discord mention/emoji syntax. */
const clean = (s: string) => s.replace(/<a?:\w+:\d+>|<[@#&!]+\d+>/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\|\|/g, '').replace(/[*_~`#>]+/g, '').replace(/^[\s\-–—•:]+|[\s\-–—•:]+$/g, '').replace(/\s+/g, ' ').trim();

function buttonUrls(components: Component[] = []): string[] {
  return components.flatMap((c) => [...(c.url ? [c.url] : []), ...buttonUrls(c.components)]);
}

const field = (fields: Field[], re: RegExp) => clean(fields.find((f) => f.name && re.test(f.name))?.value ?? '') || null;

/** "Software Intern at Acme", "Acme | Software Intern", "Acme — Software Intern" → { title, company }. Unknown company stays undefined. */
export function splitTitle(raw: string): { title: string; company?: string } {
  const s = clean(raw);
  const at = s.match(/^(.+?)\s+(?:at|@)\s+(.+)$/i);
  if (at) return { title: at[1], company: at[2] };
  const sep = s.match(/^(.+?)\s+[|–—-]\s+(.+)$/);
  if (sep) {
    // Whichever side reads like a role title is the title.
    const roleLike = (x: string) => /\b(intern|co-?op|engineer|developer|analyst|scientist|grad|student|researcher|technician|designer)\b/i.test(x);
    if (roleLike(sep[2]) && !roleLike(sep[1])) return { title: sep[2], company: sep[1] };
    if (roleLike(sep[1]) && !roleLike(sep[2])) return { title: sep[1], company: sep[2] };
  }
  return { title: s };
}

/** One job per message: the first external link is the application URL. Messages without one are skipped. */
export function parseMessage(m: DiscordMessage): Listing | null {
  const embed = m.embeds?.find((e) => e.title || e.description);
  const fields = embed?.fields ?? [];
  const text = [m.content, embed?.title, embed?.description, ...fields.map((f) => `${f.name}: ${f.value}`)].filter(Boolean).join('\n');
  const urls = [embed?.url, ...buttonUrls(m.components), ...(text.match(URL_RE) ?? [])].filter((u): u is string => Boolean(u) && !isDiscordUrl(u!));
  const url = urls[0];
  if (!url) return null;

  const firstLine = (s?: string) => (s ?? '').split('\n').map((l) => clean(l.replace(URL_RE, ''))).find((l) => l.length > 2) ?? '';
  const named = { title: field(fields, /^(role|position|title|job)\b/i), company: field(fields, /^(company|employer|organi[sz]ation)\b/i) };
  const guess = splitTitle(embed?.title ?? firstLine(m.content));
  const title = named.title ?? guess.title;
  if (!title) return null;
  const company = named.company ?? (embed?.author?.name ? clean(embed.author.name) : undefined) ?? guess.company;
  const location = field(fields, /^locations?\b/i) ?? (clean(text.match(/(?:^|\n)\W*locations?\W*[:\-]\s*([^\n]+)/i)?.[1] ?? '') || null);
  return {
    identity: m.id, title, company: company || undefined, url,
    locations: location ? location.split(/\s*[;/]\s*|\s+\|\s+/).filter(Boolean) : [],
    posted: embed?.timestamp ?? m.timestamp ?? null,
    text: clean(text.replace(URL_RE, '')).slice(0, 4000),
  };
}

/** Reads one channel's messages from the last `maxAgeDays` (newest first, paged by `before`). */
export const discord: Adapter = async (channelId) => {
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!token) throw new NotConfigured('Set DISCORD_BOT_TOKEN and DISCORD_CHANNEL_IDS (see docs/discord.md)');
  const { maxAgeDays, maxPages } = criteria.sources.discord;
  const cutoff = Date.now() - maxAgeDays * 86_400_000;
  const headers = { authorization: `Bot ${token}` };
  const listings: Listing[] = [];
  let before: string | null = null, raw = 0;
  for (let page = 0; page < maxPages; page++) {
    const res = await fetchJson(`${API}/channels/${channelId}/messages?limit=100${before ? `&before=${before}` : ''}`, {}, { headers });
    if (res.notModified) break;
    const batch = res.data as DiscordMessage[];
    if (!batch.length) break;
    let old = false;
    for (const m of batch) {
      if (Date.parse(m.timestamp) < cutoff) { old = true; break; }
      raw++;
      const l = parseMessage(m);
      if (l) listings.push(l);
    }
    if (old || batch.length < 100) break;
    before = batch[batch.length - 1].id;
  }
  return { listings, raw, etag: null, lastModified: null, notModified: false };
};
