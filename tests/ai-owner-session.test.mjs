import {
  fixtureSource,
  fixtureRequest
} from '../scripts/owner-trial-fixtures.mjs';
import { fixtureRole } from '../scripts/owner-trial-hub.mjs';
import { createOfflineConnectedReview } from '../api/_lib/ai/offline-connected-review.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { budget, catalog, nextWindow } from '../scripts/owner-trial-hub.mjs';
import {
  sessionPlan,
  checkCoverRights,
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
test('fixture selector only after the eleven settlements, with role and session pinned', async () => {
  const sql = readFileSync(
    new URL(
      '../reports/sql/novelight_ai_owner_session_PROPOSAL.sql',
      import.meta.url
    ),
    'utf8'
  );
  const roles = JSON.parse(sql.match(/roles jsonb:='([^']+)'/)[1]);
  const done = {
    ...state,
    used: new Set([...state.used, ...keys]),
    prior: 642662224,
    remaining: 853320676,
    totalMicros: 294981681
  };
  const selected = nextWindow(done).alternatives;
  assert.equal(selected.length, 21);
  assert.deepEqual(Object.keys(roles).sort(), [...selected].sort());
  const batchGrants = selected.map((k) => ({
    ...grant(k),
    synthetic_only: true,
    fixture_role: roles[k],
    prior_nano_usd: done.prior,
    remaining_nano_usd: done.remaining
  }));
  const make = (g) => sessionPlan(done, g, identity, sha, now);
  assert.deepEqual(make(batchGrants).features, selected);
  for (const delta of [
    { synthetic_only: false },
    { fixture_role: 'admin' },
    { actor_id: randomUUID() },
    { session_id: randomUUID() },
    { feature_key: 'art-generation' },
    { feature_key: keys[0] }
  ]) {
    assert.throws(() => make([{ ...batchGrants[0], ...delta }]));
  }
  for (const g of batchGrants) {
    const k = g.feature_key;
    assert.equal(fixtureRole(k), roles[k]);
    const { auth, readers } = fixtureSource(
      k,
      ['凛は門に立つ。', '黒い王。'],
      () => {}
    );
    const request = fixtureRequest(k);
    const { requestHash } = await createOfflineConnectedReview(readers).prepare(
      request,
      auth
    );
    let reservation;
    const flow = createOfflineConnectedReview(readers, {
      enabled: true,
      externalProcessingApproved: true,
      expectedSourceHash: requestHash,
      resolveScope(r, a) {
        assert.deepEqual(r, request);
        assert.deepEqual(a, auth);
        return {
          principal: identity.user,
          workId: g.work_id,
          revision: requestHash
        };
      },
      budget: {
        claim: assert.fail,
        settle: assert.fail,
        reserve(args) {
          reservation = args;
          throw Error('stop before dispatch');
        }
      },
      providers: { openai: { generate: assert.fail } },
      audit: { record() {} },
      routes: {
        [k]: [
          {
            provider: 'openai',
            model: g.model,
            inputMicrosPerMillion: 254100000,
            outputMicrosPerMillion: 457380000,
            maxInputTokens: 922000,
            maxOutputTokens: 4096,
            timeoutMs: 20000,
            priceValidUntil: g.expires_at
          }
        ]
      }
    });
    await assert.rejects(
      flow.execute(request, auth, {
        operationId: g.operation_id,
        isCurrent: () => true
      })
    );
    assert.equal(reservation?.featureKey, k, k);
    assert.equal(reservation.actorId, g.actor_id);
    assert.equal(reservation.requestHash, g.request_hash);
    assert.equal(reservation.workId, g.work_id);
    done.used.add(k);
    assert.throws(() => make([g]));
  }
  assert.deepEqual(nextWindow(done).alternatives, []);
  assert.throws(() => fixtureRequest('art-generation'));
  assert.throws(() =>
    fixtureSource(selected[0], ['other', '黒い王。'], () => {})
  );
});
test('cover preview requires explicit confirmation and cannot issue an execution capability', async () => {
  let n = 0;
  const owner = {
    prepare() {
      n++;
      return { requestHash: 'a'.repeat(64) };
    }
  };
  await assert.rejects(checkCoverRights(owner, 'local', false));
  assert.equal(n, 0);
  assert.equal(await checkCoverRights(owner, 'local', true), undefined);
  assert.equal(n, 1);
});
test('old author phase cannot select new fixture inputs', () => {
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
