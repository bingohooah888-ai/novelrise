import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pages,
  pageInputs,
  resolveLocalInput,
  insufficientMaterial,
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

import { ANALYTICS_PROJECT } from '../api/_lib/ai/isolated-text-delegation.js';

import { continuationBudget } from '../scripts/owner-local-reservation.mjs';
import {
  STAGING,
  createTrialReceiptRecorder
} from '../api/_lib/ai/prepublish-trial.js';
import { TEXT_CARRIED_RESERVATION as carry } from '../api/_lib/ai/prepublish-trial-provider.js';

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
test('insufficient material cannot leave a payable input or reuse the previous one', async () => {
  const window = ownerWindow('owner', 5, () => 1000);
  const featureKey = 'character-consistency';
  const check = (k, data) =>
    insufficientMaterial(k, { user: JSON.stringify(data) });
  const episodes = [{ id: '1', body: '凛は門に立つ。' }];
  const chars = () =>
    check(featureKey, { untrusted_work_context: { episodes } });
  const insufficient = chars();
  assert.match(insufficient, /2話/);
  episodes.push({ id: '2', body: '凛は門を出る。' });
  assert.equal(chars(), '');
  const prepare = (reason) =>
    window.prepare(owner, base, { featureKey }, async () => ({
      requestHash: 'a'.repeat(64),
      insufficient: reason
    }));
  const old = await prepare('');
  const next = await prepare(insufficient);
  for (const digest of [old, next])
    assert.throws(() => window.prepared(owner, base, featureKey, digest));
  assert.ok(
    check('comment-summary', { untrusted_comments: [{ body: '黒い王。' }] })
  );
  assert.equal(check('comment-summary', { untrusted_comments: [{}, {}] }), '');
  assert.ok(
    check('discovery-assistant', {
      untrusted_data: { rows: [{ novelId: '1' }] }
    })
  );
  assert.ok(
    check('who-is-this-character', {
      untrusted_work_context: { episodes, characterName: '空' }
    })
  );
  assert.ok(
    check('title-synopsis-ab', { untrusted_work_context: { description: ' ' } })
  );
  const data = {
    title: '架空の門',
    description: '凛が門へ向かう冒険。',
    genre: '幻想',
    genres: ['幻想', 'SF']
  };
  assert.ok(check('classification-anomaly', { untrusted_data: data }));
  assert.equal(
    check('classification-anomaly', {
      untrusted_data: { ...data, title: '宇宙船の惑星探査' }
    }),
    ''
  );
});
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
    assert.equal(
      (html.match(/<script\b/g) || []).length,
      p.screen === 'novel-edit.html' ? 3 : 2
    );
    assert.equal(
      html.includes('/novelight-thumbnail-composer.js'),
      p.screen === 'novel-edit.html'
    );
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
function exampleGrant() {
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
    provider_project_id: ANALYTICS_PROJECT,
    provider_prerequisites_verified: true,
    usage_checked_at: new Date(900).toISOString(),
    issued_at: new Date(1000).toISOString(),
    expires_at: new Date(5000).toISOString(),
    remaining_nano_usd: base.remaining,
    prior_nano_usd: base.prior,
    cap_micros: 250000000,
    request_hash: operationHash('owner', op)
  };
  return { grant, sha, source };
}
test('one distinct operation per ordinal; historical grants and altered identities fail closed', async () => {
  const { grant, sha, source } = exampleGrant();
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
    { provider_project_id: 'other' },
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
test('continuation checks durable reservation, claim, carry and stop without network', () =>
  checkReservations([
    'none',
    'closed',
    'stop',
    'claim',
    'extra',
    'carry',
    'permission',
    'lost',
    'expired-session'
  ]));
test('continuation waits for delayed receipt and shares one settlement', () =>
  checkReservations(['delayed']));
async function checkReservations(failures) {
  const actor = '11111111-1111-4111-8111-111111111111';
  const id = '22222222-2222-4222-8222-222222222222';
  const identity = { ...owner, user: { id: actor } };
  for (const fail of failures) {
    const { grant, sha, source } = exampleGrant();
    const now = Date.now(),
      access = ownerWindow(actor, now / 1000 + 60);
    const digest = await access.prepare(
      identity,
      state(),
      { featureKey: key },
      async () => ({ requestHash: source })
    );
    Object.assign(grant, {
      actor_id: actor,
      source_hash: digest,
      request_hash: operationHash(actor, grant.operation_id),
      issued_at: new Date(now).toISOString(),
      expires_at: new Date(now + 60000).toISOString(),
      usage_checked_at: new Date(now).toISOString()
    });
    const reserved = {
      id,
      actor_id: actor,
      feature_key: key,
      request_hash: grant.request_hash,
      work_id: 7072,
      dispatch_claimed: true,
      status: 'reserved',
      charged_micros: 0,
      ceiling_micros: 250000000
    };
    const old = {
      ...reserved,
      id: carry.id,
      actor_id: carry.actorId,
      work_id: carry.workId,
      feature_key: carry.featureKey,
      request_hash: carry.requestHash,
      charged_micros: fail === 'carry' ? 1 : 0
    };
    const calls = [];
    const service = {
      supabaseUrl: STAGING,
      from: () => ({
        select() {
          return this;
        },
        eq() {
          return this;
        },
        limit() {
          return this;
        },
        abortSignal() {
          return {
            data:
              fail === 'extra' ? [old, reserved, reserved] : [old, reserved],
            maybeSingle: () => ({ data: reserved })
          };
        }
      }),
      async rpc(name, args) {
        calls.push(name);
        switch (name) {
          case 'novelight_ai_trial_scope':
            return { data: fail === 'closed' ? null : grant };
          case 'novelight_ai_reserve_trial':
            assert.equal(args.p_ceiling_micros, 250000000);
            if (fail === 'lost') throw Error('disconnect');
            if (fail === 'stop') access.stop(identity);
            return { data: id };
          case 'novelight_ai_claim_trial':
            assert.equal(args.p_reservation_id, id);
            return { data: fail !== 'claim' };
          case 'novelight_ai_trial_allowed':
            return { data: fail !== 'permission' };
          default:
            throw Error('unexpected RPC');
        }
      }
    };
    const gate = Promise.withResolvers();
    let pending = Promise.resolve();
    let settlements = 0;
    const recorder =
      fail === 'delayed'
        ? createTrialReceiptRecorder({
            scope: {
              actorId: actor,
              operationId: id,
              model: receipt.model,
              maxOutputTokens: 4096,
              inputMicrosPerMillion: 254100000,
              outputMicrosPerMillion: 457380000,
              capMicros: 250000000
            },
            serviceClient: {
              from: () => ({
                update() {
                  return this;
                },
                eq() {
                  return this;
                },
                select() {
                  return this;
                },
                async maybeSingle() {
                  await gate.promise;
                  return { data: { id } };
                }
              }),
              async rpc(name, args) {
                assert.equal(name, 'novelight_ai_settle_usage');
                assert.deepEqual(args, {
                  p_reservation_id: id,
                  p_charged_micros: 71148
                });
                settlements++;
                return { data: true };
              }
            }
          })
        : {
            receipt: null,
            settle: async (args) => ({
              data:
                args.p_reservation_id === id && args.p_charged_micros === 71148
            })
          };
    const budget = continuationBudget({
      recorder,
      waitForReceipt: () => pending,
      service,
      access,
      authorize: async () =>
        fail === 'expired-session' && calls.includes('novelight_ai_claim_trial')
          ? { ...identity, sessionId: 'new' }
          : identity,
      active: () => true,
      ledger: async () => state(),
      sha,
      feature: key,
      digest
    });
    const run = async () => {
      const request = {
        actorId: actor,
        featureKey: key,
        workId: 7072,
        requestHash: grant.request_hash
      };
      const res = await budget.reserve({
        ...request,
        ceilingMicros: 250000000
      });
      const claim = { ...request, reservationId: res.id };
      assert.equal(await budget.claim(claim), true);
      await assert.rejects(budget.claim(claim));
      return claim;
    };
    const [first, second] = await Promise.allSettled([run(), run()]);
    assert.equal(second.status, 'rejected');
    assert.equal(
      first.status,
      ['none', 'delayed'].includes(fail) ? 'fulfilled' : 'rejected',
      fail
    );
    const settle = () =>
      budget.settle({ reservationId: id, chargedMicros: 71148 });
    if (fail === 'delayed') {
      pending = recorder
        .record({ outcome: 'headers_received', httpStatus: 200 })
        .then(() =>
          recorder.record({
            ...receipt,
            status: 'completed',
            usage: { input_tokens: 100, output_tokens: 100 }
          })
        );
      const outcomes = Promise.allSettled([settle(), settle()]);
      await Promise.resolve();
      assert.equal(settlements, 0);
      gate.resolve();
      await pending;
      const [firstResult, duplicate] = await outcomes;
      assert.equal(firstResult.status, 'fulfilled');
      assert.equal(duplicate.status, 'rejected');
      await assert.rejects(settle());
      assert.equal(settlements, 1);
    } else await assert.rejects(settle());
    if (fail === 'none') {
      assert.equal(first.value.reservationId, id);
      recorder.receipt = receipt;
      access.stop(identity);
      await settle();
      await assert.rejects(settle());
    }
    assert.equal(
      calls.filter((n) => n === 'novelight_ai_reserve_trial').length,
      fail === 'closed' ? 0 : 1
    );
    assert.equal(
      calls.some((n) => /settle|release/.test(n)),
      false
    );
    if (['lost', 'closed', 'stop'].includes(fail))
      assert.ok(!calls.includes('novelight_ai_claim_trial'));
  }
}

test('local handoff pins only the latest checked source, session and synthetic snapshot', async () => {
  const access = ownerWindow('owner', 5, () => 2000);
  const request = { featureKey: key, selection: { novelId: '7072' } };
  const prepare = () =>
    access.prepare(owner, state(), request, async () => ({
      requestHash: '1'.repeat(64)
    }));
  const a = await prepare(),
    b = await prepare();
  assert.notEqual(a, b);
  assert.throws(() => access.prepared(owner, state(), key, a));
  assert.throws(() => access.prepared(owner, state(), 'art-generation', b));
  assert.throws(() =>
    access.prepared({ ...owner, sessionId: 'other' }, state(), key, b)
  );
  const current = access.prepared(owner, state(), key, b);
  current.request.selection.novelId = 'wrong';
  assert.deepEqual(access.prepared(owner, state(), key, b).request, request);
  access.halt();
  assert.equal(access.active(), false);
  assert.throws(() => access.prepared(owner, state(), key, b));
});

test('disabled dispatch rejects missing keys and altered confirmations before any service call', async () => {
  const { executeLocal } = await import('../scripts/owner-local-execute.mjs');
  let touched = false;
  const options = {
    host: {
      client: { supabaseUrl: STAGING },
      active: () => true,
      authorize() {
        touched = true;
      }
    },
    service: {
      supabaseUrl: STAGING,
      rpc() {
        touched = true;
      }
    },
    body: {
      action: 'confirm-paid',
      confirmed: true,
      sourceHash: 'a'.repeat(64),
      featureKey: key
    }
  };
  await assert.rejects(executeLocal(options), /LOCAL_EXECUTION_STOP/);
  await assert.rejects(
    executeLocal({
      ...options,
      key: 'sk-proj-' + 'invalid',
      body: { ...options.body, selection: {} }
    }),
    /LOCAL_EXECUTION_STOP/
  );
  assert.equal(touched, false);
});
