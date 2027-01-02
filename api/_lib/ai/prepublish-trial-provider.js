// Server-only, default-OFF one-shot binding to the existing durable claim.
// No credential, prompt or response is persisted by this module.
import { createHash } from 'node:crypto';
import { requireAiFeature } from './registry.js';
import {
  LOCAL_ANALYTICS,
  ANALYTICS_PROJECT,
  localAnalyticsEnabled
} from './isolated-text-delegation.js';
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
// The owner draft is separate from the historical accounting identity.
export const LOCAL_DRAFT = Object.freeze({ workId: 7072, episodeId: 9324 });
// A single, separately approved Staging carry-over. This does not settle,
// release or reuse the old operation. Its full ceiling remains in every cap,
// even after a later evidence-based settlement. No other unknown is exempt.
export const TEXT_CARRIED_RESERVATION = Object.freeze({
  id: 'e7a12451-34a6-427d-bfb2-89fcffd8dd5d',
  actorId: '5ba99840-d3e9-4761-8986-9d33b13b79a3',
  featureKey: 'prepublish-check',
  workId: 5991,
  requestHash:
    '95a639a4cc3e594970e234ee9e54f9b067b7d9990694d3438030da06efc7bd2b',
  runtimeCapMicros: 588886259,
  totalMicroUSD: 1500000,
  historicalAllowanceMicroUSD: 84789
});
export function isCarriedTextReservation(row) {
  const c = TEXT_CARRIED_RESERVATION;
  const charged = Number(row?.charged_micros);
  return (
    row?.id === c.id &&
    row.actor_id === c.actorId &&
    row.feature_key === c.featureKey &&
    Number(row.work_id) === c.workId &&
    row.request_hash === c.requestHash &&
    Number(row.ceiling_micros) === TEXT_BATCH_BUDGET.reservationMicros &&
    row.dispatch_claimed === true &&
    ['reserved', 'settled'].includes(row.status) &&
    row.charged_micros !== null &&
    row.charged_micros !== undefined &&
    Number.isSafeInteger(charged) &&
    charged >= 0 &&
    charged <= TEXT_BATCH_BUDGET.reservationMicros
  );
}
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
  return claimVerifier(
    serviceClient,
    trial,
    'https://wmlzjgvxgoyrovdhbqbg.supabase.co'
  );
}

