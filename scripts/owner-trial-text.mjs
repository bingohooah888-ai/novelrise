import { continuationBudget } from './owner-local-reservation.mjs';
// Local host only. There is no HTTP handler and the input-only launcher has no
// path to arm this host. A separate, current, service-owned scope is mandatory.
import {
  evaluationMode,
  evaluationSource,
  readEvaluation
} from './owner-local-evaluation.mjs';
import { fixtureRequest, fixtureSource } from './owner-trial-fixtures.mjs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import {
  fixtureRole,
  ownerRequest,
  openOwnerInputs,
  readBudget
} from './owner-trial-hub.mjs';
import { createOfflineConnectedReview } from '../api/_lib/ai/offline-connected-review.js';
import {
  createSupabaseAiBudget,
  createSupabaseAiAudit
} from '../api/_lib/ai/supabase-store.js';
import { ANALYTICS_PROJECT } from '../api/_lib/ai/isolated-text-delegation.js';
import {
  STAGING,
  TRIAL_CAP_MICROS,
  TRIAL_TIMING,
  TRIAL_MAX_INPUT_TOKENS,
  createTrialReceiptRecorder,
  createTrialOpenAiProvider
} from '../api/_lib/ai/prepublish-trial.js';
import {
  operationHash,
  LOCAL_DRAFT,
  createExistingClaimVerifier
} from '../api/_lib/ai/prepublish-trial-provider.js';

const requireTrue = (value) => {
  if (value !== true) throw Error('OWNER_TEXT_STOP');
};
const digest = (s) => createHash('sha256').update(s).digest('hex');
const pricing = {
  inputMicrosPerMillion: 254100000,
  outputMicrosPerMillion: 457380000,
  maxOutputTokens: 4096,
  maxInputTokens: TRIAL_MAX_INPUT_TOKENS
};
export function sessionSha(cover = false) {
  return localSha(true, cover);
}
function localSha(session = false, cover = false) {
  const env = process.env;
  requireTrue(
    env.NOVELIGHT_LOCAL_OWNER_TEXT ===
      (session ? 'approved-session' : 'approved-once') &&
      (!session || !env.NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY) &&
      !env.VERCEL &&
      !env.VERCEL_ENV &&
      !env.SUPABASE_URL &&
      !env.NOVELIGHT_STAGING_SUPABASE_URL &&
      !env.NODE_OPTIONS &&
      !env.NOVELIGHT_LOCAL_PREPUBLISH &&
      (cover
        ? session && env.NOVELIGHT_LOCAL_EVIDENCE === 'local-image-one-shot'
        : !env.NOVELIGHT_LOCAL_EVIDENCE) &&
      env.NODE_TLS_REJECT_UNAUTHORIZED !== '0' &&
      !['production', 'staging'].includes(env.NODE_ENV) &&
      [
        'ENABLED',
        'REVIEW_ENABLED',
        'ADMIN_PREVIEW_ENABLED',
        '020705_ONE_SHOT_ENABLED',
        'TEXT_EXECUTION_ENABLED'
      ].every((k) => env['NOVELIGHT_AI_' + k] === 'false')
  );
  const git = (...args) =>
    execFileSync('git', args, {
      encoding: 'utf8',
      windowsHide: true,
      cwd: fileURLToPath(new URL('../', import.meta.url))
    }).trim();
  requireTrue(
    !git(
      'status',
      '--porcelain',
      '--',
      'api',
      'scripts',
      'novelight-ai-review-result.js',
      'novelight-thumbnail-composer.js',
      'package.json',
      'package-lock.json'
    )
  );
  return git('rev-parse', 'HEAD');
}
export function checkWindow(grant, feature, sha, now) {
  const issued = Date.parse(grant?.issued_at),
    expires = Date.parse(grant?.expires_at),
    checked = Date.parse(grant?.usage_checked_at);
  requireTrue(
    grant?.target === 'local-owner-text-v1' &&
      grant.feature_key === feature &&
      /^[a-f0-9]{40}$/.test(sha) &&
      grant.sha === sha &&
      grant.model === 'gpt-5.6-luna' &&
      grant.provider_project_id === ANALYTICS_PROJECT &&
      grant.provider_prerequisites_verified === true &&
      grant.work_id === LOCAL_DRAFT.workId &&
      grant.episode_id === LOCAL_DRAFT.episodeId &&
      grant.cap_micros === TRIAL_CAP_MICROS &&
      /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
        grant.operation_id
      ) &&
      grant.request_hash ===
        operationHash(grant.actor_id, grant.operation_id) &&
      issued <= now &&
      now < expires &&
      expires - issued <= 600000 &&
      checked <= now &&
      now - checked <= 600000
  );
  const role = fixtureRole(feature);
  if (role) {
    requireTrue(
      !!grant.batch_id &&
        grant.fixture_role === role &&
        grant.synthetic_only === true
    );
    return fixtureRequest(feature);
  }
  requireTrue(!grant.synthetic_only && !grant.fixture_role);
  return ownerRequest(feature);
}

