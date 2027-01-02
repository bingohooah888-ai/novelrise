// Private Windows launcher only. No HTTP listener, cookie or JWT handoff.
import { createClient } from '@supabase/supabase-js';
import { createInterface } from 'node:readline';
import { existsSync, readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ANALYTICS_PROJECT } from '../api/_lib/ai/isolated-text-delegation.js';
import { inspectTrialAdmission } from '../api/ai-prepublish-trial.js';
import {
  STAGING,
  TRIAL_TEXT,
  createPrepublishTrial,
  createTrialOpenAiProvider,
  createTrialReceiptRecorder,
  resolveLocalPrepublishTrial
} from '../api/_lib/ai/prepublish-trial.js';
import {
  operationHash,
  LOCAL_DRAFT,
  TEXT_BATCH_BUDGET
} from '../api/_lib/ai/prepublish-trial-provider.js';
import { evaluateOwnerSessionEvidence } from '../api/_lib/ai/owner-session-evidence.js';

const requireCheck = (value) => {
  if (!value) throw Error('denied');
};
const { workId, episodeId } = LOCAL_DRAFT;
const digest = (value) => createHash('sha256').update(value).digest('hex');
const ownerIdMatches = (id) =>
  typeof id === 'string' &&
  digest(id) ===
    'd67f8174e98f0df7e13e2341d3a40e24bd782f65acff77ae25f73686f960dccd';
function ownerMatches(user) {
  return (
    ownerIdMatches(user?.id) &&
    user.role === 'authenticated' &&
    !!user.email_confirmed_at &&
    user.is_anonymous === false &&
    user.app_metadata?.internal_e2e === undefined &&
    digest(
      [
        user.id,
        user.email?.toLowerCase(),
        user.app_metadata?.novelight_setup_id
      ].join(':')
    ) === '21606ee6692ec58ece4780be3b6b2aa1b6097ad8db073f2a4e02db8b833bddd9'
  );
}
const git = (...args) =>
  execFileSync('git', args, {
    encoding: 'utf8',
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    windowsHide: true
  }).trim();
