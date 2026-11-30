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
  resolvePrepublishTrial,
  STAGING
} from './_lib/ai/prepublish-trial.js';
import { operationHash } from './_lib/ai/prepublish-trial-provider.js';

export function createPrepublishTrialHandler({
  env = process.env,
  createClientImpl = createClient,
  fetchImpl = globalThis.fetch,
  now = Date.now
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
    let receipt = null;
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
        onReceipt: async (raw) => {
          const usage = raw.usage;
          receipt = {
            outcome: 'headers_received',
            httpStatus: Number.isInteger(raw.httpStatus)
              ? raw.httpStatus
              : null,
            requestId: String(raw.requestId || '').slice(0, 200)
          };
          if (raw.outcome === 'terminal_receipt') {
            if (
              !/^resp_[A-Za-z0-9_-]{1,150}$/.test(raw.responseId || '') ||
              raw.model !== scope.model ||
              raw.status !== 'completed' ||
              !Number.isSafeInteger(usage?.input_tokens) ||
              !Number.isSafeInteger(usage?.output_tokens)
            )
              throw Error('AI_PROVIDER_OUTCOME_UNCONFIRMED');
            receipt = {
              outcome: 'terminal_receipt',
              responseId: raw.responseId,
              requestId: String(raw.requestId || '').slice(0, 200),
              model: raw.model,
              serviceTier: raw.serviceTier,
              inputTokens: usage.input_tokens,
              outputTokens: usage.output_tokens,
              cachedInputTokens: usage.input_tokens_details?.cached_tokens ?? 0,
              cacheWriteTokens:
                usage.input_tokens_details?.cache_write_tokens ?? null
            };
          }
          const saved = await service
            .from('novelight_ai_usage_requests')
            .update({ trial_receipt: receipt })
            .eq('actor_id', scope.actorId)
            .eq('request_hash', operationHash(scope.actorId, scope.operationId))
            .eq('dispatch_claimed', true)
            .eq('status', 'reserved')
            .select('id')
            .maybeSingle();
          if (saved.error || !saved.data) throw Error('AI_RECEIPT_UNAVAILABLE');
        }
      });
      const trial = createPrepublishTrial({
        scope,
        ownerReader,
        verifyActor,
        serviceClient: service,
        provider,
        now
      });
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
      return res.status(200).json({
        ...result,
        trial: { fixtureOnly: true, operationId: scope.operationId, receipt }
      });
    } catch {
      return fail(403, 'AI_TRIAL_UNAVAILABLE');
    }
  };
}
export default createPrepublishTrialHandler();
