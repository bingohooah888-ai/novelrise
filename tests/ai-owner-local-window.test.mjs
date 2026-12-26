import assert from 'node:assert/strict';
import test from 'node:test';
import { textWindow } from '../scripts/owner-local-window.mjs';
import { checkContinuation } from '../scripts/owner-local-budget.mjs';

const sha = 'a'.repeat(40);
const digest = 'b'.repeat(64);
const actor = { user: { id: 'owner' }, sessionId: 'sid', exp: 9999999 };
const feature = 'writing-assistant';
function fixture() {
  let now = 2000000;
  const clock = () => now;
  const state = {
    remaining: 824468322,
    prior: 671514578,
    totalMicros: 301646573,
    counts: new Map(),
    requests: new Set(Array.from({ length: 33 }, (_, i) => i))
  };
  const run = textWindow({
    sha,
    scoped: (g) => ({ rpc: async () => ({ data: g }) }),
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
    op: (key = feature) => run.operation(actor, state, key, digest)
  };
}
test('preparation never starts the clock, start is single-use, no fourth slot or image', async () => {
  const { state, clock, advance, start, op } = fixture();
  await assert.rejects(op());
  advance(1200000);
  const at = clock();
  assert.equal(await start(), at + 3600000);
  await assert.rejects(start());
  await assert.rejects(op('art-generation'));
  for (let n = 1; n <= 3; n++) {
    const { grant: g } = await op();
    assert.equal(g.ordinal, n);
    assert.equal(g.slot, n);
    assert.equal(Date.parse(g.started_at), at);
    assert.equal(Date.parse(g.expires_at) - clock(), 600000);
    assert.equal(
      checkContinuation(g, actor, state, sha, feature, digest, clock()),
      g.request_hash
    );
    await assert.rejects(op());
    state.requests.add(g.request_hash);
    state.counts.set(feature, n);
    state.remaining -= 308000;
    state.prior += 308000;
    state.totalMicros += 71148;
    assert.throws(() =>
      checkContinuation(g, actor, state, sha, feature, digest, clock())
    );
    advance(750000);
  }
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
