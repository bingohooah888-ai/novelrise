import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  resolvePrepublishTrial,
  createPrepublishTrial,
  TRIAL_TEXT,
  TRIAL_MAX_INPUT_TOKENS,
  createTrialOpenAiProvider
} from '../api/_lib/ai/prepublish-trial.js';
import { createPrepublishTrialHandler } from '../api/ai-prepublish-trial.js';
import { operationHash } from '../api/_lib/ai/prepublish-trial-provider.js';
const actorId = '77777777-7777-4777-8777-777777777776';
const now = Date.parse('2026-11-30T10:00:00Z');
const scope = {
  actorId,
  operationId: '77777777-7777-4777-8777-777777777779',
  sha: 'd'.repeat(40),
  workId: 5991,
  episodeId: 8151,
  model: 'gpt-5.6-luna',
  capMicros: 250000000,
  maxOutputTokens: 4096,
  inputMicrosPerMillion: 254100000,
  outputMicrosPerMillion: 457380000,
  providerPrerequisitesVerified: true,
  providerProjectId: 'proj_Synthetic',
  expiresAt: new Date(now + 60000).toISOString()
};
const env = {
  NOVELIGHT_AI_PREPUBLISH_TRIAL_APPROVED: 'true',
  NOVELIGHT_AI_PREPUBLISH_TRIAL_SCOPE: JSON.stringify(scope),
  VERCEL_ENV: 'preview',
  VERCEL_URL: 'novelrise-local-fixture.vercel.app',
  VERCEL_GIT_COMMIT_REF: 'codex/ai-minimum-20261130',
  VERCEL_GIT_COMMIT_SHA: scope.sha,
  SUPABASE_URL: 'https://wmlzjgvxgoyrovdhbqbg.supabase.co',
  NOVELIGHT_STAGING_SUPABASE_URL: 'https://wmlzjgvxgoyrovdhbqbg.supabase.co',
  NOVELIGHT_AI_ENABLED: 'false',
  NOVELIGHT_AI_REVIEW_ENABLED: 'false',
  NOVELIGHT_AI_ADMIN_PREVIEW_ENABLED: 'false',
  NOVELIGHT_AI_020705_ONE_SHOT_ENABLED: 'false'
};
test('trial host defaults OFF without constructing clients or Provider', async () => {
  let status;
  const res = {
    setHeader() {},
    status(s) {
      status = s;
      return this;
    },
    json(x) {
      return x;
    }
  };
  const result = await createPrepublishTrialHandler({
    env: {},
    createClientImpl: () => {
      throw Error('No clients allowed');
    }
  })({ method: 'POST' }, res);
  assert.equal(status, 404);
  assert.deepEqual(result, { error: 'AI_TRIAL_DISABLED' });
});
test('trial config refuses production, drift, broad enablement, expired and excessive prices', () => {
  assert.equal(resolvePrepublishTrial({}), null);
  assert.equal(resolvePrepublishTrial(env, now).capMicros, 250000000);
  assert.equal(TRIAL_MAX_INPUT_TOKENS, 922000);
  assert.equal(
    (922000n * 254100000n + 4096n * 457380000n + 999999n) / 1000000n,
    236153629n
  );
  assert.throws(() =>
    resolvePrepublishTrial(
      {
        ...env,
        NOVELIGHT_AI_PREPUBLISH_TRIAL_SCOPE: JSON.stringify({
          ...scope,
          capMicros: 7000000
        })
      },
      now
    )
  );
  for (const changed of [
    { VERCEL_ENV: 'production' },
    { VERCEL_GIT_COMMIT_SHA: 'e'.repeat(40) },
    { NOVELIGHT_AI_ENABLED: 'true' },
    {
      NOVELIGHT_AI_PREPUBLISH_TRIAL_SCOPE: JSON.stringify({
        ...scope,
        inputMicrosPerMillion: 900000000
      })
    },
    {
      NOVELIGHT_AI_PREPUBLISH_TRIAL_SCOPE: JSON.stringify({
        ...scope,
        expiresAt: new Date(now - 1).toISOString()
      })
    }
  ])
    assert.throws(() => resolvePrepublishTrial({ ...env, ...changed }, now));
});
test('formal handoff uses fixed nonsecret fixture, real owner capability, durable claim and existing validator', async () => {
  let row = null,
    posts = 0,
    ownerReads = 0,
    settles = 0;
  const s = resolvePrepublishTrial(env, now);
  const serviceClient = {
    supabaseUrl: env.SUPABASE_URL,
    from: () => {
      const q = {
        select: () => q,
        eq: () => q,
        abortSignal: () => q,
        maybeSingle: async () => ({ data: row }),
        insert: async () => ({ error: null })
      };
      return q;
    },
    rpc: async (name, p) => {
      if (name === 'novelight_ai_trial_allowed') return { data: true };
      if (name === 'novelight_ai_reserve_trial') {
        if (row) return { data: null };
        row = {
          id: '66666666-6666-4666-8666-666666666661',
          actor_id: p.p_actor_id,
          work_id: p.p_work_id,
          feature_key: p.p_feature_key,
          request_hash: p.p_request_hash,
          ceiling_micros: p.p_ceiling_micros,
          status: 'reserved',
          dispatch_claimed: false
        };
        return { data: row.id };
      }
      if (name === 'novelight_ai_claim_trial') {
        assert.equal(p.p_request_hash, operationHash(actorId, s.operationId));
        if (row.dispatch_claimed) return { data: false };
        row.dispatch_claimed = true;
        return { data: true };
      }
      if (name === 'novelight_ai_settle_usage') {
        settles++;
        row.status = 'settled';
        return { data: true };
      }
      throw Error('Unexpected RPC');
    }
  };
  const ownerReader = {
    catalog: async () => {
      ownerReads++;
      return { episodes: [{ id: '8151', novelId: '5991' }] };
    }
  };
  const trial = createPrepublishTrial({
    scope: s,
    ownerReader,
    verifyActor: async (token) =>
      token === 'authorized-fixture-token' ? actorId : 'other',
    serviceClient,
    provider: {
      generate: async (args) => {
        posts++;
        assert.ok(args.user.includes(TRIAL_TEXT.split('\n')[0]));
        assert.equal(args.user.includes('PRIVATE EXISTING MANUSCRIPT'), false);
        return {
          terminal: true,
          text: '{"items":[]}',
          usage: { inputTokens: 300, outputTokens: 10 }
        };
      }
    },
    now: () => now
  });
  await assert.rejects(() => trial.inspect('other-token'));
  const info = await trial.inspect('authorized-fixture-token');
  assert.equal(info.fixtureOnly, true);
  assert.match(info.sourceHash, /^[a-f0-9]{64}$/);
  assert.equal(info.fixtureText, TRIAL_TEXT);
  await assert.rejects(() =>
    trial.execute(
      'authorized-fixture-token',
      s.operationId,
      { novelId: '6041', episodeIds: ['8201'] },
      () => true
    )
  );
  assert.equal(posts, 0);
  const result = await trial.execute(
    'authorized-fixture-token',
    s.operationId,
    trial.selection,
    () => true
  );
  assert.equal(result.result.kind, 'prepublish_review_candidates');
  assert.equal(result.result.blocksPublication, false);
  assert.equal(posts, 1);
  assert.equal(settles, 1);
  // The tiny fixture must not shrink the Provider-specification reservation.
  assert.equal(row.ceiling_micros, 250000000);
  assert.ok(ownerReads >= 4);
  await assert.rejects(() =>
    trial.execute(
      'authorized-fixture-token',
      s.operationId,
      trial.selection,
      () => true
    )
  );
  assert.equal(posts, 1);
  assert.equal(
    createHash('sha256').update(TRIAL_TEXT).digest('hex').length,
    64
  );
});
test('Provider adapter pins project/store/tier, retains metadata only and never retries', async () => {
  let calls = 0,
    receipt;
  const provider = createTrialOpenAiProvider({
    apiKey: 'synthetic-not-a-key',
    projectId: 'proj_Synthetic',
    onReceipt: (r) => {
      receipt = r;
    },
    fetchImpl: async (_url, options) => {
      calls++;
      const body = JSON.parse(options.body);
      assert.equal(body.store, false);
      assert.equal(body.service_tier, 'default');
      assert.equal(body.tools.length, 0);
      assert.equal(options.headers['OpenAI-Project'], 'proj_Synthetic');
      return {
        ok: true,
        headers: new Map([['x-request-id', 'req_synthetic']]),
        json: async () => ({
          id: 'resp_synthetic',
          model: scope.model,
          service_tier: 'default',
          status: 'completed',
          usage: { input_tokens: 10, output_tokens: 3 },
          output_text: '{"items":[]}'
        })
      };
    }
  });
  const r = await provider.generate({
    model: scope.model,
    system: 'fiction',
    user: 'fiction',
    maxOutputTokens: 4096,
    timeoutMs: 1000,
    terminalReceiptRequired: true,
    requestId: 'a'.repeat(64)
  });
  assert.equal(calls, 1);
  assert.equal(r.terminal, true);
  assert.equal(receipt.responseId, 'resp_synthetic');
  assert.equal(Object.hasOwn(receipt, 'output_text'), false);
});
