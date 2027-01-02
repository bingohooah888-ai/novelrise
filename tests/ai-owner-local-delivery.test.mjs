import { checkLocalDelivery } from '../scripts/owner-local-pages.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  catalog,
  fixtureRole,
  openOwnerInputs,
  ownerRequest
} from '../scripts/owner-trial-hub.mjs';
import {
  fixtureSource,
  fixtureRequest
} from '../scripts/owner-trial-fixtures.mjs';
import {
  readLocalAggregate,
  isLocalAggregate,
  resolveLocalInput,
  ownerWindow,
  pages,
  pageInputs
} from '../scripts/owner-local-access.mjs';
import { textWindow } from '../scripts/owner-local-window.mjs';
import { createOfflineConnectedReview } from '../api/_lib/ai/offline-connected-review.js';
import {
  TRIAL_TEXT,
  TRIAL_MAX_INPUT_TOKENS,
  TRIAL_TIMING,
  STAGING,
  createTrialReceiptRecorder
} from '../api/_lib/ai/prepublish-trial.js';
import { TEXT_CARRIED_RESERVATION as carry } from '../api/_lib/ai/prepublish-trial-provider.js';
import { continuationBudget } from '../scripts/owner-local-reservation.mjs';
import { continueBalance } from '../scripts/owner-local-budget.mjs';
const keys = catalog()
  .filter((r) => r.key !== 'art-generation')
  .map((r) => r.key);
const actor = '11111111-1111-4111-8111-111111111111';
const identity = {
  user: { id: actor },
  sessionId: randomUUID(),
  exp: Math.floor(Date.now() / 1000) + 2400
};
const sha = 'a'.repeat(40);
const base = {
  prior: 671514578,
  remaining: 824468322,
  totalMicros: 301646573,
  used: new Set(catalog().map((r) => r.key))
};
const previous = catalog().map((x, i) => ({
  request_hash: String(i).padStart(64, '0'),
  trial_receipt: { responseId: 'resp_fixture_' + i }
}));
const client = {
  from(table) {
    const novel = {
      id: 7072,
      user_id: actor,
      title: '本人限定・灯台のある村（合成作品）',
      description: '投稿前チェック専用の架空作品。非公開。',
      status: 'draft'
    };
    const episode = {
      id: 9324,
      novel_id: 7072,
      user_id: actor,
      episode_number: 1,
      title: '灯台の青い花',
      content: TRIAL_TEXT,
      status: 'draft'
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
        return { data: table === 'novels' ? novel : episode };
      },
      maybeSingle() {
        return { data: table === 'novels' ? novel : template };
      },
      limit() {
        return {
          data:
            table === 'episodes'
              ? [episode]
              : ['background', 'base_book', 'symbol', 'cover'].map(
                  (layer, i) => ({
                    id: 'asset-' + i,
                    template_key: 'book-v1',
                    layer_type: layer,
                    availability_status: 'active',
                    label: '黄金 ' + layer
                  })
                )
        };
      }
    };
  }
};
async function source(key, host) {
  if (fixtureRole(key))
    return {
      request: fixtureRequest(key),
      ...fixtureSource(key, ['凛は門に立つ。', '黒い王。'], () =>
        assert.ok(host.active())
      )
    };
  const ctx = await openOwnerInputs(host);
  return {
    request:
      key === 'prepublish-check'
        ? resolveLocalInput({
            action: 'prepare-input',
            screen: 'episode-edit.html',
            featureKey: key
          })
        : ownerRequest(key),
    auth: { token: host.nonce },
    readers: { owner: ctx.owner }
  };
}
import {
  localTextResult,
  reconcileLocalResult
} from '../scripts/owner-local-execute.mjs';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const [line, flower] = TRIAL_TEXT.split('\n');
const one = { episodeId: '9324', quote: line },
  second = { episodeId: '9324', quote: flower };
const gate = { episodeId: '9327', quote: '凛は門に立つ。' },
  observation = '架空の確認候補';