function claimVerifier(serviceClient, trial, expectedUrl) {
  if (
    typeof serviceClient?.from !== 'function' ||
    typeof serviceClient?.rpc !== 'function' ||
    serviceClient.supabaseUrl !== expectedUrl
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
        if (settings.error || settings.data?.enabled !== true) return false;
        const caps = [
          'user_day_cap_micros',
          'user_month_cap_micros',
          'global_day_cap_micros',
          'global_month_cap_micros'
        ].map((k) => Number(settings.data[k]));
        if (
          s.kind !== LOCAL_ANALYTICS &&
          caps.every(
            (cap) =>
              Number.isSafeInteger(cap) &&
              cap > 0 &&
              cap <= TEXT_BATCH_BUDGET.maxRuntimeCapMicros
          )
        )
          return true;
        if (
          !caps.every(
            (cap) => cap === TEXT_CARRIED_RESERVATION.runtimeCapMicros
          ) ||
          ceiling !== TEXT_BATCH_BUDGET.reservationMicros ||
          r.id === TEXT_CARRIED_RESERVATION.id
        )
          return false;
        // One additional bounded metadata read only in carry-over mode. The
        // reserve/claim RPCs enforce the same exception under their existing
        // advisory lock; this independently rechecks it immediately pre-send.
        const pending = await serviceClient
          .from('novelight_ai_usage_requests')
          .select(
            'id,actor_id,work_id,feature_key,request_hash,status,dispatch_claimed,ceiling_micros,charged_micros'
          )
          .or(`id.eq.${TEXT_CARRIED_RESERVATION.id},status.eq.reserved`)
          .limit(3)
          .abortSignal(globalThis.AbortSignal.timeout(3000));
        if (
          pending.error ||
          !Array.isArray(pending.data) ||
          pending.data.length > 2 ||
          !pending.data.some(
            (row) =>
              isCarriedTextReservation(row) &&
              (s.kind !== LOCAL_ANALYTICS ||
                (row.status === 'reserved' && Number(row.charged_micros) === 0))
          )
        )
          return false;
        return (
          pending.data.filter((row) => row.id !== TEXT_CARRIED_RESERVATION.id)
            .length === 1 &&
          pending.data.some(
            (row) =>
              row.id === r.id &&
              row.status === 'reserved' &&
              row.dispatch_claimed === true &&
              row.actor_id === r.actor_id &&
              row.request_hash === r.request_hash &&
              row.feature_key === r.feature_key &&
              row.work_id === r.work_id &&
              Number(row.ceiling_micros) === ceiling
          )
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
// Separate local composition. No Vercel host impersonation or fallback
// from the Preview resolver. The server grant is read again before dispatch.
export function createLocalPrepublishProvider(options, service) {
  const s = options.scope;
  if (
    process.env.VERCEL ||
    process.env.VERCEL_ENV ||
    process.env.SUPABASE_URL ||
    ['production', 'staging'].includes(process.env.NODE_ENV) ||
    process.env.NOVELIGHT_LOCAL_PREPUBLISH !== 'approved-once' ||
    process.env.NOVELIGHT_STAGING_SUPABASE_URL ||
    ![
      'ENABLED',
      'REVIEW_ENABLED',
      'ADMIN_PREVIEW_ENABLED',
      '020705_ONE_SHOT_ENABLED',
      'TEXT_EXECUTION_ENABLED'
    ].every((k) => process.env['NOVELIGHT_AI_' + k] === 'false') ||
    s?.providerProjectId !== ANALYTICS_PROJECT ||
    s?.kind !== 'local-prepublish-v1' ||
    s.actorId === TEXT_CARRIED_RESERVATION.actorId ||
    s.workId !== LOCAL_DRAFT.workId ||
    s.episodeId !== LOCAL_DRAFT.episodeId ||
    s.capMicros !== 250000000 ||
    s.maxOutputTokens !== 4096 ||
    Date.parse(s.expiresAt) - Date.now() > 600000
  )
    throw Error('AI_TRIAL_SCOPE_DENIED');
  const check = createExistingClaimVerifier({ serviceClient: service });
  return createBoundProvider(
    {
      ...options,
      now: Date.now,
      verifyClaim: async (scope) => {
        const { data, error } = await service.rpc('novelight_ai_trial_scope');
        return (
          !error &&
          data?.target === s.kind &&
          data.sha === s.runtimeSha &&
          data.actor_id === s.actorId &&
          data.request_hash === scope.requestHash &&
          data.operation_id === s.operationId &&
          data.provider_project_id === s.providerProjectId &&
          data.provider_prerequisites_verified === true &&
          data.model === s.model &&
          data.work_id === s.workId &&
          data.episode_id === s.episodeId &&
          data.cap_micros === s.capMicros &&
          data.prior_nano_usd === 630773300 &&
          data.remaining_nano_usd === 865209600 &&
          Date.parse(data.usage_checked_at) <= Date.now() &&
          Date.now() - Date.parse(data.usage_checked_at) <= 600000 &&
          Date.parse(data.expires_at) === Date.parse(s.expiresAt) &&
          (await check(scope))
        );
      }
    },
    true,
    true
  );
}
export function createBoundTextProvider(options = {}) {
  if (options.scope?.kind === LOCAL_ANALYTICS)
    throw Error('AI_TRIAL_SCOPE_DENIED');
  return createBoundProvider(options, false);
}
export function createLocalAnalyticsProvider(options, serviceClient, recheck) {
  const s = options.scope;
  if (
    s?.kind !== LOCAL_ANALYTICS ||
    !localAnalyticsEnabled(s.featureKey) ||
    s.providerProjectId !== ANALYTICS_PROJECT ||
    s.previewHost !== undefined ||
    s.staging !== undefined ||
    s.accountingUrl !== 'https://wmlzjgvxgoyrovdhbqbg.supabase.co' ||
    s.capMicros !== 250000000 ||
    s.maxInputTokens !== 922000 ||
    s.maxOutputTokens !== 4096 ||
    typeof recheck !== 'function'
  )
    throw Error('AI_TRIAL_SCOPE_DENIED');
  const verify = createExistingClaimVerifier({ serviceClient, trial: false });
  return createBoundProvider(
    {
      ...options,
      now: Date.now,
      verifyClaim: async (scope) => {
        await recheck();
        return localAnalyticsEnabled(scope.featureKey) && verify(scope);
      }
    },
    false,
    true
  );
}
export function createLocalEvidenceProvider(
  options,
  serviceClient,
  syntheticAnswer,
  onReceipt
) {
  const url = 'http://127.0.0.1:58393';
  if (
    process.env.NOVELIGHT_LOCAL_EVIDENCE !== 'offline' ||
    process.env.VERCEL ||
    process.env.VERCEL_ENV ||
    process.env.SUPABASE_URL ||
    process.env.NODE_ENV === 'production' ||
    options.scope?.previewHost !== undefined ||
    options.scope?.staging !== undefined ||
    options.scope?.accountingUrl !== url ||
    options.scope?.kind !== 'local-evidence-v1'
  )
    throw Error('AI_TRIAL_SCOPE_DENIED');
  if (typeof syntheticAnswer !== 'string' || options.provider)
    throw Error('AI_TRIAL_SCOPE_DENIED');
  const provider = {
    async generate(args) {
      const { createTrialOpenAiProvider } =
        await import('./prepublish-trial.js');
      return createTrialOpenAiProvider({
        apiKey: 'offline-synthetic',
        projectId: 'proj_local',
        deferEmptyTextReview: true,
        onReceipt,
        fetchImpl: async () =>
          new globalThis.Response(
            JSON.stringify({
              id: 'resp_local',
              model: 'gpt-5.6-luna',
              status: 'completed',
              service_tier: 'default',
              usage: { input_tokens: 300, output_tokens: 30 },
              output_text: syntheticAnswer
            }),
            { headers: { 'x-request-id': 'req_local' } }
          )
      }).generate(args);
    }
  };
  return createBoundProvider(
    {
      ...options,
      now: Date.now,
      provider,
      verifyClaim: claimVerifier(serviceClient, false, url)
    },
    false,
    true
  );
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
  trial,
  localProcess = false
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
    (!localProcess &&
      (!/^novelrise-[a-z0-9-]+\.vercel\.app$/.test(s.previewHost || '') ||
        s.staging !== 'wmlzjgvxgoyrovdhbqbg')) ||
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
