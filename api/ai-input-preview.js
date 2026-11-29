// Formal input-only host. No Provider, execution method, persistence or budget.
// Default OFF. An approved server composition must supply its existing private
// session observer; absence never falls back to JWT decoding/getUser alone.
import { createClient } from '@supabase/supabase-js';
import {
  applyAdminSecurityHeaders,
  isSameOriginRequest
} from './_lib/admin-auth.js';
import { createOfflineOwnerEvidenceReader } from './_lib/ai/offline-evidence-review.js';
import { createOfflineReaderEvidenceReader } from './_lib/ai/offline-reader-evidence.js';
import { createOfflineConnectedReview } from './_lib/ai/offline-connected-review.js';
import { createOfflineArtReview } from './_lib/ai/offline-art-review.js';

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
    if (
      env.NOVELIGHT_AI_INPUT_PREVIEW_ENABLED !== 'true' ||
      env.VERCEL_ENV !== 'preview' ||
      env.SUPABASE_URL !== STAGING ||
      env.NOVELIGHT_STAGING_SUPABASE_URL !== STAGING ||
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
      typeof checkSession !== 'function' ||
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
      const deadline = Date.now() + 8000;
      const guardTime = () => {
        if (Date.now() >= deadline)
          throw new Error('AI_INPUT_PREVIEW_UNAVAILABLE');
      };
      const client = createClientImpl(STAGING, env.SUPABASE_PUBLISHABLE_KEY, {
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
      const dependencies = {
        verifyUser: (bearer) => client.auth.getUser(bearer),
        createAuthorClient: async () => client,
        createReaderClient: async () => client,
        checkSession: async (scope) => {
          guardTime();
          const value = await checkSession(scope);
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

// An explicitly approved private session observer must be supplied by the
// server assembly before activation; the public default remains unavailable.
export default createAiInputPreviewHandler();