const caseId = '33333333-3333-4333-8333-333333333333';
const items = (...values) => ({ items: values });
const fact = {
  kind: 'location',
  key: '灯台',
  summary: '村には小さな灯台がある',
  evidence: line
};
const analytics = items({ ...gate, kind: 'strength', observation });
const search = items({ novelId: '7074', field: 'title', quote: '架空の門' });
const topic = { key: 'getting-started', part: 'summary', index: 0 };
const answers = {
  'work-analysis': items({ ...one, kind: 'strength', observation }),
  'novel-bible': items(fact),
  'character-consistency': items({
    kind: 'name',
    first: { ...one, offset: 0 },
    second: { ...second, offset: line.length + 1 },
    observation
  }),
  'timeline-foreshadowing': items({
    kind: 'location',
    first: one,
    second,
    observation
  }),
  'writing-assistant': items({
    ...one,
    replacement: '架空の村には、小さな灯台がありました。'
  }),
  'prepublish-check': items({ ...one, kind: 'spelling', observation }),
  'promotion-assistant': items({ ...one, draft: '村と灯台の物語' }),
  'analytics-copilot': analytics,
  'reader-dropoff-analysis': analytics,
  'target-reader-analysis': { groups: ['new_to_work', 'returning_to_work'] },
  'virtual-beta-reader': items(
    ...['pacing', 'character', 'clarity'].map((perspective) => ({
      ...one,
      perspective,
      observation
    }))
  ),
  'natural-search-ai': search,
  'discovery-assistant': search,
  'who-is-this-character': items(gate),
  'spoiler-safe-recap': items(gate),
  'spoiler-safe-glossary': items({ ...gate, offset: 0, term: '門' }),
  'thumbnail-coordinator': {
    templateKey: 'book-v1',
    selections: [
      { layer: 'background', assetId: 'asset-0' },
      { layer: 'base_book', assetId: 'asset-1' }
    ]
  },
  'title-synopsis-ab': items({ title: '村の灯台', description: '架空の物語' }),
  'comment-summary': items({
    kind: 'topic',
    commentId: caseId,
    offset: 0,
    quote: '黒い王。'
  }),
  'comment-reply-assistant': { reply: 'ありがとうございます。' },
  'spoiler-comment-detection': items({ commentId: caseId, referenceId: '1' }),
  'author-growth-report': { metric: 'first_to_second_continuation' },
  'publishing-preparation': items({ ...one, kind: 'setting' }),
  'comment-moderation': items(),
  'policy-risk-review': items(),
  'report-triage': { ids: [caseId] },
  'abuse-analysis': { ids: [caseId] },
  'classification-anomaly': items({
    genre: '現代ファンタジー',
    field: 'title',
    quote: '架空の門'
  }),
  'inquiry-assistant': { category: 'posting', items: [topic] },
  'official-faq-assistant': items(topic),
  'error-log-summary': { keys: ['thumbnail-render:render_failed'] },
  'kpi-anomaly': { metrics: ['newUsers'] }
};

