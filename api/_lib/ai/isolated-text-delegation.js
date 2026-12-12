// One bounded isolated-text composition. No token issuance, identity import,
// role grants or new ledger. The existing private owner scope is the authority.
import { createHash } from 'node:crypto';
import { requireAiFeature } from './registry.js';
import { evaluateOwnerSessionEvidence } from './owner-session-evidence.js';

const ACCOUNTING = 'https://wmlzjgvxgoyrovdhbqbg.supabase.co';
const PRODUCTION = 'https://fiepaguycecrredwrcwx.supabase.co';
const UUID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const SHA = /^[a-f0-9]{64}$/;
const FEATURES = new Set([
  'who-is-this-character',
  'spoiler-safe-recap',
  'spoiler-safe-glossary',
  'spoiler-comment-detection',
  'comment-summary',
  'comment-reply-assistant',
  'comment-moderation',
  'policy-risk-review'
]);
const hash = (x) =>
  createHash('sha256').update(JSON.stringify(x)).digest('hex');
const deny = () => {
  throw Error('AI_ISOLATED_DELEGATION_DENIED');
};
const work = (x) => (x === null || x === undefined ? null : Number(x));
export const accountingBearer = (req) =>
  /^Bearer (\S{16,4096})$/.exec(
    req.headers?.['x-novelight-accounting-authorization'] || ''
  )?.[1] || null;

export function isolatedTextTarget(env = {}) {
  if (env.NOVELIGHT_AI_ISOLATED_TEXT_ENABLED !== 'true') return null;
  const source =
    'https://' + env.NOVELIGHT_AI_ISOLATED_SOURCE_REF + '.supabase.co';
  if (
    env.VERCEL_ENV !== 'preview' ||
    env.VERCEL_GIT_COMMIT_REF !== 'codex/ai-minimum-20261130' ||
    !/^[a-f0-9]{40}$/.test(env.VERCEL_GIT_COMMIT_SHA || '') ||
    !/^novelrise-[a-z0-9-]+\.vercel\.app$/.test(env.VERCEL_URL || '') ||
    !/^[a-z]{20}$/.test(env.NOVELIGHT_AI_ISOLATED_SOURCE_REF || '') ||
    [ACCOUNTING, PRODUCTION].includes(source) ||
    env.SUPABASE_URL !== source ||
    env.NOVELIGHT_STAGING_SUPABASE_URL !== source ||
    env.NOVELIGHT_AI_ACCOUNTING_SUPABASE_URL !== ACCOUNTING ||
    [
      'NOVELIGHT_AI_ENABLED',
      'NOVELIGHT_AI_REVIEW_ENABLED',
      'NOVELIGHT_AI_ADMIN_PREVIEW_ENABLED',
      'NOVELIGHT_AI_020705_ONE_SHOT_ENABLED'
    ].some((key) => env[key] !== 'false')
  )
    deny();
  return Object.freeze({ source, accounting: ACCOUNTING });
}

