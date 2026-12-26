// Server-side only. No HTTP handler or provider. A failed or interrupted
// attempt is never retried or settled by this adapter.
import { isDeepStrictEqual } from 'node:util';
import { STAGING, TRIAL_CAP_MICROS } from '../api/_lib/ai/prepublish-trial.js';
import {
  createExistingClaimVerifier,
  TEXT_CARRIED_RESERVATION as carry,
  isCarriedTextReservation
} from '../api/_lib/ai/prepublish-trial-provider.js';
import { createSupabaseAiBudget } from '../api/_lib/ai/supabase-store.js';
import { checkContinuation } from './owner-local-budget.mjs';

function requireSafe(ok) {
  if (!ok) throw Error('OWNER_RESERVATION_STOP');
}

// Reuse the existing RPC signatures only with a distinct continuation scope.
// The Staging policy must also enforce ordinal and ledger limits under lock.
export function continuationBudget({
  service,
  access,
  authorize,
  active,
  ledger,
  sha,
  feature,
  digest,
  waitForReceipt,
  recorder
}) {
  requireSafe(
    service?.supabaseUrl === STAGING && typeof waitForReceipt === 'function'
  );
  const verifyClaim = createExistingClaimVerifier({ serviceClient: service });
  let attempted = false,
    binding,
    reservation,
    recheck,
    claimed = false,
    ready = false,
    settled = false;
  const read = async () => {
    requireSafe(active());
    const { data, error } = await service.rpc('novelight_ai_trial_scope');
    requireSafe(!error && data && active());
    return structuredClone(data);
  };
  const adapter = createSupabaseAiBudget({
    serviceClient: {
      from: service.from.bind(service),
      rpc(name, args) {
        requireSafe(active());
        if (name === 'novelight_ai_reserve_usage')
          return service.rpc('novelight_ai_reserve_trial', args);
        requireSafe(name === 'novelight_ai_claim_dispatch');
        return service.rpc('novelight_ai_claim_trial', args);
      }
    }
  });
  return Object.freeze({
    async reserve({ ceilingMicros, ...request }) {
      requireSafe(!attempted && active());
      attempted = true;
      const grant = await read();
      requireSafe(grant.target === 'local-owner-continuation-v1');
      const state = await ledger(grant);
      recheck = async () => {
        requireSafe(isDeepStrictEqual(await read(), grant));
        const identity = await authorize();
        access.verify(identity, state);
        checkContinuation(
          grant,
          identity,
          state,
          sha,
          feature,
          digest,
          Date.now()
        );
        requireSafe(active());
        return identity;
      };
      const identity = await recheck();
      const requestHash = access.admit(identity, state, sha, grant);
      binding = {
        actorId: identity.user.id,
        workId: grant.work_id,
        featureKey: feature,
        requestHash
      };
      requireSafe(
        isDeepStrictEqual(request, binding) &&
          Number.isSafeInteger(ceilingMicros) &&
          ceilingMicros > 0 &&
          ceilingMicros <= TRIAL_CAP_MICROS
      );
      reservation = await adapter.reserve({
        ...binding,
        ceilingMicros: TRIAL_CAP_MICROS
      });
      requireSafe(reservation && reservation.id !== carry.id);
      return { id: reservation.id };
    },
    async claim(request) {
      requireSafe(
        !claimed &&
          reservation &&
          reservation.id !== carry.id &&
          isDeepStrictEqual(request, {
            ...binding,
            reservationId: reservation.id
          })
      );
      claimed = true;
      await recheck();
      requireSafe(
        await adapter.claim({ ...binding, reservationId: reservation.id })
      );
      const pending = await service
        .from('novelight_ai_usage_requests')
        .select(
          'id,actor_id,work_id,feature_key,request_hash,status,dispatch_claimed,ceiling_micros,charged_micros'
        )
        .eq('status', 'reserved')
        .limit(3)
        .abortSignal(AbortSignal.timeout(3000));
      requireSafe(
        !pending.error &&
          pending.data?.length === 2 &&
          pending.data.every(
            (r) => r.status === 'reserved' && r.charged_micros === 0
          ) &&
          pending.data.some(isCarriedTextReservation) &&
          pending.data.some(
            (r) =>
              r.id === reservation.id &&
              r.actor_id === binding.actorId &&
              r.work_id === binding.workId &&
              r.feature_key === feature &&
              r.request_hash === binding.requestHash &&
              r.dispatch_claimed === true &&
              r.ceiling_micros === TRIAL_CAP_MICROS
          )
      );
      requireSafe(
        await verifyClaim({ ...binding, capMicros: TRIAL_CAP_MICROS })
      );
      await recheck();
      ready = true;
      return true;
    },
    async settle({ reservationId, chargedMicros }) {
      // Only the existing receipt recorder can finalize a known charge.
      // STOP must not prevent reconciliation of an already incurred charge.
      requireSafe(
        ready &&
          !settled &&
          reservationId === reservation.id &&
          Number.isSafeInteger(chargedMicros) &&
          chargedMicros > 0 &&
          chargedMicros <= TRIAL_CAP_MICROS
      );
      // Receipt callbacks queue async writes. Join the latest write before
      // validating and sharing the recorder's cached settlement RPC.
      await waitForReceipt();
      requireSafe(
        !settled && recorder?.receipt?.outcome === 'terminal_receipt'
      );
      settled = true;
      const saved = await recorder.settle({
        p_reservation_id: reservationId,
        p_charged_micros: chargedMicros
      });
      requireSafe(!saved.error && saved.data === true);
    }
  });
}
