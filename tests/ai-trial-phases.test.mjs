import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { formalHostFixture } from './helpers/prepublish-formal-host.mjs';
import { TRIAL_TIMING } from '../api/_lib/ai/prepublish-trial.js';
import { createPrepublishTrialHandler } from '../api/ai-prepublish-trial.js';

test('formal host completes validator with one reservation, claim, receipt, settlement and fresh authorization', async () => {
  const f = formalHostFixture();
  const r = await f.handle();
  assert.equal(r.status, 200);
  assert.equal(r.body.result.kind, 'prepublish_review_candidates');
  assert.equal(f.state.posts, 1);
  assert.equal(f.state.settlements, 1);
  assert.equal(f.state.ledger.status, 'settled');
  assert.equal(f.state.ledger.dispatch_claimed, true);
  assert.equal(f.state.authChecks, 4);
  assert.equal(
    Object.values(f.state.calls).reduce((a, b) => a + b, 0),
    28
  );
  assert.equal(f.state.audit[0].outcome, 'success');
  const again = await f.handle();
  assert.notEqual(again.status, 200);
  assert.equal(f.state.posts, 1);
  assert.equal(f.state.settlements, 1);
  assert.doesNotMatch(
    JSON.stringify(f.state.diagnostics),
    /synthetic-browser-token|items|fiction|sk-/
  );
});

for (const mode of [
  'disconnect',
  'revoked',
  'STOP',
  'scope-expiry',
  'absolute-expiry',
  'empty',
  'settlement-refused',
  'receipt-refused',
  'operator-lost',
  'revoked-during-audit'
])
  test(`formal host fails closed: ${mode}`, async () => {
    const f = formalHostFixture({ mode });
    const r = await f.handle();
    assert.notEqual(r.status, 200);
    assert.equal(r.body.result, undefined);
    assert.equal(f.state.posts, mode === 'STOP' ? 0 : 1);
    if (mode === 'STOP') assert.equal(f.state.ledger, null);
    else {
      assert.equal(f.state.ledger.dispatch_claimed, true);
      if (['settlement-refused', 'receipt-refused'].includes(mode)) {
        assert.equal(f.state.ledger.status, 'reserved');
        assert.equal(f.state.ledger.ceiling_micros, 250000000);
      } else assert.equal(f.state.ledger.status, 'settled');
    }
    assert.ok(f.state.settlements <= 1);
  });

for (const mode of [
  'revoked-before-claim',
  'owner-before-claim',
  'STOP-before-send'
])
  test(`fresh boundary rejects ${mode} without dispatch or refund`, async () => {
    const f = formalHostFixture({ mode });
    const r = await f.handle();
    assert.notEqual(r.status, 200);
    assert.equal(f.state.posts, 0);
    assert.equal(f.state.settlements, 0);
    assert.equal(f.state.ledger.status, 'reserved');
    assert.equal(f.state.ledger.ceiling_micros, 250000000);
    assert.equal(f.state.ledger.dispatch_claimed, mode === 'STOP-before-send');
  });

test(
  'combined live delays fit unchanged phases with measured headroom',
  { timeout: 60000 },
  async () => {
    const f = formalHostFixture({
      authMs: 2500,
      dataMs: 350,
      providerMs: 19000,
      headerMs: 2900,
      receiptMs: 2900,
      settlementMs: 2900
    });
    const began = Date.now();
    const r = await f.handle();
    const elapsedMs = Date.now() - began;
    assert.equal(r.status, 200);
    assert.equal(r.body.result.kind, 'prepublish_review_candidates');
    assert.equal(f.state.posts, 1);
    assert.equal(f.state.settlements, 1);
    assert.equal(f.state.authChecks, 4);
    assert.ok(elapsedMs > 35000 && elapsedMs < 50000);
    assert.ok(TRIAL_TIMING.totalMs - elapsedMs > 25000);
    console.log(
      'COMBINED_LIVE_DELAYS ' +
        JSON.stringify({
          elapsedMs,
          headroomMs: TRIAL_TIMING.totalMs - elapsedMs,
          calls: f.state.calls,
          diagnostic: f.state.diagnostics.at(-1)
        })
    );
  }
);

