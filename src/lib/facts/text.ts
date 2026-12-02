// Relocation and visa support, read from the posting text with regexes (never sent to an LLM).
import { criteria } from '../../../config/criteria.ts';

export type Support = { value: 'yes' | 'no' | 'unclear' | 'none'; excerpt: string | null };
type Rules = { patterns: string[]; weak: string[]; negative: string[] };

const build = (r: Rules) => ({
  strong: new RegExp(r.patterns.join('|'), 'ig'),
  weak: new RegExp(r.weak.join('|'), 'i'),
  negative: new RegExp(r.negative.join('|'), 'i'),
});
const relocation = build(criteria.location.relocation);
const visa = build(criteria.location.visa);

function detect(text: string, rules: ReturnType<typeof build>): Support {
  rules.strong.lastIndex = 0;
  let negated: string | null = null;
  for (const m of text.matchAll(rules.strong)) {
    const at = m.index ?? 0;
    const window = text.slice(Math.max(0, at - 200), at + m[0].length + 200);
    if (rules.negative.test(window)) { negated ??= window; continue; }
    return { value: 'yes', excerpt: window.replace(/\s+/g, ' ').trim() };
  }
  if (negated) return { value: 'no', excerpt: negated.replace(/\s+/g, ' ').trim() };
  const neg = text.match(rules.negative);
  if (neg) return { value: 'no', excerpt: text.slice(Math.max(0, (neg.index ?? 0) - 60), (neg.index ?? 0) + 100).replace(/\s+/g, ' ').trim() };
  const weak = text.match(rules.weak);
  if (weak) return { value: 'unclear', excerpt: text.slice(Math.max(0, (weak.index ?? 0) - 60), (weak.index ?? 0) + 100).replace(/\s+/g, ' ').trim() };
  return { value: 'none', excerpt: null };
}

export const relocationSupport = (text: string): Support => detect(text, relocation);
export const visaSupport = (text: string): Support => detect(text, visa);
