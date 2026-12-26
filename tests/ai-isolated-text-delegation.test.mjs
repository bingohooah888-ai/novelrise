import test from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTextTarget } from '../api/_lib/ai/isolated-text-delegation.js';
import { createIsolatedTextDelegation } from '../api/_lib/ai/isolated-text-delegation.js';
import { createAdminAccessHandler } from '../api/admin-access.js';
import { buildStagingEnvironmentFacts } from '../api/staging-environment-facts.js';
import { createAiInputPreviewHandler } from '../api/ai-input-preview.js';
import { createHash } from 'node:crypto';
import {
  isolatedTextHostFixture,
  sourceActor,
  financialActor,
  operationId,
  selection,
  sourceUrl,
  financialUrl,
  sourceToken,
  financialToken
} from './helpers/isolated-text-host.mjs';
const prepare = {
  action: 'prepare',
  featureKey: 'comment-summary',
  selection,
  consent: true
};

test('actual formal path: source Reader identity differs from signed payer; accounting stays on parent', async () => {
  const f = isolatedTextHostFixture();
  const p = await f.handle(prepare);
  assert.equal(p.status, 200);
  assert.equal(p.body.executionEnabled, false);
  assert.equal(f.state.posts, 0);
  assert.equal(p.body.operationId, operationId);
  f.arm(p.body.sourceHash);
  const r = await f.handle({
    ...prepare,
    action: 'execute',
    operationId,
    sourceHash: p.body.sourceHash
  });
  assert.equal(r.status, 200, JSON.stringify(f.state.diagnostics));
  assert.equal(r.body.result.kind, 'comment_review_candidates');
  assert.equal(f.state.posts, 1);
  assert.equal(f.state.ledger.actor_id, financialActor);
  assert.equal(f.state.ledger.work_id, 5991);
  assert.equal(f.state.ledger.status, 'settled');
  assert.equal(f.state.ledger.dispatch_claimed, true);
  assert.equal(f.state.ledger.trial_receipt.outcome, 'terminal_receipt');
  assert.ok(
    f.state.reads.some(
      (x) =>
        x.url === sourceUrl &&
        x.table === 'novels' &&
        x.eq.user_id === sourceActor
    )
  );
  assert.ok(
    f.state.reads.some(
      (x) =>
        x.url === financialUrl &&
        x.table === 'novels' &&
        x.eq.user_id === financialActor
    )
  );
  assert.ok(
    f.state.rpc
      .filter((x) => /reserve|claim|settle/.test(x.name))
      .every((x) => x.url === financialUrl)
  );
  assert.ok(
    f.state.audit.every(
      (x) => x.url === financialUrl && x.value.actor_id === financialActor
    )
  );
  assert.notEqual(sourceActor, financialActor);
});
test('two valid tokens alone do not grant an unapproved pair/session/target/role', async () => {
  for (const mutate of [
    (f) => (f.grant.ownerApproved = false),
    (f) => (f.binding.sourceActorId = financialActor),
    (f) => (f.binding.financialActorId = sourceActor),
    (f) => (f.binding.sourceSessionId = f.binding.financialSessionId),
    (f) => (f.grant.sourceUrl = financialUrl),
    (f) => (f.grant.sha = 'a'.repeat(40)),
    (f) => (f.binding.sourceRole = 'admin'),
    (f) => (f.binding.selectionHash = '0'.repeat(64)),
    (f) => (f.grant.expiresAt = new Date(Date.now() - 1).toISOString())
  ]) {
    const f = isolatedTextHostFixture();
    mutate(f);
    const r = await f.handle(prepare);
    assert.notEqual(r.status, 200);
    assert.equal(f.state.posts, 0);
    assert.equal(f.state.ledger, null);
  }
});
test('credential mixing and either database communication failure stop before reservation', async () => {
  for (const options of [
    { sourceBearer: financialToken },
    { financialBearer: sourceToken }
  ]) {
    const f = isolatedTextHostFixture();
    assert.notEqual((await f.handle(prepare, options)).status, 200);
    assert.equal(f.state.ledger, null);
    assert.equal(f.state.posts, 0);
  }
  for (const mode of [
    'source-communication',
    'financial-communication',
    'financial-session-expired',
    'financial-work-denied',
    'scope-missing'
  ]) {
    const f = isolatedTextHostFixture({ mode });
    assert.notEqual((await f.handle(prepare)).status, 200);
    assert.equal(f.state.ledger, null);
    assert.equal(f.state.posts, 0);
  }
});
test('operation and original hash remain server pinned; no second operation or target substitution', async () => {
  for (const change of [
    { operationId: '88888888-8888-4888-8888-888888888888' },
    { sourceHash: 'b'.repeat(64) },
    { selection: { ...selection, novelId: '702' } }
  ]) {
    const f = isolatedTextHostFixture();
    const p = await f.handle(prepare);
    f.arm(p.body.sourceHash);
    const r = await f.handle({
      ...prepare,
      action: 'execute',
      operationId,
      sourceHash: p.body.sourceHash,
      ...change
    });
    assert.notEqual(r.status, 200);
    assert.equal(f.state.posts, 0);
    assert.equal(f.state.ledger, null);
  }
});
test('reservation refusal and STOP unknown/observed prevent Provider; no automatic retry', async () => {
  for (const mode of ['reserve-refused', 'STOP-unknown', 'STOP']) {
    const f = isolatedTextHostFixture({ mode });
    const p = await f.handle(prepare);
    assert.equal(p.status, 200);
    f.arm(p.body.sourceHash);
    const r = await f.handle({
      ...prepare,
      action: 'execute',
      operationId,
      sourceHash: p.body.sourceHash
    });
    assert.notEqual(r.status, 200);
    assert.equal(f.state.posts, 0);
    assert.equal(
      f.state.rpc.filter((x) => x.name === 'novelight_ai_reserve_usage').length,
      1
    );
  }
});
test('normal Staging/production and altered project configuration cannot enable isolated route', () => {
  const f = isolatedTextHostFixture();
  for (const extra of [
    { VERCEL_ENV: 'production' },
    { NOVELIGHT_AI_ISOLATED_SOURCE_REF: 'wmlzjgvxgoyrovdhbqbg' },
    { NOVELIGHT_AI_ISOLATED_SOURCE_REF: 'fiepaguycecrredwrcwx' },
    { NOVELIGHT_AI_ACCOUNTING_SUPABASE_URL: sourceUrl },
    { NOVELIGHT_AI_ENABLED: 'true' },
    { NOVELIGHT_AI_ADMIN_PREVIEW_ENABLED: 'true' }
  ])
    assert.throws(() => isolatedTextTarget({ ...f.env, ...extra }));
  assert.equal(
    isolatedTextTarget({
      ...f.env,
      NOVELIGHT_AI_ISOLATED_TEXT_ENABLED: 'false'
    }),
    null
  );
});

