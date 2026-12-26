// One approved fictional-input trial, never general AI activation.
import { createHash } from 'node:crypto';
import { createOfflineConnectedReview } from './offline-connected-review.js';
import {
  prepareOfflineEvidencePrompt,
  reviewOfflineEvidenceResponse
} from './offline-evidence-review.js';
import {
  LOCAL_DRAFT,
  createBoundTrialProvider,
  createLocalPrepublishProvider,
  createExistingClaimVerifier
} from './prepublish-trial-provider.js';
import {
  createSupabaseAiBudget,
  createSupabaseAiAudit
} from './supabase-store.js';
import { createOpenAiTextProvider } from './providers.js';

export const TRIAL_FEATURE = 'prepublish-check';
// Provider-enforced input limit, not an estimate of this fixture's tokens.
export const TRIAL_MAX_INPUT_TOKENS = 922000;
export const TRIAL_CAP_MICROS = 250000000;

// GPT-5.6 Luna, standard Responses, text only. USD per million tokens
// expressed as integer nano-USD per token. The request uses the default 30m
// TTL, never 12h. See https://developers.openai.com/api/docs/guides/prompt-caching
// and https://developers.openai.com/api/docs/models/gpt-5.6-luna
export function trialUsageNanoUsd({
  model,
  serviceTier,
  inputTokens: input,
  outputTokens: output,
  cachedInputTokens: read,
  cacheWriteTokens: written
}) {
  const write = written === null && input < 1024 ? 0 : written;
  if (
    model !== 'gpt-5.6-luna' ||
    serviceTier !== 'default' ||
    ![input, output, read, write].every(
      (n) => Number.isSafeInteger(n) && n >= 0
    ) ||
    input > TRIAL_MAX_INPUT_TOKENS ||
    output > 4096 ||
    read > input ||
    write > input - read
  )
    throw Error('AI_PROVIDER_OUTCOME_UNCONFIRMED');
  const long = input > 272000;
  const ordinary = input - read - write;
  return (
    (ordinary * 200 + read * 20 + write * 250) * (long ? 2 : 1) +
    output * (long ? 1800 : 1200)
  );
}
// Sequential phase budgets total72s, within75s absolute execution. Only known
// receipt cleanup may use another10s; Vercel90s and browser95s bound the host.
export const TRIAL_TIMING = Object.freeze({
  prepareMs: 12000,
  dispatchMs: 15000,
  providerMs: 20000,
  settlementMs: 10000,
  reviewMs: 15000,
  totalMs: 75000,
  cleanupMs: 10000,
  dbMs: 3000,
  vercelSeconds: 90,
  browserMs: 95000
});
export const TRIAL_TEXT =
  '架空の村に、小さな灯台がありました。\n灯台の窓には青い花が飾られていました。\n翌朝、村人は青い花を見つけ、静かにほほえみました。';
export const STAGING = 'https://wmlzjgvxgoyrovdhbqbg.supabase.co';
const stopFlags = [
  'NOVELIGHT_AI_ENABLED',
  'NOVELIGHT_AI_REVIEW_ENABLED',
  'NOVELIGHT_AI_ADMIN_PREVIEW_ENABLED',
  'NOVELIGHT_AI_020705_ONE_SHOT_ENABLED'
];
const deny = () => {
  throw Error('AI_TRIAL_UNAVAILABLE');
};
const hash = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function resolvePrepublishTrial(env, now = Date.now()) {
  if (env.NOVELIGHT_AI_PREPUBLISH_TRIAL_APPROVED !== 'true') return null;
  if (
    env.VERCEL_ENV !== 'preview' ||
    env.SUPABASE_URL !== STAGING ||
    env.NOVELIGHT_STAGING_SUPABASE_URL !== STAGING ||
    stopFlags.some((k) => env[k] !== 'false') ||
    env.VERCEL_GIT_COMMIT_REF !== 'codex/ai-minimum-20261130'
  )
    deny();
  let scope;
  try {
    scope = JSON.parse(env.NOVELIGHT_AI_PREPUBLISH_TRIAL_SCOPE);
  } catch {
    deny();
  }
  if (scope?.kind === 'local-prepublish-v1') deny();
  return validateTrial(scope, env.VERCEL_GIT_COMMIT_SHA, env.VERCEL_URL, now);
}

