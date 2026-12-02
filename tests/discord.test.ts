import { afterEach, describe, expect, it, vi } from 'vitest';
import { adapters, NotConfigured } from '../src/lib/sources/index.ts';
import { discordChannels, parseMessage, splitTitle } from '../src/lib/sources/discord.ts';

afterEach(() => { vi.unstubAllGlobals(); delete process.env.DISCORD_BOT_TOKEN; delete process.env.DISCORD_CHANNEL_IDS; });
const recent = new Date(Date.now() - 3_600_000).toISOString();

describe('discord parsing', () => {
  it('reads a bot embed with named fields and a link button', () => {
    const l = parseMessage({
      id: '111', timestamp: recent,
      embeds: [{ title: 'New posting', fields: [{ name: 'Company', value: '**Acme Robotics**' }, { name: 'Role', value: 'Firmware Intern' }, { name: 'Location', value: 'Burnaby, BC / Remote' }] }],
      components: [{ type: 1, components: [{ type: 2, label: 'Apply', url: 'https://jobs.acme.com/123' }] }],
    });
    expect(l).toMatchObject({ identity: '111', title: 'Firmware Intern', company: 'Acme Robotics', url: 'https://jobs.acme.com/123', locations: ['Burnaby, BC', 'Remote'] });
  });

  it('reads a plain-text post and ignores Discord links', () => {
    const l = parseMessage({ id: '222', timestamp: recent, content: '<@&123> **Software Engineering Intern at Globex**\nLocation: Vancouver, BC\nhttps://discord.com/channels/1/2 https://boards.greenhouse.io/globex/jobs/9.' });
    expect(l).toMatchObject({ title: 'Software Engineering Intern', company: 'Globex', url: 'https://boards.greenhouse.io/globex/jobs/9', locations: ['Vancouver, BC'] });
  });

  it('skips messages without an external link and leaves unknown companies unset', () => {
    expect(parseMessage({ id: '3', timestamp: recent, content: 'gm everyone' })).toBeNull();
    expect(parseMessage({ id: '4', timestamp: recent, content: 'Hardware Intern https://x.io/j' })?.company).toBeUndefined();
  });

  it('splits "Company | Role" either way round', () => {
    expect(splitTitle('Initech | Data Analyst Intern')).toEqual({ title: 'Data Analyst Intern', company: 'Initech' });
    expect(splitTitle('Co-op Developer — Hooli')).toEqual({ title: 'Co-op Developer', company: 'Hooli' });
  });

  it('accepts only numeric channel ids from env', () => {
    process.env.DISCORD_CHANNEL_IDS = '123456789012, nope ,987654321098';
    expect(discordChannels()).toEqual(['123456789012', '987654321098']);
  });
});

describe('discord adapter', () => {
  it('needs a bot token', async () => {
    await expect(adapters.discord('123456', {})).rejects.toBeInstanceOf(NotConfigured);
  });

  it('sends the bot token and stops at messages older than maxAgeDays', async () => {
    process.env.DISCORD_BOT_TOKEN = 'tkn';
    const fetchMock = vi.fn(async () => Response.json([
      { id: '9', timestamp: recent, content: 'Robotics Intern at Initech https://initech.com/jobs/1' },
      { id: '8', timestamp: '2020-01-01T00:00:00Z', content: 'Old Intern at X https://x.com/1' },
    ]));
    vi.stubGlobal('fetch', fetchMock);
    const r = await adapters.discord('123456', {});
    expect(r.listings.map((l) => l.identity)).toEqual(['9']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('/channels/123456/messages?limit=100');
    expect((init.headers as Record<string, string>).authorization).toBe('Bot tkn');
  }, 20_000);
});
