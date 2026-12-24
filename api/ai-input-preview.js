// Formal input-only host. No Provider, execution method, persistence or budget.
// Default OFF. The separately approved private boolean observer RPC is required;
// absence never falls back to JWT decoding/getUser alone or raw auth access.
import { verificationScope } from './_lib/ai/staging-input-verification.js';
import { createClient } from '@supabase/supabase-js';
import {
  applyAdminSecurityHeaders,
  requireAdmin,
  isSameOriginRequest
} from './_lib/admin-auth.js';
import { createOfflineOwnerEvidenceReader } from './_lib/ai/offline-evidence-review.js';
import { createOfflineReaderEvidenceReader } from './_lib/ai/offline-reader-evidence.js';
import { createOfflineConnectedReview } from './_lib/ai/offline-connected-review.js';
import { createOfflineArtReview } from './_lib/ai/offline-art-review.js';
import { createTextReaders } from './_lib/ai/text-execution.js';
import {
  createOfflineSecondaryInput,
  isSecondaryInput
} from './_lib/ai/offline-secondary-input.js';
import { requireAiFeature } from './_lib/ai/registry.js';
import {
  createOfflineAccountSessionCheck,
  createOfflineOwnerSessionCheck
} from './_lib/ai/owner-session-evidence.js';
import { createOfflinePrivateSessionReader } from './_lib/ai/owner-private-session-reader.js';
import {
  isolatedTextTarget,
  createIsolatedTextDelegation,
  accountingBearer
} from './_lib/ai/isolated-text-delegation.js';

const STAGING = 'https://wmlzjgvxgoyrovdhbqbg.supabase.co';
const FEATURES = new Set([
  'novel-bible',
  'target-reader-analysis',
  'who-is-this-character',
  'spoiler-safe-recap',
  'spoiler-safe-glossary',
  'spoiler-comment-detection',
  'art-generation',
  'work-analysis',
  'character-consistency',
  'timeline-foreshadowing',
  'writing-assistant',
  'prepublish-check',
  'promotion-assistant',
  'analytics-copilot',
  'reader-dropoff-analysis',
  'virtual-beta-reader',
  'thumbnail-coordinator',
  'title-synopsis-ab',
  'comment-summary',
  'comment-reply-assistant',
  'author-growth-report',
  'publishing-preparation'
]);
const STOP_FLAGS = [
  'NOVELIGHT_AI_ENABLED',
  'NOVELIGHT_AI_REVIEW_ENABLED',
  'NOVELIGHT_AI_ADMIN_PREVIEW_ENABLED',
  'NOVELIGHT_AI_020705_ONE_SHOT_ENABLED'
];

// Deployment-only approval. No identity, SHA or deadline comes from the body.
function approvedOperator(env, req, now) {
  const uid = env.NOVELIGHT_AI_INPUT_OPERATOR_UID;
  const until = Number(env.NOVELIGHT_AI_INPUT_EXPIRES_AT);
  if (
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
      uid || ''
    ) ||
    env.VERCEL_ENV !== 'preview' ||
    env.VERCEL_GIT_COMMIT_REF !== 'codex/ai-minimum-20261130' ||
    !/^[a-f0-9]{40}$/.test(env.VERCEL_GIT_COMMIT_SHA || '') ||
    env.VERCEL_GIT_COMMIT_SHA !== env.NOVELIGHT_AI_INPUT_SHA ||
    !/^novelrise-[a-z0-9-]+\.vercel\.app$/.test(env.VERCEL_URL || '') ||
    req.headers?.host !== env.VERCEL_URL ||
    env.NOVELIGHT_AI_INPUT_PREVIEW_ENABLED !== 'true' ||
    env.NOVELIGHT_AI_TEXT_EXECUTION_ENABLED !== 'false' ||
    STOP_FLAGS.some((key) => env[key] !== 'false') ||
    !Number.isSafeInteger(now) ||
    !Number.isSafeInteger(until) ||
    until <= now ||
    until - now > 3600
  )
    return null;
  return uid;
}

