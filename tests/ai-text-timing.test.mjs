import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { TEXT_TIMING } from '../api/_lib/ai/text-execution.js';
import { TRIAL_TIMING } from '../api/_lib/ai/prepublish-trial.js';
import { createAiRouter } from '../api/_lib/ai/router.js';
import {
  textFormalHostFixture,
  selections,
  actorId
} from './helpers/text-formal-host.mjs';

const request = {
  featureKey: 'title-synopsis-ab',
  selection: selections['title-synopsis-ab'],
  consent: true
};
const drain = async () => {
  for (let n = 0; n < 300; n++) await Promise.resolve();
};
async function begin(t, options = {}) {
  t.mock.timers.enable({
    apis: ['Date', 'setTimeout'],
    now: new Date('2026-12-02T04:00:00Z')
  });
  const f = textFormalHostFixture(options);
  const p = await f.handle({ action: 'prepare', ...request });
  assert.equal(p.status, 200);
  const body = {
    action: 'execute',
    ...request,
    operationId: p.body.operationId,
    sourceHash: p.body.sourceHash
  };
  const running = f.handle(body);
  await drain();
  return { f, running, body };
}

test('general timing fits every finite layer without changing representative trial limits', async () => {
  assert.deepEqual(TEXT_TIMING, {
    profile: 'text',
    prepareMs: 12000,
    dispatchMs: 15000,
    providerMs: 60000,
    settlementMs: 10000,
    reviewMs: 15000,
    totalMs: 120000,
    cleanupMs: 10000,
    dbMs: 3000,
    vercelSeconds: 150,
    browserMs: 160000
  });
  assert.equal(TRIAL_TIMING.providerMs, 20000);
  assert.equal(TRIAL_TIMING.totalMs, 75000);
  assert.equal(TRIAL_TIMING.vercelSeconds, 90);
  assert.equal(TRIAL_TIMING.browserMs, 95000);
  assert.ok(
    TEXT_TIMING.prepareMs +
      TEXT_TIMING.dispatchMs +
      TEXT_TIMING.providerMs +
      TEXT_TIMING.settlementMs +
      TEXT_TIMING.reviewMs <=
      TEXT_TIMING.totalMs
  );
  assert.ok(
    TEXT_TIMING.totalMs + TEXT_TIMING.cleanupMs <
      TEXT_TIMING.vercelSeconds * 1000
  );
  assert.ok(TEXT_TIMING.vercelSeconds * 1000 < TEXT_TIMING.browserMs);
  const config = JSON.parse(
    await readFile(
      new globalThis.URL('../vercel.json', import.meta.url),
      'utf8'
    )
  );
  assert.equal(
    config.functions['api/ai-text-review.js'].maxDuration,
    TEXT_TIMING.vercelSeconds
  );
  assert.equal(
    config.functions['api/ai-prepublish-trial.js'].maxDuration,
    TRIAL_TIMING.vercelSeconds
  );
  const ui = await readFile(
    new globalThis.URL('../novelight-ai-review-result.js', import.meta.url),
    'utf8'
  );
  const text = ui.slice(
    ui.indexOf('function mountTextExecution('),
    ui.indexOf('function mountTextExecution(') + 10000
  );
  assert.match(text, /setTimeout\(\(\) => abort.abort\(\), 160000\)/);
  assert.match(ui, /AbortSignal.timeout\(95000\)/);
});

for (const providerMs of [25000, 59500])
  test(
    'actual host accepts bounded Provider response at ' +
      providerMs +
      'ms (virtual clock)',
    async (t) => {
      const { f, running, body } = await begin(t, { providerMs });
      assert.equal(f.state.posts, 1);
      t.mock.timers.tick(providerMs);
      await drain();
      const r = await running;
      assert.equal(r.status, 200, JSON.stringify(f.state.diagnostics));
      assert.equal(r.body.result.kind, 'metadata_drafts');
      assert.equal(f.state.settlements, 1);
      assert.equal(f.state.ledger.status, 'settled');
      assert.equal(f.state.diagnostics.at(-1).timings.provider, providerMs);
      assert.equal((await f.handle(body)).status, 503);
      assert.equal(f.state.posts, 1);
    }
  );

for (const options of [{ providerMs: 61000 }, { mode: 'unknown-receipt' }])
  test(
    'Provider deadline/unknown receipt retains full reservation without retry ' +
      JSON.stringify(options),
    async (t) => {
      const { f, running } = await begin(t, options);
      t.mock.timers.tick(TEXT_TIMING.providerMs);
      await drain();
      const r = await running;
      assert.equal(r.status, 503);
      assert.equal(f.state.posts, 1);
      assert.equal(f.state.settlements, 0);
      assert.equal(f.state.ledger.status, 'reserved');
      assert.equal(f.state.ledger.dispatch_claimed, true);
      assert.equal(f.state.ledger.trial_receipt, undefined);
      assert.equal(f.state.diagnostics.at(-1).failurePhase, 'provider');
    }
  );

