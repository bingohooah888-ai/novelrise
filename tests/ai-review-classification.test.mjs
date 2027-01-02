import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import {
  AiReviewError,
  AI_REVIEW_CODES,
  aiReviewCode,
  rethrowAiReview
} from '../api/_lib/ai/context.js';
import {
  AI_TEXT_CONTRACTS,
  createOfflineConnectedReview
} from '../api/_lib/ai/offline-connected-review.js';
import {
  prepareOfflineEvidencePrompt,
  reviewOfflineEvidenceResponse
} from '../api/_lib/ai/offline-evidence-review.js';
import { storyInput } from './fixtures/ai-quality-cases.mjs';
import {
  textFormalHostFixture,
  selections
} from './helpers/text-formal-host.mjs';
import { mayContinueAfterAnswerRejection } from './helpers/ai-quality-review.mjs';

const writing = { novelId: '7', episodeIds: ['71'] };
async function execute(
  f,
  featureKey = 'title-synopsis-ab',
  selection = selections[featureKey]
) {
  const request = { featureKey, selection, consent: true };
  const p = await f.handle({ action: 'prepare', ...request });
  assert.equal(p.status, 200);
  const response = await f.handle({
    action: 'execute',
    ...request,
    operationId: p.body.operationId,
    sourceHash: p.body.sourceHash
  });
  return { ...response, prepared: p.body };
}
function continuation(f, response, extra = {}) {
  return mayContinueAfterAnswerRejection({
    status: response.status,
    body: response.body,
    featureKey: response.body.featureKey,
    operationId: response.prepared.operationId,
    sourceHash: response.prepared.sourceHash,
    requestHash: f.state.ledger.request_hash,
    ledger: f.state.ledger,
    recorded: true,
    erased: true,
    ...extra
  });
}

test('32 contracts preserve only trusted closed review codes across connected catches', async () => {
  assert.equal(Object.keys(AI_TEXT_CONTRACTS).length, 32);
  for (const [featureKey, contract] of Object.entries(AI_TEXT_CONTRACTS)) {
    let code;
    const api = createOfflineConnectedReview({
      [contract.reader]: {
        prepare() {},
        review() {
          if (!code) throw new TypeError('PRIVATE_SYNTHETIC_SENTINEL');
          throw new AiReviewError(code);
        }
      }
    });
    const auth = ['owner', 'reader', 'readerEvidence'].includes(contract.reader)
      ? { token: 'synthetic' }
      : { req: {}, res: {} };
    for (code of [...AI_REVIEW_CODES, null])
      await assert.rejects(
        api.review({ featureKey, selection: {} }, auth, {
          requestHash: 'a'.repeat(64),
          modelText: '{'
        }),
        (e) =>
          aiReviewCode(e) === (code || 'AI_REVIEW_BOUNDARY') &&
          !e.message.includes('PRIVATE_SYNTHETIC_SENTINEL')
      );
  }
  assert.equal(
    aiReviewCode(Object.assign(Error('PRIVATE'), { code: 'AI_RESPONSE_JSON' })),
    null
  );
  assert.throws(
    () => rethrowAiReview(Error('PRIVATE')),
    (e) =>
      aiReviewCode(e) === 'AI_REVIEW_BOUNDARY' && !e.message.includes('PRIVATE')
  );
  assert.throws(
    () =>
      rethrowAiReview(
        new AiReviewError('AI_RESPONSE_JSON'),
        'AI_REVIEW_SOURCE'
      ),
    (e) => aiReviewCode(e) === 'AI_REVIEW_SOURCE'
  );
});

