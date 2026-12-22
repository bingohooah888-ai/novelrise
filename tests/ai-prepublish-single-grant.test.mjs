import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectTrialAdmission } from '../api/ai-prepublish-trial.js';
import { operationHash } from '../api/_lib/ai/prepublish-trial-provider.js';
import {
  formalHostFixture,
  actorId,
  operationId
} from './helpers/prepublish-formal-host.mjs';
import { textFormalHostFixture } from './helpers/text-formal-host.mjs';

const featureKey = 'prepublish-check';
const selection = { novelId: '5991', episodeIds: ['8151'] };
const changed = '22222222-2222-4222-8222-222222222222';

test('prepublish cannot dispatch with a fresh general operation even when text policy includes it', async () => {
  const f = textFormalHostFixture();
  f.policy.featureKeys = [featureKey];
  f.env.NOVELIGHT_AI_TEXT_POLICY = JSON.stringify(f.policy);
  const results = await Promise.all(
    [operationId, changed].map((id) =>
      f.handle({
        action: 'execute',
        featureKey,
        selection,
        consent: true,
        operationId: id,
        sourceHash: 'a'.repeat(64)
      })
    )
  );
  assert.deepEqual(
    results.map((x) => x.status),
    [404, 404]
  );
  assert.equal(f.state.posts, 0);
  assert.equal(f.state.ledger, null);
});

test('competing client IDs cannot create another dedicated ledger identity', async () => {
  const f = formalHostFixture();
  const results = await Promise.all(
    [changed, operationId, operationId, changed].map((id) =>
      f.handle('POST', { operationId: id, selection })
    )
  );
  assert.equal(results.filter((x) => x.status === 200).length, 1);
  assert.equal(results[0].status, 403);
  assert.equal(results[3].status, 403);
  assert.equal(
    f.state.ledger.request_hash,
    operationHash(actorId, operationId)
  );
  assert.equal(f.state.posts, 1);
  assert.equal(f.state.settlements, 1);
});

test('discovery requires the exact grant, no pending operation and no previous consumption', async () => {
  const scope = {
    featureKey,
    actorId,
    operationId,
    workId: 5991,
    capMicros: 250000000
  };
  const hash = operationHash(actorId, operationId);
  const check = (pending, used, grant = true, id = operationId) =>
    inspectTrialAdmission(
      {
        rpc(name, args) {
          assert.equal(name, 'novelight_ai_trial_allowed');
          assert.equal(args.p_actor_id, actorId);
          assert.equal(args.p_feature_key, featureKey);
          assert.equal(args.p_work_id, 5991);
          assert.equal(args.p_ceiling_micros, 250000000);
          // The service RPC owns the exact carry and all-ledger budget check.
          return {
            data: pending === 0 && grant && args.p_request_hash === hash
          };
        },
        from(table) {
          assert.equal(table, 'novelight_ai_usage_requests');
          const where = {};
          return {
            select(cols, opts) {
              assert.equal(cols, 'id');
              assert.deepEqual(opts, { head: true, count: 'exact' });
              return this;
            },
            eq(k, v) {
              where[k] = v;
              return this;
            },
            then(resolve) {
              assert.deepEqual(where, {
                actor_id: actorId,
                request_hash: operationHash(actorId, id)
              });
              return resolve({ count: used });
            }
          };
        }
      },
      { ...scope, operationId: id }
    );
  await check(0, 0);
  for (const args of [
    [1, 0],
    [0, 1],
    [null, 0],
    [0, null],
    [0, 0, false],
    [0, 0, true, changed]
  ])
    await assert.rejects(check(...args), /AI_TRIAL_UNAVAILABLE/);
});

import {
  createPrepublishTrial,
  resolveLocalPrepublishTrial,
  STAGING,
  TRIAL_TEXT
} from '../api/_lib/ai/prepublish-trial.js';
import { TEXT_CARRIED_RESERVATION } from '../api/_lib/ai/prepublish-trial-provider.js';
import { ANALYTICS_PROJECT } from '../api/_lib/ai/isolated-text-delegation.js';

