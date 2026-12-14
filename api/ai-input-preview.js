// Formal input-only host. No Provider, execution method, persistence or budget.
// Default OFF. The separately approved private boolean observer RPC is required;
// absence never falls back to JWT decoding/getUser alone or raw auth access.
import { createClient } from '@supabase/supabase-js';
import {
  applyAdminSecurityHeaders,
  isSameOriginRequest
} from './_lib/admin-auth.js';
import { createOfflineOwnerEvidenceReader } from './_lib/ai/offline-evidence-review.js';
import { createOfflineReaderEvidenceReader } from './_lib/ai/offline-reader-evidence.js';
import { createOfflineConnectedReview } from './_lib/ai/offline-connected-review.js';
import { createOfflineArtReview } from './_lib/ai/offline-art-review.js';
import { createOfflineOwnerSessionCheck } from './_lib/ai/owner-session-evidence.js';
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
  'art-generation'
]);
const STOP_FLAGS = [
  'NOVELIGHT_AI_ENABLED',
  'NOVELIGHT_AI_REVIEW_ENABLED',
  'NOVELIGHT_AI_ADMIN_PREVIEW_ENABLED',
  'NOVELIGHT_AI_020705_ONE_SHOT_ENABLED'
];

export function createAiInputPreviewHandler({
  env = process.env,
  checkSession,
  createClientImpl = createClient,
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
    const sourceUrl = isolated?.source || STAGING;
    if (
      env.NOVELIGHT_AI_INPUT_PREVIEW_ENABLED !== 'true' ||
      env.VERCEL_ENV !== 'preview' ||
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
      typeof req.headers?.origin !== 'string' ||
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
    let body = req.body;
    try {
      if (typeof body === 'string') {
        if (Buffer.byteLength(body) > 8192)
          return fail(400, 'AI_INVALID_INPUT');
        body = JSON.parse(body);
      }
      if (
        !body ||
        typeof body !== 'object' ||
        Array.isArray(body) ||
        Object.keys(body).length !== 2 ||
        !Object.hasOwn(body, 'selection') ||
        !FEATURES.has(body.featureKey) ||
        Buffer.byteLength(JSON.stringify(body)) > 8192
      ) {
        return fail(400, 'AI_INVALID_INPUT');
      }
      const pinned = globalThis.structuredClone(body);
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
        if (Date.now() >= deadline)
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
                signal: globalThis.AbortSignal.timeout(
                  Math.max(1, deadline - Date.now())
                )
              });
            }
          }
        });
      let observe = delegation ? delegation.checkSourceSession : checkSession;
      if (typeof observe !== 'function') {
        const observer = createClientImpl(sourceUrl, env.SUPABASE_SECRET_KEY, {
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
                signal: globalThis.AbortSignal.timeout(
                  Math.max(1, deadline - Date.now())
                )
              });
            }
          }
        });
        observe = createOfflineOwnerSessionCheck({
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
        verifyUser: (bearer) => client.auth.getUser(bearer),
        createAuthorClient: async () => client,
        createReaderClient: async () => client,
        checkSession: async (scope) => {
          guardTime();
          const value = await observe(scope);
          guardTime();
          return value;
        },
        nowEpochSeconds
      };
      const owner = createOfflineOwnerEvidenceReader(dependencies);
      const readers = createOfflineConnectedReview({
        owner,
        readerEvidence: createOfflineReaderEvidenceReader(dependencies)
      });
      let timer;
      let prepared;
      try {
        prepared = await Promise.race([
          pinned.featureKey === 'art-generation'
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
      return res.status(200).json({
        featureKey: pinned.featureKey,
        selection: pinned.selection,
        sourceHash: prepared.requestHash,
        aiEnabled: false
      });
    } catch {
      return fail(403, 'AI_INPUT_PREVIEW_UNAVAILABLE');
    }
  };
}

// No setting, Secret or SQL is installed here. Until separately approved and
// configured, the public default is OFF; a missing RPC always fails closed.
export default createAiInputPreviewHandler();