const options = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false
  },
  global: {
    fetch: (url, init) => {
      const target = new URL(url);
      requireCheck(
        target.origin === STAGING &&
          /^\/(auth\/v1\/|rest\/v1\/)/.test(target.pathname)
      );
      return fetch(url, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.any([
          ...(init.signal ? [init.signal] : []),
          AbortSignal.timeout(5000)
        ])
      });
    }
  }
};
async function run(lines) {
  const env = process.env;
  requireCheck(
    !env.VERCEL &&
      !env.VERCEL_ENV &&
      !env.SUPABASE_URL &&
      !env.NOVELIGHT_STAGING_SUPABASE_URL &&
      !env.NODE_OPTIONS &&
      env.NODE_TLS_REJECT_UNAUTHORIZED !== '0' &&
      !['production', 'staging'].includes(env.NODE_ENV)
  );
  if (process.argv[2] === '--text') return { text: TRIAL_TEXT };
  const textHost = process.argv[2] === '--owner-text';
  const deferred = !!lines && process.argv[2] === '--owner-continuation';
  const hub =
    process.argv[2] === '--owner-input' || textHost || (!!lines && !deferred);
  if (lines)
    requireCheck(env.NOVELIGHT_LOCAL_OWNER_TEXT === 'approved-session');
  if (textHost)
    requireCheck(
      env.NOVELIGHT_LOCAL_OWNER_TEXT === 'approved-once' &&
        !env.NOVELIGHT_LOCAL_PREPUBLISH
    );
  if (hub && !textHost)
    requireCheck(
      !env.NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY &&
        !env.NOVELIGHT_LOCAL_PREPUBLISH &&
        [
          'ENABLED',
          'REVIEW_ENABLED',
          'ADMIN_PREVIEW_ENABLED',
          '020705_ONE_SHOT_ENABLED',
          'TEXT_EXECUTION_ENABLED'
        ].every(
          (k) =>
            !env['NOVELIGHT_AI_' + k] || env['NOVELIGHT_AI_' + k] === 'false'
        )
    );
  const {
    pub,
    srv,
    email,
    password,
    action,
    marker,
    feature,
    confirmedOperation,
    continuationKey
  } = JSON.parse(
    (lines ? (await lines.next()).value : readFileSync(0, 'utf8')).replace(
      /^\uFEFF/,
      ''
    )
  );
  requireCheck(
    /^sb_secret_[\w-]+$/.test(srv) && /^sb_publishable_[\w-]+$/.test(pub)
  );
  requireCheck(
    hub
      ? (textHost
          ? action === 'owner-text' &&
            feature === env.NOVELIGHT_OWNER_FEATURE &&
            confirmedOperation === env.NOVELIGHT_OWNER_OPERATION &&
            typeof confirmedOperation === 'string'
          : lines
            ? action === 'owner-session'
            : ['hub', 'fixtures'].includes(action)) &&
          typeof marker === 'string' &&
          existsSync(marker)
      : !['hub', 'fixtures'].includes(action)
  );
  const service = createClient(STAGING, srv, options);
  const userClient = createClient(STAGING, pub, options);
  const readScope = async () => {
    const { data, error } = await service.rpc('novelight_ai_trial_scope');
    requireCheck(!error);
    return data;
  };
  const runtime = await service
    .from('novelight_ai_runtime_settings')
    .select(
      'enabled,user_day_cap_micros,user_month_cap_micros,global_day_cap_micros,global_month_cap_micros'
    )
    .eq('singleton', 1)
    .single();
  requireCheck(
    !runtime.error &&
      runtime.data.enabled === false &&
      Object.values(runtime.data).every((x) => x === false || x === 0)
  );
  const grant = await readScope();
  if (process.argv[2] === '--owner-continuation') {
    requireCheck(
      action === 'owner-continuation' &&
        grant === null &&
        !email &&
        !password &&
        (deferred
          ? !continuationKey
          : typeof continuationKey === 'string' &&
            /^sk-proj-[A-Za-z0-9_-]+$/.test(continuationKey))
    );
    const { sessionSha } = await import('./owner-trial-text.mjs');
    const imageOnly = env.NOVELIGHT_LOCAL_EVIDENCE === 'local-image-one-shot';
    const sha = sessionSha(imageOnly);
    requireCheck(/^[a-f0-9]{40}$/.test(sha) && (!imageOnly || !deferred));
    const { textWindow, verifyTextKey } =
      await import('./owner-local-window.mjs');
    let secret = continuationKey;
    const { verifyCoverKey } = await import('./owner-trial-cover.mjs');
    const textRun = textWindow({
      imageOnly,
      sha,
      verifyKey: () =>
        imageOnly ? verifyCoverKey(secret) : verifyTextKey(secret),
      scoped: (grant) =>
        createClient(STAGING, srv, {
          ...options,
          global: {
            ...options.global,
            headers: { 'x-novelight-window': JSON.stringify(grant) }
          }
        })
    });
    if (deferred)
      void lines
        .next()
        .then((record) => {
          if (!record.done && /^sk-proj-[A-Za-z0-9_-]{20,}$/.test(record.value))
            secret = record.value;
        })
        .catch(() => {});
    const { serveOwnerPages } = await import('./owner-local-pages.mjs');
    return serveOwnerPages({
      service,
      pub,
      options,
      ownerMatches,
      ownerIdMatches,
      get continuationKey() {
        return secret;
      },
      textRun,
      imageOnly
    });
  }
  if (process.argv[2] === '--local-pages') {
    requireCheck(
      action === 'local-pages' &&
        !continuationKey &&
        grant === null &&
        !email &&
        !password &&
        !Object.keys(env).some(
          (k) =>
            /^(OPENAI_|NOVELIGHT_AI_|NOVELIGHT_LOCAL_|NOVELIGHT_OWNER_)/.test(
              k
            ) && env[k]
        )
    );
    const { serveOwnerPages } = await import('./owner-local-pages.mjs');
    return serveOwnerPages({
      service,
      pub,
      options,
      ownerMatches,
      ownerIdMatches
    });
  }
  if (hub) requireCheck(grant === null);
  if (action === 'status' && !grant) return { status: 'closed' };
  const execute = action === 'execute';
  requireCheck(hub || ['status', 'check', 'execute'].includes(action));
  let scope;
  if (grant) {
    const actor = grant.actor_id;
    const sha = git('rev-parse', 'HEAD');
    requireCheck(
      !git(
        'status',
        '--porcelain',
        '--',
        'api',
        'scripts/local-prepublish.mjs',
        'scripts/local-prepublish.ps1',
        'package.json',
        'package-lock.json'
      )
    );
    requireCheck(
      grant.provider_project_id === ANALYTICS_PROJECT &&
        grant.target === 'local-prepublish-v1' &&
        ownerIdMatches(actor) &&
        grant.work_id === workId &&
        grant.episode_id === episodeId &&
        grant.cap_micros === 250000000 &&
        grant.sha === sha &&
        /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
          grant.operation_id
        ) &&
        grant.request_hash === operationHash(actor, grant.operation_id) &&
        Date.parse(grant.issued_at) <= Date.now() &&
        Date.parse(grant.expires_at) - Date.parse(grant.issued_at) <= 600000 &&
        grant.prior_nano_usd === 630773300 &&
        grant.remaining_nano_usd === 865209600 &&
        grant.remaining_nano_usd >=
          TEXT_BATCH_BUDGET.providerHoldMicroUSD * 1000 &&
        Date.parse(grant.usage_checked_at) <= Date.now() &&
        Date.now() - Date.parse(grant.usage_checked_at) <= 600000
    );
    scope = resolveLocalPrepublishTrial(
      {
        kind: grant.target,
        actorId: actor,
        operationId: grant.operation_id,
        sha,
        workId,
        episodeId,
        expiresAt: grant.expires_at,
        providerProjectId: grant.provider_project_id,
        providerPrerequisitesVerified: grant.provider_prerequisites_verified,
        model: grant.model,
        capMicros: grant.cap_micros,
        maxOutputTokens: 4096,
        inputMicrosPerMillion: 254100000,
        outputMicrosPerMillion: 457380000
      },
      sha
    );
    await inspectTrialAdmission(service, scope);
  }
  const enabled =
    !!scope &&
    env.NOVELIGHT_LOCAL_PREPUBLISH === 'approved-once' &&
    /^sk-proj-/.test(env.NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY || '') &&
    [
      'ENABLED',
      'REVIEW_ENABLED',
      'ADMIN_PREVIEW_ENABLED',
      '020705_ONE_SHOT_ENABLED',
      'TEXT_EXECUTION_ENABLED'
    ].every((k) => env['NOVELIGHT_AI_' + k] === 'false');
  if (action === 'status') return { status: enabled ? 'ready' : 'closed' };
  requireCheck(!execute || enabled);
  requireCheck(email && password && !/@example\.invalid$/i.test(email));
  const { error } = await userClient.auth.signInWithPassword({
    email,
    password
  });
  requireCheck(!error);
  let actor;
  let sid;
  const checkSession = async () => {
    const r = await service.rpc('novelight_ai_session_exists', {
      p_actor_id: actor,
      p_session_id: sid
    });
    requireCheck(!r.error);
    return r.data;
  };
  const nonce = randomUUID();
  async function authorize(token) {
    requireCheck(token === nonce);
    const [u, c, w, e] = await Promise.all([
      userClient.auth.getUser(),
      userClient.auth.getClaims(),
      userClient
        .from('novels')
        .select('id,status')
        .eq('id', workId)
        .eq('user_id', actor)
        .maybeSingle(),
      userClient
        .from('episodes')
        .select('id,status')
        .eq('id', episodeId)
        .eq('novel_id', workId)
        .eq('user_id', actor)
        .maybeSingle()
    ]);
    const user = u.data?.user,
      claims = c.data?.claims;
    requireCheck(
      !u.error &&
        !c.error &&
        user?.id === actor &&
        ownerMatches(user) &&
        (!scope || scope.actorId === actor) &&
        !/@example\.invalid$/i.test(user.email) &&
        claims?.iss === STAGING + '/auth/v1' &&
        claims.sub === actor &&
        claims.session_id &&
        (!sid || claims.session_id === sid)
    );
    sid = claims.session_id;
    requireCheck(
      w.data?.id === workId &&
        w.data.status === 'draft' &&
        e.data?.id === episodeId &&
        e.data.status === 'draft' &&
        (await checkSession()) === true &&
        evaluateOwnerSessionEvidence({
          actorId: actor,
          claims,
          sessionRow: { id: sid, user_id: actor },
          epochSeconds: Math.floor(Date.now() / 1000)
        })?.active
    );
    return hub ? { user, sessionId: sid } : true;
  }
  try {
    // Pin the principal to a fresh Auth server lookup, independently of the
    // credentials exchange. Failure still goes through the logout boundary.
    const identity = await userClient.auth.getUser();
    requireCheck(!identity.error && ownerMatches(identity.data?.user));
    actor = identity.data.user.id;
    requireCheck(!scope || scope.actorId === actor);
    if (hub) {
      if (lines) {
        const { runOwnerSession } = await import('./owner-trial-session.mjs');
        await runOwnerSession({
          service,
          lines,
          send: (msg) => console.log(JSON.stringify(msg)),
          scoped: (featureKey) =>
            createClient(STAGING, srv, {
              ...options,
              global: {
                ...options.global,
                headers: { 'x-novelight-owner-feature': featureKey }
              }
            }),
          host: {
            actor,
            client: userClient,
            nonce,
            authorize,
            sessionActive: checkSession,
            active: () => existsSync(marker)
          }
        });
        return { status: 'signed-out' };
      }
      const { prepareHub, readBudget } = await import('./owner-trial-hub.mjs');
      const until = Date.now() + 120000;
      const active = () => Date.now() < until && existsSync(marker);
      if (textHost) {
        const { executeOwnerText } = await import('./owner-trial-text.mjs');
        const { ownerRequest, ownerReviewText } =
          await import('./owner-trial-hub.mjs');
        ownerRequest(feature);
        await authorize(nonce);
        // A new session must be approved separately. No automatic grant,
        // no attempt to reuse the previous signed-out session.
        while (active() && until - Date.now() > 85000 && !(await readScope())) {
          await new Promise((resolve) => globalThis.setTimeout(resolve, 1500));
        }
        requireCheck(active() && until - Date.now() > 80000);
        const reviewed = await executeOwnerText({
          service,
          feature,
          confirmedOperation,
          client: userClient,
          actor,
          nonce,
          authorize,
          sessionActive: checkSession,
          active,
          signal: globalThis.AbortSignal.timeout(75000)
        });
        requireCheck(reviewed?.result?.kind && active());
        return {
          status: 'complete',
          feature,
          display: ownerReviewText(feature, reviewed)
        };
      }
      if (action === 'fixtures') {
        const first = await authorize(nonce);
        const before = await readBudget(service, actor);
        const { prepareFixtures } = await import('./owner-trial-fixtures.mjs');
        const result = await prepareFixtures(
          service,
          active,
          undefined,
          checkSession
        );
        const last = await authorize(nonce);
        const after = await readBudget(service, actor);
        requireCheck(
          active() &&
            first.sessionId === last.sessionId &&
            before.totalMicros === after.totalMicros &&
            before.remaining === after.remaining &&
            before.used.size === after.used.size &&
            [...before.used].every((k) => after.used.has(k))
        );
        return {
          ...result,
          status: 'fixtures',
          prior: after.prior,
          remaining: after.remaining
        };
      }
      return await prepareHub({
        client: userClient,
        actor,
        nonce,
        authorize,
        sessionActive: checkSession,
        ledger: () => readBudget(service, actor),
        active
      });
    }
    await authorize(nonce);
    if (!execute) return { status: 'verified' };
    const recorder = createTrialReceiptRecorder({
      scope,
      serviceClient: service
    });
    let pending = Promise.resolve();
    const provider = createTrialOpenAiProvider({
      apiKey: env.NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY,
      projectId: scope.providerProjectId,
      fetchImpl: (url, opts) => {
        requireCheck(
          url === 'https://api.openai.com/v1/responses' &&
            opts.method === 'POST'
        );
        return fetch(url, { ...opts, redirect: 'error' });
      },
      onReceipt: (raw) => {
        pending = pending.then(() => recorder.record(raw));
        return pending;
      }
    });
    const trial = createPrepublishTrial({
      scope,
      serviceClient: service,
      provider,
      authorizeOwner: authorize,
      settleUsage: async (args) => {
        await pending;
        return recorder.settle(args);
      }
    });
    const signal = AbortSignal.timeout(75000);
    try {
      const result = await trial.execute(
        nonce,
        scope.operationId,
        trial.selection,
        () => !signal.aborted,
        signal
      );
      await pending;
      requireCheck(
        recorder.receipt?.outcome === 'terminal_receipt' &&
          result.result?.kind === 'prepublish_review_candidates'
      );
      await authorize(nonce);
      return {
        status: 'complete',
        items: result.result.items.map((x) => x.observation)
      };
    } finally {
      await pending;
    }
  } finally {
    const logout = await userClient.auth.signOut({ scope: 'local' });
    requireCheck(!logout.error && (!sid || (await checkSession()) === false));
  }
}
const input =
  process.argv[2] === '--owner-session' ||
  (process.argv[2] === '--owner-continuation' &&
    process.argv[3] === '--text-window')
    ? createInterface({
        input: process.stdin,
        terminal: false,
        crlfDelay: Infinity
      })
    : null;
try {
  console.log(JSON.stringify(await run(input?.[Symbol.asyncIterator]())));
} catch {
  console.log('{"status":"denied"}');
  process.exitCode = 1;
} finally {
  if (input) {
    input.close();
    process.stdin.destroy();
  }
}
