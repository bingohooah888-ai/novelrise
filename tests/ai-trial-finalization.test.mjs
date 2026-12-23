import test from 'node:test';
import assert from 'node:assert/strict';
import { createAiRouter } from '../api/_lib/ai/router.js';
import { createBoundTrialProvider } from '../api/_lib/ai/prepublish-trial-provider.js';
import {
  createTrialOpenAiProvider,
  createTrialReceiptRecorder
} from '../api/_lib/ai/prepublish-trial.js';
import {
  trialFailureDiagnostic,
  createPrepublishTrialHandler
} from '../api/ai-prepublish-trial.js';
import { createHash } from 'node:crypto';

const START = Date.parse('2026-12-01T00:00:00Z');
const actorId = '11111111-1111-4111-8111-111111111111';
const operationId = '22222222-2222-4222-8222-222222222222';
const id = '33333333-3333-4333-8333-333333333333';
const request = {
  featureKey: 'prepublish-check',
  principal: { id: actorId },
  workId: 5991,
  revision: 'fixture',
  system: 'fiction',
  user: 'fiction',
  operationId
};
const scope = {
  actorId,
  operationId,
  workId: 5991,
  featureKey: 'prepublish-check',
  sha: 'd'.repeat(40),
  runtimeSha: 'd'.repeat(40),
  previewHost: 'novelrise-fixture.vercel.app',
  staging: 'wmlzjgvxgoyrovdhbqbg',
  model: 'gpt-5.6-luna',
  capMicros: 250000000,
  maxOutputTokens: 4096,
  inputMicrosPerMillion: 254100000,
  outputMicrosPerMillion: 457380000,
  expiresAt: new Date(START + 60000).toISOString(),
  promptHash: createHash('sha256')
    .update(JSON.stringify(['fiction', 'fiction']))
    .digest('hex')
};

test('Luna cache receipt validates write lifetime and totals before a single settlement', async () => {
  const split = { ttl_30m_tokens: 2181, ttl_12h_tokens: 0 };
  const details = {
    cached_tokens: 0,
    cache_write_tokens: 2181,
    cache_write_tokens_details: split
  };
  const usage = {
    input_tokens: 2184,
    output_tokens: 318,
    total_tokens: 2502,
    input_tokens_details: details
  };
  async function record(patch, valid) {
    const f = fixture({ usage: { ...usage, ...patch } });
    if (valid) {
      await f.run();
      assert.equal(f.inspect().settlements, 1);
      assert.equal(
        f.inspect().row.trial_receipt.cacheWriteTokens,
        (patch.input_tokens_details ?? details).cache_write_tokens
      );
    } else {
      await assert.rejects(f.run);
      assert.equal(f.inspect().settlements, 0);
      assert.equal(f.inspect().row.status, 'reserved');
      assert.equal(f.inspect().row.trial_receipt.outcome, 'headers_received');
    }
  }
  await record({}, true);
  await record(
    { input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 } },
    true
  );
  await record(
    { input_tokens_details: { cached_tokens: 0, cache_write_tokens: 2181 } },
    true
  );
  await record({ total_tokens: 2501 }, false);
  for (const invalid of [
    null,
    {},
    { ...details, cached_tokens: 4 },
    {
      ...details,
      cache_write_tokens_details: { ...split, ttl_30m_tokens: 2180 }
    },
    {
      ...details,
      cache_write_tokens_details: { ttl_30m_tokens: 0, ttl_12h_tokens: 2181 }
    }
  ])
    await record({ input_tokens_details: invalid }, false);
});

