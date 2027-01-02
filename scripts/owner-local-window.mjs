import { createHash, randomUUID } from 'node:crypto';
import { ANALYTICS_PROJECT } from '../api/_lib/ai/isolated-text-delegation.js';
import { operationHash } from '../api/_lib/ai/prepublish-trial-provider.js';
import { fixtureRole } from './owner-trial-hub.mjs';
import { checkCapacity } from './owner-local-budget.mjs';
const model = 'gpt-5.6-luna';
import { validateApproval, reserveFor } from './owner-local-approval.mjs';
const ensure = (ok) => {
  if (!ok) throw Error('OWNER_WINDOW_STOP');
};
export async function verifyTextKey(key) {
  ensure(/^sk-proj-[\w-]{20,}$/.test(key));
  const response = await fetch('https://api.openai.com/v1/models/' + model, {
    method: 'GET',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
    headers: {
      Authorization: 'Bearer ' + key,
      'OpenAI-Project': ANALYTICS_PROJECT
    }
  });
  ensure(response.status === 200);
  const data = await response.json();
  ensure(data.object === 'model' && data.id === model && !data.error);
}

// One process, one authenticated session, one non-resettable clock.
// Only scoped service-role calls include the private run nonce.
export function textWindow({
  sha,
  scoped,
  imageOnly = false,
  verifyKey,
  now = Date.now,
  monotonic = () => performance.now()
}) {
  const batch = randomUUID();
  let started,
    epoch,
    end,
    session,
    blocked = false,
    attempts = 0,
    settledCount = 0,
    approval,
    actor,
    remaining,
    prepared;
  const used = new Map();
  const active = () =>
    started !== undefined &&
    now() >= started &&
    now() < end &&
    monotonic() >= epoch &&
    monotonic() - epoch < end - started;
  const matches = (state) => {
    const b = approval.base;
    const counts = new Map(Object.entries(b.counts));
    for (const [key, n] of used) counts.set(key, (counts.get(key) || 0) + n);
    return (
      counts.size === state.counts.size &&
      [...counts].every(([k, n]) => state.counts.get(k) === n) &&
      state.requests.size ===
        33 + [...counts.values()].reduce((sum, n) => sum + n, 0) &&
      state.remaining === remaining &&
      state.prior + remaining === 1495982900 &&
      (attempts
        ? state.totalMicros > b.totalMicros
        : state.totalMicros === b.totalMicros)
    );
  };
  const permits = (state, key) =>
    !blocked &&
    active() &&
    matches(state) &&
    attempts < approval.uses &&
    Object.hasOwn(approval.features, key) &&
    (used.get(key) || 0) < approval.features[key] &&
    checkCapacity(state, key) &&
    remaining - reserveFor(approval.mode) >=
      approval.base.remaining - approval.cap &&
    (!imageOnly || now() < started + 600000) &&
    end - now() >= (imageOnly ? 600000 : 90000);
  const ready = async (identity, state, at) => {
    const probe = {
      target: 'owner-window-ready-v2',
      batch_id: batch,
      sha,
      session_id: identity.sessionId,
      actor_id: identity.user.id
    };
    const r = await scoped(probe).rpc('novelight_ai_trial_scope');
    ensure(
      !r.error &&
        r.data?.target === probe.target &&
        r.data.batch_id === batch &&
        r.data.sha === sha &&
        r.data.session_id === identity.sessionId &&
        r.data.actor_id === identity.user.id
    );
    approval = validateApproval(r.data.approval);
    remaining = approval.base.remaining;
    ensure(
      (approval.mode === 'image') === imageOnly &&
        at >= approval.from &&
        at < approval.until &&
        matches(state) &&
        Object.keys(approval.features).some((k) => checkCapacity(state, k))
    );
    await verifyKey();
  };
  return {
    pin: createHash('sha256').update(batch).digest('hex'),
    active,
    permits,
    get limit() {
      return approval?.uses;
    },
    get remaining() {
      return remaining;
    },
    get floor() {
      return approval && approval.base.remaining - approval.cap;
    },
    settled(result) {
      ensure(
        blocked &&
          attempts === settledCount + 1 &&
          Number.isSafeInteger(result.remainingNanoUsd) &&
          result.remainingNanoUsd < remaining &&
          result.remainingNanoUsd >= this.floor
      );
      remaining = result.remainingNanoUsd;
      settledCount = attempts;
      blocked = false;
    },
    get end() {
      return end;
    },
    get attempts() {
      return settledCount;
    },
    async start(identity, state, at, tick) {
      ensure(started === undefined && !blocked);
      blocked = true;
      try {
        await ready(identity, state, at);
        prepared = now();
        ensure(
          Number.isSafeInteger(at) &&
            at <= now() &&
            now() - at < 15000 &&
            Number.isFinite(tick) &&
            tick <= monotonic()
        );
        actor = identity.user.id;
        session = identity.sessionId;
        const expiry = Math.min(
          at + approval.seconds * 1000,
          approval.until,
          identity.exp * 1000
        );
        ensure(
          Number.isSafeInteger(expiry) &&
            expiry - now() >= (imageOnly ? 600000 : 90000)
        );
        started = at;
        epoch = tick;
        end = expiry;
      } finally {
        blocked = false;
      }
      return end;
    },
    async operation(identity, state, feature, sourceHash, rightsConfirmed) {
      ensure(
        permits(state, feature) &&
          (!imageOnly || rightsConfirmed === true) &&
          actor === identity.user.id &&
          session === identity.sessionId &&
          /^[a-f0-9]{64}$/.test(sourceHash)
      );
      blocked = true;
      await verifyKey();
      const issued = now();
      ensure(!imageOnly || issued < started + 600000);
      ensure(
        issued >= started &&
          end - issued >= 90000 &&
          active() &&
          (!imageOnly || end - issued >= 600000)
      );
      const op = randomUUID(),
        role = fixtureRole(feature);
      const grant = {
        target: 'local-owner-continuation-v1',
        batch_id: batch,
        sha,
        actor_id: identity.user.id,
        session_id: session,
        feature_key: feature,
        source_hash: sourceHash,
        operation_id: op,
        request_hash: operationHash(identity.user.id, op),
        ordinal: (state.counts.get(feature) || 0) + 1,
        slot: state.requests.size - 33 + 1,
        started_at: new Date(started).toISOString(),
        issued_at: new Date(issued).toISOString(),
        expires_at: new Date(Math.min(end, issued + 600000)).toISOString(),
        usage_checked_at: new Date(issued).toISOString(),
        provider_project_id: ANALYTICS_PROJECT,
        provider_prerequisites_verified: true,
        model: imageOnly ? 'gpt-image-2.5-sunburst-2026-09-08' : model,
        ...(imageOnly
          ? {
              approvals: approval.image,
              rights_confirmed: rightsConfirmed,
              moderation_approved: true,
              single_image_exception: true,
              micro_jpy_per_usd: 231000000,
              prepared_at: new Date(prepared).toISOString(),
              provider_checked_at: new Date(prepared).toISOString(),
              start_by: new Date(prepared + 600000).toISOString()
            }
          : {}),
        work_id: 7072,
        episode_id: 9324,
        cap_micros: 250000000,
        synthetic_only: !!role,
        fixture_role: role || null,
        prior_nano_usd: state.prior,
        remaining_nano_usd: state.remaining
      };
      attempts++;
      used.set(feature, (used.get(feature) || 0) + 1);
      return { service: scoped(grant), grant };
    }
  };
}