async function exercise(key, fault = '') {
  const id = randomUUID(),
    rows = [],
    events = [],
    audit = [],
    controller = new globalThis.AbortController();
  const ledger = () => continueBalance(base, actor, previous, rows);
  const state = ledger();
  const access = ownerWindow(actor, identity.exp);
  let revoked = false;
  const host = {
    actor,
    client,
    nonce: randomUUID(),
    authorize: async () => {
      assert.ok(!revoked);
      return identity;
    },
    sessionActive: () => !revoked,
    active: () => access.active() && !controller.signal.aborted,
    ledger
  };
  const approval = {
    mode: 'text',
    from: 1,
    until: Date.now() + 1800000,
    seconds: 1200,
    uses: 2,
    cap: state.remaining,
    features: { [key]: 2 },
    base: {
      remaining: state.remaining,
      totalMicros: state.totalMicros,
      counts: {},
      digest: 'd'.repeat(64)
    },
    image: null
  };
  const run = textWindow({
    sha,
    verifyKey: async () => {},
    scoped: (g) => ({ rpc: async () => ({ data: { ...g, approval } }) })
  });
  await run.start(identity, state, Date.now(), globalThis.performance.now());
  const { request, readers, auth } = await source(key, host);
  const prep = await createOfflineConnectedReview(readers).prepare(
    request,
    auth
  );
  const digest = await access.prepare(identity, state, request, () => prep);
  const { grant } = await run.operation(identity, state, key, digest);
  const row = {
    id,
    actor_id: actor,
    feature_key: key,
    work_id: 7072,
    request_hash: grant.request_hash,
    status: 'reserved',
    dispatch_claimed: false,
    charged_micros: 0,
    ceiling_micros: 250000000
  };
  const old = {
    ...row,
    id: carry.id,
    actor_id: carry.actorId,
    work_id: carry.workId,
    feature_key: carry.featureKey,
    request_hash: carry.requestHash,
    dispatch_claimed: true
  };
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
      update(x) {
        Object.assign(row, x);
        return this;
      },
      maybeSingle() {
        return { data: row };
      },
      abortSignal() {
        return { data: [old, row], maybeSingle: () => ({ data: row }) };
      }
    }),
    async rpc(name, args) {
      switch (name) {
        case 'novelight_ai_trial_scope':
          return { data: grant };
        case 'novelight_ai_reserve_trial':
          events.push('reserve');
          return { data: id };
        case 'novelight_ai_claim_trial':
          events.push('claim');
          row.dispatch_claimed = true;
          return { data: true };
        case 'novelight_ai_trial_allowed':
          return { data: true };
        case 'novelight_ai_settle_usage':
          events.push('settle');
          if (fault === 'settlement') return { error: true };
          rows.push({
            ...row,
            status: 'settled',
            settled_at: 'mock',
            charged_micros: args.p_charged_micros
          });
          return { data: true };
        default:
          assert.fail(name);
      }
    }
  };
  const pricing = {
    maxInputTokens: TRIAL_MAX_INPUT_TOKENS,
    maxOutputTokens: 4096,
    inputMicrosPerMillion: 254100000,
    outputMicrosPerMillion: 457380000
  };
  const recorder = createTrialReceiptRecorder({
    scope: {
      actorId: actor,
      operationId: grant.operation_id,
      featureKey: key,
      workId: 7072,
      model: grant.model,
      requestHash: grant.request_hash,
      capMicros: 250000000,
      ...pricing
    },
    serviceClient: service
  });
  const budget = continuationBudget({
    service,
    access,
    authorize: host.authorize,
    active: host.active,
    ledger,
    sha,
    feature: key,
    digest,
    waitForReceipt: async () => {},
    recorder
  });
  const flow = createOfflineConnectedReview(readers, {
    enabled: true,
    externalProcessingApproved: true,
    expectedSourceHash: prep.requestHash,
    async resolveScope(r, a) {
      assert.deepEqual(r, request);
      assert.deepEqual(a, auth);
      if (rows.length) events.push('reauthorize');
      await host.authorize();
      return {
        principal: identity.user,
        workId: 7072,
        revision: prep.requestHash
      };
    },
    budget,
    audit: {
      record(e) {
        audit.push(e.outcome);
        if (e.outcome === 'success') {
          if (fault === 'revoke') revoked = true;
          if (fault === 'stop') access.halt();
          if (fault === 'disconnect') controller.abort();
        }
      }
    },
    providers: {
      openai: {
        async generate(args) {
          assert.equal(args.requestId, grant.request_hash);
          assert.equal(args.user, prep.prompt.user);
          events.push('generate');
          await recorder.record({
            outcome: 'terminal_receipt',
            status: 'completed',
            model: grant.model,
            responseId: 'resp_fixture_new',
            serviceTier: 'default',
            usage: { input_tokens: 100, output_tokens: 100 }
          });
          const response =
            fault === 'duplicate'
              ? items(fact, fact)
              : fault === 'quote'
                ? items({ ...fact, evidence: '存在しない引用' })
                : answers[key];
          return {
            text: fault === 'json' ? 'invalid' : JSON.stringify(response),
            terminal: true,
            usage: { inputTokens: 100, outputTokens: 100 }
          };
        }
      }
    },
    routes: {
      [key]: [
        {
          ...pricing,
          model: grant.model,
          provider: 'openai',
          timeoutMs: 20000,
          priceValidUntil: grant.expires_at
        }
      ]
    },
    timing: {
      ...TRIAL_TIMING,
      absoluteDeadlineMs: Date.now() + TRIAL_TIMING.totalMs
    }
  });
  let result, error;
  try {
    const rendered = await localTextResult(key, () =>
      flow.execute(request, auth, {
        operationId: grant.operation_id,
        signal: controller.signal,
        isCurrent: host.active
      })
    );
    result = await reconcileLocalResult({
      result: rendered,
      grant,
      state,
      ledger,
      check: async () => {
        access.verify(await host.authorize(), state);
        assert.ok(host.active());
      }
    });
    run.settled(result);
    result.attempts = run.attempts;
    checkLocalDelivery(result, access, host.active, false);
  } catch (e) {
    access.halt();
    error = e;
  }
  return { result, error, events, audit, rows, run, access, digest };
}
const script = readFileSync(
  new globalThis.URL('../scripts/owner-local-browser.js', import.meta.url),
  'utf8'
);
async function display(key, t) {
  const page = pages.find(
    (p) => p.screen === catalog().find((r) => r.key === key).screen
  );
  const notes = page.screen === 'story-notes.html';
  const value = {
    featureKey: key,
    sourceHash: t.digest,
    mayRequest: true,
    aiEnabled: false
  };
  const heading = { textContent: 'initial' };
  let calls = 0;
  const nodes = [];
  const element = () => ({
    textContent: '',
    style: {},
    appendChild: (n) => nodes.push(n),
    prepend() {},
    replaceChildren() {},
    contains() {
      return false;
    },
    setAttribute() {}
  });
  const context = {
    location: new globalThis.URL('http://127.0.0.1' + page.href),
    document: {
      body: element(),
      createElement: element,
      querySelectorAll: () => [],
      querySelector: (s) =>
        s === '[data-novelight-ai-review-host] > h2' ? heading : element(),
      addEventListener: (_, mount) => mount()
    },
    addEventListener() {},
    setTimeout() {},
    confirm: () => true,
    AbortSignal: globalThis.AbortSignal,
    supabase: {
      createClient: () => ({
        auth: {
          signInWithPassword() {},
          onAuthStateChange() {},
          getSession: async () => ({
            data: { session: { access_token: 'stub' } }
          })
        }
      })
    },
    XMLHttpRequest: class {
      open() {}
      send() {
        this.status = 200;
        this.responseText = JSON.stringify({
          supabaseUrl: STAGING,
          supabasePublishableKey: 'sb_publishable_' + 'a'.repeat(24),
          expiresAt: Math.floor(Date.now() / 1000) + 600,
          pages: [page],
          textWindow: true,
          continuation: true,
          started: true,
          limit: 2,
          remaining: base.remaining,
          floor: 0,
          attempts: 0
        });
      }
    },
    fetch: async (url, opts) => {
      assert.equal(url, '/api/ai-input-preview');

      const b = JSON.parse(opts.body);
      if (b.action === 'page-inputs')
        return {
          ok: true,
          json: async () => ({
            screen: page.screen,
            aiEnabled: false,
            inputs: pageInputs(page.screen).filter((r) => r.key === key),
            remainingNanoUsd: base.remaining
          })
        };
      if (b.action === 'prepare-input')
        return { ok: true, json: async () => value };
      assert.equal(b.action, 'confirm-paid');
      assert.equal(b.sourceHash, t.digest);
      assert.equal(b.featureKey, key);
      calls++;
      return { ok: !t.error, json: async () => t.result };
    }
  };
  runInNewContext(script, context);
  const click = async (name) => {
    const button = nodes.find((n) => n.textContent.includes(name));
    assert.ok(button, name);
    await button.onclick({ isTrusted: true });
    return button;
  };
  if (notes) context.NovelightOwnerContinuation(value, key);
  else {
    await new Promise((resolve) => globalThis.setImmediate(resolve));
    await click('入力内容を確認');
  }
  const button = await click('有料実行を1回確認');
  await button.onclick({ isTrusted: true });
  assert.equal(calls, 1);
  assert.equal(button.disabled, true);
  return nodes.map((n) => n.textContent).join('\n');
}
const fixtureChecks = {
  'report-triage': /迷惑行為/,
  'abuse-analysis': /閲覧集中/,
  'error-log-summary': /件数/,
  'kpi-anomaly': /差/
};
assert.equal(keys.length, 32);
assert.deepEqual(Object.keys(answers).sort(), [...keys].sort());
for (const key of keys)
  if (
    [
      'target-reader-analysis',
      'author-growth-report',
      'spoiler-comment-detection',
      'report-triage',
      'abuse-analysis',
      'error-log-summary',
      'kpi-anomaly'
    ].includes(key)
  ) {
    test('scoped aggregate without a paid ticket: ' + key, async () => {
      assert.equal(isLocalAggregate(key), true);
      const access = ownerWindow(actor, identity.exp);
      const state = continueBalance(base, actor, previous, []);
      const { request, readers, auth } = await source(key, {
        active: () => access.active()
      });
      const flow = createOfflineConnectedReview(readers).openSession(
        request,
        auth,
        () => access.active()
      );
      let aggregateDisplay;
      const digest = await access.prepare(
        identity,
        state,
        request,
        async () => {
          const prepared = await flow.prepare();
          const { requestHash } = prepared;
          aggregateDisplay = await readLocalAggregate(flow, key, prepared);
          return { requestHash, aggregateDisplay };
        }
      );
      if (key === 'spoiler-comment-detection') {
        assert.match(aggregateDisplay, /注意/);
        assert.doesNotMatch(aggregateDisplay, /黒い王|コメントID|referenceId/);
      } else if (fixtureChecks[key]) {
        assert.match(aggregateDisplay, fixtureChecks[key]);
      } else {
        assert.match(
          aggregateDisplay,
          key === 'author-growth-report' ? /前回/ : /この作品を再訪/
        );
        assert.match(aggregateDisplay, /継続率/);
      }
      assert.throws(() => access.prepared(identity, state, key, digest));
      assert.equal(state.remaining, base.remaining);
    });
  } else
    test('local mock settlement and display: ' + key, async () => {
      const t = await exercise(key);
      assert.ifError(t.error);
      assert.deepEqual(t.events, [
        'reserve',
        'claim',
        'generate',
        'settle',
        'reauthorize'
      ]);
      assert.deepEqual(t.audit, ['success']);
      assert.equal(t.rows.length, 1);
      assert.equal(t.result.remainingNanoUsd, base.remaining - 308000);
      assert.equal(t.result.attempts, 1);
      assert.ok(t.result.display.length > 0);
      const screen = await display(key, t);
      assert.ok(screen.includes(t.result.display));
      assert.doesNotMatch(
        screen,
        /素材ID：|話ID：|コメントID：|引用位置：|種別：\w+_/u
      );
      if (key === 'writing-assistant')
        assert.match(
          screen,
          /修正前：[\s\S]+修正案：[\s\S]+変更範囲：.+ → .+/u
        );
      if (key === 'promotion-assistant')
        assert.match(screen, /村と灯台の物語（7文字）/u);
      if (key === 'character-consistency')
        assert.match(screen, /比較箇所：1[\s\S]+比較箇所：2/u);
      assert.match(screen, /精算済み 1\/2/);
      assert.match(screen, /0\.824160322/);
    });
