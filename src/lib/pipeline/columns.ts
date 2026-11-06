import type { Evaluation } from './evaluate.ts';

/** Evaluation -> the job columns it is stored in. */
export function evalColumns(ev: Evaluation) {
  return {
    role_kind: ev.roleKind,
    category: ev.category,
    passes: ev.passes ? 1 : 0,
    score: ev.score,
    badges: JSON.stringify(ev.badges),
    reasons: JSON.stringify({ ...ev.reasons, excluded: ev.excluded, ambiguity: ev.ambiguity, payAmbiguous: ev.payAmbiguous }),
    pay_cad_month: ev.pay?.cadMonth ?? null,
    pay_parse: ev.pay ? JSON.stringify(ev.pay) : null,
    remote_scope: ev.remote,
    tier: ev.reasons.tier,
  };
}
