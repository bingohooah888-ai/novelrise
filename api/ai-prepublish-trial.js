import {
  applyAdminSecurityHeaders,
  isSameOriginRequest
} from './_lib/admin-auth.js';
import { createOfflineOwnerSessionCheck } from './_lib/ai/owner-session-evidence.js';
import { createOfflinePrivateSessionReader } from './_lib/ai/owner-private-session-reader.js';
import {
  createPrepublishTrial,
  createTrialOpenAiProvider,
  createTrialReceiptRecorder,
  resolvePrepublishTrial,
  TRIAL_TIMING,
  STAGING
} from './_lib/ai/prepublish-trial.js';

import { operationHash } from './_lib/ai/prepublish-trial-provider.js';

// Read-only discovery. Never advertise a grant that is already consumed
// or blocked by another unapproved reservation. The locked reserve/claim RPCs remain
// authoritative for racing POSTs, including across separate workers.
export async function inspectTrialAdmission(service, scope) {
  const requestHash = operationHash(scope.actorId, scope.operationId);
  const count = () =>
    service
      .from('novelight_ai_usage_requests')
      .select('id', { head: true, count: 'exact' });
  const [allowed, used] = await Promise.all([
    service.rpc('novelight_ai_trial_allowed', {
      p_actor_id: scope.actorId,
      p_feature_key: scope.featureKey,
      p_work_id: scope.workId,
      p_request_hash: requestHash,
      p_ceiling_micros: scope.capMicros
    }),
    count().eq('actor_id', scope.actorId).eq('request_hash', requestHash)
  ]);
  if (allowed.error || allowed.data !== true || used.error || used.count !== 0)
    throw Error('AI_TRIAL_UNAVAILABLE');
}