function fixture({
  usage,
  late = false,
  disconnect = false,
  refuse = false,
  unknown = false,
  empty = false,
  claimLate = false,
  saveFail = false,
  badUsage = false
} = {}) {
  let clock = START,
    row,
    posts = 0,
    settlements = 0,
    timeout;
  const controller = new globalThis.AbortController();
  const stages = [];
  const client = {
    from() {
      let patch;
      const q = {
        update: (value) => {
          patch = value;
          return q;
        },
        eq: () => q,
        select: () => q,
        maybeSingle: async () => {
          assert.equal(row.status, 'reserved');
          if (saveFail) return { error: { message: 'private DB error' } };
          Object.assign(row, patch);
          return { data: { id } };
        }
      };
      return q;
    },
    async rpc(name, args) {
      assert.equal(name, 'novelight_ai_settle_usage');
      settlements++;
      assert.ok(row.trial_receipt?.outcome === 'terminal_receipt');
      if (refuse) return { data: false };
      assert.equal(args.p_reservation_id, id);
      assert.equal(args.p_charged_micros, usage ? 700402 : 256641);
      row.status = 'settled';
      row.charged = args.p_charged_micros;
      return { data: true };
    }
  };
  const recorder = createTrialReceiptRecorder({
    scope,
    serviceClient: client,
    onStage: (name, _error, elapsed) => {
      if (elapsed === undefined) stages.push(name);
    }
  });
  let pending = Promise.resolve();
  const rawProvider = createTrialOpenAiProvider({
    apiKey: 'fixture-only',
    projectId: 'proj_Fixture',
    onReceipt: (raw) => {
      pending = pending.then(() => recorder.record(raw));
      void pending.catch(() => {});
      return pending;
    },
    fetchImpl: async (_url, options) => {
      posts++;
      assert.equal(options.method, 'POST');
      return {
        ok: true,
        status: 200,
        headers: new Map([['x-request-id', 'req_fixture']]),
        json: async () => {
          if (late) clock = START + 20001;
          if (disconnect) controller.abort();
          if (unknown) throw Error('private body unavailable');
          return {
            id: 'resp_fixture',
            status: 'completed',
            model: scope.model,
            service_tier: 'default',
            output_text: empty ? '' : '{"items":[]}',
            usage: usage ?? {
              input_tokens: badUsage ? -1 : 245,
              output_tokens: 425,
              input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 }
            }
          };
        }
      };
    }
  });
  const provider = createBoundTrialProvider({
    enabled: true,
    executionApproved: true,
    scope,
    now: () => clock,
    verifyClaim: async () => {
      clock += claimLate ? 20001 : 500;
      return true;
    },
    provider: {
      generate: (args) => {
        timeout = args.timeoutMs;
        return rawProvider.generate(args);
      }
    }
  });
  const router = createAiRouter({
    enabled: true,
    prelimited: true,
    now: () => clock,
    onStage: (name, _error, elapsed) => {
      if (name && elapsed === undefined) stages.push(name);
    },
    authorize: async () => {
      clock += 500;
      return true;
    },
    routes: {
      'prepublish-check': [
        {
          provider: 'openai',
          model: scope.model,
          inputMicrosPerMillion: scope.inputMicrosPerMillion,
          outputMicrosPerMillion: scope.outputMicrosPerMillion,
          ...(usage ? { maxInputTokens: 922000 } : {}),
          maxOutputTokens: 4096,
          timeoutMs: 20000,
          priceValidUntil: scope.expiresAt
        }
      ]
    },
    providers: { openai: provider },
    audit: { record: async () => {} },
    budget: {
      reserve: async () => {
        if (row) return null;
        row = { id, status: 'reserved', claimed: false, ceiling: 250000000 };
        return { id };
      },
      claim: async () => {
        if (row.claimed) return false;
        row.claimed = true;
        return true;
      },
      settle: async ({ reservationId, chargedMicros }) => {
        await pending;
        return recorder.settle({
          p_reservation_id: reservationId,
          p_charged_micros: chargedMicros
        });
      }
    }
  });
  return {
    run: async () => {
      try {
        return await router.run({ ...request, signal: controller.signal });
      } finally {
        await pending.catch(() => {});
      }
    },
    inspect: () => ({ row, posts, settlements, timeout, stages }),
    recorder
  };
}

test('known receipt is persisted before one formal settlement; guard uses remaining deadline', async () => {
  const f = fixture();
  assert.equal((await f.run()).text, '{"items":[]}');
  const s = f.inspect();
  assert.equal(s.posts, 1);
  assert.equal(s.settlements, 1);
  assert.equal(s.timeout, 18500);
  assert.equal(s.row.charged, 256641);
  assert.equal(s.row.claimed, true);
  assert.doesNotMatch(JSON.stringify(s.row), /items|fiction|fixture-only/);
  await assert.rejects(f.run, /AI_BUDGET_DENIED/);
  assert.equal(f.inspect().posts, 1);
});

for (const mode of ['late', 'disconnect'])
  test(`${mode}: known receipt settles but no output or second dispatch`, async () => {
    const f = fixture({ [mode]: true });
    await assert.rejects(f.run, /AI_EXECUTION_INTERRUPTED/);
    const s = f.inspect();
    assert.equal(s.posts, 1);
    assert.equal(s.settlements, 1);
    assert.equal(s.row.status, 'settled');
    assert.equal(s.row.claimed, true);
    await assert.rejects(f.run);
    assert.equal(f.inspect().posts, 1);
  });

test('settlement refusal retains full reservation/receipt/claim and never retries the RPC', async () => {
  const f = fixture({ refuse: true });
  await assert.rejects(f.run);
  const s = f.inspect();
  assert.equal(s.row.status, 'reserved');
  assert.equal(s.row.ceiling, 250000000);
  assert.equal(s.row.trial_receipt.outcome, 'terminal_receipt');
  await assert.rejects(() =>
    f.recorder.settle({ p_reservation_id: id, p_charged_micros: 256641 })
  );
  assert.equal(f.inspect().settlements, 1);
  await assert.rejects(f.run);
  assert.equal(f.inspect().posts, 1);
});

