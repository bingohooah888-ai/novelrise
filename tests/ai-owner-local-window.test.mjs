import assert from 'node:assert/strict';
import test from 'node:test';
import { textWindow } from '../scripts/owner-local-window.mjs';
import { checkContinuation } from '../scripts/owner-local-budget.mjs';

const sha = 'a'.repeat(40);
const digest = 'b'.repeat(64);
const actor = { user: { id: 'owner' }, sessionId: 'sid', exp: 9999999 };
const feature = 'work-analysis';
function fixture(patch = {}, imageOnly = false) {
  let now = 2000000;
  const clock = () => now;
  const state = {
    remaining: 822300212,
    prior: 673682688,
    totalMicros: 302147406,
    counts: new Map([
      ['writing-assistant', 1],
      [feature, 1]
    ]),
    requests: new Set(Array.from({ length: 35 }, (_, i) => i))
  };
  const run = textWindow({
    sha,
    imageOnly,
    scoped: (g) => ({
      rpc: async () => ({
        data: {
          ...g,
          approval: {
            mode: 'text',
            from: 1,
            until: now + 7200000,
            seconds: 3600,
            uses: 1,
            cap: 800000000,
            features: { [feature]: 1 },
            image: null,
            base: {
              remaining: 822300212,
              totalMicros: 302147406,
              counts: { 'writing-assistant': 1, [feature]: 1 },
              digest
            },
            ...patch
          }
        }
      })
    }),
    verifyKey: async () => {},
    now: clock,
    monotonic: clock
  });
  return {
    run,
    state,
    clock,
    advance: (ms) => (now += ms),
    start: (identity = actor) => run.start(identity, state, now, now),
    op: (key = feature, rights) =>
      run.operation(actor, state, key, digest, rights)
  };
}
test('resume only the final slot, reject image and writing replay', async () => {
  const { state, clock, advance, start, op } = fixture();
  await assert.rejects(op());
  advance(1200000);
  const at = clock();
  assert.equal(await start(), at + 3600000);
  await assert.rejects(start());
  await assert.rejects(op('art-generation'));
  await assert.rejects(op('writing-assistant'));

  const { grant: g } = await op();
  assert.equal(g.ordinal, 2);
  assert.equal(g.slot, 3);
  assert.equal(Date.parse(g.started_at), at);
  assert.equal(Date.parse(g.expires_at) - clock(), 600000);
  assert.equal(
    checkContinuation(g, actor, state, sha, feature, digest, clock()),
    g.request_hash
  );
  await assert.rejects(op());
  state.requests.add(g.request_hash);
  state.counts.set(feature, 2);
  state.remaining -= 308000;
  state.prior += 308000;
  state.totalMicros += 71148;
  assert.throws(() =>
    checkContinuation(g, actor, state, sha, feature, digest, clock())
  );

  await assert.rejects(op());
});
test('per-operation expiry clips to session and hard stop, with no deadline reset', async () => {
  for (const ttl of [200000, 3600000, 4500000]) {
    const { run, clock, advance, start, op } = fixture();
    const end = await start({ ...actor, exp: (clock() + ttl) / 1000 });
    advance(Math.min(ttl, 3600000) - 121000);
    assert.equal(Date.parse((await op()).grant.expires_at), end);
    advance(121000);
    assert.equal(run.active(), false);
    await assert.rejects(start());
  }
});

test('resume rejects reset and allows only work analysis for one hour after a fresh start', async () => {
  const reset = fixture();
  reset.state.requests.delete(34);
  await assert.rejects(reset.start());
  const wrong = fixture();
  wrong.state.counts.set(feature, 0);
  await assert.rejects(wrong.start());
  const f = fixture();
  const at = Date.parse('2026-12-27T07:30:00+09:00');
  f.advance(at - f.clock());
  const until = at + 3600000;
  assert.equal(await f.start({ ...actor, exp: until / 1000 + 6000 }), until);
  await assert.rejects(f.op('novel-bible'));
  assert.equal(f.run.attempts, 0);
  assert.equal((await f.op()).grant.slot, 3);
  f.advance(3600000);
  assert.equal(f.run.active(), false);
  await assert.rejects(f.start({ ...actor, exp: until / 1000 + 6000 }));
  await assert.rejects(f.op());
});