test('known receipt settles independently after a disconnected 25s response', async (t) => {
  const { f, running } = await begin(t, {
    mode: 'disconnect-after-provider',
    providerMs: 25000,
    settlementMs: 9000
  });
  t.mock.timers.tick(25000);
  await drain();
  assert.equal(f.state.settlements, 1);
  t.mock.timers.tick(9000);
  await drain();
  const r = await running;
  assert.notEqual(r.status, 200);
  assert.equal(f.state.posts, 1);
  assert.equal(f.state.settlements, 1);
  assert.equal(f.state.ledger.status, 'settled');
  assert.equal(f.state.ledger.trial_receipt.outcome, 'terminal_receipt');
  assert.equal(r.body.result, undefined);
});

test('permission loss after a 25s response refuses delivery but preserves settlement', async (t) => {
  const { f, running } = await begin(t, {
    mode: 'revoked-after-provider',
    providerMs: 25000
  });
  t.mock.timers.tick(25000);
  await drain();
  const r = await running;
  assert.notEqual(r.status, 200);
  assert.equal(f.state.ledger.status, 'settled');
  assert.equal(f.state.posts, 1);
  assert.equal(f.state.settlements, 1);
});

test('settlement refusal after a 25s terminal response never delivers or retries', async (t) => {
  const { f, running } = await begin(t, {
    mode: 'settlement-refused',
    providerMs: 25000
  });
  t.mock.timers.tick(25000);
  await drain();
  const r = await running;
  assert.equal(r.status, 503);
  assert.equal(f.state.posts, 1);
  assert.equal(f.state.settlements, 1);
  assert.equal(f.state.ledger.status, 'reserved');
  assert.equal(f.state.ledger.trial_receipt.outcome, 'terminal_receipt');
});

test('insufficient scope lifetime refuses before reservation', async (t) => {
  const { f, running } = await begin(t, {
    scopeMs: TEXT_TIMING.totalMs + TEXT_TIMING.cleanupMs - 1
  });
  assert.equal((await running).status, 403);
  assert.equal(f.state.posts, 0);
  assert.equal(f.state.ledger, null);
});

test('STOP after claim still prevents the first Provider POST', async (t) => {
  const { f, running } = await begin(t, { mode: 'stop-after-claim' });
  assert.equal((await running).status, 503);
  assert.equal(f.state.posts, 0);
  assert.equal(f.state.ledger.status, 'reserved');
  assert.equal(f.state.ledger.dispatch_claimed, true);
});

test('absolute120s expiry refuses an unresolved Provider outcome', async (t) => {
  const { f, running } = await begin(t, { mode: 'unknown-receipt' });
  t.mock.timers.tick(TEXT_TIMING.totalMs + 1);
  await drain();
  assert.equal((await running).status, 503);
  assert.equal(f.state.posts, 1);
  assert.equal(f.state.settlements, 0);
  assert.equal(f.state.ledger.status, 'reserved');
});

test('diagnostics retain the failed Provider boundary without raw error text', async (t) => {
  const { f, running } = await begin(t, { mode: 'provider-network-error' });
  assert.equal((await running).status, 503);
  const d = f.state.diagnostics.at(-1);
  assert.equal(d.failurePhase, 'provider');
  assert.equal(d.failureCode, 'AI_NETWORK_UNAVAILABLE');
  assert.doesNotMatch(
    JSON.stringify(d),
    /PRIVATE_SYNTHETIC_SENTINEL|Bearer|synthetic-user-token/
  );
  assert.equal(f.state.ledger.status, 'reserved');
  assert.equal(f.state.posts, 1);
});

test('other Router compositions cannot opt into 60s by changing a route alone', async () => {
  const route = {
    provider: 'openai',
    model: 'gpt-5.6-luna',
    maxInputTokens: 922000,
    maxOutputTokens: 4096,
    inputMicrosPerMillion: 254100000,
    outputMicrosPerMillion: 457380000,
    priceValidUntil: new Date(Date.now() + 600000).toISOString(),
    timeoutMs: 60000
  };
  const router = createAiRouter({
    enabled: true,
    prelimited: true,
    authorize: async () => true,
    budget: {
      reserve() {
        throw Error('No reservation');
      },
      claim() {},
      settle() {}
    },
    audit: { record() {} },
    providers: {
      openai: {
        generate() {
          throw Error('No POST');
        }
      }
    },
    routes: { 'prepublish-check': [route] },
    timing: {
      ...TRIAL_TIMING,
      absoluteDeadlineMs: Date.now() + TRIAL_TIMING.totalMs
    }
  });
  await assert.rejects(
    () =>
      router.run({
        featureKey: 'prepublish-check',
        principal: { id: actorId },
        workId: 7,
        revision: 'revision',
        operationId: '33333333-3333-4333-8333-333333333333',
        system: 'Synthetic',
        user: 'Synthetic'
      }),
    /AI_PRICE_NOT_CONFIGURED/
  );
});