test('native trial binds the local grant and never resends after restart or grant drift', async (t) => {
  const flags = [
    'ENABLED',
    'REVIEW_ENABLED',
    'ADMIN_PREVIEW_ENABLED',
    '020705_ONE_SHOT_ENABLED',
    'TEXT_EXECUTION_ENABLED'
  ].map((k) => 'NOVELIGHT_AI_' + k);
  const keys = [
    ...flags,
    'NOVELIGHT_LOCAL_PREPUBLISH',
    'VERCEL',
    'VERCEL_ENV',
    'SUPABASE_URL',
    'NOVELIGHT_STAGING_SUPABASE_URL',
    'NODE_ENV'
  ];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  t.after(() => {
    for (const k of keys)
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
  });
  for (const k of keys) delete process.env[k];
  for (const k of flags) process.env[k] = 'false';
  const actor = actorId;
  const selection = { novelId: '7072', episodeIds: ['9324'] };
  const sha = 'a'.repeat(40);
  const scope = resolveLocalPrepublishTrial(
    {
      kind: 'local-prepublish-v1',
      sha,
      actorId: actor,
      workId: 7072,
      episodeId: 9324,
      operationId,
      expiresAt: new Date(Date.now() + 300000).toISOString(),
      model: 'gpt-5.6-luna',
      providerProjectId: ANALYTICS_PROJECT,
      providerPrerequisitesVerified: true,
      capMicros: 250000000,
      maxOutputTokens: 4096,
      inputMicrosPerMillion: 254100000,
      outputMicrosPerMillion: 457380000
    },
    sha
  );
  const grant = {
    target: scope.kind,
    actor_id: actor,
    operation_id: operationId,
    request_hash: operationHash(actor, operationId),
    expires_at: scope.expiresAt,
    sha,
    provider_project_id: ANALYTICS_PROJECT,
    provider_prerequisites_verified: true,
    model: scope.model,
    work_id: 7072,
    episode_id: 9324,
    cap_micros: 250000000,
    prior_nano_usd: 630773300,
    remaining_nano_usd: 865209600,
    usage_checked_at: new Date().toISOString()
  };
  let row,
    posts = 0,
    settles = 0;
  const serviceClient = {
    supabaseUrl: STAGING,
    from() {
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        abortSignal() {
          return this;
        },
        maybeSingle: async () => ({ data: row }),
        insert: async () => ({ error: null })
      };
    },
    async rpc(name, p) {
      if (name === 'novelight_ai_trial_scope') return { data: grant };
      if (name === 'novelight_ai_trial_allowed') return { data: true };
      if (name === 'novelight_ai_reserve_trial') {
        if (row) return { data: null };
        row = {
          id: changed,
          actor_id: p.p_actor_id,
          feature_key: p.p_feature_key,
          work_id: p.p_work_id,
          request_hash: p.p_request_hash,
          ceiling_micros: p.p_ceiling_micros,
          status: 'reserved',
          dispatch_claimed: false
        };
        return { data: row.id };
      }
      if (name === 'novelight_ai_claim_trial') {
        if (row.dispatch_claimed) return { data: false };
        row.dispatch_claimed = true;
        return { data: true };
      }
      assert.equal(name, 'novelight_ai_settle_usage');
      settles++;
      row.status = 'settled';
      return { data: true };
    }
  };
  const create = (target = scope) =>
    createPrepublishTrial({
      scope: target,
      serviceClient,
      authorizeOwner: async (token) => token === 'local-verified-nonce',
      provider: {
        async generate(args) {
          posts++;
          assert.ok(args.user.includes(TRIAL_TEXT.split('\n')[0]));
          return {
            terminal: true,
            text: '{"items":[]}',
            usage: { inputTokens: 300, outputTokens: 10 }
          };
        }
      }
    });
  assert.throws(create);
  process.env.NOVELIGHT_LOCAL_PREPUBLISH = 'approved-once';
  process.env.VERCEL = '1';
  assert.throws(create);
  delete process.env.VERCEL;
  assert.throws(() =>
    create({ ...scope, actorId: TEXT_CARRIED_RESERVATION.actorId })
  );
  assert.throws(() => create({ ...scope, workId: 5991 }));
  assert.throws(() => create({ ...scope, episodeId: 8151 }));
  const run = () =>
    create().execute(
      'local-verified-nonce',
      operationId,
      selection,
      () => true
    );
  const r = await run();
  assert.equal(r.result.kind, 'prepublish_review_candidates');
  assert.equal(row.ceiling_micros, 250000000);
  await assert.rejects(run);
  assert.deepEqual([posts, settles], [1, 1]);
  row = null;
  grant.sha = 'b'.repeat(40);
  await assert.rejects(run);
  assert.equal(posts, 1);
});
