// Only the original 33 receipts are part of the fixed starting point.
// Rebuild later consumption from the durable ledger, never browser counters.
import {
  trialUsageNanoUsd,
  TRIAL_CAP_MICROS
} from '../api/_lib/ai/prepublish-trial.js';
import {
  LOCAL_DRAFT,
  TEXT_BATCH_BUDGET,
  TEXT_CARRIED_RESERVATION,
  operationHash
} from '../api/_lib/ai/prepublish-trial-provider.js';
import { catalog, budget, fixtureRole } from './owner-trial-hub.mjs';

import { ANALYTICS_PROJECT } from '../api/_lib/ai/isolated-text-delegation.js';

const valid = new Set(catalog().map((r) => r.key));
const art = 'art-generation';
const requireSafe = (ok) => {
  if (!ok) throw Error('OWNER_LEDGER_STOP');
};
const hash = /^[a-f0-9]{64}$/;
export function checkCapacity(state, key) {
  return (
    valid.has(key) &&
    Number.isSafeInteger(state.remaining) &&
    state.remaining >= (key === art ? 163840000 : budget.hold) &&
    state.remaining <= 824468322 &&
    Number.isSafeInteger(state.prior) &&
    state.prior + state.remaining === 1495982900 &&
    Number.isSafeInteger(state.totalMicros) &&
    state.totalMicros >= 301646573 &&
    state.totalMicros + TRIAL_CAP_MICROS <=
      TEXT_CARRIED_RESERVATION.runtimeCapMicros
  );
}
export function continueBalance(base, actor, previous, additional) {
  requireSafe(
    base.remaining === 824468322 &&
      base.prior === 671514578 &&
      base.totalMicros === 301646573 &&
      base.used.size === 33 &&
      previous.length === 33
  );
  const state = {
    ...base,
    counts: new Map(),
    requests: new Set(previous.map((x) => x.request_hash))
  };
  const receipts = new Set(previous.map((x) => x.trial_receipt.responseId));
  requireSafe(state.requests.size === 33 && receipts.size === 33);
  for (const row of additional) {
    const r = row.trial_receipt,
      key = row.feature_key;
    requireSafe(
      checkCapacity(state, key) &&
        row.actor_id === actor &&
        row.work_id === LOCAL_DRAFT.workId &&
        row.status === 'settled' &&
        row.dispatch_claimed === true &&
        row.settled_at &&
        row.ceiling_micros === TRIAL_CAP_MICROS &&
        hash.test(row.request_hash) &&
        !state.requests.has(row.request_hash) &&
        Number.isSafeInteger(row.charged_micros) &&
        row.charged_micros > 0 &&
        row.charged_micros <= TRIAL_CAP_MICROS &&
        r?.outcome === 'terminal_receipt' &&
        (r.provider === undefined || r.provider === 'openai') &&
        typeof r.responseId === 'string' &&
        /^[a-zA-Z0-9_-]{1,160}$/.test(r.responseId) &&
        !receipts.has(r.responseId)
    );
    let cost;
    if (key === art) {
      requireSafe(
        r.provider === 'openai' &&
          r.model === 'gpt-image-2.5-sunburst-2026-09-08' &&
          r.serviceTier === 'standard' &&
          hash.test(r.sourceHash) &&
          hash.test(r.quoteHash) &&
          [r.inputTokens, r.outputTokens].every(
            (x) => Number.isSafeInteger(x) && x > 0
          )
      );
      cost = r.inputTokens * 5000 + r.outputTokens * 30000;
      requireSafe(
        cost <= 163840000 &&
          row.charged_micros === Math.ceil((cost * 231) / 1000)
      );
    } else {
      cost = Math.ceil(
        (row.charged_micros * 1000) / TEXT_BATCH_BUDGET.coefficientRatio
      );
      requireSafe(
        r.responseId.startsWith('resp_') &&
          trialUsageNanoUsd(r) <= cost &&
          cost <= budget.hold &&
          row.charged_micros ===
            Math.ceil(
              (r.inputTokens * 254100000 + r.outputTokens * 457380000) / 1000000
            )
      );
    }
    state.remaining -= cost;
    state.prior += cost;
    state.totalMicros += row.charged_micros;
    state.counts.set(key, (state.counts.get(key) || 0) + 1);
    state.requests.add(row.request_hash);
    receipts.add(r.responseId);
  }
  return state;
}

// Admission predicate for a separately issued, server-only one-operation
// approval. It cannot reserve, claim, send, or turn on the general runtime.
export function checkContinuation(
  grant,
  identity,
  state,
  sha,
  feature,
  sourceHash,
  now
) {
  const issued = Date.parse(grant?.issued_at),
    until = Date.parse(grant?.expires_at);
  requireSafe(
    grant?.target === 'local-owner-continuation-v1' &&
      grant.actor_id === identity.user.id &&
      grant.session_id === identity.sessionId &&
      grant.work_id === LOCAL_DRAFT.workId &&
      grant.episode_id === LOCAL_DRAFT.episodeId &&
      grant.feature_key === feature &&
      grant.synthetic_only === !!fixtureRole(feature) &&
      grant.model ===
        (feature === art
          ? 'gpt-image-2.5-sunburst-2026-09-08'
          : 'gpt-5.6-luna') &&
      (feature !== art ||
        (grant.rights_confirmed === true &&
          grant.moderation_approved === true &&
          grant.single_image_exception === true)) &&
      grant.provider_prerequisites_verified === true &&
      Number.isFinite(Date.parse(grant.usage_checked_at)) &&
      Date.parse(grant.usage_checked_at) <= issued &&
      now - Date.parse(grant.usage_checked_at) <= 600000 &&
      grant.provider_project_id === ANALYTICS_PROJECT &&
      grant.sha === sha &&
      /^[a-f0-9]{40}$/.test(sha) &&
      hash.test(sourceHash) &&
      grant.source_hash === sourceHash &&
      Number.isSafeInteger(now) &&
      issued <= now &&
      now < until &&
      until - issued <= 600000 &&
      grant.remaining_nano_usd === state.remaining &&
      grant.prior_nano_usd === state.prior &&
      checkCapacity(state, feature) &&
      grant.cap_micros === TRIAL_CAP_MICROS &&
      grant.ordinal === (state.counts.get(feature) || 0) + 1 &&
      /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
        grant.operation_id
      ) &&
      grant.request_hash ===
        operationHash(identity.user.id, grant.operation_id) &&
      !state.requests.has(grant.request_hash)
  );
  return grant.request_hash;
}