for (const [fault, code] of Object.entries({
  duplicate: 'AI_RESPONSE_DUPLICATE',
  quote: 'AI_RESPONSE_EVIDENCE_NOT_FOUND',
  json: 'AI_RESPONSE_JSON',
  revoke: null,
  stop: null,
  disconnect: null,
  settlement: null
})) {
  test('novel-bible fails closed: ' + fault, async () => {
    const t = await exercise('novel-bible', fault);
    assert.equal(t.access.active(), false);
    assert.equal(t.events.filter((e) => e === 'generate').length, 1);
    assert.equal(t.events.filter((e) => e === 'settle').length, 1);
    const screen = await display('novel-bible', t);
    if (code) {
      assert.deepEqual(t.audit, ['success', 'failed']);
      assert.equal(t.result.reviewCode, code);
      assert.equal(t.result.display, undefined);
      assert.match(screen, /1件精算済み/);
      assert.match(screen, /精算済み 1\/2/);
      assert.match(screen, /0\.824160322/);
    } else {
      assert.ok(t.error);
      assert.match(screen, /要照合/);
      assert.doesNotMatch(screen, /精算済み 1\/2/);
    }
    assert.doesNotMatch(screen, /作品カルテの確認候補|存在しない引用/);
  });
}

test('a rejection cannot publish an unconfirmed debit or cross a stop', async () => {
  const result = { reviewRejected: true, reviewCode: 'AI_RESPONSE_DUPLICATE' };
  const state = continueBalance(base, actor, previous, []);
  await assert.rejects(
    reconcileLocalResult({
      result,
      state,
      grant: { feature_key: 'novel-bible', request_hash: 'missing' },
      ledger: () => state,
      check: async () => {}
    })
  );
  const access = ownerWindow(actor, identity.exp);
  assert.throws(() => checkLocalDelivery(result, access, () => false, false));
  assert.equal(access.active(), false);
});

