import { createClient } from '@supabase/supabase-js';
import {
  applyAdminSecurityHeaders,
  isSameOriginRequest
} from './_lib/admin-auth.js';
import { createOfflineOwnerEvidenceReader } from './_lib/ai/offline-evidence-review.js';
import { createOfflineOwnerSessionCheck } from './_lib/ai/owner-session-evidence.js';
import { createOfflinePrivateSessionReader } from './_lib/ai/owner-private-session-reader.js';
import {
  createPrepublishTrial,
  createTrialOpenAiProvider,
  createTrialReceiptRecorder,
  resolvePrepublishTrial,
  STAGING
} from './_lib/ai/prepublish-trial.js';

const STAGES = new Set([
  'configuration',
  'authorization',
  'reservation',
  'claim',
  'provider',
  'provider_validation',
  'receipt',
  'settlement',
  'audit',
  'validator',
  'response'
]);
const CODES = new Set([
  'AI_ACCESS_DENIED',
  'AI_EXECUTION_INTERRUPTED',
  'AI_TRIAL_SCOPE_DENIED',
  'AI_BUDGET_DENIED',
  'AI_DISPATCH_DENIED',
  'AI_PROVIDER_OUTCOME_UNCONFIRMED',
  'AI_RECEIPT_UNAVAILABLE',
  'AI_SETTLEMENT_UNAVAILABLE',
  'AI_INVALID_SETTLEMENT',
  'AI_STORAGE_UNAVAILABLE',
  'AI_NETWORK_UNAVAILABLE',
  'AI_PROVIDER_INVALID_RESPONSE',
  'AI_EMPTY_RESPONSE',
  'AI_PROVIDER_REJECTED',
  'AI_PROVIDER_TEMPORARY_FAILURE'
]);

// Exported for regression tests. No arbitrary message/stack/body reaches logs.
export function trialFailureDiagnostic(stage, error, elapsedMs) {
  const code = error?.code ?? error?.message;
  return {
    event: 'novelight_prepublish_trial_failed',
    stage: STAGES.has(stage) ? stage : 'configuration',
    code: CODES.has(code) ? code : 'AI_TRIAL_UNAVAILABLE',
    elapsedMs:
      Number.isSafeInteger(elapsedMs) && elapsedMs >= 0
        ? Math.min(elapsedMs, 3600000)
        : null
  };
}

