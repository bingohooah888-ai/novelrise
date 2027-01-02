import test from 'node:test';
import assert from 'node:assert/strict';
import {
  budget,
  catalog,
  nextWindow,
  prepareHub,
  reconcile,
  readBudget
} from '../scripts/owner-trial-hub.mjs';
import {
  LOCAL_DRAFT as draft,
  TEXT_CARRIED_RESERVATION as c
} from '../api/_lib/ai/prepublish-trial-provider.js';
import {
  TRIAL_TEXT,
  trialUsageNanoUsd
} from '../api/_lib/ai/prepublish-trial.js';
const actor = 'aaaaaaaa-1111-4321-8345-0123456789ab';
const old = {
  id: c.id,
  actor_id: c.actorId,
  work_id: c.workId,
  feature_key: c.featureKey,
  request_hash: c.requestHash,
  ceiling_micros: 250000000,
  status: 'reserved',
  settled_at: null,
  trial_receipt: null,
  charged_micros: 0,
  dispatch_claimed: true
};
const first = {
  ...old,
  id: 'first',
  actor_id: actor,
  work_id: draft.workId,
  status: 'settled',
  settled_at: '2026-12-22',
  charged_micros: 167300,
  trial_receipt: {
    outcome: 'terminal_receipt',
    model: 'gpt-5.6-luna',
    serviceTier: 'default',
    inputTokens: 320,
    outputTokens: 188,
    responseId: 'resp_first',
    cachedInputTokens: 0,
    cacheWriteTokens: null
  }
};
test('Luna cache accounting partitions ordinary reads and writes, without charging the baseline twice', () => {
  const receipt = {
    ...first.trial_receipt,
    responseId: 'resp_thumbnail',
    inputTokens: 2184,
    outputTokens: 318,
    cacheWriteTokens: 2181
  };
  const row = {
    ...first,
    id: 'thumb',
    feature_key: 'thumbnail-coordinator',
    trial_receipt: receipt,
    charged_micros: 700402
  };
  const state = reconcile(actor, old, [first, row]);
  assert.equal(state.providerNanoUsd, 3 * 200 + 2181 * 250 + 318 * 1200);
  assert.equal(state.remaining, budget.remaining - 3032044);
  assert.equal(state.prior, budget.prior + 3032044);
  assert.equal(nextWindow(state).alternatives.includes(row.feature_key), false);
  assert.equal(trialUsageNanoUsd({ ...receipt, cacheWriteTokens: 0 }), 818400);
  assert.equal(
    trialUsageNanoUsd({
      ...receipt,
      cachedInputTokens: 1024,
      cacheWriteTokens: 1157
    }),
    3 * 200 + 1024 * 20 + 1157 * 250 + 318 * 1200
  );
  for (const n of [272000, 272001]) {
    const long = n > 272000;
    assert.equal(
      trialUsageNanoUsd({
        ...receipt,
        inputTokens: n,
        cachedInputTokens: n - 2181
      }),
      ((n - 2181) * 20 + 2181 * 250) * (long ? 2 : 1) +
        318 * (long ? 1800 : 1200)
    );
  }
  for (const patch of [
    { cachedInputTokens: 4 },
    { cacheWriteTokens: -1 },
    { cacheWriteTokens: 0.1 },
    { cacheWriteTokens: '2181' },
    { cacheWriteTokens: null },
    { cacheWriteTokens: 2185 }
  ]) {
    assert.throws(() =>
      reconcile(actor, old, [
        first,
        { ...row, trial_receipt: { ...receipt, ...patch } }
      ])
    );
  }
  assert.throws(() =>
    reconcile(actor, old, [first, { ...row, charged_micros: 700401 }])
  );
});
function harness() {
  const novel = {
    id: draft.workId,
    user_id: actor,
    title: '本人限定・灯台のある村（合成作品）',
    description: '投稿前チェック専用の架空作品。非公開。',
    status: 'draft'
  };
  const episode = {
    id: draft.episodeId,
    user_id: actor,
    novel_id: novel.id,
    title: '灯台の青い花',
    episode_number: 1,
    status: 'draft',
    content: TRIAL_TEXT
  };
  const template = {
    template_key: 'book-v1',
    availability_status: 'active',
    canvas_width: 1086,
    canvas_height: 1448,
    cover_quad_space: 'canvas',
    cover_mask_source: 'cover_quad',
    cover_mask_url: 'PRIVATE_MASK_URL',
    cover_mask_revision: 1,
    cover_top_left_x: 120,
    cover_top_left_y: 160,
    cover_top_right_x: 930,
    cover_top_right_y: 250,
    cover_bottom_right_x: 850,
    cover_bottom_right_y: 1120,
    cover_bottom_left_x: 180,
    cover_bottom_left_y: 1030
  };
  const data = {
    novels: novel,
    episodes: episode,
    novel_thumbnail_templates: template,
    novel_thumbnail_assets: ['background', 'base_book', 'symbol', 'cover'].map(
      (layer, i) => ({
        id: 'asset-' + i,
        template_key: 'book-v1',
        layer_type: layer,
        availability_status: 'active',
        label: layer
      })
    )
  };
  const client = {
    from(t) {
      assert.ok(Object.hasOwn(data, t));
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        in() {
          return this;
        },
        order() {
          return this;
        },
        single() {
          return { data: data[t] };
        },
        maybeSingle() {
          return this.single();
        },
        limit() {
          return { data: t === 'episodes' ? [episode] : data[t] };
        }
      };
    }
  };
  return {
    client,
    actor,
    nonce: 'test-local-authentication',
    authorize: () => ({ user: { id: actor }, sessionId: 'bound' }),
    ledger: () => reconcile(actor, old, [first]),
    active: () => true,
    sessionActive: () => true
  };
}
test('33 explicit rows, ten owner-only preparations, no dispatch or manuscript output', async () => {
  const result = await prepareHub(harness());
  assert.equal(result.rows.length, 33);
  assert.equal(result.rows.filter((x) => x.input).length, 10);
  assert.deepEqual(
    result.rows
      .filter((x) => x.input && x.state !== '入力確認済み')
      .map((x) => x.key),
    []
  );
  assert.equal(result.rows.filter((x) => x.state === '使用済み').length, 1);
  assert.ok(
    result.rows.every((x) => !x.enabled && (!x.input || x.role === '作者'))
  );
  assert.ok(!JSON.stringify(result).includes(TRIAL_TEXT));
  assert.equal(catalog().filter((x) => x.role === '管理者').length, 9);
});
test('wrong user, changed session, revocation, STOP and lost accounting fail closed', async () => {
  let count = 0,
    steps = 0;
  for (const change of [
    { actor: 'third' },
    { authorize: () => ({ user: { id: actor }, sessionId: String(++count) }) },
    { sessionActive: () => false },
    { active: () => ++steps < 9 },
    {
      ledger() {
        throw Error('offline');
      }
    }
  ]) {
    await assert.rejects(prepareHub({ ...harness(), ...change }));
  }
});
test('carry, prior settlement, per-feature replay across operation IDs, unknown outcomes and cumulative costs', () => {
  const base = reconcile(actor, old, [first]);
  assert.equal(base.remaining, 864711200);
  assert.equal(base.prior, 631271700);
  assert.throws(() =>
    reconcile(actor, { ...old, dispatch_claimed: false }, [first])
  );
  const next = {
    ...first,
    id: 'next',
    feature_key: 'work-analysis',
    trial_receipt: {
      ...first.trial_receipt,
      responseId: 'resp_next',
      cacheWriteTokens: 0,
      inputTokens: 410000,
      outputTokens: 0
    },
    charged_micros: 104181000
  };
  const state = reconcile(actor, old, [first, next]);
  assert.equal(state.remaining, base.remaining - 451000000);
  for (const rows of [
    [],
    [first, { ...next, status: 'reserved' }],
    [first, { ...next, trial_receipt: null }],
    [first, next, { ...next, id: 'other' }],
    [first, next, { ...next, feature_key: 'novel-bible' }]
  ]) {
    assert.throws(() => reconcile(actor, old, rows));
  }
  assert.ok(state.remaining < budget.hold);
});
test('one shared slot, no grant, no second use even after a fresh login', () => {
  const base = reconcile(actor, old, [first]);
  const plan = nextWindow(base);
  assert.equal(plan.simultaneous, 1);
  assert.equal(plan.enabled, false);
  assert.equal(plan.alternatives.length, 10);
  assert.ok(!plan.alternatives.includes('prepublish-check'));
  const state = reconcile(actor, old, [
    first,
    {
      ...first,
      id: 'second',
      feature_key: 'work-analysis',
      trial_receipt: { ...first.trial_receipt, responseId: 'resp_second' }
    }
  ]);
  assert.equal(nextWindow(state).alternatives.length, 9);
  assert.ok(!nextWindow(state).alternatives.includes('work-analysis'));
  assert.equal(
    nextWindow({ ...state, totalMicros: c.runtimeCapMicros - 249999999 })
      .simultaneous,
    0
  );
  assert.throws(() => nextWindow({ ...state, remaining: budget.remaining }));
  assert.throws(() =>
    reconcile(actor, old, [
      first,
      { ...first, id: 'second', feature_key: 'work-analysis' }
    ])
  );
});
test('new pending request, incomplete history, active scope or enabled runtime block input', async () => {
  const settings = {
    enabled: false,
    user_day_cap_micros: 0,
    user_month_cap_micros: 0,
    global_day_cap_micros: 0,
    global_month_cap_micros: 0
  };
  for (const change of [
    {},
    { pending: 2 },
    { drift: 1 },
    { scope: {} },
    { count: 2 },
    { enabled: true }
  ]) {
    const service = {
      rpc: () => ({ data: change.scope ?? null }),
      from(t) {
        return {
          select(fields) {
            this.history = fields.startsWith('status,');
            return this;
          },
          eq() {
            return this;
          },
          order() {
            return this;
          },
          limit() {
            if (this.history) {
              const data = [
                old,
                first,
                {
                  status: 'settled',
                  charged_micros: 42183171 + (change.drift ?? 0)
                },
                ...Array(69).fill({ status: 'settled', charged_micros: 0 })
              ];
              if (change.pending) data[3] = old;
              return { count: data.length, data };
            }
            return { count: change.count ?? 1, data: [first] };
          },
          single() {
            return {
              data: t.endsWith('settings')
                ? { ...settings, enabled: change.enabled ?? false }
                : old
            };
          }
        };
      }
    };
    if (Object.keys(change).length)
      await assert.rejects(readBudget(service, actor));
    else assert.equal((await readBudget(service, actor)).used.size, 1);
  }
});
