// Where a job is: local (Metro Vancouver), remote (and for whom), or neither.
import { criteria } from '../../../config/criteria.ts';
import { parsePlace } from '../taxonomy.ts';

const { home, remote } = criteria.location;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const alt = (list: string[]) => list.map(esc).join('|');
const aliasRe = new RegExp(`\\b(${alt(home.aliases)})\\b`, 'i');
const placeRe = new RegExp(`\\b(${alt(home.places)})\\b`, 'i');
const ambiguous = new Set(home.ambiguousPlaces.map((p) => p.toLowerCase()));
const bcRe = /\b(BC|B\.C\.)\b|british columbia|canada/i;
const markerRe = new RegExp(remote.markers.join('|'), 'i');
const textRemoteRe = new RegExp(remote.textPatterns.join('|'), 'i');
const strictRemoteRe = new RegExp(remote.strictTextPatterns.join('|'), 'i');
const openRe = new RegExp(remote.openMarkers.join('|'), 'i');
const restrictedRe = new RegExp(remote.restrictedMarkers.join('|'), 'i');
const US_STATES = 'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(' ');
const usStateRemoteRe = new RegExp(`[Rr]emote\\s*[-,(:/]\\s*(${US_STATES.join('|')})\\b`);

export type RemoteScope = 'open' | 'restricted' | 'unknown';
export type LocationFacts = {
  local: string | null; // the matched Metro Vancouver place or alias
  remote: RemoteScope | null; // null = not a remote role
  remoteNote: string | null; // the text the remote call was based on
};

/** Location fields, the title, and any "Location: ..." lines near the top of the description. */
export function locationUnits(locations: string[], title: string, text: string): string[] {
  const lines = text.split('\n').slice(0, 25).filter((l) => /^\s*(job )?(location|office|work location)s?\s*[:\-–]/i.test(l)).map((l) => l.slice(0, 200));
  return [...locations, title, ...lines];
}

function localPlace(unit: string): string | null {
  const cleaned = unit.replace(/Vancouver\W+(WA|Washington)\b/gi, ' ');
  const alias = cleaned.match(aliasRe);
  if (alias) return alias[0];
  const m = cleaned.match(placeRe);
  if (!m) return null;
  return ambiguous.has(m[1].toLowerCase()) && !bcRe.test(cleaned) ? null : m[1];
}

function classifyRemote(unit: string): RemoteScope {
  if (openRe.test(unit)) return 'open';
  if (restrictedRe.test(unit) || usStateRemoteRe.test(unit)) return 'restricted';
  const country = parsePlace(unit).country;
  return country && country !== 'Canada' ? 'restricted' : 'unknown';
}

const RANK: Record<RemoteScope, number> = { open: 2, unknown: 1, restricted: 0 };

export function locationFacts(input: { locations: string[]; title: string; text: string }): LocationFacts {
  const units = locationUnits(input.locations, input.title, input.text);
  const local = units.map(localPlace).find(Boolean) ?? null;

  let best: { scope: RemoteScope; note: string } | null = null;
  const consider = (scope: RemoteScope, note: string) => { if (!best || RANK[scope] > RANK[best.scope]) best = { scope, note }; };
  for (const unit of units) if (markerRe.test(unit)) consider(classifyRemote(unit), unit.trim());
  // The description only decides when the location fields name no real place ("Flexible", "Anywhere"); company boilerplate about
  // remote work must not override a concrete city.
  const concrete = input.locations.some((l) => { const p = parsePlace(l); return Boolean(p.city || p.country); });
  if (!best) {
    const head = input.text.slice(0, 4000);
    const m = head.match(concrete ? strictRemoteRe : textRemoteRe);
    if (m) {
      const window = head.slice(Math.max(0, (m.index ?? 0) - 120), (m.index ?? 0) + 160);
      consider(classifyRemote(window), window.replace(/\s+/g, ' ').trim());
    }
  }
  // Bare "Remote" with a "must be located in the US" sentence in the description is restricted.
  if (best && (best as { scope: RemoteScope }).scope === 'unknown') {
    const r = input.text.match(restrictedRe);
    if (r && !/\bcanada\b/i.test(input.text.slice(Math.max(0, (r.index ?? 0) - 200), (r.index ?? 0) + 200))) {
      best = { scope: 'restricted', note: r[0] };
    }
  }
  const found = best as { scope: RemoteScope; note: string } | null;
  return { local, remote: found?.scope ?? null, remoteNote: found?.note ?? null };
}
