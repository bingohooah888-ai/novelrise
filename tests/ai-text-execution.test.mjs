import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { AI_FEATURES } from '../api/_lib/ai/registry.js';
import { TEXT_BATCH_BUDGET } from '../api/_lib/ai/prepublish-trial-provider.js';
import {
  AI_TEXT_CONTRACTS,
  createOfflineConnectedReview
} from '../api/_lib/ai/offline-connected-review.js';
import {
  createAiTextReviewHandler,
  resolveTextPolicy
} from '../api/ai-text-review.js';
import {
  textFormalHostFixture,
  selections,
  actorId
} from './helpers/text-formal-host.mjs';

test('server source ceiling reaches the formal Reader; client cannot expand it', async () => {
  const f = textFormalHostFixture();
  f.env.NOVELIGHT_AI_TEXT_POLICY = JSON.stringify({
    ...f.policy,
    sourceNovelIds: ['7']
  });
  const request = {
    featureKey: 'discovery-assistant',
    selection: selections['discovery-assistant'],
    consent: true
  };
  const p = await f.handle({ action: 'prepare', ...request });
  assert.equal(p.status, 200);
  const r = await f.handle({
    action: 'execute',
    ...request,
    operationId: p.body.operationId,
    sourceHash: p.body.sourceHash
  });
  assert.equal(r.status, 200);
  assert.equal(f.state.posts, 1);
  const other = textFormalHostFixture();
  other.env.NOVELIGHT_AI_TEXT_POLICY = JSON.stringify({
    ...other.policy,
    sourceNovelIds: ['8']
  });
  assert.equal(
    (await other.handle({ action: 'prepare', ...request })).status,
    503
  );
  assert.equal(other.state.posts, 0);
  assert.equal(
    (
      await other.handle({
        action: 'prepare',
        ...request,
        sourceNovelIds: ['7']
      })
    ).status,
    400
  );
  for (const sourceNovelIds of [[], ['0'], ['7', '7'], [7], null])
    assert.throws(() =>
      resolveTextPolicy(
        {
          NOVELIGHT_AI_TEXT_POLICY: JSON.stringify({
            ...f.policy,
            sourceNovelIds
          })
        },
        'discovery-assistant'
      )
    );
});