export function createIsolatedTextDelegation({
  env,
  createClient,
  sourceToken,
  financialToken,
  financialActorIds,
  now = Date.now
}) {
  const target = isolatedTextTarget(env);
  if (
    !target ||
    typeof createClient !== 'function' ||
    ![sourceToken, financialToken].every(
      (t) =>
        typeof t === 'string' &&
        t.length >= 16 &&
        t.length <= 4096 &&
        !/\s/.test(t)
    ) ||
    sourceToken === financialToken ||
    !Array.isArray(financialActorIds) ||
    !financialActorIds.length ||
    financialActorIds.length > 50 ||
    !financialActorIds.every((id) => UUID.test(id)) ||
    !String(env.SUPABASE_PUBLISHABLE_KEY || '').startsWith('sb_publishable_') ||
    !String(env.SUPABASE_SECRET_KEY || '').startsWith('sb_secret_') ||
    !String(env.NOVELIGHT_AI_ACCOUNTING_PUBLISHABLE_KEY || '').startsWith(
      'sb_publishable_'
    ) ||
    !String(env.NOVELIGHT_AI_ACCOUNTING_SECRET_KEY || '').startsWith(
      'sb_secret_'
    ) ||
    env.NOVELIGHT_AI_ACCOUNTING_PUBLISHABLE_KEY ===
      env.SUPABASE_PUBLISHABLE_KEY ||
    env.NOVELIGHT_AI_ACCOUNTING_SECRET_KEY === env.SUPABASE_SECRET_KEY
  )
    deny();
  const client = (url, key, bearer) =>
    createClient(url, key, {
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
            signal: globalThis.AbortSignal.timeout(3000)
          })
      }
    });
  const source = client(
    target.source,
    env.SUPABASE_PUBLISHABLE_KEY,
    sourceToken
  );
  const sourceService = client(target.source, env.SUPABASE_SECRET_KEY);
  const financial = client(
    ACCOUNTING,
    env.NOVELIGHT_AI_ACCOUNTING_PUBLISHABLE_KEY,
    financialToken
  );
  const financialService = client(
    ACCOUNTING,
    env.NOVELIGHT_AI_ACCOUNTING_SECRET_KEY
  );
  let pinned = null,
    last = null;
  const signed = async (c, token, url) => {
    const v = await c.auth.getClaims(token);
    if (v.error || v.data?.claims?.iss !== url + '/auth/v1') deny();
    const claims = v.data.claims;
    if (!UUID.test(claims.sub || '') || !UUID.test(claims.session_id || ''))
      deny();
    return claims;
  };
  const session = async (service, claims) => {
    const r = await service.rpc('novelight_ai_session_exists', {
      p_session_id: claims.session_id,
      p_actor_id: claims.sub
    });
    if (
      r.error ||
      r.data !== true ||
      !evaluateOwnerSessionEvidence({
        actorId: claims.sub,
        claims,
        epochSeconds: Math.floor(now() / 1000),
        sessionRow: { id: claims.session_id, user_id: claims.sub }
      })
    )
      deny();
  };
  return Object.freeze({
    source,
    sourceService,
    financialService,
    async verify({
      featureKey,
      selection,
      action = 'prepare',
      operationId,
      sourceHash,
      purpose = 'text'
    }) {
      if (
        !['text', 'admin-access'].includes(purpose) ||
        !['prepare', 'execute'].includes(action)
      )
        deny();
      const [sc, fc, user, config] = await Promise.all([
        signed(source, sourceToken, target.source),
        signed(financial, financialToken, ACCOUNTING),
        financial.auth.getUser(financialToken),
        financialService.rpc('novelight_ai_trial_scope')
      ]);
      const p = config.data;
      if (
        config.error ||
        !p ||
        p.kind !== 'isolated-text-delegation-v1' ||
        p.ownerApproved !== true ||
        !['prepare', 'execute'].includes(p.phase) ||
        p.sourceUrl !== target.source ||
        p.accountingUrl !== ACCOUNTING ||
        p.sha !== env.VERCEL_GIT_COMMIT_SHA ||
        p.previewHost !== env.VERCEL_URL ||
        !Number.isFinite(Date.parse(p.issuedAt)) ||
        Date.parse(p.issuedAt) > now() ||
        !Number.isFinite(Date.parse(p.expiresAt)) ||
        Date.parse(p.expiresAt) <= now() ||
        Date.parse(p.expiresAt) - Date.parse(p.issuedAt) > 3600000 ||
        user.error ||
        user.data?.user?.id !== fc.sub ||
        user.data.user.is_anonymous === true ||
        !financialActorIds.includes(fc.sub) ||
        !Array.isArray(p.bindings) ||
        !p.bindings.length ||
        p.bindings.length > 8
      )
        deny();
      const operations = new Set();
      for (const b of p.bindings) {
        if (
          !FEATURES.has(b.featureKey) ||
          !UUID.test(b.sourceActorId || '') ||
          !UUID.test(b.sourceSessionId || '') ||
          !UUID.test(b.financialActorId || '') ||
          !UUID.test(b.financialSessionId || '') ||
          !UUID.test(b.operationId || '') ||
          b.sourceRole !== requireAiFeature(b.featureKey).audience ||
          !SHA.test(b.selectionHash || '') ||
          !(
            b.sourceWorkId === null ||
            (Number.isSafeInteger(b.sourceWorkId) && b.sourceWorkId > 0)
          ) ||
          !Number.isSafeInteger(b.financialWorkId) ||
          b.financialWorkId < 1 ||
          !(
            (b.sourceHash === null && p.phase === 'prepare') ||
            SHA.test(b.sourceHash || '')
          )
        )
          deny();
        const op = b.financialActorId + ':' + b.operationId.toLowerCase();
        if (operations.has(op)) deny();
        operations.add(op);
      }
      const matches = p.bindings.filter(
        (b) =>
          b.sourceActorId === sc.sub &&
          b.sourceSessionId === sc.session_id &&
          b.financialActorId === fc.sub &&
          b.financialSessionId === fc.session_id &&
          (purpose === 'admin-access'
            ? b.sourceRole === 'admin'
            : b.featureKey === featureKey &&
              b.selectionHash === hash(selection) &&
              b.sourceWorkId === work(selection?.novelId))
      );
      if (
        !matches.length ||
        (purpose !== 'admin-access' && matches.length !== 1)
      )
        deny();
      const b = matches[0];
      if (
        action === 'execute' &&
        (p.phase !== 'execute' ||
          b.operationId !== operationId ||
          b.sourceHash !== sourceHash ||
          !SHA.test(sourceHash || ''))
      )
        deny();
      const stamp = hash([
        target,
        p.sha,
        p.previewHost,
        p.issuedAt,
        p.expiresAt,
        p.phase,
        b
      ]);
      if (pinned && pinned !== stamp) deny();
      await Promise.all([
        session(sourceService, sc),
        session(financialService, fc),
        (async () => {
          const n = await financial
            .from('novels')
            .select('id,user_id')
            .eq('id', b.financialWorkId)
            .eq('user_id', fc.sub)
            .maybeSingle();
          if (
            n.error ||
            Number(n.data?.id) !== b.financialWorkId ||
            n.data.user_id !== fc.sub
          )
            deny();
        })()
      ]);
      pinned = stamp;
      last = Object.freeze({
        ...b,
        expiresAt: new Date(
          Math.min(Date.parse(p.expiresAt), sc.exp * 1000, fc.exp * 1000)
        ).toISOString(),
        phase: p.phase,
        bindingHash: stamp
      });
      return last;
    },
    async checkSourceSession({ bearerToken, actorId }) {
      if (
        !last ||
        bearerToken !== sourceToken ||
        actorId !== last.sourceActorId
      )
        deny();
      const claims = await signed(source, bearerToken, target.source);
      if (
        claims.sub !== last.sourceActorId ||
        claims.session_id !== last.sourceSessionId
      )
        deny();
      await session(sourceService, claims);
      return { active: true, binding: claims.session_id };
    },
    get binding() {
      return last;
    }
  });
}
