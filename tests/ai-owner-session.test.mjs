import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { budget, catalog, nextWindow } from '../scripts/owner-trial-hub.mjs';
import {
  sessionPlan,
  clickGate,
  startGate
} from '../scripts/owner-trial-session.mjs';
import {
  operationHash,
  LOCAL_DRAFT
} from '../api/_lib/ai/prepublish-trial-provider.js';
import { ANALYTICS_PROJECT } from '../api/_lib/ai/isolated-text-delegation.js';

const identity = { user: { id: randomUUID() }, sessionId: randomUUID() };
const batch = randomUUID(),
  now = Date.now(),
  sha = 'e'.repeat(40);
const state = {
  used: new Set(['prepublish-check']),
  prior: budget.prior,
  remaining: budget.remaining,
  totalMicros: budget.baselineMicros
};
function grant(feature) {
  const op = randomUUID();
  return {
    actor_id: identity.user.id,
    session_id: identity.sessionId,
    batch_id: batch,
    feature_key: feature,
    operation_id: op,
    request_hash: operationHash(identity.user.id, op),
    target: 'local-owner-text-v1',
    provider_project_id: ANALYTICS_PROJECT,
    provider_prerequisites_verified: true,
    sha,
    model: 'gpt-5.6-luna',
    cap_micros: 250000000,
    work_id: LOCAL_DRAFT.workId,
    episode_id: LOCAL_DRAFT.episodeId,
    issued_at: new Date(now).toISOString(),
    usage_checked_at: new Date(now).toISOString(),
    expires_at: new Date(now + 600000).toISOString(),
    prior_nano_usd: budget.prior,
    remaining_nano_usd: budget.remaining
  };
}
const keys = catalog()
  .filter((x) => x.input)
  .map((x) => x.key);
const grants = keys.map(grant);
const plan = () => sessionPlan(state, grants, identity, sha, now);
test('owner start is one explicit action after preparation, never a run or an extension', () => {
  const prepared = {
    target: 'owner-session-prepared',
    actor_id: identity.user.id,
    session_id: identity.sessionId,
    batch_id: batch,
    sha,
    start_by: new Date(now + 55000).toISOString()
  };
  const make = () => startGate(prepared, identity, sha, now);
  const gate = make();
  const msg = { action: 'start', challenge: gate.view.challenge };
  assert.equal(gate.consume(msg, now + 45000), 'start-' + batch);
  assert.throws(() => gate.consume(msg, now + 46000));
  for (const action of ['key', 'run', 'stop']) {
    const g = make();
    assert.throws(() => g.consume({ ...g.view, action }, now));
  }
  const late = make();
  assert.throws(() =>
    late.consume({ ...late.view, action: 'start' }, now + 55000)
  );
  assert.throws(() => make().consume(msg, now));
  assert.throws(() => startGate(prepared, identity, 'a'.repeat(40), now));
  assert.throws(() =>
    startGate(prepared, { ...identity, sessionId: randomUUID() }, sha, now)
  );
  assert.throws(() => sessionPlan(state, [prepared], identity, sha, now));
});
test('only eligible author inputs in the service selector and local session', () => {
  const sql = readFileSync(
    new URL(
      '../reports/sql/novelight_ai_owner_session_PROPOSAL.sql',
      import.meta.url
    ),
    'utf8'
  );
  const selected = sql.match(/k not in \(([^)]+)\)/)[1].match(/[a-z-]+/g);
  assert.deepEqual(selected.sort(), keys.slice().sort());
  assert.equal(plan().features.length, 10);
  for (const key of [
    'art-generation',
    'prepublish-check',
    'policy-risk-review',
    'target-reader-analysis',
    'discovery-assistant'
  ])
    assert.throws(() => sessionPlan(state, [grant(key)], identity, sha, now));
});
test('reject cross-session, third party, changed deadline, operation replay, stale balance and mix of batches', () => {
  for (const delta of [
    { actor_id: randomUUID() },
    { session_id: randomUUID() },
    { batch_id: randomUUID() },
    { expires_at: new Date(now + 300000).toISOString() },
    {
      operation_id: grants[0].operation_id,
      request_hash: grants[0].request_hash
    },
    { remaining_nano_usd: budget.remaining + 1 }
  ])
    assert.throws(() =>
      sessionPlan(
        state,
        [grants[0], { ...grants[1], ...delta }],
        identity,
        sha,
        now
      )
    );
  assert.throws(() =>
    sessionPlan(state, [grants[0], grants[0]], identity, sha, now)
  );
});
test('one click per settlement and no late dispatch', () => {
  const gate = clickGate(plan());
  const msg = {
    action: 'run',
    feature: keys[0],
    challenge: gate.view().challenge
  };
  assert.equal(gate.consume(msg, now), keys[0]);
  assert.throws(() => gate.consume(msg, now));
  assert.throws(() => clickGate(plan()).consume(msg, now));
  const late = clickGate(plan());
  assert.throws(() =>
    late.consume({ ...msg, challenge: late.view().challenge }, now + 516000)
  );
  const changed = clickGate(plan());
  assert.throws(() =>
    changed.consume(
      {
        ...msg,
        challenge: changed.view().challenge,
        feature: 'art-generation'
      },
      now
    )
  );
});
test('both independent shared limits must cover another full reservation', () => {
  const charge = budget.remaining - budget.hold;
  const after = {
    ...state,
    used: new Set([...state.used, keys[0]]),
    prior: state.prior + charge,
    remaining: budget.hold
  };
  assert.equal(nextWindow(after).alternatives.length, 9);
  assert.equal(
    nextWindow({
      ...after,
      prior: after.prior + 1,
      remaining: after.remaining - 1
    }).alternatives.length,
    0
  );
  assert.equal(
    nextWindow({ ...state, totalMicros: 338886260 }).alternatives.length,
    0
  );
});