test('actual evidence prompt and validator agree on decoded UTF-16 offsets, Japanese, CRLF and Unicode', () => {
  const input = storyInput();
  const body = '😀冒頭\r\nミナは図書館へへ向かった。\ne\u0301とéは別表記。';
  input.episodes[0].content = body;
  const p = prepareOfflineEvidencePrompt('writing-assistant', input);
  const item = {
    episodeId: String(input.episodes[0].id),
    offset: body.indexOf('へへ'),
    quote: 'へへ',
    replacement: 'へ'
  };
  const review = (modelText) =>
    reviewOfflineEvidenceResponse('writing-assistant', input, {
      requestHash: p.requestHash,
      modelText
    });
  assert.equal(
    review(JSON.stringify({ items: [item] })).items[0].offset,
    body.indexOf('へへ')
  );
  assert.match(p.prompt.user, /decoded body/);
  for (const [modelText, code] of [
    ['', 'AI_RESPONSE_EMPTY'],
    ['  ', 'AI_RESPONSE_EMPTY'],
    ['```json\n{"items":[]}\n```', 'AI_RESPONSE_JSON'],
    ['{"items":[],"extra":true}', 'AI_RESPONSE_SCHEMA'],
    [
      JSON.stringify({ items: [{ ...item, extra: true }] }),
      'AI_RESPONSE_SCHEMA'
    ],
    [
      JSON.stringify({ items: [{ ...item, offset: item.offset - 1 }] }),
      'AI_RESPONSE_EVIDENCE_OFFSET'
    ],
    [
      JSON.stringify({
        items: [{ ...item, offset: body.indexOf('e\u0301'), quote: 'é' }]
      }),
      'AI_RESPONSE_EVIDENCE_OFFSET'
    ],
    [JSON.stringify({ items: [item, item] }), 'AI_RESPONSE_DUPLICATE'],
    [
      JSON.stringify({ items: [{ ...item, replacement: '日'.repeat(601) }] }),
      'AI_RESPONSE_LENGTH'
    ],
    [
      JSON.stringify({ items: [item], padding: '日'.repeat(5000) }),
      'AI_RESPONSE_LENGTH'
    ]
  ])
    assert.throws(
      () => review(modelText),
      (e) => aiReviewCode(e) === code,
      code
    );
  assert.throws(
    () =>
      reviewOfflineEvidenceResponse('writing-assistant', input, {
        requestHash: 'b'.repeat(64),
        modelText: '{'
      }),
    (e) => aiReviewCode(e) === 'AI_REVIEW_REQUEST_HASH'
  );
});

for (const [text, code] of [
  ['{', 'AI_RESPONSE_JSON'],
  ['{}', 'AI_RESPONSE_SCHEMA'],
  ['', 'AI_RESPONSE_EMPTY']
])
  test(
    'formal host settles and revalidates before isolated ' +
      code +
      '; next different feature can run',
    async () => {
      const f = textFormalHostFixture({
        modelText: ({ posts }) =>
          posts === 1
            ? text
            : JSON.stringify({
                items: [{ novelId: '7', field: 'description', quote: '冒険' }]
              })
      });
      const r = await execute(f);
      assert.equal(r.status, 422);
      assert.equal(r.body.rejection.code, code);
      assert.equal(f.state.settlements, 1);
      assert.equal(f.state.ledger.status, 'settled');
      assert.equal(Object.hasOwn(r.body, 'result'), false);
      assert.equal(continuation(f, r), true);
      for (const extra of [
        { recorded: false },
        { erased: false },
        { sourceHash: 'b'.repeat(64) },
        { ledger: { ...f.state.ledger, status: 'reserved' } },
        { ledger: { ...f.state.ledger, trial_receipt: null } },
        { body: { ...r.body, result: { unvalidated: true } } },
        {
          body: {
            ...r.body,
            rejection: { ...r.body.rejection, sourceRevalidated: false }
          }
        }
      ])
        assert.equal(continuation(f, r, extra), false);
      const next = await execute(f, 'discovery-assistant');
      assert.equal(next.status, 200);
      assert.equal(f.state.posts, 2);
      assert.equal(f.state.settlements, 2);
      assert.notEqual(
        f.state.ledgers[0].request_hash,
        f.state.ledgers[1].request_hash
      );
    }
  );

