// Push notifications through ntfy (https://ntfy.sh): free apps for iOS, Android and the desktop/web, no account needed.
// Configure with NTFY_TOPIC (a long random name only you know), optionally NTFY_SERVER (self-hosted) and NTFY_TOKEN.
// Runs under plain Node too (scripts/collect.ts), so: relative imports only.

export type PushConfig = { server: string; topic: string; token: string | null };
export type Push = { title: string; message: string; click?: string; tags?: string[]; priority?: 1 | 2 | 3 | 4 | 5; actions?: { label: string; url: string }[] };

export function pushConfig(env: Record<string, string | undefined> = process.env): PushConfig | null {
  const topic = env.NTFY_TOPIC?.trim();
  if (!topic) return null;
  return { server: (env.NTFY_SERVER?.trim() || 'https://ntfy.sh').replace(/\/+$/, ''), topic, token: env.NTFY_TOKEN?.trim() || null };
}

/** Where to subscribe: the topic URL (open it in a browser, or add the topic in the ntfy app). */
export const topicUrl = (cfg: PushConfig) => `${cfg.server}/${encodeURIComponent(cfg.topic)}`;

export async function sendPush(cfg: PushConfig, push: Push, fetchImpl: typeof fetch = fetch): Promise<void> {
  const res = await fetchImpl(cfg.server, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(cfg.token ? { authorization: `Bearer ${cfg.token}` } : {}) },
    body: JSON.stringify({
      topic: cfg.topic, title: push.title.slice(0, 250), message: push.message.slice(0, 3500), tags: push.tags, priority: push.priority,
      click: push.click, actions: push.actions?.slice(0, 3).map((a) => ({ action: 'view', label: a.label, url: a.url, clear: true })),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`ntfy answered HTTP ${res.status}${res.status === 403 || res.status === 401 ? ' (check NTFY_TOKEN / topic access)' : ''}`);
}