test('source admin must be owner-delegated for an admin feature; a valid author pair grants no admin', async () => {
  for (const allowed of [false, true]) {
    const f = isolatedTextHostFixture();
    if (allowed) {
      f.binding.featureKey = 'comment-moderation';
      f.binding.sourceRole = 'admin';
    }
    const handler = createAdminAccessHandler({
      env: f.env,
      createClientImpl: f.client
    });
    let status, body;
    await handler(
      {
        method: 'GET',
        headers: {
          host: f.env.VERCEL_URL,
          origin: 'https://' + f.env.VERCEL_URL,
          authorization: 'Bearer ' + sourceToken,
          'x-novelight-accounting-authorization': 'Bearer ' + financialToken
        }
      },
      {
        setHeader() {},
        status(s) {
          status = s;
          return this;
        },
        json(b) {
          body = b;
        }
      }
    );
    assert.equal(status, allowed ? 200 : 403);
    assert.deepEqual(body, allowed ? { admin: true } : { error: 'Forbidden' });
    assert.equal(f.state.posts, 0);
    assert.equal(f.state.ledger, null);
    assert.equal(f.env.NOVELIGHT_ADMIN_USER_IDS, undefined);
  }
});

test('all eight permitted features bind the Registry role; other features/purposes are denied', async () => {
  const roles = {
    'who-is-this-character': 'reader',
    'spoiler-safe-recap': 'reader',
    'spoiler-safe-glossary': 'reader',
    'spoiler-comment-detection': 'reader',
    'comment-summary': 'author',
    'comment-reply-assistant': 'author',
    'comment-moderation': 'admin',
    'policy-risk-review': 'admin'
  };
  for (const [featureKey, sourceRole] of Object.entries(roles)) {
    const f = isolatedTextHostFixture();
    Object.assign(f.binding, { featureKey, sourceRole });
    const d = createIsolatedTextDelegation({
      env: f.env,
      createClient: f.client,
      sourceToken,
      financialToken,
      financialActorIds: [financialActor]
    });
    const v = await d.verify({ featureKey, selection });
    assert.equal(v.financialActorId, financialActor);
    assert.equal(v.sourceActorId, sourceActor);
  }
  const f = isolatedTextHostFixture();
  f.binding.featureKey = 'prepublish-check';
  const d = createIsolatedTextDelegation({
    env: f.env,
    createClient: f.client,
    sourceToken,
    financialToken,
    financialActorIds: [financialActor]
  });
  await assert.rejects(d.verify({ featureKey: 'prepublish-check', selection }));
  await assert.rejects(
    d.verify({
      featureKey: 'comment-summary',
      selection,
      purpose: 'unapproved'
    })
  );
});