export function resolveLocalPrepublishTrial(scope, sha) {
  if (
    scope?.kind !== 'local-prepublish-v1' ||
    !sha ||
    scope.inputMicrosPerMillion !== 254100000 ||
    scope.outputMicrosPerMillion !== 457380000
  )
    deny();
  return validateTrial(scope, sha, null, Date.now());
}
function validateTrial(scope, sha, previewHost, now) {
  const local = scope?.kind === 'local-prepublish-v1';
  if (
    scope?.sha !== sha ||
    !/^[a-f0-9]{40}$/.test(scope?.sha || '') ||
    scope?.workId !== (local ? LOCAL_DRAFT.workId : 5991) ||
    scope?.episodeId !== (local ? LOCAL_DRAFT.episodeId : 8151) ||
    scope?.model !== 'gpt-5.6-luna' ||
    scope?.capMicros !== TRIAL_CAP_MICROS ||
    scope?.maxOutputTokens !== 4096 ||
    scope?.providerPrerequisitesVerified !== true ||
    !Number.isSafeInteger(scope?.inputMicrosPerMillion) ||
    scope.inputMicrosPerMillion < 254100000 ||
    !Number.isSafeInteger(scope?.outputMicrosPerMillion) ||
    scope.outputMicrosPerMillion < 457380000 ||
    Date.parse(scope.expiresAt) <= now ||
    Date.parse(scope.expiresAt) - now > 3600000 ||
    !Number.isFinite(Date.parse(scope.expiresAt)) ||
    !/^proj_[A-Za-z0-9]+$/.test(scope.providerProjectId || '')
  )
    deny();
  // Maximum quote is checked before even constructing the Provider.
  if (
    (BigInt(TRIAL_MAX_INPUT_TOKENS) * BigInt(scope.inputMicrosPerMillion) +
      4096n * BigInt(scope.outputMicrosPerMillion) +
      999999n) /
      1000000n >
    BigInt(TRIAL_CAP_MICROS)
  )
    deny();
  return Object.freeze({
    ...scope,
    previewHost,
    runtimeSha: sha,
    staging: 'wmlzjgvxgoyrovdhbqbg',
    featureKey: TRIAL_FEATURE
  });
}