test('E2E-only dependency environment can load the real host with mocked clients', () => {
  const result = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    import {registerHooks} from 'node:module';
    registerHooks({resolve(name,context,next){if(name==='@supabase/supabase-js')throw Error('SDK unavailable in E2E job');return next(name,context);}});
    const {textFormalHostFixture,selections}=await import('./tests/helpers/text-formal-host.mjs');
    const f=textFormalHostFixture();const r=await f.handle({action:'prepare',featureKey:'title-synopsis-ab',selection:selections['title-synopsis-ab'],consent:true});
    if(r.status!==200 || f.state.posts!==0)throw Error('Mocked host import failed');
    console.log('PASS');
  `
    ],
    { encoding: 'utf8', timeout: 5000 }
  );
  assert.equal(result.trim(), 'PASS');
});

test('limited batch cap derives 0.90USD from the existing atomic reservation and conservative charges', () => {
  const b = TEXT_BATCH_BUDGET;
  const maxNanoUSD = 922000n * 500n + 4096n * 1800n;
  const hold = ((maxNanoUSD * 11n + 9n) / 10n + 999n) / 1000n;
  assert.equal(hold, BigInt(b.providerHoldMicroUSD));
  assert.ok(254100000n >= 231n * 550000n);
  assert.equal(457380000n, 231n * 1980000n);
  assert.equal(
    BigInt(b.maxRuntimeCapMicros - b.reservationMicros),
    BigInt(b.maxMicroUSD - b.providerHoldMicroUSD) * BigInt(b.coefficientRatio)
  );
  assert.ok(b.maxRuntimeCapMicros < 2 * b.reservationMicros);
});

test('actual text host refuses dispatch when any SQL cap exceeds the proved batch bound', async () => {
  const f = textFormalHostFixture({ mode: 'excess-batch-cap' });
  const request = {
    featureKey: 'title-synopsis-ab',
    selection: selections['title-synopsis-ab'],
    consent: true
  };
  const p = await f.handle({ action: 'prepare', ...request });
  assert.equal(p.status, 200);
  const r = await f.handle({
    action: 'execute',
    ...request,
    operationId: p.body.operationId,
    sourceHash: p.body.sourceHash
  });
  assert.equal(r.status, 503);
  assert.equal(f.state.posts, 0);
  assert.equal(f.state.settlements, 0);
  assert.equal(f.state.ledger.status, 'reserved');
  assert.equal(f.state.ledger.dispatch_claimed, true);
});

test('32 contracts resolve existing audience adapters and expected kinds (routing, not live authorization evidence)', async () => {
  const keys = Object.keys(AI_FEATURES).filter((x) => x !== 'art-generation');
  assert.deepEqual(Object.keys(AI_TEXT_CONTRACTS).sort(), keys.sort());
  assert.equal(keys.length, 32);
  const counts = { author: 0, reader: 0, admin: 0 };
  for (const featureKey of keys) {
    const { reader, kind } = AI_TEXT_CONTRACTS[featureKey];
    const audience = AI_FEATURES[featureKey].audience;
    counts[audience]++;
    const req = {},
      res = {},
      token = 'synthetic-token';
    const selection = {};
    let passed;
    const connected = createOfflineConnectedReview({
      [reader]: {
        async prepare(...args) {
          passed = args;
          return {
            requestHash: 'a'.repeat(64),
            prompt: { system: 'untrusted', user: '{}' }
          };
        },
        async review(...args) {
          assert.deepEqual(args.slice(0, -1), passed);
          return { kind };
        }
      }
    });
    const auth = audience === 'admin' ? { req, res } : { token };
    const request = { featureKey, selection };
    await connected.prepare(request, auth);
    const expected =
      audience !== 'admin'
        ? [featureKey, selection, token]
        : ['report', 'abuse'].includes(reader)
          ? [req, res]
          : ['incident', 'kpi'].includes(reader)
            ? [selection, req, res]
            : [featureKey, selection, req, res];
    assert.deepEqual(passed, expected, featureKey);
    const result = await connected.review(request, auth, {
      requestHash: 'a'.repeat(64),
      modelText: '{}'
    });
    assert.equal(result.result.kind, kind);
  }
  assert.deepEqual(counts, { author: 17, reader: 6, admin: 9 });
});

test('formal host remains OFF before clients/network; client cannot grant roles, prices, consent or different sources', async () => {
  let status;
  const handler = createAiTextReviewHandler({
    env: {},
    createClientImpl() {
      throw Error('No client allowed');
    }
  });
  await handler(
    { method: 'POST' },
    {
      setHeader() {},
      status(s) {
        status = s;
        return this;
      },
      json() {}
    }
  );
  assert.equal(status, 404);
  const f = textFormalHostFixture();
  const body = {
    action: 'prepare',
    featureKey: 'title-synopsis-ab',
    selection: selections['title-synopsis-ab'],
    consent: true
  };
  for (const extra of [
    { actorId },
    { model: 'other' },
    { capMicros: 1 },
    { principal: { isAdmin: true } }
  ]) {
    assert.equal((await f.handle({ ...body, ...extra })).status, 400);
  }
  assert.equal((await f.handle({ ...body, consent: false })).status, 400);
  assert.equal(
    (await f.handle(body, { originHeader: 'https://other.invalid' })).status,
    403
  );
  assert.equal(
    (await f.handle({ ...body, featureKey: 'art-generation' })).status,
    400
  );
  f.env.NOVELIGHT_AI_TEXT_POLICY = JSON.stringify({
    ...f.policy,
    providerPrerequisitesVerified: false
  });
  assert.throws(() => resolveTextPolicy(f.env, body.featureKey));
  assert.equal(f.state.posts, 0);
});

for (const featureKey of Object.keys(selections))
  test(
    'new formal host + real Reader/prompt/validator, normal RPC and metadata receipt: ' +
      featureKey,
    async (t) => {
      const f = textFormalHostFixture();
      const request = {
        featureKey,
        selection: selections[featureKey],
        consent: true
      };
      const prepared = await f.handle({ action: 'prepare', ...request });
      assert.equal(prepared.status, 200, JSON.stringify(prepared.body));
      assert.equal(Object.hasOwn(prepared.body, 'prompt'), false);
      f.state.calls = {};
      const began = globalThis.performance.now();
      const response = await f.handle({
        action: 'execute',
        ...request,
        operationId: prepared.body.operationId,
        sourceHash: prepared.body.sourceHash
      });
      assert.equal(response.status, 200, JSON.stringify(response.body));
      t.diagnostic(
        JSON.stringify({
          featureKey,
          elapsedMs: Math.round(globalThis.performance.now() - began),
          calls: f.state.calls,
          boundaryCount: Object.values(f.state.calls).reduce((a, b) => a + b, 0)
        })
      );
      assert.equal(
        response.body.result.kind,
        AI_TEXT_CONTRACTS[featureKey].kind
      );
      assert.equal(f.state.posts, 1);
      assert.equal(f.state.settlements, 1);
      assert.equal(f.state.ledger.status, 'settled');
      assert.equal(f.state.ledger.ceiling_micros, 250000000);
      assert.equal(
        f.state.ledger.work_id,
        featureKey === 'title-synopsis-ab' ? 7 : null
      );
      assert.equal(f.state.calls['rpc.novelight_ai_reserve_trial'], undefined);
      assert.equal(f.state.calls['rpc.novelight_ai_trial_allowed'], undefined);
      assert.equal(JSON.stringify(f.state.ledger).includes('架空の朝'), false);
      const duplicate = await f.handle({
        action: 'execute',
        ...request,
        operationId: prepared.body.operationId,
        sourceHash: prepared.body.sourceHash
      });
      assert.equal(duplicate.status, 503);
      assert.equal(f.state.posts, 1);
    }
  );

test('new host preserves owner, admin, source hash and normal STOP boundaries without dispatch', async () => {
  for (const condition of [
    'owner',
    'admin',
    'source',
    'STOP',
    'STOP-before-send'
  ]) {
    const f = textFormalHostFixture({ mode: condition });
    const featureKey =
      condition === 'admin' ? 'official-faq-assistant' : 'title-synopsis-ab';
    const request = {
      featureKey,
      selection: selections[featureKey],
      consent: true
    };
    const p = await f.handle({ action: 'prepare', ...request });
    assert.equal(p.status, 200);
    if (condition === 'owner')
      f.state.owner = '22222222-2222-4222-8222-222222222222';
    if (condition === 'admin')
      f.env.NOVELIGHT_ADMIN_USER_IDS = '22222222-2222-4222-8222-222222222222';
    const r = await f.handle({
      action: 'execute',
      ...request,
      operationId: p.body.operationId,
      sourceHash: condition === 'source' ? 'f'.repeat(64) : p.body.sourceHash
    });
    assert.notEqual(r.status, 200, condition);
    assert.equal(f.state.posts, 0, condition);
  }
});

test('new host analytics Free denial and Standard/Premium prepare use actual existing plan Reader', async () => {
  for (const plan of ['free', 'standard', 'premium']) {
    const f = textFormalHostFixture();
    f.state.plan = plan;
    const p = await f.handle({
      action: 'prepare',
      featureKey: 'analytics-copilot',
      selection: { novelId: '7', days: 7, episodeIds: ['71'] },
      consent: true
    });
    assert.equal(p.status, plan === 'free' ? 503 : 200, plan);
    assert.equal(f.state.posts, 0);
  }
});

test('known receipt settles once even when final validation or fresh authorization refuses delivery', async () => {
  for (const mode of [
    'invalid-output',
    'revoked-after-provider',
    'owner-lost-during-audit',
    'settlement-refused'
  ]) {
    const f = textFormalHostFixture({ mode });
    const request = {
      featureKey: 'title-synopsis-ab',
      selection: selections['title-synopsis-ab'],
      consent: true
    };
    const p = await f.handle({ action: 'prepare', ...request });
    const r = await f.handle({
      action: 'execute',
      ...request,
      operationId: p.body.operationId,
      sourceHash: p.body.sourceHash
    });
    assert.equal(r.status, mode === 'invalid-output' ? 422 : 503, mode);
    assert.equal(f.state.posts, 1);
    assert.equal(f.state.settlements, 1);
    assert.equal(
      f.state.ledger.status,
      mode === 'settlement-refused' ? 'reserved' : 'settled'
    );
    assert.ok(f.state.ledger.trial_receipt);
    assert.equal(Object.hasOwn(r.body, 'result'), false);
  }
});

test('normal STOP permits input-only prepare without a Provider key, never dispatch', async () => {
  const f = textFormalHostFixture();
  f.env.NOVELIGHT_AI_ENABLED = 'false';
  f.env.NOVELIGHT_AI_REVIEW_ENABLED = 'false';
  delete f.env.NOVELIGHT_AI_TEXT_API_KEY;
  const request = {
    featureKey: 'title-synopsis-ab',
    selection: selections['title-synopsis-ab'],
    consent: true
  };
  const p = await f.handle({ action: 'prepare', ...request });
  assert.equal(p.status, 200);
  assert.equal(p.body.executionEnabled, false);
  const r = await f.handle({
    action: 'execute',
    ...request,
    operationId: p.body.operationId,
    sourceHash: p.body.sourceHash
  });
  assert.equal(r.status, 404);
  assert.equal(f.state.posts, 0);
  assert.equal(f.state.ledger, null);
});

test(
  'new general author path tolerates measured Auth/DB/Provider delays without fixture-only shortcuts',
  { timeout: 60000 },
  async (t) => {
    const f = textFormalHostFixture({
      authMs: 1400,
      dataMs: 350,
      providerMs: 9872
    });
    const request = {
      featureKey: 'title-synopsis-ab',
      selection: selections['title-synopsis-ab'],
      consent: true
    };
    const p = await f.handle({ action: 'prepare', ...request });
    assert.equal(p.status, 200);
    const r = await f.handle({
      action: 'execute',
      ...request,
      operationId: p.body.operationId,
      sourceHash: p.body.sourceHash
    });
    assert.equal(r.status, 200, JSON.stringify(f.state.diagnostics));
    assert.equal(f.state.posts, 1);
    assert.equal(f.state.settlements, 1);
    const d = f.state.diagnostics.at(-1);
    assert.ok(d.elapsedMs < 60000);
    t.diagnostic(JSON.stringify(d));
  }
);
