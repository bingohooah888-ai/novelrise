import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pages,
  pageInputs,
  resolveLocalInput,
  ownerWindow
} from '../scripts/owner-local-access.mjs';
import { localPage } from '../scripts/owner-local-pages.mjs';
import {
  continueBalance,
  checkContinuation,
  checkCapacity
} from '../scripts/owner-local-budget.mjs';
import { operationHash } from '../api/_lib/ai/prepublish-trial-provider.js';
import { catalog } from '../scripts/owner-trial-hub.mjs';

const owner = { user: { id: 'owner' }, sessionId: 'session' };
const base = {
  prior: 671514578,
  remaining: 824468322,
  totalMicros: 301646573,
  used: new Set(catalog().map((x) => x.key))
};
const previous = catalog().map((x, i) => ({
  request_hash: i.toString(16).padStart(64, '0'),
  trial_receipt: { responseId: 'resp_' + i }
}));
const receipt = {
  outcome: 'terminal_receipt',
  model: 'gpt-5.6-luna',
  serviceTier: 'default',
  inputTokens: 100,
  cachedInputTokens: 0,
  cacheWriteTokens: null,
  outputTokens: 100,
  responseId: 'resp_next'
};
const key = 'writing-assistant';
const row = {
  actor_id: 'owner',
  feature_key: key,
  work_id: 7072,
  request_hash: 'b'.repeat(64),
  status: 'settled',
  dispatch_claimed: true,
  settled_at: '2026-12-26',
  charged_micros: 71148,
  ceiling_micros: 250000000,
  trial_receipt: receipt
};
const state = (...extra) => continueBalance(base, 'owner', previous, extra);
test('additional placements bind all 26 controls to their own isolated sources', () => {
  const found = new Set();
  for (const p of pages.slice(1)) {
    const html = localPage(p.screen);
    assert.equal((html.match(/<script\b/g) || []).length, 2);
    assert.equal(
      (html.match(/data-novelight-ai-review-host/g) || []).length,
      1
    );
    for (const item of pageInputs(p.screen)) {
      const body = {
        action: 'prepare-input',
        screen: p.screen,
        featureKey: item.key
      };
      found.add(item.key);
      assert.throws(() => resolveLocalInput({ ...body, selection: {} }));
      assert.throws(() =>
        resolveLocalInput({ ...body, screen: 'story-notes.html' })
      );
      if (item.rights) assert.throws(() => resolveLocalInput(body));
      else assert.equal(resolveLocalInput(body).featureKey, item.key);
    }
  }
  assert.equal(found.size, 26);
});
test('session pin, concurrent use, expiry and STOP invalidate pending approvals', async () => {
  let now = 1000;
  const window = ownerWindow('owner', 5, () => now);
  const prepare = () =>
    window.prepare(owner, base, { featureKey: key }, async () => ({
      requestHash: 'a'.repeat(64)
    }));
  window.verify(owner, base);
  assert.throws(() => window.verify({ ...owner, user: { id: 'third' } }, base));
  assert.throws(() => window.verify({ ...owner, sessionId: 'changed' }, base));
  const pending = prepare();
  const second = prepare();
  window.stop(owner);
  await Promise.all([assert.rejects(pending), assert.rejects(second)]);
  await assert.rejects(prepare());
  now = 5000;
  assert.throws(() => ownerWindow('owner', 5, () => now).verify(owner, base));
});
test('reconcile only incremental receipts and block unknown, reused or undercharged rows', () => {
  const next = state(row);
  assert.equal(next.remaining, 824468322 - 308000);
  assert.equal(next.counts.get(key), 1);
  assert.equal(base.remaining, 824468322);
  for (const change of [
    { status: 'reserved' },
    { dispatch_claimed: false },
    { charged_micros: 1 },
    { trial_receipt: null },
    { request_hash: previous[0].request_hash },
    { trial_receipt: { ...receipt, responseId: 'resp_0' } }
  ])
    assert.throws(() => state({ ...row, ...change }));
  assert.throws(() => state(row, row));
  assert.equal(checkCapacity({ ...next, totalMicros: 338886260 }, key), false);
  assert.equal(
    checkCapacity({ ...next, remaining: 1, prior: 1495982899 }, key),
    false
  );
});
test('one distinct operation per ordinal; historical grants and altered identities fail closed', async () => {
  const sha = '1'.repeat(40),
    source = '2'.repeat(64),
    op = '33333333-3333-4333-8333-333333333333';
  const grant = {
    target: 'local-owner-continuation-v1',
    actor_id: 'owner',
    session_id: 'session',
    work_id: 7072,
    episode_id: 9324,
    feature_key: key,
    sha,
    source_hash: source,
    operation_id: op,
    ordinal: 1,
    model: 'gpt-5.6-luna',
    synthetic_only: false,
    provider_prerequisites_verified: true,
    usage_checked_at: new Date(900).toISOString(),
    issued_at: new Date(1000).toISOString(),
    expires_at: new Date(5000).toISOString(),
    remaining_nano_usd: base.remaining,
    prior_nano_usd: base.prior,
    cap_micros: 250000000,
    request_hash: operationHash('owner', op)
  };
  const check = (patch = {}, ledger = state()) =>
    checkContinuation(
      { ...grant, ...patch },
      owner,
      ledger,
      sha,
      key,
      source,
      3000
    );
  assert.equal(check(), grant.request_hash);
  for (const patch of [
    { target: 'local-owner-text-v1' },
    { session_id: 'other' },
    { ordinal: 2 },
    { remaining_nano_usd: 1 },
    { source_hash: 'different' },
    { expires_at: new Date(3000).toISOString() }
  ])
    assert.throws(() => check(patch));
  const access = ownerWindow('owner', 5, () => 3000);
  const prepare = () =>
    access.prepare(owner, state(), { featureKey: key }, async () => ({
      requestHash: source
    }));
  const admit = (source_hash) =>
    access.admit(owner, state(), sha, { ...grant, source_hash });
  assert.throws(() => admit(source));
  assert.equal(admit(await prepare()), grant.request_hash);
  const again = await prepare();
  assert.throws(() => admit(again));
  const spent = state({ ...row, request_hash: grant.request_hash });
  assert.throws(() =>
    check(
      {
        remaining_nano_usd: spent.remaining,
        prior_nano_usd: spent.prior,
        ordinal: 2
      },
      spent
    )
  );
});