test('cut body retains headers/full reservation; empty text may settle cost but never passes validator', async () => {
  const unknown = fixture({ unknown: true });
  await assert.rejects(unknown.run);
  assert.equal(unknown.inspect().settlements, 0);
  assert.equal(unknown.inspect().row.trial_receipt.outcome, 'headers_received');
  const empty = fixture({ empty: true });
  await assert.rejects(empty.run);
  assert.equal(empty.inspect().row.status, 'settled');
  assert.equal(empty.inspect().posts, 1);
  assert.equal(empty.inspect().stages.at(-1), 'provider_validation');
});

test('diagnostics accept only fixed stages/codes and never error bodies/stacks', () => {
  const e = trialFailureDiagnostic(
    'settlement',
    Error('AI_SETTLEMENT_UNAVAILABLE'),
    21001
  );
  assert.equal(e.stage, 'settlement');
  assert.equal(e.code, 'AI_SETTLEMENT_UNAVAILABLE');
  const bad = trialFailureDiagnostic(
    'private manuscript',
    Error('Bearer secret / private body'),
    NaN
  );
  assert.doesNotMatch(
    JSON.stringify(bad),
    /Bearer|manuscript|private|secret|stack/
  );
  assert.equal(bad.code, 'AI_TRIAL_UNAVAILABLE');
});

test('expired claim check never starts POST; invalid usage or unsaved receipt never settles', async () => {
  const expired = fixture({ claimLate: true });
  await assert.rejects(expired.run);
  assert.equal(expired.inspect().posts, 0);
  for (const mode of ['badUsage', 'saveFail']) {
    const f = fixture({ [mode]: true });
    await assert.rejects(f.run);
    assert.equal(f.inspect().settlements, 0);
    assert.equal(f.inspect().row.status, 'reserved');
    assert.equal(f.inspect().row.claimed, true);
  }
});

test('formal host distinguishes authorization 403 from configuration 503 without exposing errors', async () => {
  const env = {
    NOVELIGHT_AI_PREPUBLISH_TRIAL_APPROVED: 'true',
    NOVELIGHT_AI_PREPUBLISH_TRIAL_SCOPE: JSON.stringify({
      ...scope,
      episodeId: 8151,
      providerPrerequisitesVerified: true,
      providerProjectId: 'proj_Fixture'
    }),
    VERCEL_ENV: 'preview',
    VERCEL_URL: scope.previewHost,
    VERCEL_GIT_COMMIT_REF: 'codex/ai-minimum-20261130',
    VERCEL_GIT_COMMIT_SHA: scope.sha,
    SUPABASE_URL: 'https://wmlzjgvxgoyrovdhbqbg.supabase.co',
    NOVELIGHT_STAGING_SUPABASE_URL: 'https://wmlzjgvxgoyrovdhbqbg.supabase.co',
    SUPABASE_SECRET_KEY: 'sb_secret_fixture',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
    NOVELIGHT_STAGING_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
    NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY: 'synthetic-only',
    NOVELIGHT_AI_ENABLED: 'false',
    NOVELIGHT_AI_REVIEW_ENABLED: 'false',
    NOVELIGHT_AI_ADMIN_PREVIEW_ENABLED: 'false',
    NOVELIGHT_AI_020705_ONE_SHOT_ENABLED: 'false'
  };
  for (const mode of ['configuration', 'authorization']) {
    let status;
    const diagnostics = [];
    const res = {
      setHeader() {},
      status(code) {
        status = code;
        return this;
      },
      json: (body) => body
    };
    const body = await createPrepublishTrialHandler({
      env,
      now: () => START,
      logDiagnostic: (event) => diagnostics.push(event),
      fetchImpl: () => {
        throw Error('No network allowed');
      },
      createClientImpl: () => {
        if (mode === 'configuration') throw Error('private setup secret');
        return {
          supabaseUrl: env.SUPABASE_URL,
          from: () => {},
          rpc: () => {},
          auth: {
            getUser: async () => ({ data: { user: { app_metadata: {} } } })
          }
        };
      }
    })(
      {
        method: 'GET',
        headers: {
          host: scope.previewHost,
          origin: 'https://' + scope.previewHost,
          'x-novelight-prepublish-trial': '1',
          authorization: 'Bearer synthetic-token-never-log'
        }
      },
      res
    );
    assert.equal(status, mode === 'configuration' ? 503 : 403);
    assert.equal(body.error, 'AI_TRIAL_UNAVAILABLE');
    assert.equal(diagnostics[0].stage, mode);
    assert.doesNotMatch(
      JSON.stringify(diagnostics),
      /private|secret|synthetic-token/
    );
  }
});