export function createAiInputPreviewHandler({
  env = process.env,
  checkSession,
  createClientImpl = createClient,
  secondaryReaders = createTextReaders,
  nowEpochSeconds = () => Math.floor(Date.now() / 1000)
} = {}) {
  return async function handler(req, res) {
    applyAdminSecurityHeaders(res);
    res.setHeader('Cache-Control', 'no-store');
    const fail = (status, code) => res.status(status).json({ error: code });
    let isolated;
    try {
      isolated = isolatedTextTarget(env);
    } catch {
      return fail(404, 'AI_INPUT_PREVIEW_DISABLED');
    }
    const operator = approvedOperator(env, req, nowEpochSeconds());
    const sourceUrl = isolated?.source || STAGING;
    if (
      !operator ||
      env.SUPABASE_URL !== sourceUrl ||
      env.NOVELIGHT_STAGING_SUPABASE_URL !== sourceUrl ||
      STOP_FLAGS.some((key) => env[key] !== 'false')
    )
      return fail(404, 'AI_INPUT_PREVIEW_DISABLED');
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return fail(405, 'METHOD_NOT_ALLOWED');
    }
    if (
      req.headers?.origin !== 'https://' + env.VERCEL_URL ||
      !isSameOriginRequest(req) ||
      !String(req.headers?.['content-type'] || '').startsWith(
        'application/json'
      ) ||
      req.headers?.['x-novelight-input-preview'] !== '1'
    )
      return fail(403, 'AI_ACCESS_DENIED');
    if (
      (typeof checkSession !== 'function' &&
        !String(env.SUPABASE_SECRET_KEY || '').startsWith('sb_secret_')) ||
      typeof env.SUPABASE_PUBLISHABLE_KEY !== 'string' ||
      !env.SUPABASE_PUBLISHABLE_KEY.startsWith('sb_publishable_') ||
      env.SUPABASE_PUBLISHABLE_KEY !==
        env.NOVELIGHT_STAGING_SUPABASE_PUBLISHABLE_KEY
    ) {
      return fail(503, 'AI_INPUT_PREVIEW_UNAVAILABLE');
    }
    const token = /^Bearer (\S{16,4096})$/.exec(
      req.headers?.authorization || ''
    )?.[1];
    if (!token) return fail(401, 'AI_ACCESS_DENIED');
    const abort = new globalThis.AbortController();
    const disconnect = () => abort.abort();
    req.once?.('aborted', disconnect);
    res.once?.('close', disconnect);
    let body = req.body;
    try {
      if (typeof body === 'string') {
        if (Buffer.byteLength(body) > 8192)
          return fail(400, 'AI_INVALID_INPUT');
        body = JSON.parse(body);
      }
      // Visibility only. No selection, source read, trial grant or execution.
      const accessOnly =
        !isolated &&
        env.NOVELIGHT_AI_INPUT_VERIFICATION === undefined &&
        body?.action === 'operator-access' &&
        Object.keys(body).length === 1;
      if (
        !accessOnly &&
        (!body ||
          typeof body !== 'object' ||
          Array.isArray(body) ||
          Object.keys(body).length !== 2 ||
          !Object.hasOwn(body, 'selection') ||
          (!FEATURES.has(body.featureKey) &&
            !(
              isSecondaryInput(body.featureKey) &&
              !isolated &&
              env.NOVELIGHT_AI_SECONDARY_INPUT_ENABLED === 'true'
            )) ||
          Buffer.byteLength(JSON.stringify(body)) > 8192)
      ) {
        return fail(400, 'AI_INVALID_INPUT');
      }
      const pinned = globalThis.structuredClone(body);
      const secondary = isSecondaryInput(pinned.featureKey);
      const verification = verificationScope(env, operator, pinned, isolated);
      const delegation = isolated
        ? createIsolatedTextDelegation({
            env,
            createClient: createClientImpl,
            sourceToken: token,
            financialToken: accountingBearer(req),
            financialActorIds: JSON.parse(
              env.NOVELIGHT_AI_TEXT_POLICY || 'null'
            )?.actorIds,
            now: () => nowEpochSeconds() * 1000
          })
        : null;
      if (delegation)
        await delegation.verify({
          featureKey: pinned.featureKey,
          selection: pinned.selection,
          action: 'prepare'
        });
      const deadline = Date.now() + 8000;
      const guardTime = () => {
        if (
          (secondary && env.NOVELIGHT_AI_SECONDARY_INPUT_ENABLED !== 'true') ||
          abort.signal.aborted ||
          req.aborted ||
          res.destroyed ||
          Date.now() >= deadline ||
          approvedOperator(env, req, nowEpochSeconds()) !== operator
        )
          throw new Error('AI_INPUT_PREVIEW_UNAVAILABLE');
      };
      const client =
        delegation?.source ||
        createClientImpl(sourceUrl, env.SUPABASE_PUBLISHABLE_KEY, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false
          },
          global: {
            headers: { Authorization: 'Bearer ' + token },
            fetch: (url, options) => {
              guardTime();
              return globalThis.fetch(url, {
                ...options,
                signal: globalThis.AbortSignal.any([
                  abort.signal,
                  globalThis.AbortSignal.timeout(
                    Math.max(1, deadline - Date.now())
                  )
                ])
              });
            }
          }
        });
      let observe = delegation ? delegation.checkSourceSession : checkSession;
      let observer;
      if (typeof observe !== 'function') {
        observer = createClientImpl(sourceUrl, env.SUPABASE_SECRET_KEY, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false
          },
          global: {
            fetch: (url, options) => {
              guardTime();
              return globalThis.fetch(url, {
                ...options,
                signal: globalThis.AbortSignal.any([
                  abort.signal,
                  globalThis.AbortSignal.timeout(
                    Math.max(1, deadline - Date.now())
                  )
                ])
              });
            }
          }
        });
        const sessionCheck =
          accessOnly || secondary
            ? createOfflineAccountSessionCheck
            : createOfflineOwnerSessionCheck;
        observe = sessionCheck({
          nowEpochSeconds,
          verifySignedClaims: async (bearer) => {
            const value = await client.auth.getClaims(bearer);
            if (value?.data?.claims?.iss !== sourceUrl + '/auth/v1')
              throw new Error('AI_ACCESS_DENIED');
            return value;
          },
          readExistingSession: createOfflinePrivateSessionReader({
            lookupOneSession: async ({ sessionId, actorId }) => {
              const value = await observer.rpc('novelight_ai_session_exists', {
                p_session_id: sessionId,
                p_actor_id: actorId
              });
              if (value?.error) throw new Error('AI_INPUT_PREVIEW_UNAVAILABLE');
              return value?.data === true;
            }
          })
        });
      }
      const dependencies = {
        verifyUser: async (bearer) => {
          guardTime();
          const result = await client.auth.getUser(bearer);
          guardTime();
          if (
            result?.error ||
            result?.data?.user?.id !== operator ||
            result.data.user.is_anonymous === true
          )
            throw Error('AI_ACCESS_DENIED');
          verification?.verify(result.data.user);
          return result;
        },
        createAuthorClient: async () => client,
        createReaderClient: async () => client,
        checkSession: async (scope) => {
          guardTime();
          if (scope.actorId !== operator) throw Error('AI_ACCESS_DENIED');
          const value = await observe(scope);
          guardTime();
          return value;
        },
        nowEpochSeconds
      };
      if (accessOnly) {
        await dependencies.verifyUser(token);
        const session = await dependencies.checkSession({
          bearerToken: token,
          actorId: operator
        });
        if (session?.active !== true) throw Error('AI_ACCESS_DENIED');
        guardTime();
        return res.status(200).json({
          operatorInput: true,
          aiEnabled: false,
          expiresAt: Number(env.NOVELIGHT_AI_INPUT_EXPIRES_AT)
        });
      }
      let adminSource = observer;
      if (verification) {
        await dependencies.verifyUser(token);
        const session = await dependencies.checkSession({
          bearerToken: token,
          actorId: operator,
          novelId: pinned.selection.novelId
        });
        if (session?.active !== true) throw Error('AI_ACCESS_DENIED');
        const snapshot = await verification.snapshots(client);
        guardTime();
        if (verification.simulated) {
          dependencies.createAuthorClient = async () => snapshot;
          dependencies.createReaderClient = async () => ({
            ...snapshot,
            auth: client.auth
          });
          adminSource = snapshot;
        }
      }
      if (verification?.admin)
        adminSource = verification.readOnly(adminSource, observer.auth);
      const owner = createOfflineOwnerEvidenceReader(dependencies);
      const readers = createOfflineConnectedReview({
        owner,
        readerEvidence: createOfflineReaderEvidenceReader(dependencies)
      });
      const prepareSecondary = async () => {
        const admin = requireAiFeature(pinned.featureKey).audience === 'admin';
        const denied = () => {
          throw Error('AI_ACCESS_DENIED');
        };
        // Never let an inner authorization failure write a partial response.
        const silent = { setHeader() {}, status: denied };
        if (verification && verification.admin !== admin) denied();
        const adminEnv = verification?.adminEnv ?? env;
        const auth = admin ? { req, res: silent } : { token };
        // Search candidates are restricted to a server-supplied set.
        // The reader independently validates IDs, publication, rating and visibility.
        const sourceNovelIds = admin
          ? undefined
          : JSON.parse(env.NOVELIGHT_AI_INPUT_SOURCE_NOVEL_IDS || 'null');
        if (
          !admin &&
          (!Array.isArray(sourceNovelIds) || !sourceNovelIds.length)
        )
          denied();
        const prepare = createOfflineSecondaryInput({
          readers: secondaryReaders({
            author: client,
            admin: adminSource,
            sourceNovelIds,
            env: adminEnv,
            now: () => nowEpochSeconds() * 1000
          }),
          verifyScope: async () => {
            await dependencies.verifyUser(token);
            const session = await dependencies.checkSession({
              bearerToken: token,
              actorId: operator
            });
            if (session?.active !== true) denied();
            if (admin) {
              const user = await requireAdmin({
                req,
                res: silent,
                supabase: observer,
                env: adminEnv
              });
              if (user?.id !== operator) denied();
            }
            guardTime();
            return session.binding;
          }
        });
        return prepare(pinned, auth, abort.signal);
      };
      let timer;
      let prepared;
      try {
        prepared = await Promise.race([
          secondary
            ? prepareSecondary()
            : pinned.featureKey === 'art-generation'
              ? createOfflineArtReview({
                  ownerReader: owner,
                  reviewImage: async () => 'denied'
                }).prepare(pinned.selection, token)
              : readers.prepare(pinned, { token }),
          new Promise((_, reject) => {
            timer = globalThis.setTimeout(
              () => reject(new Error('AI_INPUT_PREVIEW_UNAVAILABLE')),
              8000
            );
          })
        ]);
      } finally {
        globalThis.clearTimeout(timer);
      }
      guardTime();
      // No prompt, content, raw error, session identifier or Provider response.
      if (verification) {
        if (
          !/^[a-f0-9]{64}$/.test(
            prepared?.sourceHash ?? prepared?.requestHash ?? ''
          )
        )
          throw Error('AI_ACCESS_DENIED');
        return res.status(200).json({
          featureKey: pinned.featureKey,
          verificationOnly: true,
          synthetic: verification.simulated,
          aiEnabled: false
        });
      }
      if (secondary) return res.status(200).json(prepared);
      return res.status(200).json({
        featureKey: pinned.featureKey,
        selection: pinned.selection,
        sourceHash: prepared.requestHash,
        aiEnabled: false
      });
    } catch {
      if (!res.destroyed && !req.aborted)
        return fail(403, 'AI_INPUT_PREVIEW_UNAVAILABLE');
    } finally {
      disconnect();
      req.off?.('aborted', disconnect);
      res.off?.('close', disconnect);
    }
  };
}

// No setting, Secret or SQL is installed here. Until separately approved and
// configured, the public default is OFF; a missing RPC always fails closed.
export default createAiInputPreviewHandler();