test('environment facts describe both authorities without credentials; invalid targets remain off', () => {
  const f = isolatedTextHostFixture();
  const facts = buildStagingEnvironmentFacts(f.env);
  assert.equal(facts.isolatedText.sourceUrl, sourceUrl);
  assert.equal(facts.isolatedText.accountingUrl, financialUrl);
  assert.equal(facts.aiTextExecutionEnabled, true);
  const serialized = JSON.stringify(facts);
  for (const secret of [
    sourceToken,
    financialToken,
    f.env.SUPABASE_SECRET_KEY,
    f.env.NOVELIGHT_AI_ACCOUNTING_SECRET_KEY
  ])
    assert.equal(serialized.includes(secret), false);
  assert.equal(
    buildStagingEnvironmentFacts({ ...f.env, VERCEL_ENV: 'production' })
      .isolatedText,
    undefined
  );
});

test('input-only host uses the real source reader/history and refuses the wrong payer before reading', async () => {
  const f = isolatedTextHostFixture();
  const body = {
    featureKey: 'spoiler-safe-recap',
    selection: { novelId: '701', episodeIds: ['801'] }
  };
  Object.assign(f.binding, {
    featureKey: body.featureKey,
    sourceRole: 'reader',
    selectionHash: createHash('sha256')
      .update(JSON.stringify(body.selection))
      .digest('hex')
  });
  Object.assign(f.env, {
    NOVELIGHT_AI_INPUT_OPERATOR_UID: sourceActor,
    NOVELIGHT_AI_INPUT_SHA: f.env.VERCEL_GIT_COMMIT_SHA,
    NOVELIGHT_AI_INPUT_EXPIRES_AT: String(Math.floor(Date.now() / 1000) + 300),
    NOVELIGHT_AI_TEXT_EXECUTION_ENABLED: 'false'
  });
  const h = createAiInputPreviewHandler({
    env: f.env,
    createClientImpl: f.client
  });
  const call = async (token) => {
    let status, value;
    await h(
      {
        method: 'POST',
        body,
        headers: {
          host: f.env.VERCEL_URL,
          origin: 'https://' + f.env.VERCEL_URL,
          'content-type': 'application/json',
          'x-novelight-input-preview': '1',
          authorization: 'Bearer ' + sourceToken,
          'x-novelight-accounting-authorization': 'Bearer ' + token
        }
      },
      {
        setHeader() {},
        status(s) {
          status = s;
          return this;
        },
        json(b) {
          value = b;
        }
      }
    );
    return { status, value };
  };
  const wrong = await call(sourceToken);
  assert.equal(wrong.status, 403);
  assert.equal(
    f.state.rpc.some((r) => r.name === 'novelight_reader_history_stats'),
    false
  );
  const valid = await call(financialToken);
  assert.equal(valid.status, 200);
  assert.match(valid.value.sourceHash, /^[a-f0-9]{64}$/);
  assert.equal(valid.value.aiEnabled, false);
  assert.ok(
    f.state.rpc.some(
      (r) => r.url === sourceUrl && r.name === 'novelight_reader_history_stats'
    )
  );
  assert.equal(f.state.ledger, null);
  assert.equal(f.state.posts, 0);
});
test('session lifetime cannot be extended by a longer owner-scope deadline', async () => {
  const f = isolatedTextHostFixture({ mode: 'jwt-near-expiry' });
  const p = await f.handle(prepare);
  assert.equal(p.status, 200);
  assert.ok(Date.parse(p.body.expiresAt) - Date.now() < 61000);
  f.arm(p.body.sourceHash);
  const r = await f.handle({
    ...prepare,
    action: 'execute',
    operationId,
    sourceHash: p.body.sourceHash
  });
  assert.notEqual(r.status, 200);
  assert.equal(f.state.posts, 0);
  assert.equal(f.state.ledger, null);
});
test('delegation revoked after reservation blocks claim and never sends Provider', async () => {
  const f = isolatedTextHostFixture({
    mode: 'delegation-revoked-after-reserve'
  });
  const p = await f.handle(prepare);
  f.arm(p.body.sourceHash);
  const r = await f.handle({
    ...prepare,
    action: 'execute',
    operationId,
    sourceHash: p.body.sourceHash
  });
  assert.notEqual(r.status, 200);
  assert.equal(f.state.posts, 0);
  assert.equal(f.state.ledger.status, 'reserved');
  assert.equal(f.state.ledger.dispatch_claimed, false);
});
test('post-Provider payer revocation or changed source cannot release an answer; known receipt settles', async () => {
  for (const mode of ['financial-revoked-after-provider', 'source-changed']) {
    const f = isolatedTextHostFixture({ mode });
    const p = await f.handle(prepare);
    f.arm(p.body.sourceHash);
    const r = await f.handle({
      ...prepare,
      action: 'execute',
      operationId,
      sourceHash: p.body.sourceHash
    });
    assert.notEqual(r.status, 200);
    assert.equal(f.state.posts, 1);
    assert.equal(f.state.ledger.status, 'settled');
    assert.equal(f.state.ledger.trial_receipt.outcome, 'terminal_receipt');
    assert.equal(r.body.result, undefined);
  }
});
test('duplicate owner operation configuration is refused before any reservation', async () => {
  const f = isolatedTextHostFixture();
  f.grant.bindings.push({ ...f.binding });
  assert.notEqual((await f.handle(prepare)).status, 200);
  assert.equal(f.state.ledger, null);
  assert.equal(f.state.posts, 0);
});

test('separate Auth and session observations fit the unchanged phase deadlines under bounded IO delay', async () => {
  const f = isolatedTextHostFixture({ delayMs: 200 });
  const began = Date.now();
  const p = await f.handle(prepare);
  assert.equal(p.status, 200);
  const prepareMs = Date.now() - began;
  assert.ok(prepareMs < 12000);
  f.arm(p.body.sourceHash);
  const executionBegan = Date.now();
  const r = await f.handle({
    ...prepare,
    action: 'execute',
    operationId,
    sourceHash: p.body.sourceHash
  });
  assert.equal(r.status, 200, JSON.stringify(f.state.diagnostics));
  assert.ok(Date.now() - executionBegan < 120000);
  assert.equal(f.state.posts, 1);
  assert.equal(f.state.ledger.status, 'settled');
});