for (const [mode, code] of [
  ['source-changed', 'AI_REVIEW_REQUEST_HASH'],
  ['source-read-failed', 'AI_REVIEW_SOURCE'],
  ['revoked-after-provider', 'AI_REVIEW_AUTHORIZATION'],
  ['revoked-after-answer-rejection', 'AI_REVIEW_AUTHORIZATION'],
  ['disconnect-after-answer-rejection', 'AI_REVIEW_BOUNDARY'],
  ['settlement-refused', null]
])
  test('common boundary remains STOP: ' + mode, async () => {
    const f = textFormalHostFixture({ mode });
    const r = await execute(f);
    assert.equal(r.status, 503);
    assert.equal(Object.hasOwn(r.body, 'rejection'), false);
    assert.equal(Object.hasOwn(r.body, 'result'), false);
    assert.equal(f.state.posts, 1);
    if (code) {
      const d = f.state.diagnostics.at(-1);
      assert.equal(d.finalFailureCode || d.failureCode, code);
    }
    assert.equal(continuation(f, r), false);
    assert.doesNotMatch(
      JSON.stringify([r.body, f.state.diagnostics]),
      /PRIVATE_SYNTHETIC_SENTINEL|synthetic-user-token|架空の冒険/
    );
  });

test('writing evidence failure is isolated after source reload; overlapping edits never reach the UI', async () => {
  const body = '😀冒頭\r\nミナは図書館へへ向かった。';
  const item = {
    episodeId: '71',
    offset: body.indexOf('へへ'),
    quote: 'へへ',
    replacement: 'へ'
  };
  for (const [items, code] of [
    [[item, item], 'AI_RESPONSE_DUPLICATE'],
    [[{ ...item, offset: 0 }], 'AI_RESPONSE_EVIDENCE_OFFSET']
  ]) {
    const f = textFormalHostFixture({
      sourceBody: body,
      modelText: JSON.stringify({ items })
    });
    const r = await execute(f, 'writing-assistant', writing);
    assert.equal(r.status, 422);
    assert.equal(r.body.rejection.code, code);
    assert.equal(continuation(f, r), true);
  }
});

test('answer rejection revalidation obeys the existing finite review deadline', async (t) => {
  t.mock.timers.enable({
    apis: ['Date', 'setTimeout'],
    now: new Date('2026-12-03T04:00:00Z')
  });
  const f = textFormalHostFixture({
    mode: 'invalid-output',
    revalidationMs: 16000
  });
  const pending = execute(f);
  for (let n = 0; n < 500; n++) await Promise.resolve();
  t.mock.timers.tick(15001);
  for (let n = 0; n < 500; n++) await Promise.resolve();
  const r = await pending;
  assert.equal(r.status, 503);
  assert.equal(continuation(f, r), false);
  assert.equal(f.state.settlements, 1);
  assert.equal(f.state.ledger.status, 'settled');
  assert.equal(
    f.state.diagnostics.at(-1).finalFailureCode,
    'AI_REVIEW_BOUNDARY'
  );
});

test('measured Auth/DB delays leave margin for rejection revalidation without extending deadlines', async (t) => {
  const f = textFormalHostFixture({
    mode: 'invalid-output',
    authMs: 1400,
    dataMs: 350
  });
  const began = Date.now();
  const r = await execute(f);
  const elapsedMs = Date.now() - began;
  assert.equal(r.status, 422);
  assert.equal(continuation(f, r), true);
  assert.ok(elapsedMs < 120000);
  t.diagnostic(
    JSON.stringify({
      elapsedMs,
      authMs: 1400,
      dataMs: 350,
      executeDiagnostics: f.state.diagnostics.at(-1),
      calls: f.state.calls
    })
  );
});

test('all nine actual Reader bindings have a source/hash gate before allowing typed answer errors', () => {
  for (const file of [
    'offline-evidence-review.js',
    'offline-selection-review.js',
    'offline-reader-evidence.js',
    'offline-policy-review.js',
    'offline-aggregate-review.js'
  ]) {
    const source = readFileSync(
      new URL('../api/_lib/ai/' + file, import.meta.url),
      'utf8'
    );
    const reviews = [
      ...source.matchAll(/async review\([^\n]+\) \{([\s\S]*?)\n    }/g)
    ];
    assert.ok(reviews.length > 0);
    for (const [, body] of reviews) {
      assert.ok(
        body.indexOf("failure = 'AI_REVIEW_SOURCE'") <
          body.indexOf('await load(')
      );
      assert.ok(
        body.indexOf('await load(') <
          body.indexOf("failure = 'AI_REVIEW_BOUNDARY'")
      );
      assert.match(body, /rethrowAiReview\(error, failure\)/);
    }
  }
});
