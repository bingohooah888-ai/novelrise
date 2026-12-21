import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { createOfflineSecondaryInput } from '../api/_lib/ai/offline-secondary-input.js';

const context = {};
vm.runInNewContext(
  await readFile('novelight-ai-review-result.js', 'utf8'),
  context
);
const ui = context.NovelightAiReviewResult;
const excerpt = {
  reviewedBodyHash: 'a'.repeat(64),
  ranges: [{ offset: 0, length: 1 }],
  privacyReviewed: true
};
const cases = [
  ['natural-search-ai', 'reader', { query: '冒険', genre: '', tagIds: [] }],
  ['discovery-assistant', 'reader', { query: '架空の作品' }],
  ['report-triage', 'report', {}],
  ['abuse-analysis', 'abuse', {}],
  ['classification-anomaly', 'selection', { novelId: '1' }],
  ['official-faq-assistant', 'selection', { query: '投稿' }],
  [
    'comment-moderation',
    'policy',
    { commentId: '11111111-1111-4111-8111-111111111111', ...excerpt }
  ],
  ['policy-risk-review', 'policy', { episodeId: '2', ...excerpt }],
  ['inquiry-assistant', 'selection', { inquiryId: '3', ...excerpt }],
  ['error-log-summary', 'incident', { days: 1 }],
  ['kpi-anomaly', 'kpi', { days: 7 }]
];
const hash = 'b'.repeat(64);
for (const [featureKey, reader, input] of cases) {
  test('offline input routing only: ' + featureKey, async () => {
    const selection = globalThis.structuredClone(
      ui.projectSelection(featureKey, input)
    );
    assert.deepEqual(selection, input);
    assert.equal(
      ui.projectSelection(featureKey, { ...input, token: 'untrusted' }),
      null
    );
    if (input.privacyReviewed)
      assert.equal(
        ui.projectSelection(featureKey, { ...input, privacyReviewed: false }),
        null
      );
    const request = { featureKey, selection };
    const auth =
      reader === 'reader' ? { token: 'synthetic' } : { req: {}, res: {} };
    let calls = 0,
      checks = 0;
    const prepare = createOfflineSecondaryInput({
      readers: {
        [reader]: {
          prepare(...args) {
            calls++;
            const expected =
              reader === 'reader'
                ? [featureKey, selection, auth.token]
                : ['report', 'abuse'].includes(reader)
                  ? [auth.req, auth.res]
                  : ['incident', 'kpi'].includes(reader)
                    ? [selection, auth.req, auth.res]
                    : [featureKey, selection, auth.req, auth.res];
            assert.deepEqual(args, expected);
            return {
              requestHash: hash,
              prompt: { system: 'private', user: 'private' }
            };
          },
          review: assert.fail
        }
      },
      verifyScope(key, role, a) {
        checks++;
        assert.equal(key, featureKey);
        assert.equal(role, reader === 'reader' ? 'reader' : 'admin');
        assert.equal(a, auth);
        return 'synthetic-binding';
      }
    });
    assert.deepEqual(await prepare(request, auth), {
      featureKey,
      sourceHash: hash,
      aiEnabled: false
    });
    assert.equal(checks, 2);
    await assert.rejects(prepare({ ...request, action: 'execute' }, auth));
    await assert.rejects(
      prepare(
        request,
        reader === 'reader' ? { req: {}, res: {} } : { token: 'synthetic' }
      )
    );
    assert.equal(calls, 1);
  });
}
test('deny before reads and suppress output on cancellation, error or scope change', async () => {
  for (const mode of [
    'missing',
    'stopped',
    'revoked',
    'changed',
    'cancel',
    'failure'
  ]) {
    const abort = new globalThis.AbortController();
    let reads = 0;
    const prepare = createOfflineSecondaryInput({
      verifyScope:
        mode === 'missing'
          ? undefined
          : () =>
              mode === 'stopped' || (reads && mode === 'revoked')
                ? null
                : reads && mode === 'changed'
                  ? 'new'
                  : 'initial',
      readers: {
        reader: {
          review: assert.fail,
          prepare() {
            reads++;
            if (mode === 'cancel') abort.abort();
            if (mode === 'failure') throw Error('private');
            return {
              requestHash: hash,
              prompt: { system: 'private', user: 'private' }
            };
          }
        }
      }
    });
    await assert.rejects(
      prepare(
        { featureKey: 'discovery-assistant', selection: { query: '冒険' } },
        { token: 'synthetic' },
        abort.signal
      ),
      { message: 'AI_INPUT_PREVIEW_UNAVAILABLE' }
    );
    assert.equal(reads, ['missing', 'stopped'].includes(mode) ? 0 : 1);
  }
});