export function createPrepublishTrialHandler({
  env = process.env,
  createClientImpl = createClient,
  fetchImpl = globalThis.fetch,
  now = Date.now,
  logDiagnostic = (event) => console.error(JSON.stringify(event))
} = {}) {
  return async (req, res) => {
    applyAdminSecurityHeaders(res);
    res.setHeader('Cache-Control', 'no-store');
    const fail = (status, error) => res.status(status).json({ error });
    let scope;
    try {
      scope = resolvePrepublishTrial(env, now());
    } catch {
      return fail(503, 'AI_TRIAL_UNAVAILABLE');
    }
    if (!scope) return fail(404, 'AI_TRIAL_DISABLED');
    if (!['GET', 'POST'].includes(req.method)) {
      res.setHeader('Allow', 'GET, POST');
      return fail(405, 'METHOD_NOT_ALLOWED');
    }
    if (
      !isSameOriginRequest(req) ||
      req.headers?.['x-novelight-prepublish-trial'] !== '1' ||
      (req.method === 'POST' && typeof req.headers?.origin !== 'string') ||
      req.headers?.host !== env.VERCEL_URL
    )
      return fail(403, 'AI_ACCESS_DENIED');
    const token = /^Bearer (\S{16,4096})$/.exec(
      req.headers?.authorization || ''
    )?.[1];
    if (!token) return fail(401, 'AI_ACCESS_DENIED');
    if (
      !String(env.SUPABASE_SECRET_KEY || '').startsWith('sb_secret_') ||
      !String(env.SUPABASE_PUBLISHABLE_KEY || '').startsWith(
        'sb_publishable_'
      ) ||
      env.SUPABASE_PUBLISHABLE_KEY !==
        env.NOVELIGHT_STAGING_SUPABASE_PUBLISHABLE_KEY ||
      !env.NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY
    )
      return fail(503, 'AI_TRIAL_UNAVAILABLE');
    const controller = new globalThis.AbortController();
    req.on?.('aborted', () => controller.abort());
    const options = {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
      },
      global: {
        fetch: (url, args) =>
          fetchImpl(url, {
            ...args,
            signal: globalThis.AbortSignal.any([
              controller.signal,
              globalThis.AbortSignal.timeout(25000)
            ])
          })
      }
    };
    let stage = 'configuration';
    let failure = null;
    let pendingReceipt = null;
    const started = now();
    const onStage = (name, error) => {
      if (STAGES.has(name)) stage = name;
      // Keep the first precise failure when outer layers intentionally mask it.
      if (error && !failure)
        failure = trialFailureDiagnostic(stage, error, now() - started);
    };
    try {
      const author = createClientImpl(STAGING, env.SUPABASE_PUBLISHABLE_KEY, {
        ...options,
        global: {
          ...options.global,
          headers: { Authorization: 'Bearer ' + token }
        }
      });
      const service = createClientImpl(
        STAGING,
        env.SUPABASE_SECRET_KEY,
        options
      );
      const financial = createClientImpl(STAGING, env.SUPABASE_SECRET_KEY, {
        ...options,
        global: {
          fetch: (url, args) =>
            fetchImpl(url, {
              ...args,
              signal: globalThis.AbortSignal.timeout(3000)
            })
        }
      });
      const recorder = createTrialReceiptRecorder({
        scope,
        serviceClient: financial,
        onStage
      });
      const checkSession = createOfflineOwnerSessionCheck({
        nowEpochSeconds: () => Math.floor(now() / 1000),
        verifySignedClaims: async (bearer) => {
          const r = await author.auth.getClaims(bearer);
          if (r?.data?.claims?.iss !== STAGING + '/auth/v1')
            throw Error('AI_ACCESS_DENIED');
          return r;
        },
        readExistingSession: createOfflinePrivateSessionReader({
          lookupOneSession: async ({ sessionId, actorId }) => {
            const r = await service.rpc('novelight_ai_session_exists', {
              p_session_id: sessionId,
              p_actor_id: actorId
            });
            if (r.error) throw Error('AI_ACCESS_DENIED');
            return r.data === true;
          }
        })
      });
      const ownerReader = createOfflineOwnerEvidenceReader({
        verifyUser: (bearer) => author.auth.getUser(bearer),
        createAuthorClient: async () => author,
        checkSession,
        nowEpochSeconds: () => Math.floor(now() / 1000)
      });
      const verifyActor = async (bearer) => {
        const r = await author.auth.getUser(bearer);
        if (r.error || r.data?.user?.app_metadata?.internal_e2e !== true)
          throw Error('AI_ACCESS_DENIED');
        return r.data.user.id;
      };
      const provider = createTrialOpenAiProvider({
        apiKey: env.NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY,
        projectId: scope.providerProjectId,
        fetchImpl,
        onReceipt: (raw) => {
          pendingReceipt = recorder.record(raw).catch((error) => {
            onStage(null, error);
            throw error;
          });
          return pendingReceipt;
        }
      });
      const trial = createPrepublishTrial({
        scope,
        ownerReader,
        verifyActor,
        serviceClient: service,
        provider,
        settleUsage: recorder.settle,
        onStage,
        now
      });
      onStage('authorization');
      if (req.method === 'GET')
        return res.status(200).json(await trial.inspect(token));
      if (
        !String(req.headers?.['content-type'] || '').startsWith(
          'application/json'
        )
      )
        return fail(400, 'AI_INVALID_INPUT');
      const body =
        typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      if (
        !body ||
        Array.isArray(body) ||
        Object.keys(body).sort().join(',') !== 'operationId,selection' ||
        Buffer.byteLength(JSON.stringify(body)) > 2048
      )
        return fail(400, 'AI_INVALID_INPUT');
      const result = await trial.execute(
        token,
        body.operationId,
        body.selection,
        () => !controller.signal.aborted,
        controller.signal
      );
      onStage('response');
      return res.status(200).json({
        ...result,
        trial: {
          fixtureOnly: true,
          operationId: scope.operationId,
          receipt: recorder.receipt
        }
      });
    } catch (error) {
      // A receipt already being recorded must finish before the response lets
      // the worker freeze. Only metadata DB work is awaited; never generation.
      // Each DB request has its own 3s bound; the total cleanup wait is bounded.
      if (pendingReceipt) {
        let timer;
        try {
          await Promise.race([
            pendingReceipt,
            new Promise((_, reject) => {
              timer = globalThis.setTimeout(
                () => reject(Error('AI_RECEIPT_UNAVAILABLE')),
                6500
              );
            })
          ]);
        } catch (receiptError) {
          onStage(null, receiptError);
        } finally {
          globalThis.clearTimeout(timer);
        }
      }
      const event =
        failure || trialFailureDiagnostic(stage, error, now() - started);
      logDiagnostic(event);
      return fail(
        event.stage === 'authorization' ? 403 : 503,
        'AI_TRIAL_UNAVAILABLE'
      );
    }
  };
}
export default createPrepublishTrialHandler();