import { render } from '../scripts/owner-local-approval-sql.mjs';
import { coverQuote } from '../scripts/owner-trial-cover.mjs';
import { catalog, budget } from '../scripts/owner-trial-hub.mjs';
const imagePolicy = {
  mode: 'image',
  uses: 1,
  seconds: 1200,
  features: { 'art-generation': 1 },
  cap: 163840000,
  image: {
    paidContractVerified: true,
    modelEntitlementVerified: true,
    retentionAccepted: true,
    adultOperatorOnly: true,
    currencyQuoteVerified: true
  }
};
test('reject stale, unsigned legacy echo, unknown, mixed or over-budget approvals', async () => {
  for (const patch of [
    { until: 2000000 },
    { from: 2000001 },
    { uses: 0 },
    { seconds: 3601 },
    { features: { arbitrary: 1 } },
    { cap: 822300213 },
    { cap: budget.hold - 1 },
    { mode: 'both' },
    { extra: 1 },
    { features: { 'art-generation': 1 } },
    imagePolicy
  ]) {
    await assert.rejects(fixture(patch).start());
  }
  const noApproval = textWindow({
    sha,
    scoped: (g) => ({ rpc: async () => ({ data: g }) }),
    verifyKey: async () => {}
  });
  await assert.rejects(
    noApproval.start(
      actor,
      fixture().state,
      Date.now(),
      globalThis.performance.now()
    )
  );
});
test('fresh operations require settled ledger, per-feature allowance and available hold', async () => {
  for (const cap of [budget.hold, 800000000]) {
    const f = fixture({
      uses: 2,
      seconds: 450,
      cap,
      features: { [feature]: 1, 'writing-assistant': 1 }
    });
    assert.equal(await f.start(), f.clock() + 450000);
    const { grant } = await f.op();
    await assert.rejects(f.op('writing-assistant'));
    const s = f.state;
    s.remaining -= 1000;
    s.prior += 1000;
    s.totalMicros += 231;
    s.requests.add(grant.request_hash);
    s.counts.set(feature, 2);
    await assert.rejects(f.op('writing-assistant'));
    f.run.settled({ remainingNanoUsd: s.remaining });
    await assert.rejects(f.op());
    if (cap === budget.hold) await assert.rejects(f.op('writing-assistant'));
    else {
      const next = await f.op('writing-assistant');
      assert.equal(next.grant.slot, 4);
      assert.notEqual(next.grant.request_hash, grant.request_hash);
      assert.equal(f.run.attempts, 1);
    }
  }
});
test('independent image approval, fixed quote and one dispatch', async () => {
  for (const patch of [
    { uses: 2 },
    { image: null },
    { image: { ...imagePolicy.image, retentionAccepted: false } }
  ])
    await assert.rejects(fixture({ ...imagePolicy, ...patch }, true).start());
  const f = fixture(imagePolicy, true);
  await f.start();
  await assert.rejects(f.op());
  await assert.rejects(f.op('art-generation'));
  const { grant } = await f.op('art-generation', true);
  assert.ok(coverQuote(grant, actor, sha, f.clock(), f.state));
  await assert.rejects(f.op('art-generation', true));
});
test('offline scoped SQL binds snapshot, window, mode, and exact rollback guard', () => {
  const features = Object.fromEntries(
    catalog()
      .filter((row) => row.key !== 'art-generation')
      .map((row) => [row.key, 1])
  );
  assert.equal(Object.keys(features).length, 32);
  for (const policy of [
    {
      mode: 'text',
      uses: 8,
      seconds: 1300,
      features,
      cap: 700000000,
      image: null
    },
    imagePolicy
  ]) {
    const params = {
      sha,
      sessionPin: digest,
      runPin: 'd'.repeat(64),
      approval: {
        ...policy,
        from: 2000000,
        until: 5000000,
        base: {
          digest,
          remaining: 821364549,
          totalMicros: 302363544,
          counts: { [feature]: 2, 'writing-assistant': 1 }
        }
      }
    };
    const sql = render(params);
    assert.ok(sql.endsWith('rollback;'));
    assert.ok(sql.includes('between 4 and ' + (3 + policy.uses)));
    assert.ok(
      sql.includes('owner-window-ready-v2') &&
        sql.includes('public.novelight_ai_session_exists') &&
        !sql.includes('pg_temp')
    );
    assert.ok(
      sql.includes(
        policy.mode === 'image'
          ? "and p_feature_key='art-generation'"
          : "and p_feature_key<>'art-generation'"
      )
    );
    assert.ok(render(params, 'backup').includes('restore mismatch'));
    assert.ok(render(params, 'apply').endsWith('commit;'));
    assert.throws(() => render({ ...params, sha: "'" }));
  }
});
