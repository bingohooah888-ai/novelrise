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
  return verifyDelegation({
    source,
    sourceService,
    financial,
    financialService,
    sourceToken,
    financialToken,
    financialActorIds,
    now,
    target,
    features: FEATURES,
    kind: 'isolated-text-delegation-v1',
    sha: env.VERCEL_GIT_COMMIT_SHA,
    host: env.VERCEL_URL
  });
}

// Process-only. No HTTP route selects either mode.
export const isIsolatedTextFeature = (key) => FEATURES.has(key);
const INCIDENT = 'error-log-summary';
const ANALYTICS = new Set([
  INCIDENT,
  'analytics-copilot',
  'reader-dropoff-analysis',
  'target-reader-analysis',
  'author-growth-report',
  'kpi-anomaly'
]);
export const LOCAL_ANALYTICS = 'local-analytics-v1';
export const ANALYTICS_PROJECT = 'proj_rTaPIZwK7EAgtwQDAggih2s8';
export function localAnalyticsEnabled(featureKey) {
  const e = process.env;
  return (
    e.NOVELIGHT_LOCAL_EVIDENCE === LOCAL_ANALYTICS &&
    !e.VERCEL &&
    !e.VERCEL_ENV &&
    !e.SUPABASE_URL &&
    !e.NOVELIGHT_STAGING_SUPABASE_URL &&
    e.NODE_ENV !== 'production' &&
    e.NODE_ENV !== 'staging' &&
    [
      'NOVELIGHT_AI_ENABLED',
      'NOVELIGHT_AI_REVIEW_ENABLED',
      'NOVELIGHT_AI_ADMIN_PREVIEW_ENABLED',
      'NOVELIGHT_AI_020705_ONE_SHOT_ENABLED'
    ].every((k) => e[k] === 'false') &&
    (e.NOVELIGHT_LOCAL_ISOLATED_FEATURE === undefined
      ? ANALYTICS.has(featureKey)
      : FEATURES.has(featureKey) &&
        e.NOVELIGHT_LOCAL_ISOLATED_FEATURE === featureKey) &&
    (featureKey !== INCIDENT ||
      UUID.test(e.NOVELIGHT_LOCAL_INCIDENT_ADMIN_ID || ''))
  );
}
// Integer nano-USD. These are minima for the existing 50 rows and the
// current batch. Only the service-readable, owner-pinned scope can supply them.
function checkLocalAdmission(p, featureKey, now) {
  const { priorNanoUSD, batchNanoUSD, usageCheckedAt, providerProjectId } = p;
  const checked = Date.parse(usageCheckedAt);
  const maximum = 515211000;
  if (
    !localAnalyticsEnabled(featureKey) ||
    providerProjectId !== ANALYTICS_PROJECT ||
    !Number.isSafeInteger(priorNanoUSD) ||
    priorNanoUSD < 595982900 ||
    !Number.isSafeInteger(batchNanoUSD) ||
    batchNanoUSD < 0 ||
    batchNanoUSD + maximum > 900000000 ||
    priorNanoUSD + batchNanoUSD + maximum > 1500000000 ||
    !Number.isFinite(checked) ||
    checked > now ||
    now - checked > 600000 ||
    p.model !== 'gpt-5.6-luna' ||
    p.providerPrerequisitesVerified !== true ||
    p.capMicros !== 250000000 ||
    p.maxInputTokens !== 922000 ||
    p.maxOutputTokens !== 4096 ||
    p.inputMicrosPerMillion !== 254100000 ||
    p.outputMicrosPerMillion !== 457380000 ||
    p.externalProcessingApproved !== true ||
    p.bindings[0]?.financialWorkId !== 5991 ||
    p.bindings[0]?.financialActorId !== '5ba99840-d3e9-4761-8986-9d33b13b79a3'
  )
    deny();
}
export function createLocalAnalyticsDelegation(options, featureKey) {
  if (!localAnalyticsEnabled(featureKey)) deny();
  return localDelegation(options, true, featureKey);
}
export function createLocalEvidenceDelegation(options) {
  return localDelegation(options, false);
}