test(
  'Provider exceeding its20s phase is rejected and unknown outcome retains full reservation',
  { timeout: 30000 },
  async () => {
    const f = formalHostFixture({ providerMs: 20150 });
    const started = Date.now();
    const r = await f.handle();
    const elapsed = Date.now() - started;
    assert.equal(r.status, 503);
    assert.equal(r.body.result, undefined);
    assert.ok(elapsed >= 19900 && elapsed < 25000);
    assert.equal(f.state.posts, 1);
    assert.equal(f.state.settlements, 0);
    assert.equal(f.state.ledger.status, 'reserved');
    assert.equal(f.state.ledger.ceiling_micros, 250000000);
    assert.ok(
      f.state.diagnostics
        .at(-1)
        .timings.some((x) => x.stage === 'provider' && x.elapsedMs >= 19900)
    );
  }
);

test(
  'actual host DB fetch is bounded by3s without reaching Provider',
  { timeout: 6000 },
  async () => {
    const f = formalHostFixture({ mode: 'db-timeout' });
    const began = Date.now();
    const r = await f.handle('GET');
    assert.notEqual(r.status, 200);
    assert.ok(Date.now() - began < 4500);
    assert.equal(f.state.posts, 0);
  }
);

test('phase, absolute, cleanup, deployment and browser limits agree', async () => {
  const p = TRIAL_TIMING;
  assert.ok(
    p.prepareMs + p.dispatchMs + p.providerMs + p.settlementMs + p.reviewMs <=
      p.totalMs
  );
  assert.ok(p.totalMs + p.cleanupMs < p.vercelSeconds * 1000);
  assert.ok(p.vercelSeconds * 1000 < p.browserMs);
  assert.ok(3 * p.dbMs < p.settlementMs);
  const config = JSON.parse(
    await readFile(
      new globalThis.URL('../vercel.json', import.meta.url),
      'utf8'
    )
  );
  assert.equal(
    config.functions['api/ai-prepublish-trial.js'].maxDuration,
    p.vercelSeconds
  );
  assert.equal(config.git.deploymentEnabled['**'], false);
  const screen = await readFile(
    new globalThis.URL('../novelight-ai-review-result.js', import.meta.url),
    'utf8'
  );
  assert.match(screen, /AbortSignal\.timeout\(95000\)/);
});

test('real default SDK is loaded only when needed and stays inside injected Staging transport', async () => {
  const f = formalHostFixture();
  let calls = 0,
    status;
  const handler = createPrepublishTrialHandler({
    env: f.env,
    logDiagnostic: () => {},
    fetchImpl: async (url) => {
      calls++;
      assert.equal(
        new globalThis.URL(url).origin,
        'https://wmlzjgvxgoyrovdhbqbg.supabase.co'
      );
      return new globalThis.Response(
        JSON.stringify({ message: 'synthetic unauthorized' }),
        { status: 401, headers: { 'content-type': 'application/json' } }
      );
    }
  });
  const res = {
    setHeader() {},
    status(value) {
      status = value;
      return this;
    },
    json(value) {
      return value;
    }
  };
  const result = await handler(
    {
      method: 'GET',
      headers: {
        host: 'novelrise-fixture.vercel.app',
        origin: 'https://novelrise-fixture.vercel.app',
        'x-novelight-prepublish-trial': '1',
        authorization: 'Bearer synthetic-browser-token'
      }
    },
    res
  );
  assert.equal(status, 403);
  assert.equal(result.error, 'AI_TRIAL_UNAVAILABLE');
  // The synthetic non-JWT fails signature parsing locally. Only getUser and
  // the two RLS metadata reads use transport; no session or Provider follows.
  assert.equal(calls, 3);
});
