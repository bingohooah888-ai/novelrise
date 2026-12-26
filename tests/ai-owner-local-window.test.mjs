import assert from 'node:assert/strict';
import test from 'node:test';
import { textWindow } from '../scripts/owner-local-window.mjs';
import { checkContinuation } from '../scripts/owner-local-budget.mjs';

const sha = 'a'.repeat(40);
const digest = 'b'.repeat(64);
const actor = { user: { id: 'owner' }, sessionId: 'sid', exp: 9999999 };
const feature = 'work-analysis';
function fixture() {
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
  assert.equal(f.run.attempts, 2);
  assert.equal((await f.op()).grant.slot, 3);
  f.advance(3600000);
  assert.equal(f.run.active(), false);
  await assert.rejects(f.start({ ...actor, exp: until / 1000 + 6000 }));
  await assert.rejects(f.op());
});