const IMAGE = 'local-image-one-shot';
export function createLocalImageDelegation(options) {
  return localDelegation(options, true, 'art-generation', true);
}

function imageAdmission(p, featureKey, now) {
  const e = process.env,
    b = p.bindings[0];
  const checked = Date.parse(p.usageCheckedAt);
  if (
    featureKey !== 'art-generation' ||
    e.NOVELIGHT_LOCAL_EVIDENCE !== IMAGE ||
    e.VERCEL ||
    e.VERCEL_ENV ||
    e.SUPABASE_URL ||
    e.NOVELIGHT_STAGING_SUPABASE_URL ||
    ['production', 'staging'].includes(e.NODE_ENV) ||
    ![
      'ENABLED',
      'REVIEW_ENABLED',
      'ADMIN_PREVIEW_ENABLED',
      '020705_ONE_SHOT_ENABLED'
    ].every((k) => e['NOVELIGHT_AI_' + k] === 'false') ||
    p.providerProjectId !== ANALYTICS_PROJECT ||
    p.model !== 'gpt-image-2.5-sunburst-2026-09-08' ||
    p.externalProcessingApproved !== true ||
    p.singleImageException !== true ||
    p.capMicros !== 250000000 ||
    p.priorNanoUSD !== 595982900 ||
    p.batchNanoUSD !== 20864400 ||
    p.priorNanoUSD + p.batchNanoUSD !== 616847300 ||
    !Number.isFinite(checked) ||
    checked > now ||
    now - checked > 600000 ||
    !b ||
    b.sourceActorId !== e.NOVELIGHT_LOCAL_AUTHOR_ID ||
    b.operationId !== e.NOVELIGHT_IMAGE_OPERATION_ID ||
    b.financialActorId !== '5ba99840-d3e9-4761-8986-9d33b13b79a3' ||
    b.financialWorkId !== 5991 ||
    b.sourceWorkId === null ||
    (p.phase === 'execute' && p.providerPrerequisitesVerified !== true)
  )
    deny();
}
function localDelegation(options, live, featureKey, image = false) {
  const kind = image ? IMAGE : live ? LOCAL_ANALYTICS : 'local-evidence-v1';
  const {
    source,
    financial,
    sourceService,
    financialService,
    sourceToken,
    financialToken,
    sha,
    financialActorIds
  } = options;
  const target = Object.freeze({
    source: 'http://127.0.0.1:58293',
    accounting: live ? ACCOUNTING : 'http://127.0.0.1:58393'
  });
  if (
    process.env.VERCEL ||
    process.env.VERCEL_ENV ||
    process.env.SUPABASE_URL ||
    process.env.NODE_ENV === 'production' ||
    process.env.NOVELIGHT_LOCAL_EVIDENCE !== (live ? kind : 'offline') ||
    !/^[a-f0-9]{40}$/.test(sha) ||
    !Array.isArray(financialActorIds) ||
    financialActorIds.length !== 1 ||
    !UUID.test(financialActorIds[0]) ||
    ![sourceToken, financialToken].every(
      (t) => typeof t === 'string' && /^\S{16,4096}$/.test(t)
    ) ||
    sourceToken === financialToken ||
    [source, sourceService].some((c) => c?.supabaseUrl !== target.source) ||
    [financial, financialService].some(
      (c) => c?.supabaseUrl !== target.accounting
    )
  )
    deny();
  return verifyDelegation({
    ...options,
    financialActorIds: [...financialActorIds],
    now: Date.now,
    target,
    kind,
    host: undefined,
    features: live
      ? new Set([featureKey])
      : new Set([...ANALYTICS, ...FEATURES])
  });
}

