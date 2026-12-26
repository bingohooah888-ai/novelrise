// Default-OFF Staging host for all text contracts. Normal budget/STOP RPCs,
// real audience Readers and explicit source-bound consent; no trial grants.
import { randomUUID, createHash } from 'node:crypto';
import {
  applyAdminSecurityHeaders,
  isSameOriginRequest
} from './_lib/admin-auth.js';
import { AI_TEXT_CONTRACTS } from './_lib/ai/offline-connected-review.js';
import { aiReviewCode } from './_lib/ai/context.js';
import { requireAiFeature } from './_lib/ai/registry.js';
import { evaluateOwnerSessionEvidence } from './_lib/ai/owner-session-evidence.js';
import { createOfflinePrivateSessionReader } from './_lib/ai/owner-private-session-reader.js';
import {
  isolatedTextTarget,
  createIsolatedTextDelegation,
  accountingBearer
} from './_lib/ai/isolated-text-delegation.js';
import {
  createTextReaders,
  createTextExecution,
  TEXT_TIMING
} from './_lib/ai/text-execution.js';

const STAGING = 'https://wmlzjgvxgoyrovdhbqbg.supabase.co';
const UUID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const ACTOR =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const hash = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
const denied = () => {
  throw Error('AI_ACCESS_DENIED');
};
export function textHostEnabled(env = {}) {
  if (env.NOVELIGHT_AI_ISOLATED_TEXT_ENABLED === 'true') {
    try {
      return (
        env.NOVELIGHT_AI_TEXT_EXECUTION_ENABLED === 'true' &&
        Boolean(isolatedTextTarget(env))
      );
    } catch {
      return false;
    }
  }
  return (
    env.NOVELIGHT_AI_TEXT_EXECUTION_ENABLED === 'true' &&
    env.VERCEL_ENV === 'preview' &&
    env.VERCEL_GIT_COMMIT_REF === 'codex/ai-minimum-20261130' &&
    /^[a-f0-9]{40}$/.test(env.VERCEL_GIT_COMMIT_SHA || '') &&
    /^novelrise-[a-z0-9-]+\.vercel\.app$/.test(env.VERCEL_URL || '') &&
    env.SUPABASE_URL === STAGING &&
    env.NOVELIGHT_STAGING_SUPABASE_URL === STAGING
  );
}

// An expiring, operator-reviewed rollout/quote is separate from user consent.
// This does not grant ownership/admin/plan access or weaken normal SQL STOP.
export function resolveTextPolicy(env, featureKey, now = Date.now()) {
  const p = JSON.parse(env.NOVELIGHT_AI_TEXT_POLICY || 'null');
  if (
    !p ||
    p.providerPrerequisitesVerified !== true ||
    !Array.isArray(p.actorIds) ||
    !p.actorIds.length ||
    p.actorIds.length > 50 ||
    !p.actorIds.every((x) => ACTOR.test(x)) ||
    !Array.isArray(p.featureKeys) ||
    !p.featureKeys.includes(featureKey) ||
    !p.featureKeys.every((x) => Object.hasOwn(AI_TEXT_CONTRACTS, x)) ||
    !/^proj_[A-Za-z0-9]+$/.test(p.providerProjectId || '') ||
    !Number.isFinite(Date.parse(p.validUntil)) ||
    Date.parse(p.validUntil) <= now ||
    Date.parse(p.validUntil) - now > 3600000 ||
    p.model !== 'gpt-5.6-luna' ||
    p.capMicros !== 250000000 ||
    p.maxInputTokens !== 922000 ||
    p.maxOutputTokens !== 4096 ||
    !Number.isSafeInteger(p.inputMicrosPerMillion) ||
    p.inputMicrosPerMillion < 254100000 ||
    !Number.isSafeInteger(p.outputMicrosPerMillion) ||
    p.outputMicrosPerMillion < 457380000 ||
    (922000n * BigInt(p.inputMicrosPerMillion) +
      4096n * BigInt(p.outputMicrosPerMillion) +
      999999n) /
      1000000n >
      250000000n
  )
    denied();
  if (
    p.sourceNovelIds !== undefined &&
    (!Array.isArray(p.sourceNovelIds) ||
      !p.sourceNovelIds.length ||
      p.sourceNovelIds.length > 24 ||
      !p.sourceNovelIds.every(
        (id) => typeof id === 'string' && /^[1-9][0-9]{0,19}$/.test(id)
      ) ||
      new Set(p.sourceNovelIds).size !== p.sourceNovelIds.length)
  )
    denied();
  return p;
}

