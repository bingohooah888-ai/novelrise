import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { startGate } from '../scripts/owner-trial-session.mjs';
import {
  verifyCoverKey,
  coverSelection,
  checkCoverBalance,
  coverQuote,
  coverStore,
  safeReview,
  coverDebit
} from '../scripts/owner-trial-cover.mjs';
import { catalog } from '../scripts/owner-trial-hub.mjs';
import { operationHash } from '../api/_lib/ai/prepublish-trial-provider.js';
import { ANALYTICS_PROJECT } from '../api/_lib/ai/isolated-text-delegation.js';
import { IMAGE_PREPARATION_POLICY } from '../api/_lib/ai/offline-art-review.js';
import { createSupabaseAiBudget } from '../api/_lib/ai/supabase-store.js';

const now = Date.now(),
  sha = 'b'.repeat(40),
  actor = randomUUID(),
  op = randomUUID(),
  first = { user: { id: actor }, sessionId: randomUUID() };
const g = {
  target: 'local-owner-cover-v1',
  actor_id: actor,
  session_id: first.sessionId,
  feature_key: 'art-generation',
  sha,
  batch_id: randomUUID(),
  operation_id: op,
  request_hash: operationHash(actor, op),
  work_id: 7072,
  episode_id: 9324,
  model: IMAGE_PREPARATION_POLICY.model,
  provider_project_id: ANALYTICS_PROJECT,
  cap_micros: 250000000,
  prior_nano_usd: 665314578,
  remaining_nano_usd: 830668322,
  provider_prerequisites_verified: true,
  single_image_exception: true,
  rights_confirmed: true,
  moderation_approved: true,
  micro_jpy_per_usd: 231000000,
  issued_at: new Date(now).toISOString(),
  prepared_at: new Date(now - 599000).toISOString(),
  start_by: new Date(now + 1000).toISOString(),
  provider_checked_at: new Date(now - 609000).toISOString(),
  usage_checked_at: new Date(now).toISOString(),
  expires_at: new Date(now + 600000).toISOString(),
  approvals: {
    paidContractVerified: true,
    modelEntitlementVerified: true,
    retentionAccepted: true,
    adultOperatorOnly: true,
    currencyQuoteVerified: true
  }
};
test('cover acceptance and execution are distinct immutable ten-minute windows', () => {
  const prepared = { ...g, target: 'owner-session-prepared' };
  const ready = now - 599000;
  const gate = startGate(prepared, first, sha, ready);
  assert.equal(gate.view.until, ready + 600000);
  const choice = { action: 'start', challenge: gate.view.challenge };
  assert.equal(gate.consume(choice, now), 'start-' + g.batch_id);
  assert.throws(() => gate.consume(choice, now + 1));
  const late = startGate(prepared, first, sha, now);
  assert.throws(() =>
    late.consume({ ...choice, challenge: late.view.challenge }, now + 1000)
  );
  assert.throws(() =>
    startGate(
      { ...prepared, start_by: new Date(now + 1001).toISOString() },
      first,
      sha,
      now
    )
  );
  assert.throws(() =>
    startGate({ ...prepared, feature_key: undefined }, first, sha, ready)
  );
  assert.equal(coverQuote(g, first, sha, now + 450000).expiresAt, g.expires_at);
  for (const patch of [
    { issued_at: g.start_by },
    { usage_checked_at: g.prepared_at },
    { expires_at: new Date(now + 600001).toISOString() },
    { provider_checked_at: new Date(ready - 60001).toISOString() }
  ])
    assert.throws(() => coverQuote({ ...g, ...patch }, first, sha, now));
});
test('start checks the restricted key against the pinned model without sending input', async () => {
  const key = 'sk-proj-' + randomUUID();
  const ok = { object: 'model', id: g.model };
  const mock = (status, payload) => async (url, opts) => {
    assert.equal(url, 'https://api.openai.com/v1/models/' + g.model);
    assert.equal(opts.method, 'GET');
    assert.equal(opts.body, undefined);
    assert.equal(opts.redirect, 'error');
    assert.equal(opts.headers['OpenAI-Project'], ANALYTICS_PROJECT);
    assert.equal(opts.headers.Authorization, 'Bearer ' + key);
    return { status, json: async () => payload };
  };
  await verifyCoverKey(key, mock(200, ok));
  for (const status of [401, 403, 429, 500])
    await assert.rejects(verifyCoverKey(key, mock(status, ok)));
  await assert.rejects(verifyCoverKey(key, mock(200, { ...ok, id: 'other' })));
  await assert.rejects(
    verifyCoverKey(key, async () => {
      throw Error('disconnected');
    })
  );
});
test('owner cover only after all settlements, explicit rights and fresh independent approval', () => {
  const state = {
    used: new Set(
      catalog()
        .map((r) => r.key)
        .filter((k) => k !== g.feature_key)
    ),
    prior: g.prior_nano_usd,
    remaining: g.remaining_nano_usd,
    totalMicros: 300214373
  };
  checkCoverBalance(state);
  assert.throws(() =>
    checkCoverBalance({ ...state, remaining: state.remaining - 1 })
  );
  state.used.add(g.feature_key);
  assert.throws(() => checkCoverBalance(state));
  for (const v of [false, undefined, 1, 'true'])
    assert.throws(() => coverSelection(v));
  assert.equal(coverSelection(true).purpose, 'cover');
  const quote = coverQuote(g, first, sha, now);
  assert.equal(quote.reviewThresholdUSDMicros, 163840);
  assert.equal(quote.reservationMicros, 250000000);
  for (const patch of [
    { approvals: {} },
    { rights_confirmed: false },
    { single_image_exception: false },
    { moderation_approved: false },
    { actor_id: randomUUID() },
    { session_id: randomUUID() },
    { sha: 'a'.repeat(40) },
    { operation_id: randomUUID() },
    { feature_key: 'work-analysis' },
    { provider_prerequisites_verified: false },
    { micro_jpy_per_usd: 1 },
    { remaining_nano_usd: 1 }
  ])
    assert.throws(() => coverQuote({ ...g, ...patch }, first, sha, now));
  assert.throws(() => coverQuote(g, first, sha, now + 450001));
});
test('one full reservation, one claim, STOP blocks new work but permits exact receipt settlement', async () => {
  const id = randomUUID(),
    calls = [];
  let active = true;
  const budget = createSupabaseAiBudget({
    serviceClient: coverStore(
      {
        from() {},
        async rpc(n) {
          calls.push(n);
          return { data: n.endsWith('reserve_trial') ? id : true };
        }
      },
      g,
      () => active
    )
  });
  const request = {
    actorId: actor,
    workId: 7072,
    featureKey: g.feature_key,
    requestHash: g.request_hash,
    ceilingMicros: g.cap_micros
  };
  await assert.rejects(budget.reserve({ ...request, ceilingMicros: 1 }));
  await assert.rejects(
    budget.reserve({ ...request, requestHash: 'a'.repeat(64) })
  );
  const attempts = await Promise.allSettled([
    budget.reserve(request),
    budget.reserve(request)
  ]);
  assert.equal(attempts.filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal(await budget.claim({ ...request, reservationId: id }), true);
  await assert.rejects(budget.claim({ ...request, reservationId: id }));
  active = false;
  await assert.rejects(budget.reserve(request));
  await assert.rejects(
    budget.settle({ reservationId: randomUUID(), chargedMicros: 1000 })
  );
  await budget.settle({ reservationId: id, chargedMicros: 1000 });
  assert.deepEqual(calls, [
    'novelight_ai_reserve_trial',
    'novelight_ai_claim_trial',
    'novelight_ai_settle_usage'
  ]);
});
test('fail closed on incomplete review, mismatched receipt or charge', () => {
  const categories = { violence: false, sexual: false, 'self-harm': false };
  const result = { flagged: false, categories };
  assert.equal(safeReview({ results: [result] }), true);
  for (const r of [
    {},
    { flagged: false },
    { ...result, flagged: true },
    { ...result, categories: { ...categories, violence: true } }
  ])
    assert.ok(!safeReview({ results: [r] }));
  const q = coverQuote(g, first, sha, now),
    source = 'c'.repeat(64);
  const row = {
    status: 'settled',
    settled_at: g.issued_at,
    dispatch_claimed: true,
    request_hash: g.request_hash,
    ceiling_micros: g.cap_micros,
    charged_micros: 808500,
    trial_receipt: {
      provider: 'openai',
      model: g.model,
      outcome: 'terminal_receipt',
      serviceTier: 'standard',
      responseId: 'req_test',
      inputTokens: 100,
      outputTokens: 100,
      sourceHash: source,
      quoteHash: createHash('sha256').update(JSON.stringify(q)).digest('hex')
    }
  };
  assert.equal(coverDebit(row, g, source, q), 3500000);
  for (const patch of [
    { status: 'reserved' },
    { charged_micros: 808499 },
    { dispatch_claimed: false },
    { trial_receipt: null }
  ])
    assert.throws(() => coverDebit({ ...row, ...patch }, g, source, q));
  assert.throws(() => coverDebit(row, g, 'other', q));
});
test('cover SQL isolates prior policy, locks admission and supplies a reversible STOP', () => {
  const sql = readFileSync(
    new URL(
      '../reports/sql/novelight_ai_owner_cover_PROPOSAL.sql',
      import.meta.url
    ),
    'utf8'
  );
  for (const marker of [
    'pg_advisory_xact_lock',
    'owner_trial_start',
    'novelight_ai_session_exists',
    'prior_count<>31 or spent<>34042878',
    "p_feature_key is distinct from 'art-generation'",
    'on conflict do nothing',
    'drop table if exists',
    'cbffe63ace4caf7b74aaedad8d52423d',
    'ca2aaec83561af88d893f645b77ea1b5'
  ])
    assert.ok(sql.includes(marker));
  assert.doesNotMatch(
    sql,
    /(?:update|delete from|insert into) public\.novelight_ai_/i
  );
});
