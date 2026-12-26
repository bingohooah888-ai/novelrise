import { createHash, randomUUID } from 'node:crypto';
import { ANALYTICS_PROJECT } from '../api/_lib/ai/isolated-text-delegation.js';
import { operationHash } from '../api/_lib/ai/prepublish-trial-provider.js';
import { fixtureRole } from './owner-trial-hub.mjs';
import { checkCapacity } from './owner-local-budget.mjs';
const model = 'gpt-5.6-luna';
const hour = 3600000;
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
    attempts = 1;
  const active = () =>
    !blocked &&
    started !== undefined &&
    now() >= started &&
    now() < end &&
    monotonic() - epoch < hour;
  const slot = (state) => state.requests.size - 33;
  const ready = async (identity, state) => {
    ensure(
      slot(state) === 1 &&
        state.counts.size === 1 &&
        state.counts.get('writing-assistant') === 1 &&
        state.remaining === 823275477 &&
        state.prior === 672707423 &&
        state.totalMicros === 301922120
    );
    const probe = {
      target: 'owner-text-ready',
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
    await verifyKey();
  };
  return {
    pin: createHash('sha256').update(batch).digest('hex'),
    active,
    get end() {
      return end;
    },
    get attempts() {
      return attempts;
    },
    async start(identity, state, at, tick) {
      ensure(started === undefined && !blocked);
      blocked = true;
      try {
        await ready(identity, state);
        ensure(
          Number.isSafeInteger(at) &&
            at <= now() &&
            now() - at < 15000 &&
            Number.isFinite(tick) &&
            tick <= monotonic()
        );
        session = identity.sessionId;
        started = at;
        epoch = tick;
        end = Math.min(
          started + hour,
          identity.exp * 1000,
          Date.parse('2026-12-27T01:32:13+09:00')
        );
        ensure(end - now() >= 90000);
      } finally {
        blocked = started !== undefined && !(end - now() >= 90000);
      }
      return end;
    },
    async operation(identity, state, feature, sourceHash) {
      ensure(
        active() &&
          session === identity.sessionId &&
          slot(state) === attempts &&
          attempts < 3 &&
          feature !== 'art-generation' &&
          feature !== 'writing-assistant' &&
          checkCapacity(state, feature) &&
          /^[a-f0-9]{64}$/.test(sourceHash)
      );
      blocked = true;
      await verifyKey();
      const issued = now();
      ensure(
        issued >= started && end - issued >= 90000 && monotonic() - epoch < hour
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
        slot: attempts + 1,
        started_at: new Date(started).toISOString(),
        issued_at: new Date(issued).toISOString(),
        expires_at: new Date(Math.min(end, issued + 600000)).toISOString(),
        usage_checked_at: new Date(issued).toISOString(),
        provider_project_id: ANALYTICS_PROJECT,
        provider_prerequisites_verified: true,
        model,
        work_id: 7072,
        episode_id: 9324,
        cap_micros: 250000000,
        synthetic_only: !!role,
        fixture_role: role || null,
        prior_nano_usd: state.prior,
        remaining_nano_usd: state.remaining
      };
      attempts++;
      blocked = false;
      return { service: scoped(grant), grant };
    }
  };
}