export function createAiTextReviewHandler({
  env = process.env,
  createClientImpl = null,
  createExecution = createTextExecution,
  now = Date.now,
  onStage = () => {},
  logDiagnostic = (event) => console.error(JSON.stringify(event))
} = {}) {
  return async function handler(req, res) {
    const startedAt = now();
    const absoluteDeadlineMs = startedAt + TEXT_TIMING.totalMs;
    applyAdminSecurityHeaders(res);
    const fail = (status, error) => res.status(status).json({ error });
    if (!textHostEnabled(env)) return fail(404, 'AI_DISABLED');
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return fail(405, 'METHOD_NOT_ALLOWED');
    }
    if (
      !req.headers?.origin ||
      !isSameOriginRequest(req) ||
      req.headers?.['x-novelight-text-review'] !== '1' ||
      !String(req.headers?.['content-type'] || '').startsWith(
        'application/json'
      )
    )
      return fail(403, 'AI_ACCESS_DENIED');
    const token = /^Bearer (\S{16,4096})$/.exec(
      req.headers?.authorization || ''
    )?.[1];
    if (!token) return fail(401, 'AI_ACCESS_DENIED');
    let connected = true;
    let phase = 'authorization';
    let failurePhase = null;
    let failureCode = null;
    const timings = {};
    const stages = new Set([
      'authorization',
      'prepare',
      'reservation',
      'claim',
      'provider',
      'receipt',
      'settlement',
      'audit',
      'review',
      'delivery',
      'provider_validation',
      'finalization',
      'validator',
      'response',
      'revalidation'
    ]);
    const safeErrors = new Set([
      'AI_EXECUTION_INTERRUPTED',
      'AI_NETWORK_UNAVAILABLE',
      'AI_PROVIDER_OUTCOME_UNCONFIRMED',
      'AI_SETTLEMENT_UNAVAILABLE',
      'AI_RECEIPT_UNAVAILABLE',
      'AI_ACCESS_DENIED',
      'AI_ISOLATED_DELEGATION_DENIED'
    ]);
    const recordStage = (name, error, elapsed) => {
      if (error && failurePhase === null) {
        failurePhase = phase;
        failureCode =
          aiReviewCode(error) ||
          (safeErrors.has(error.message) ? error.message : null);
      }
      if (stages.has(name)) phase = name;
      if (stages.has(name) && Number.isSafeInteger(elapsed) && elapsed >= 0)
        timings[name] = (timings[name] || 0) + elapsed;
      onStage(stages.has(name) ? name : null, undefined, elapsed);
    };
    const disconnect = () => {
      connected = false;
    };
    req.once?.('aborted', disconnect);
    try {
      if (typeof req.body === 'string' && Buffer.byteLength(req.body) > 8192)
        return fail(400, 'AI_INVALID_INPUT');
      let body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      if (
        !body ||
        Array.isArray(body) ||
        Buffer.byteLength(JSON.stringify(body)) > 8192 ||
        !['prepare', 'execute'].includes(body.action) ||
        !Object.hasOwn(AI_TEXT_CONTRACTS, body.featureKey)
      )
        return fail(400, 'AI_INVALID_INPUT');
      const keys =
        body.action === 'prepare'
          ? ['action', 'featureKey', 'selection', 'consent']
          : [
              'action',
              'featureKey',
              'selection',
              'consent',
              'operationId',
              'sourceHash'
            ];
      if (
        Object.keys(body).length !== keys.length ||
        !keys.every((k) => Object.hasOwn(body, k)) ||
        body.consent !== true ||
        (body.action === 'execute' &&
          (!UUID.test(body.operationId) ||
            !/^[a-f0-9]{64}$/.test(body.sourceHash || '')))
      )
        return fail(400, 'AI_INVALID_INPUT');
      body = globalThis.structuredClone(body);
      // Prepublish dispatch is exclusive to the fixed grant. This general
      // host issues fresh operation IDs and cannot enforce a single trial.
      if (body.action === 'execute' && body.featureKey === 'prepublish-check')
        return fail(404, 'AI_DISABLED');
      let executionEnabled =
        env.NOVELIGHT_AI_ENABLED === 'true' &&
        env.NOVELIGHT_AI_REVIEW_ENABLED === 'true' &&
        (requireAiFeature(body.featureKey).audience !== 'admin' ||
          env.NOVELIGHT_AI_ADMIN_PREVIEW_ENABLED === 'true');
      const isolated = isolatedTextTarget(env);
      if (body.action === 'execute' && !executionEnabled && !isolated)
        return fail(404, 'AI_DISABLED');
      const policy = resolveTextPolicy(env, body.featureKey, now());
      const feature = requireAiFeature(body.featureKey);
      if (
        !String(env.SUPABASE_SECRET_KEY || '').startsWith('sb_secret_') ||
        !String(env.SUPABASE_PUBLISHABLE_KEY || '').startsWith(
          'sb_publishable_'
        ) ||
        env.SUPABASE_PUBLISHABLE_KEY !==
          env.NOVELIGHT_STAGING_SUPABASE_PUBLISHABLE_KEY ||
        (body.action === 'execute' && !env.NOVELIGHT_AI_TEXT_API_KEY)
      )
        throw Error('AI_TEXT_UNAVAILABLE');
      const clientFactory =
        createClientImpl ||
        (await import('@supabase/supabase-js')).createClient;
      const sourceUrl = isolated?.source || STAGING;
      const client = (key, bearer) =>
        clientFactory(sourceUrl, key, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false
          },
          global: {
            headers: bearer ? { Authorization: 'Bearer ' + bearer } : {},
            fetch: (url, options) =>
              globalThis.fetch(url, {
                ...options,
                signal: globalThis.AbortSignal.timeout(TEXT_TIMING.dbMs)
              })
          }
        });
      const delegation = isolated
        ? createIsolatedTextDelegation({
            env,
            createClient: clientFactory,
            sourceToken: token,
            financialToken: accountingBearer(req),
            financialActorIds: policy.actorIds,
            now
          })
        : null;
      const author =
        delegation?.source || client(env.SUPABASE_PUBLISHABLE_KEY, token);
      const service =
        delegation?.sourceService || client(env.SUPABASE_SECRET_KEY);
      // Independent DB timeout; browser cancellation must not cancel receipt settlement.
      const financial =
        delegation?.financialService || client(env.SUPABASE_SECRET_KEY);
      const readSession = createOfflinePrivateSessionReader({
        lookupOneSession: async ({ sessionId, actorId }) => {
          const v = await service.rpc('novelight_ai_session_exists', {
            p_session_id: sessionId,
            p_actor_id: actorId
          });
          if (v.error) throw Error('AI_TEXT_UNAVAILABLE');
          return v.data;
        }
      });
      const checkSession = async ({ bearerToken, actorId }) => {
        if (delegation)
          return delegation.checkSourceSession({ bearerToken, actorId });
        const v = await author.auth.getClaims(bearerToken);
        const claims = v?.data?.claims;
        if (v?.error || claims?.iss !== STAGING + '/auth/v1') return null;
        const row = await readSession({
          sessionId: claims.session_id,
          actorId
        });
        return evaluateOwnerSessionEvidence({
          actorId,
          claims,
          sessionRow: row?.data,
          epochSeconds: Math.floor(now() / 1000)
        });
      };
      let actorId = null;
      const verifyScope = async () => {
        if (!connected || now() >= Date.parse(policy.validUntil)) denied();
        if (delegation) {
          const d = await delegation.verify({
            featureKey: body.featureKey,
            selection: body.selection,
            action: body.action,
            operationId: body.operationId,
            sourceHash: body.sourceHash
          });
          actorId = d.financialActorId;
          workId = d.financialWorkId;
          executionEnabled = d.phase === 'execute';
          return {
            principal: { id: actorId },
            workId,
            readerScope: { delegationHash: d.bindingHash },
            externalProcessingApproved: true
          };
        }
        // Owner/reader-evidence Readers freshly verify getUser + signed private
        // session before/after every source read, including final review. Their
        // source hash binds the actor. Delegate within that SAME boundary,
        // instead of repeating its Auth/session IO here. Public/admin Readers
        // verify getUser themselves but need the private session check here.
        if (
          actorId &&
          ['owner', 'readerEvidence'].includes(
            AI_TEXT_CONTRACTS[body.featureKey].reader
          )
        )
          return {
            principal: { id: actorId },
            workId,
            externalProcessingApproved: true
          };
        if (actorId) {
          if (!(await checkSession({ bearerToken: token, actorId }))) denied();
          return {
            principal: { id: actorId },
            workId,
            externalProcessingApproved: true
          };
        }
        const u = await author.auth.getUser(token);
        const id = u?.data?.user?.id;
        if (
          u.error ||
          !id ||
          u.data.user.is_anonymous === true ||
          !policy.actorIds.includes(id) ||
          (actorId && id !== actorId) ||
          !(await checkSession({ bearerToken: token, actorId: id }))
        )
          denied();
        actorId = id;
        return { principal: { id }, workId, externalProcessingApproved: true };
      };
      let workId =
        body.selection?.novelId === null ||
        body.selection?.novelId === undefined
          ? null
          : Number(body.selection.novelId);
      if (
        (workId !== null && (!Number.isSafeInteger(workId) || workId < 1)) ||
        (feature.audience === 'author' && workId === null)
      )
        denied();
      // The first identity resolution is bounded too, before Reader composition.
      let timer;
      let initialObservation = await Promise.race([
        verifyScope(),
        new Promise((_, reject) => {
          timer = globalThis.setTimeout(
            () => reject(Error('AI_TEXT_UNAVAILABLE')),
            Math.max(1, startedAt + TEXT_TIMING.prepareMs - now())
          );
        })
      ]).finally(() => globalThis.clearTimeout(timer));
      // Consume only within this request's initial authorization boundary.
      // Reserve/claim/STOP and post-Provider delivery always call verifyScope
      // afresh. No cache crosses requests, users, targets or safety boundaries.
      const scopedVerifier = async () => {
        if (initialObservation) {
          const v = initialObservation;
          initialObservation = null;
          if (!connected || now() >= Date.parse(policy.validUntil)) denied();
          return v;
        }
        return verifyScope();
      };
      const scope = {
        ...policy,
        actorId,
        workId,
        featureKey: body.featureKey,
        selectionHash: hash(body.selection),
        externalProcessingApproved: true,
        operationId:
          delegation?.binding.operationId || body.operationId || randomUUID(),
        expiresAt: delegation
          ? new Date(
              Math.min(
                Date.parse(policy.validUntil),
                Date.parse(delegation.binding.expiresAt)
              )
            ).toISOString()
          : policy.validUntil,
        sha: env.VERCEL_GIT_COMMIT_SHA,
        runtimeSha: env.VERCEL_GIT_COMMIT_SHA,
        previewHost: env.VERCEL_URL,
        staging: 'wmlzjgvxgoyrovdhbqbg',
        absoluteDeadlineMs,
        prepareDeadlineMs: startedAt + TEXT_TIMING.prepareMs
      };
      const readers = createTextReaders({
        author,
        admin: service,
        env: delegation
          ? {
              ...env,
              NOVELIGHT_ADMIN_USER_IDS:
                delegation.binding.sourceRole === 'admin'
                  ? delegation.binding.sourceActorId
                  : ''
            }
          : env,
        checkSession,
        sourceNovelIds: policy.sourceNovelIds,
        now
      });
      const runtime = createExecution({
        enabled: true,
        scope,
        readers,
        verifyScope: scopedVerifier,
        serviceClient: delegation ? financial : service,
        financialClient: financial,
        apiKey: env.NOVELIGHT_AI_TEXT_API_KEY,
        onStage: recordStage,
        now
      });
      const request = {
        featureKey: body.featureKey,
        selection: body.selection
      };
      // requireAdmin's denial collector never writes a partial outer response.
      const denial = {
        setHeader() {},
        status() {
          return this;
        },
        json() {}
      };
      const auth =
        feature.audience === 'admin' ? { req, res: denial } : { token };
      const result =
        body.action === 'prepare'
          ? await runtime.prepare(request, auth)
          : await runtime.execute(request, auth, {
              operationId: body.operationId,
              sourceHash: body.sourceHash,
              isCurrent: () => connected
            });
      if (
        delegation &&
        body.action === 'prepare' &&
        delegation.binding.sourceHash !== null &&
        result.sourceHash !== delegation.binding.sourceHash
      )
        denied();
      if (!connected) denied();
      if (body.action === 'execute')
        logDiagnostic({
          event: 'ai_text_execution',
          featureKey: body.featureKey,
          outcome: result.rejection ? 'answer_rejected' : 'delivered',
          ...(result.rejection ? { failureCode: result.rejection.code } : {}),
          phase: 'response',
          timings,
          elapsedMs: now() - startedAt
        });
      return res.status(result.rejection ? 422 : 200).json(
        body.action === 'prepare'
          ? {
              ...result,
              executionEnabled:
                executionEnabled && body.featureKey !== 'prepublish-check'
            }
          : result
      );
    } catch (error) {
      const code = error?.message;
      logDiagnostic({
        event: 'ai_text_execution',
        outcome: 'refused',
        phase,
        failurePhase,
        failureCode,
        finalFailureCode: aiReviewCode(error),
        timings,
        elapsedMs: now() - startedAt
      });
      // Never echo exception text, JWTs, request data or unvalidated output.
      if (code === 'AI_ACCESS_DENIED') return fail(403, code);
      if (code === 'AI_INVALID_INPUT' || error instanceof SyntaxError)
        return fail(400, 'AI_INVALID_INPUT');
      return fail(503, 'AI_TEXT_UNAVAILABLE');
    } finally {
      connected = false;
      req.removeListener?.('aborted', disconnect);
    }
  };
}
export default createAiTextReviewHandler();