// The router bounds prepareDispatch after claim, before the provider clock.
// A failed, expired or consumed check must never arm another send.
export function evaluationDispatch(check, generate) {
  let checked = false,
    ready = null;
  return {
    async prepareDispatch(args) {
      requireTrue(!checked);
      checked = true;
      await check(args);
      requireTrue(
        !args.signal?.aborted && Date.now() < args.dispatchDeadlineMs
      );
      ready = { ...args };
    },
    generate(args) {
      const pinned = ready;
      ready = null;
      requireTrue(
        !!pinned &&
          isDeepStrictEqual(args, {
            ...pinned,
            timeoutMs: args.timeoutMs,
            dispatchDeadlineMs: args.dispatchDeadlineMs
          })
      );
      return generate(args);
    }
  };
}

export async function executeOwnerText({
  service,
  feature,
  confirmedOperation,
  continuation,
  sessionKey,
  fixtureContents,
  signal,
  ...host
}) {
  const session = sessionKey !== undefined;
  const sha = localSha(session),
    actor = host.actor,
    key = session ? sessionKey : process.env.NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY;
  requireTrue(
    service.supabaseUrl === STAGING &&
      host.client.supabaseUrl === STAGING &&
      digest(actor) ===
        'd67f8174e98f0df7e13e2341d3a40e24bd782f65acff77ae25f73686f960dccd' &&
      signal instanceof globalThis.AbortSignal &&
      !signal.aborted &&
      /^sk-proj-/.test(key || '') &&
      host.active() === true
  );
  const load = async () => {
    const r = await service.rpc('novelight_ai_trial_scope');
    requireTrue(!r.error && !!r.data);
    return r.data;
  };
  const grant = await load();
  if (continuation) {
    requireTrue(session && isDeepStrictEqual(continuation.grant, grant));
    await continuation.check();
  } else requireTrue(session ? !!grant.batch_id : !grant.batch_id);
  const request = continuation
    ? continuation.request
    : checkWindow(grant, feature, sha, Date.now());
  const operationId = grant.operation_id;
  requireTrue(
    confirmedOperation === operationId &&
      Date.parse(grant.expires_at) - Date.now() >=
        TRIAL_TIMING.totalMs + TRIAL_TIMING.cleanupMs
  );
  const end = Date.now() + TRIAL_TIMING.totalMs;
  const active = () =>
    host.active() === true && !signal.aborted && Date.now() < end;
  const ctx = await openOwnerInputs({
    ...host,
    active,
    ledger: () =>
      continuation
        ? continuation.ledger(grant)
        : readBudget(service, actor, grant)
  });
  requireTrue(
    ctx.first.sessionId === grant.session_id &&
      (continuation
        ? ctx.plan.enabled === false
        : ctx.plan.alternatives.includes(feature)) &&
      grant.prior_nano_usd === ctx.state.prior &&
      grant.remaining_nano_usd === ctx.state.remaining
  );
  const evaluation =
    evaluationMode && continuation
      ? evaluationSource(await readEvaluation(service, grant), request, () =>
          requireTrue(active())
        )
      : null;
  const { auth, readers } =
    evaluation ||
    (fixtureRole(feature)
      ? fixtureSource(
          feature,
          fixtureContents,
          () => requireTrue(active()),
          continuation?.synthetic
        )
      : { auth: { token: host.nonce }, readers: { owner: ctx.owner } });
  const prepared = await createOfflineConnectedReview(readers).prepare(
    request,
    auth
  );
  if (continuation)
    requireTrue(continuation.inputHash === prepared.requestHash);
  const check = async () => {
    requireTrue(active());
    await ctx.check();
    await ctx.fixture();
    requireTrue(isDeepStrictEqual(grant, await load()) && active());
    if (continuation) await continuation.check();
    else checkWindow(grant, feature, sha, Date.now());
  };
  const scope = {
    actorId: actor,
    operationId,
    featureKey: feature,
    workId: grant.work_id,
    model: grant.model,
    capMicros: grant.cap_micros,
    requestHash: grant.request_hash,
    ...pricing
  };
  const claim = createExistingClaimVerifier({ serviceClient: service });
  const recorder = createTrialReceiptRecorder({
    scope,
    serviceClient: service
  });
  let phase = 'authorization',
    failurePhase,
    sentAt,
    transport,
    httpStatus;
  let pending = Promise.resolve(),
    sent = false;
  const provider = createTrialOpenAiProvider({
    apiKey: key,
    projectId: ANALYTICS_PROJECT,
    onReceipt(raw) {
      if (Number.isInteger(raw.httpStatus)) httpStatus = raw.httpStatus;
      pending = pending.then(() => recorder.record(raw));
      return pending;
    },
    fetchImpl(url, opts) {
      requireTrue(
        !sent &&
          active() &&
          url === 'https://api.openai.com/v1/responses' &&
          opts.method === 'POST'
      );
      sent = true;
      sentAt = Date.now();
      transport = opts.signal;
      return fetch(url, {
        ...opts,
        redirect: 'error',
        signal: globalThis.AbortSignal.any([
          signal,
          ...(opts.signal ? [opts.signal] : [])
        ])
      });
    }
  });
  const verifyDispatch = async (args) => {
    requireTrue(
      !sent &&
        args.requestId === grant.request_hash &&
        args.system === prepared.prompt.system &&
        args.user === prepared.prompt.user &&
        args.model === grant.model &&
        args.maxOutputTokens === 4096 &&
        args.terminalReceiptRequired === true
    );
    await check();
    if (evaluation) await readEvaluation(service, grant);
    requireTrue(
      localSha(session) === sha &&
        (await claim(scope)) &&
        active() &&
        !args.signal?.aborted
    );
  };
  const dispatch = (args) => {
    requireTrue(!sent && active() && !args.signal?.aborted);
    const timeoutMs = Math.min(
      args.timeoutMs,
      end - Date.now(),
      args.dispatchDeadlineMs - Date.now()
    );
    requireTrue(Number.isSafeInteger(timeoutMs) && timeoutMs > 0);
    return provider.generate({ ...args, timeoutMs });
  };
  const guarded = evaluation
    ? evaluationDispatch(verifyDispatch, dispatch)
    : {
        async generate(args) {
          await verifyDispatch(args);
          return dispatch(args);
        }
      };
  const budget = continuation
    ? continuationBudget({
        service,
        access: continuation.access,
        authorize: host.authorize,
        active,
        ledger: continuation.ledger,
        sha,
        feature,
        digest: continuation.digest,
        waitForReceipt: () => pending,
        recorder
      })
    : createSupabaseAiBudget({
        serviceClient: {
          from: service.from.bind(service),
          async rpc(name, args) {
            if (name === 'novelight_ai_settle_usage') {
              await pending;
              return recorder.settle(args);
            }
            requireTrue(
              active() &&
                args.p_feature_key === feature &&
                args.p_request_hash === grant.request_hash &&
                args.p_actor_id === actor &&
                args.p_work_id === grant.work_id
            );
            if (name === 'novelight_ai_reserve_usage') {
              requireTrue(args.p_ceiling_micros <= TRIAL_CAP_MICROS);
              return service.rpc('novelight_ai_reserve_trial', {
                ...args,
                p_ceiling_micros: TRIAL_CAP_MICROS
              });
            }
            requireTrue(name === 'novelight_ai_claim_dispatch');
            return service.rpc('novelight_ai_claim_trial', args);
          }
        }
      });
  const flow = createOfflineConnectedReview(readers, {
    enabled: true,
    externalProcessingApproved: true,
    expectedSourceHash: prepared.requestHash,
    async resolveScope(r, a) {
      requireTrue(isDeepStrictEqual(r, request) && isDeepStrictEqual(a, auth));
      await check();
      return {
        principal: { id: actor },
        workId: scope.workId,
        revision: prepared.requestHash
      };
    },
    budget,
    audit: createSupabaseAiAudit({ serviceClient: service }),
    providers: { openai: guarded },
    routes: {
      [feature]: [
        {
          provider: 'openai',
          model: grant.model,
          ...pricing,
          timeoutMs: TRIAL_TIMING.providerMs,
          priceValidUntil: grant.expires_at
        }
      ]
    },
    onStage(name, error, elapsed) {
      if (error) failurePhase ??= phase;
      else if (name && elapsed === undefined) phase = name;
    },
    timing: { ...TRIAL_TIMING, absoluteDeadlineMs: end }
  });
  try {
    const result = await flow.execute(request, auth, {
      operationId,
      signal,
      isCurrent: active
    });
    await pending;
    await check();
    if (evaluation) await readEvaluation(service, grant);
    requireTrue(sent && recorder.receipt?.outcome === 'terminal_receipt');
    return result;
  } catch (error) {
    // Only fixed stage labels and transport metadata, never payloads or errors.
    if (evaluation)
      console.log(
        JSON.stringify({
          stoppedAt: failurePhase ?? 'delivery',
          fetchStarted: sent,
          httpStatus,
          sinceFetchMs: sent ? Date.now() - sentAt : null,
          transportTimeout: transport?.reason?.name === 'TimeoutError',
          cancelled: signal.aborted
        })
      );
    throw error;
  } finally {
    await pending;
  }
}