const STAGES = new Set([
  'configuration',
  'authorization',
  'reservation',
  'claim',
  'provider',
  'provider_validation',
  'receipt',
  'settlement',
  'finalization',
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
export function trialFailureDiagnostic(stage, error, elapsedMs, timings = []) {
  const code = error?.code ?? error?.message;
  return {
    event: 'novelight_prepublish_trial_failed',
    stage: STAGES.has(stage) ? stage : 'configuration',
    code: CODES.has(code) ? code : 'AI_TRIAL_UNAVAILABLE',
    elapsedMs:
      Number.isSafeInteger(elapsedMs) && elapsedMs >= 0
        ? Math.min(elapsedMs, 3600000)
        : null,
    timings: timings
      .slice(-64)
      .filter(
        (x) =>
          STAGES.has(x.stage) &&
          Number.isSafeInteger(x.elapsedMs) &&
          x.elapsedMs >= 0 &&
          x.elapsedMs <= 85000
      )
      .map((x) => ({ stage: x.stage, elapsedMs: x.elapsedMs }))
  };
}

export function createPrepublishTrialHandler({
  env = process.env,
  createClientImpl = null,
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
              globalThis.AbortSignal.timeout(TRIAL_TIMING.dbMs)
            ])
          })
      }
    };
    let stage = 'configuration';
    let failure = null;
    let pendingReceipt = null;
    const started = now();
    const absoluteDeadlineMs = Math.min(
      started + TRIAL_TIMING.totalMs,
      Date.parse(scope.expiresAt)
    );
    const timings = [];
    const onStage = (name, error, elapsedMs) => {
      if (Number.isSafeInteger(elapsedMs)) {
        if (STAGES.has(name) && timings.length < 64)
          timings.push({ stage: name, elapsedMs });
        return;
      }
      if (STAGES.has(name)) stage = name;
      // Keep the first precise failure when outer layers intentionally mask it.
      if (error && !failure)
        failure = trialFailureDiagnostic(stage, error, now() - started);
    };
    try {
      // Keep the existing SDK as the real default. Injected offline boundaries
      // do not load an unused SDK, and default-OFF requests need no client.
      const clientFactory =
        createClientImpl ||
        (await import('@supabase/supabase-js')).createClient;
      const author = clientFactory(STAGING, env.SUPABASE_PUBLISHABLE_KEY, {
        ...options,
        global: {
          ...options.global,
          headers: { Authorization: 'Bearer ' + token }
        }
      });
      const service = clientFactory(STAGING, env.SUPABASE_SECRET_KEY, options);
      const financial = clientFactory(STAGING, env.SUPABASE_SECRET_KEY, {
        ...options,
        global: {
          fetch: (url, args) =>
            fetchImpl(url, {
              ...args,
              signal: globalThis.AbortSignal.timeout(TRIAL_TIMING.dbMs)
            })
        }
      });
      const recorder = createTrialReceiptRecorder({
        scope,
        serviceClient: financial,
        onStage,
        now
      });
      const readExistingSession = createOfflinePrivateSessionReader({
        lookupOneSession: async ({ sessionId, actorId }) => {
          const r = await service.rpc('novelight_ai_session_exists', {
            p_session_id: sessionId,
            p_actor_id: actorId
          });
          if (r.error) throw Error('AI_ACCESS_DENIED');
          return r.data === true;
        }
      });
      const authorizeOwner = async (bearer) => {
        // One fresh observation per boundary, never shared with GET, another
        // request, dispatch or result delivery. Only the two pinned IDs are
        // read with the user's JWT/RLS; no title, catalog or manuscript.
        const [identity, verified, novel, episode] = await Promise.all([
          author.auth.getUser(bearer),
          author.auth.getClaims(bearer),
          author
            .from('novels')
            .select('id,user_id')
            .eq('id', scope.workId)
            .eq('user_id', scope.actorId)
            .maybeSingle(),
          author
            .from('episodes')
            .select('id,novel_id,user_id,status')
            .eq('id', scope.episodeId)
            .eq('novel_id', scope.workId)
            .eq('user_id', scope.actorId)
            .maybeSingle()
        ]);
        if (
          identity.error ||
          identity.data?.user?.id !== scope.actorId ||
          identity.data.user.app_metadata?.internal_e2e !== true ||
          verified.error ||
          verified.data?.claims?.iss !== STAGING + '/auth/v1' ||
          novel.error ||
          novel.data?.id !== scope.workId ||
          novel.data.user_id !== scope.actorId ||
          episode.error ||
          episode.data?.id !== scope.episodeId ||
          episode.data.novel_id !== scope.workId ||
          episode.data.user_id !== scope.actorId ||
          !['draft', 'published'].includes(episode.data.status)
        )
          throw Error('AI_ACCESS_DENIED');
        // The signature result above belongs only to this boundary. Recheck
        // expiry and the private session AFTER the reads before releasing any
        // input/result or permitting reserve/dispatch. Revocation fails closed.
        const checkSession = createOfflineOwnerSessionCheck({
          verifySignedClaims: async () => verified,
          readExistingSession,
          nowEpochSeconds: () => Math.floor(now() / 1000)
        });
        const session = await checkSession({
          bearerToken: bearer,
          actorId: scope.actorId,
          novelId: scope.workId
        });
        return session?.active === true;
      };
      const provider = createTrialOpenAiProvider({
        apiKey: env.NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY,
        projectId: scope.providerProjectId,
        fetchImpl,
        onReceipt: (raw) => {
          // Serialize header and terminal metadata, but never make Provider
          // network completion await DB I/O. A retained rejection is not retried.
          pendingReceipt = (pendingReceipt || Promise.resolve()).then(() =>
            recorder.record(raw)
          );
          void pendingReceipt.catch((error) => {
            onStage(null, error);
          });
          return pendingReceipt;
        }
      });
      const trial = createPrepublishTrial({
        scope,
        authorizeOwner,
        serviceClient: service,
        provider,
        settleUsage: async (args) => {
          await pendingReceipt;
          return recorder.settle(args);
        },
        onStage,
        now,
        absoluteDeadlineMs
      });
      onStage('authorization');
      if (req.method === 'GET') {
        let timer;
        try {
          const result = await Promise.race([
            trial.inspect(token).then(async (info) => {
              await inspectTrialAdmission(service, scope);
              return info;
            }),
            new Promise((_, reject) => {
              timer = globalThis.setTimeout(
                () => reject(Error('AI_EXECUTION_INTERRUPTED')),
                Math.max(
                  1,
                  Math.min(TRIAL_TIMING.prepareMs, absoluteDeadlineMs - now())
                )
              );
            })
          ]);
          if (controller.signal.aborted || now() >= absoluteDeadlineMs)
            throw Error('AI_EXECUTION_INTERRUPTED');
          return res.status(200).json(result);
        } finally {
          globalThis.clearTimeout(timer);
        }
      }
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
      // Never turn a caller-supplied ID into a new ledger identity.
      if (body.operationId !== scope.operationId)
        return fail(403, 'AI_ACCESS_DENIED');
      const result = await trial.execute(
        token,
        scope.operationId,
        body.selection,
        () => !controller.signal.aborted,
        controller.signal
      );
      onStage('response');
      if (controller.signal.aborted || now() >= absoluteDeadlineMs)
        throw Error('AI_EXECUTION_INTERRUPTED');
      logDiagnostic({
        ...trialFailureDiagnostic('response', null, now() - started, timings),
        event: 'novelight_prepublish_trial_completed',
        code: 'AI_TRIAL_COMPLETED'
      });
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
                TRIAL_TIMING.cleanupMs
              );
            })
          ]);
        } catch (receiptError) {
          onStage(null, receiptError);
        } finally {
          globalThis.clearTimeout(timer);
        }
      }
      const event = {
        ...(failure || trialFailureDiagnostic(stage, error, now() - started)),
        timings: trialFailureDiagnostic(stage, error, now() - started, timings)
          .timings
      };
      logDiagnostic(event);
      return fail(
        event.stage === 'authorization' ? 403 : 503,
        'AI_TRIAL_UNAVAILABLE'
      );
    }
  };
}
export default createPrepublishTrialHandler();