export function createPrepublishTrial({
  scope,
  authorizeOwner,
  serviceClient,
  provider,
  settleUsage = null,
  onStage = () => {},
  now = Date.now,
  absoluteDeadlineMs = Math.min(
    now() + TRIAL_TIMING.totalMs,
    Date.parse(scope.expiresAt)
  )
}) {
  const selection = {
    novelId: String(scope.workId),
    episodeIds: [String(scope.episodeId)]
  };
  async function authorize(token) {
    if (now() >= Date.parse(scope.expiresAt)) deny();
    if ((await authorizeOwner(token)) !== true) deny();
  }
  // Real ownership/session checks precede a clearly labelled fixture. Existing
  // manuscript bodies are neither queried nor substituted with mock DB rows.
  const input = {
    principal: { id: scope.actorId },
    novel: { id: scope.workId, user_id: scope.actorId },
    episodes: [
      {
        id: scope.episodeId,
        novel_id: scope.workId,
        order_index: 1,
        status: 'draft',
        title: '架空入力限定試験',
        content: TRIAL_TEXT
      }
    ],
    episodeIds: [String(scope.episodeId)],
    now: new Date(0)
  };
  const prepared = prepareOfflineEvidencePrompt(TRIAL_FEATURE, input);
  const reader = {
    async prepare(feature, chosen, _token) {
      if (
        feature !== TRIAL_FEATURE ||
        JSON.stringify(chosen) !== JSON.stringify(selection)
      )
        deny();
      // resolveScope performs this boundary's fresh authorization. This is a
      // fixed, nonsecret fixture: no source read or permission cache here.
      return globalThis.structuredClone(prepared);
    },
    async review(feature, chosen, token, response) {
      if (
        feature !== TRIAL_FEATURE ||
        JSON.stringify(chosen) !== JSON.stringify(selection)
      )
        deny();
      // Router has just reauthorized this result boundary. Validate locally;
      // do not repeat the same DB observations before the synchronous validator.
      return reviewOfflineEvidenceResponse(feature, input, response);
    }
  };
  const bind =
    scope.kind === 'local-prepublish-v1'
      ? (options) => createLocalPrepublishProvider(options, serviceClient)
      : createBoundTrialProvider;
  const guarded = bind({
    enabled: true,
    executionApproved: true,
    scope: {
      ...scope,
      promptHash: hash([prepared.prompt.system, prepared.prompt.user])
    },
    provider,
    verifyClaim: createExistingClaimVerifier({ serviceClient }),
    now
  });
  const trialClient = {
    from: serviceClient.from.bind(serviceClient),
    rpc: (name, args) =>
      name === 'novelight_ai_settle_usage' && settleUsage
        ? settleUsage(args)
        : serviceClient.rpc(
            name === 'novelight_ai_reserve_usage'
              ? 'novelight_ai_reserve_trial'
              : name === 'novelight_ai_claim_dispatch'
                ? 'novelight_ai_claim_trial'
                : name,
            // Reserve the entire approved trial cap even though the Router keeps
            // its existing small-input guard. Unknown outcomes retain this full
            // ledger reservation; no token-count endpoint is needed or called.
            name === 'novelight_ai_reserve_usage'
              ? { ...args, p_ceiling_micros: TRIAL_CAP_MICROS }
              : args
          )
  };
  const connected = createOfflineConnectedReview(
    { owner: reader },
    {
      enabled: true,
      externalProcessingApproved: true,
      resolveScope: async (request, auth) => {
        if (
          JSON.stringify(request) !==
          JSON.stringify({ featureKey: TRIAL_FEATURE, selection })
        )
          deny();
        await authorize(auth.token);
        return {
          principal: { id: scope.actorId },
          workId: scope.workId,
          revision: prepared.requestHash
        };
      },
      budget: createSupabaseAiBudget({ serviceClient: trialClient }),
      audit: createSupabaseAiAudit({ serviceClient }),
      providers: { openai: guarded },
      routes: {
        [TRIAL_FEATURE]: [
          {
            provider: 'openai',
            model: scope.model,
            inputMicrosPerMillion: scope.inputMicrosPerMillion,
            outputMicrosPerMillion: scope.outputMicrosPerMillion,
            maxOutputTokens: scope.maxOutputTokens,
            timeoutMs: 20000,
            priceValidUntil: scope.expiresAt
          }
        ]
      },
      now,
      onStage,
      timing: { ...TRIAL_TIMING, absoluteDeadlineMs }
    }
  );
  return Object.freeze({
    selection,
    async inspect(token) {
      await authorize(token);
      return {
        featureKey: TRIAL_FEATURE,
        selection,
        operationId: scope.operationId,
        expiresAt: scope.expiresAt,
        capJPY: TRIAL_CAP_MICROS / 1000000,
        fixtureOnly: true,
        fixtureText: TRIAL_TEXT,
        sourceHash: prepared.requestHash
      };
    },
    async execute(token, operationId, chosen, isCurrent, signal) {
      if (
        operationId !== scope.operationId ||
        JSON.stringify(chosen) !== JSON.stringify(selection)
      )
        deny();
      return connected.execute(
        { featureKey: TRIAL_FEATURE, selection },
        { token },
        { operationId, isCurrent, signal }
      );
    }
  });
}

// Project header pins the existing approved billing scope. This wrapper cannot
// create a second POST; the existing Provider sends store:false/tools:none.
export function createTrialOpenAiProvider({
  apiKey,
  projectId,
  fetchImpl = globalThis.fetch,
  onReceipt = () => {},
  deferEmptyTextReview = false
}) {
  return {
    generate: (args) =>
      createOpenAiTextProvider({
        apiKey,
        deferEmptyTextReview,
        fetchImpl: async (url, options) => {
          const response = await fetchImpl(url, {
            ...options,
            signal: args.signal
              ? globalThis.AbortSignal.any([options.signal, args.signal])
              : options.signal,
            headers: { ...options.headers, 'OpenAI-Project': projectId }
          });
          void Promise.resolve(
            onReceipt({
              outcome: 'headers_received',
              httpStatus: response.status,
              requestId: response.headers.get('x-request-id')
            })
          ).catch(() => {});
          if (!response.ok) return response;
          const body = await response.json();
          if (body.service_tier !== 'default')
            throw Error('AI_PROVIDER_OUTCOME_UNCONFIRMED');
          void Promise.resolve(
            onReceipt({
              outcome: 'terminal_receipt',
              httpStatus: response.status,
              responseId: body.id,
              requestId: response.headers.get('x-request-id'),
              model: body.model,
              serviceTier: body.service_tier,
              status: body.status,
              usage: body.usage
            })
          ).catch(() => {});
          return { ok: true, json: async () => body };
        }
      }).generate(args)
  };
}