test('only the authorized active official layers can enter the in-memory preview', async () => {
  const { localCoverPreview } =
    await import('../scripts/owner-local-execute.mjs');
  const selections = [
    'background',
    'base_book',
    'frame',
    'symbol',
    'pattern'
  ].map((layer) => ({ layer, assetId: randomUUID() }));
  const rows = selections.map(({ layer, assetId }) => ({
    layer_type: layer,
    id: assetId,
    storage_path: 'official/' + assetId + '.png',
    label: '公式素材'
  }));
  const client = {
    supabaseUrl: STAGING,
    from(table) {
      assert.ok(
        ['novel_thumbnail_templates', 'novel_thumbnail_assets'].includes(table)
      );
      return {
        select() {
          return this;
        },
        eq(k, v) {
          assert.equal(v, k === 'template_key' ? 'book-v1' : 'active');
          return this;
        },
        in(k, ids) {
          assert.deepEqual(
            ids,
            rows.map((r) => r.id)
          );
          return this;
        },
        abortSignal() {
          return this;
        },
        maybeSingle() {
          return {
            data: {
              template_key: 'book-v1',
              canvas_width: 1086,
              canvas_height: 1448
            }
          };
        },
        data: rows
      };
    }
  };
  const result = {
    kind: 'official_material_candidates',
    templateKey: 'book-v1',
    selections
  };
  let requests = 0;
  const read = () =>
    localCoverPreview(
      client,
      result,
      new globalThis.AbortController().signal,
      async (url, options) => {
        assert.ok(
          url.startsWith(
            STAGING + '/storage/v1/object/public/novel-thumbnails/official/'
          )
        );
        assert.equal(options.redirect, 'error');
        requests++;
        return new globalThis.Response('img', {
          headers: { 'content-type': 'image/png', 'content-length': '3' }
        });
      }
    );
  const preview = await read();
  assert.equal(preview.assets.length, 5);
  assert.equal(preview.assets[0].image_url, 'data:image/png;base64,aW1n');
  assert.equal(JSON.stringify(preview).includes(rows[0].id), false);
  rows[0].storage_path = 'official/../../private.png';
  assert.equal(await read(), null);
  rows.pop();
  assert.equal(await read(), null);
  assert.equal(requests, 5);
});