function verifyDelegation({
  source,
  sourceService,
  financial,
  financialService,
  sourceToken,
  financialToken,
  financialActorIds,
  now,
  target,
  kind,
  features,
  sha,
  host
}) {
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
        signed(financial, financialToken, target.accounting),
        financial.auth.getUser(financialToken),
        financialService.rpc('novelight_ai_trial_scope')
      ]);
      const p = config.data;
      if (
        config.error ||
        !p ||
        p.kind !== kind ||
        p.ownerApproved !== true ||
        !['prepare', 'execute'].includes(p.phase) ||
        ((kind === IMAGE ||
          kind === 'local-evidence-v1' ||
          kind === LOCAL_ANALYTICS) &&
          (p.phase !== action ||
            purpose !== 'text' ||
            p.bindings?.length !== 1)) ||
        p.sourceUrl !== target.source ||
        p.accountingUrl !== target.accounting ||
        p.sha !== sha ||
        p.previewHost !== host ||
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
      if (kind === IMAGE) imageAdmission(p, featureKey, now());
      if (kind === LOCAL_ANALYTICS) checkLocalAdmission(p, featureKey, now());
      if (kind === LOCAL_ANALYTICS && featureKey === INCIDENT) {
        const expectedDay = new Date(now() - 86400000)
          .toISOString()
          .slice(0, 10);
        if (
          p.bindings[0]?.sourceActorId !==
            process.env.NOVELIGHT_LOCAL_INCIDENT_ADMIN_ID ||
          p.bindings[0]?.sourceRole !== 'admin' ||
          p.bindings[0]?.sourceWorkId !== null ||
          p.incidentUtcDay !== expectedDay ||
          p.batchNanoUSD < 679400 ||
          hash(selection) !== hash({ days: 1 })
        )
          deny();
      }
      // Offline stays prepare-only. Live requires an independent owner pin.
      if (
        (kind === 'local-evidence-v1' || kind === LOCAL_ANALYTICS) &&
        FEATURES.has(featureKey)
      ) {
        const actors = {
          reader: process.env.NOVELIGHT_LOCAL_READER_ID,
          author: process.env.NOVELIGHT_LOCAL_AUTHOR_ID,
          admin: process.env.NOVELIGHT_LOCAL_ADMIN_ID
        };
        const ids = Object.values(actors);
        if (
          (kind === LOCAL_ANALYTICS
            ? p.isolatedFeature !== featureKey ||
              p.batchNanoUSD < 928400 ||
              ids.some((id) => id?.toLowerCase() === fc.sub.toLowerCase())
            : process.env.NOVELIGHT_LOCAL_EVIDENCE !== 'offline' ||
              action !== 'prepare') ||
          (action === 'prepare' && p.bindings[0]?.sourceHash !== null) ||
          process.env.NODE_ENV === 'staging' ||
          process.env.NOVELIGHT_STAGING_SUPABASE_URL ||
          process.env.NOVELIGHT_AI_ENABLED !== 'false' ||
          process.env.NOVELIGHT_AI_REVIEW_ENABLED !== 'false' ||
          process.env.NOVELIGHT_AI_ADMIN_PREVIEW_ENABLED !== 'false' ||
          process.env.NOVELIGHT_AI_020705_ONE_SHOT_ENABLED !== 'false' ||
          !ids.every((id) => UUID.test(id || '')) ||
          new Set(ids.map((id) => id.toLowerCase())).size !== 3 ||
          actors[requireAiFeature(featureKey).audience] !== sc.sub
        )
          deny();
      }
      const operations = new Set();
      for (const b of p.bindings) {
        if (
          !features.has(b.featureKey) ||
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
        ...(kind === IMAGE ? [hash(p)] : []),
        ...(kind === LOCAL_ANALYTICS
          ? [
              p.priorNanoUSD,
              p.batchNanoUSD,
              ...(featureKey === INCIDENT ? [p.incidentUtcDay] : []),
              p.usageCheckedAt,
              p.providerProjectId
            ]
          : []),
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
