// Server-only, default-OFF one-shot binding to the existing durable claim.
// No credential, prompt or response is persisted by this module.
import { createHash } from 'node:crypto';
import { requireAiFeature } from './registry.js';
// Limited text rollout only; derived from the existing maximum quote, not FX.
// A 250JPY reservation and these four atomic SQL caps allow only one pending
// request. Known settlements consume the same caps before the next admission.
export const TEXT_BATCH_BUDGET = Object.freeze({
  maxMicroUSD: 900000,
  providerHoldMicroUSD: 515211,
  coefficientRatio: 231,
  reservationMicros: 250000000,
  maxRuntimeCapMicros: 338886259
});
export const operationHash = (actorId, operationId) =>
  createHash('sha256')
    .update(JSON.stringify({ actorId, operationId: operationId.toLowerCase() }))
    .digest('hex');
// Server-only read of the existing reservation, not a new ledger or grant.
// The caller supplies the existing Staging service client. Errors fail closed.
export function createExistingClaimVerifier({
  serviceClient,
  trial = true
} = {}) {
  if (
    typeof serviceClient?.from !== 'function' ||
    typeof serviceClient?.rpc !== 'function' ||
    serviceClient.supabaseUrl !== 'https://wmlzjgvxgoyrovdhbqbg.supabase.co'
  )
    throw Error('AI_TRIAL_SCOPE_DENIED');
  return async (s) => {
    try {
      const { data: r, error } = await serviceClient
        .from('novelight_ai_usage_requests')
        .select(
          'id,actor_id,work_id,feature_key,request_hash,status,dispatch_claimed,ceiling_micros'
        )
        .eq('actor_id', s.actorId)
        .eq('request_hash', s.requestHash)
        .abortSignal(globalThis.AbortSignal.timeout(3000))
        .maybeSingle();
      const ceiling = Number(r?.ceiling_micros);
      const matches =
        !error &&
        typeof r?.id === 'string' &&
        /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
          r.id
        ) &&
        r.actor_id === s.actorId &&
        r.request_hash === s.requestHash &&
        (r.work_id === null || r.work_id === undefined
          ? null
          : Number(r.work_id)) === s.workId &&
        r.feature_key === s.featureKey &&
        r.status === 'reserved' &&
        r.dispatch_claimed === true &&
        Number.isSafeInteger(ceiling) &&
        ceiling > 0 &&
        ceiling <= s.capMicros;
      if (!matches) return false;
      if (!trial) {
        const settings = await serviceClient
          .from('novelight_ai_runtime_settings')
          .select(
            'enabled,user_day_cap_micros,user_month_cap_micros,global_day_cap_micros,global_month_cap_micros'
          )
          .eq('singleton', 1)
          .abortSignal(globalThis.AbortSignal.timeout(3000))
          .maybeSingle();
        return (
          !settings.error &&
          settings.data?.enabled === true &&
          [
            'user_day_cap_micros',
            'user_month_cap_micros',
            'global_day_cap_micros',
            'global_month_cap_micros'
          ].every((k) => {
            const cap = Number(settings.data[k]);
            return (
              Number.isSafeInteger(cap) &&
              cap > 0 &&
              cap <= TEXT_BATCH_BUDGET.maxRuntimeCapMicros
            );
          })
        );
      }
      let timer;
      try {
        // Recheck the dedicated STOP/expiry after reading the consumed claim.
        // An in-flight Provider call cannot be recalled; no new call starts
        // after a STOP observed at this authorization boundary.
        const allowed = await Promise.race([
          serviceClient.rpc('novelight_ai_trial_allowed', {
            p_actor_id: s.actorId,
            p_feature_key: s.featureKey,
            p_work_id: s.workId,
            p_request_hash: s.requestHash,
            p_ceiling_micros: ceiling
          }),
          new Promise((_, reject) => {
            timer = globalThis.setTimeout(
              () => reject(Error('AI_TRIAL_SCOPE_DENIED')),
              3000
            );
          })
        ]);
        return !allowed?.error && allowed?.data === true;
      } finally {
        globalThis.clearTimeout(timer);
      }
    } catch {
      return false;
    }
  };
}
export function createBoundTrialProvider({
  enabled = false,
  executionApproved = false,
  scope,
  provider,
  verifyClaim,
  now = Date.now
} = {}) {
  return createBoundProvider(
    { enabled, executionApproved, scope, provider, verifyClaim, now },
    true
  );
}
export function createBoundTextProvider(options = {}) {
  return createBoundProvider(options, false);
}
function createBoundProvider(
  {
    enabled = false,
    executionApproved = false,
    scope,
    provider,
    verifyClaim,
    now = Date.now
  },
  trial
) {
  const deny = () => {
    throw Error('AI_TRIAL_SCOPE_DENIED');
  };
  if (!enabled || !executionApproved) throw Error('AI_DISABLED');
  const s = globalThis.structuredClone(scope);
  const at = now();
  if (
    !s ||
    !['actorId', 'operationId'].every((k) =>
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        s[k] || ''
      )
    ) ||
    !/^[a-f0-9]{8}-[0-9a-f]{4}-4/i.test(s.operationId) ||
    !/^[a-f0-9]{64}$/.test(s.promptHash || '') ||
    (!(
      s.workId === null &&
      !trial &&
      requireAiFeature(s.featureKey).audience !== 'author'
    ) &&
      (!Number.isSafeInteger(s.workId) || s.workId < 1)) ||
    !/^[a-f0-9]{40}$/.test(s.sha || '') ||
    s.sha !== s.runtimeSha ||
    !/^novelrise-[a-z0-9-]+\.vercel\.app$/.test(s.previewHost || '') ||
    s.staging !== 'wmlzjgvxgoyrovdhbqbg' ||
    (trial
      ? s.featureKey !== 'prepublish-check'
      : requireAiFeature(s.featureKey).key === 'art-generation') ||
    s.model !== 'gpt-5.6-luna' ||
    !Number.isSafeInteger(s.capMicros) ||
    s.capMicros < 1 ||
    s.capMicros > 250000000 ||
    !Number.isSafeInteger(s.maxOutputTokens) ||
    s.maxOutputTokens < 16 ||
    s.maxOutputTokens > 4096 ||
    !Number.isFinite(Date.parse(s.expiresAt)) ||
    Date.parse(s.expiresAt) <= at ||
    Date.parse(s.expiresAt) - at > 3600000 ||
    typeof provider?.generate !== 'function' ||
    typeof verifyClaim !== 'function'
  )
    deny();
  const requestHash = operationHash(s.actorId, s.operationId);
  let consumed = false;
  let prepared = false;
  const check = (args) => {
    if (
      now() < at ||
      now() >= Date.parse(s.expiresAt) ||
      args.signal?.aborted ||
      args.model !== s.model ||
      args.requestId !== requestHash ||
      args.terminalReceiptRequired !== true ||
      args.maxOutputTokens !== s.maxOutputTokens ||
      typeof args.system !== 'string' ||
      typeof args.user !== 'string' ||
      createHash('sha256')
        .update(JSON.stringify([args.system, args.user]))
        .digest('hex') !== s.promptHash ||
      Buffer.byteLength(args.system + args.user, 'utf8') + 1024 > 36000
    )
      deny();
  };
  const prepareDispatch = async (args) => {
    if (consumed) throw Error('AI_TRIAL_ALREADY_CONSUMED');
    check(args);
    // No retry after an uncertain check or POST. A process restart still meets
    // the same durable Router operation hash, so the DB rejects a second claim.
    consumed = true;
    if (
      (await verifyClaim(Object.freeze({ ...s, requestHash }))) !== true ||
      now() < at ||
      now() >= Date.parse(s.expiresAt)
    )
      deny();
    // Claim/STOP reads consume the Router's remaining time too. A late check
    // must not start a POST after the deadline or a client disconnect.
    if (args.signal?.aborted) deny();
    const remaining =
      args.dispatchDeadlineMs === undefined
        ? args.timeoutMs
        : Math.min(args.timeoutMs, args.dispatchDeadlineMs - now());
    if (
      args.dispatchDeadlineMs !== undefined &&
      (!Number.isSafeInteger(remaining) || remaining < 1)
    )
      deny();
    prepared = true;
  };
  return Object.freeze({
    prepareDispatch,
    async generate(args) {
      if (!prepared) await prepareDispatch(args);
      check(args);
      prepared = false;
      const remaining =
        args.dispatchDeadlineMs === undefined
          ? args.timeoutMs
          : Math.min(args.timeoutMs, args.dispatchDeadlineMs - now());
      if (
        args.dispatchDeadlineMs !== undefined &&
        (!Number.isSafeInteger(remaining) || remaining < 1)
      )
        deny();
      return provider.generate({ ...args, timeoutMs: remaining });
    }
  });
}