// Metadata-only completion after a known terminal receipt. It never dispatches
// or refunds an unknown outcome. The host uses a separately bounded DB client
// so a client disconnect/interactive deadline cannot cancel financial cleanup.
export function createTrialReceiptRecorder({
  scope,
  serviceClient,
  onStage = () => {},
  now = Date.now
}) {
  let receipt = null;
  let known = null;
  let settlement = null;
  function settle(args) {
    if (
      !known ||
      args.p_reservation_id !== known.id ||
      args.p_charged_micros !== known.charge
    ) {
      throw Error('AI_INVALID_SETTLEMENT');
    }
    // Cache rejection too: no automatic retry on an uncertain RPC result.
    settlement ??= Promise.resolve().then(async () => {
      onStage('settlement');
      const began = now();
      try {
        const r = await serviceClient.rpc('novelight_ai_settle_usage', args);
        if (r.error || r.data !== true)
          throw Error('AI_SETTLEMENT_UNAVAILABLE');
        return r;
      } finally {
        onStage('settlement', null, now() - began);
      }
    });
    return settlement;
  }
  return {
    get receipt() {
      return receipt;
    },
    settle,
    async record(raw) {
      onStage('receipt');
      const terminal = raw.outcome === 'terminal_receipt';
      const usage = raw.usage;
      const input = usage?.input_tokens;
      const output = usage?.output_tokens;
      const details = usage?.input_tokens_details;
      const cached =
        details?.cached_tokens === undefined && input < 1024
          ? 0
          : details?.cached_tokens;
      const written =
        details?.cache_write_tokens === undefined
          ? null
          : details.cache_write_tokens;
      const split = details?.cache_write_tokens_details;
      if (
        terminal &&
        (!/^resp_[A-Za-z0-9_-]{1,150}$/.test(raw.responseId || '') ||
          raw.model !== scope.model ||
          raw.status !== 'completed' ||
          raw.serviceTier !== 'default' ||
          output > scope.maxOutputTokens ||
          (usage?.total_tokens !== undefined &&
            usage.total_tokens !== input + output) ||
          (details !== undefined &&
            (!details ||
              typeof details !== 'object' ||
              Array.isArray(details))) ||
          details?.cache_write_tokens === null ||
          (split !== undefined &&
            (split?.ttl_30m_tokens !== written ||
              split?.ttl_12h_tokens !== 0 ||
              written === null)))
      )
        throw Error('AI_PROVIDER_OUTCOME_UNCONFIRMED');
      const requestId = /^req_[A-Za-z0-9_-]{1,150}$/.test(raw.requestId || '')
        ? raw.requestId
        : null;
      const candidate = terminal
        ? {
            outcome: 'terminal_receipt',
            responseId: raw.responseId,
            requestId,
            model: raw.model,
            serviceTier: raw.serviceTier,
            inputTokens: input,
            outputTokens: output,
            cachedInputTokens: cached,
            cacheWriteTokens: written
          }
        : {
            outcome: 'headers_received',
            requestId,
            httpStatus: Number.isInteger(raw.httpStatus) ? raw.httpStatus : null
          };
      // Reject ambiguous or overlapping counts before saving a terminal
      // receipt or settling. The existing reservation stays fully held.
      if (terminal) trialUsageNanoUsd(candidate);
      receipt = candidate;
      const began = now();
      const saved = await serviceClient
        .from('novelight_ai_usage_requests')
        .update({ trial_receipt: receipt })
        .eq('actor_id', scope.actorId)
        .eq(
          'request_hash',
          hash({
            actorId: scope.actorId,
            operationId: scope.operationId.toLowerCase()
          })
        )
        .eq('dispatch_claimed', true)
        .eq('status', 'reserved')
        .select('id')
        .maybeSingle();
      onStage('receipt', null, now() - began);
      if (saved.error || !saved.data) throw Error('AI_RECEIPT_UNAVAILABLE');
      if (!terminal) {
        onStage('provider');
        return;
      }
      const charge = Number(
        (BigInt(input) * BigInt(scope.inputMicrosPerMillion) +
          BigInt(output) * BigInt(scope.outputMicrosPerMillion) +
          999999n) /
          1000000n
      );
      if (
        !Number.isSafeInteger(charge) ||
        charge < 0 ||
        charge > scope.capMicros
      )
        throw Error('AI_INVALID_SETTLEMENT');
      known = { id: saved.data.id, charge };
      await settle({ p_reservation_id: known.id, p_charged_micros: charge });
      // Financial completion is not text normalization/validator completion.
      // Restore the phase so an empty/invalid answer is not blamed on the RPC.
      onStage('provider_validation');
    }
  };
}
