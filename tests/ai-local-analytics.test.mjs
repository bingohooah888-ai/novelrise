import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  LOCAL_ANALYTICS,
  ANALYTICS_PROJECT,
  createLocalAnalyticsDelegation,
  localAnalyticsEnabled
} from '../api/_lib/ai/isolated-text-delegation.js';
import {
  TEXT_CARRIED_RESERVATION as old,
  createLocalAnalyticsProvider
} from '../api/_lib/ai/prepublish-trial-provider.js';
import {
  sourceActor,
  sourceSession,
  financialSession,
  operationId,
  sourceToken,
  financialToken,
  financialUrl
} from './helpers/isolated-text-host.mjs';

test('Local analytics uses only fresh, single-operation accounting grants and full carry limits', async () => {
  const saved = process.env;
  try {
    process.env = {
      NOVELIGHT_LOCAL_EVIDENCE: LOCAL_ANALYTICS,
      NOVELIGHT_AI_ENABLED: 'false',
      NOVELIGHT_AI_REVIEW_ENABLED: 'false',
      NOVELIGHT_AI_ADMIN_PREVIEW_ENABLED: 'false',
      NOVELIGHT_AI_020705_ONE_SHOT_ENABLED: 'false'
    };
    const featureKey = 'analytics-copilot',
      selection = { novelId: '701', days: 30, episodeIds: ['801'] },
      sourceHash = 'a'.repeat(64),
      sha = 'b'.repeat(40);
    const sourceUrl = 'http://127.0.0.1:58293',
      now = Date.now();
    const binding = {
      featureKey,
      sourceRole: 'author',
      sourceActorId: sourceActor,
      sourceSessionId: sourceSession,
      financialActorId: old.actorId,
      financialSessionId: financialSession,
      financialWorkId: 5991,
      sourceWorkId: 701,
      operationId,
      selectionHash: createHash('sha256')
        .update(JSON.stringify(selection))
        .digest('hex'),
      sourceHash
    };
    const plan = {
      kind: LOCAL_ANALYTICS,
      ownerApproved: true,
      phase: 'execute',
      sourceUrl,
      accountingUrl: financialUrl,
      sha,
      issuedAt: new Date(now - 1000).toISOString(),
      expiresAt: new Date(now + 600000).toISOString(),
      bindings: [binding],
      providerPrerequisitesVerified: true,
      providerProjectId: ANALYTICS_PROJECT,
      model: 'gpt-5.6-luna',
      capMicros: 250000000,
      maxInputTokens: 922000,
      maxOutputTokens: 4096,
      inputMicrosPerMillion: 254100000,
      outputMicrosPerMillion: 457380000,
      externalProcessingApproved: true,
      priorNanoUSD: 595982900,
      batchNanoUSD: 384789000,
      usageCheckedAt: new Date(now).toISOString()
    };
    function side(supabaseUrl, sub, session_id) {
      return {
        supabaseUrl,
        auth: {
          getClaims: async () => ({
            data: {
              claims: {
                iss: supabaseUrl + '/auth/v1',
                sub,
                session_id,
                aud: 'authenticated',
                role: 'authenticated',
                iat: Math.floor(now / 1000),
                exp: Math.floor(now / 1000) + 900
              }
            }
          }),
          getUser: async () => ({ data: { user: { id: sub } } })
        },
        rpc: async (name) => ({
          data:
            name === 'novelight_ai_trial_scope'
              ? globalThis.structuredClone(plan)
              : name === 'novelight_ai_session_exists'
        }),
        from: () => ({
          select() {
            return this;
          },
          eq() {
            return this;
          },
          maybeSingle: async () => ({ data: { id: 5991, user_id: sub } })
        })
      };
    }
    const source = side(sourceUrl, sourceActor, sourceSession),
      financial = side(financialUrl, old.actorId, financialSession);
    const init = () =>
      createLocalAnalyticsDelegation(
        {
          source,
          financial,
          sourceService: source,
          financialService: financial,
          sourceToken,
          financialToken,
          financialActorIds: [old.actorId],
          sha
        },
        featureKey
      );
    const request = {
      featureKey,
      selection,
      action: 'execute',
      sourceHash,
      operationId
    };
    const current = init();
    assert.equal((await current.verify(request)).financialActorId, old.actorId);
    for (const [key, value] of Object.entries({
      ownerApproved: false,
      kind: 'local-evidence-v1',
      sha: 'f'.repeat(40),
      providerProjectId: 'proj_other',
      providerPrerequisitesVerified: false,
      batchNanoUSD: 384789001,
      priorNanoUSD: 600000001,
      usageCheckedAt: new Date(now - 601000).toISOString(),
      bindings: [binding, binding],
      sourceUrl: financialUrl,
      accountingUrl: sourceUrl,
      phase: 'prepare',
      capMicros: 1
    })) {
      const prev = plan[key];
      plan[key] = value;
      await assert.rejects(() => init().verify(request), /DENIED/);
      plan[key] = prev;
    }
    plan.batchNanoUSD--;
    await assert.rejects(() => current.verify(request), /DENIED/);
    for (const key of [
      'comment-summary',
      'error-log-summary',
      'art-generation'
    ])
      assert.equal(localAnalyticsEnabled(key), false);
    for (const [k, v] of Object.entries({
      NODE_ENV: 'production',
      VERCEL_ENV: 'preview',
      SUPABASE_URL: financialUrl,
      NOVELIGHT_LOCAL_EVIDENCE: 'offline'
    })) {
      const prev = process.env[k];
      process.env[k] = v;
      assert.throws(init, /DENIED/);
      if (prev === undefined) delete process.env[k];
      else process.env[k] = prev;
    }
    assert.throws(
      () =>
        createLocalAnalyticsProvider(
          { scope: { ...plan, featureKey } },
          source,
          async () => {}
        ),
      /DENIED/
    );
  } finally {
    process.env = saved;
  }
});
