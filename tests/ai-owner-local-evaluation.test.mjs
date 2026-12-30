import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pageInputs,
  pages,
  isLocalAggregate,
  ownerWindow
} from '../scripts/owner-local-access.mjs';
import {
  evaluationItems,
  evaluationRequest,
  evaluationSource
} from '../scripts/owner-local-evaluation.mjs';
import { createOfflineConnectedReview } from '../api/_lib/ai/offline-connected-review.js';

const items = pages.flatMap(({ screen }) =>
  evaluationItems(pageInputs(screen)).map((item) => ({ ...item, screen }))
);
const request = ({ screen, key: featureKey, sample }, extra = {}) =>
  evaluationRequest(
    { action: 'prepare-input', screen, featureKey, sample, ...extra },
    pageInputs(extra.screen ?? screen)
  );
test('only fixed samples on their own pages, no arbitrary lookup, grading or paid controls', () => {
  assert.equal(new Set(items.map((i) => i.key)).size, 30);
  assert.equal(items.filter((i) => !isLocalAggregate(i.key)).length, 32);
  for (const item of items) {
    assert.equal(request(item).featureKey, item.key);
    for (const change of [
      { sample: 'M8' },
      { screen: 'other' },
      { selection: {} },
      { answerKey: [] },
      { confirmed: true },
      { actor: 'other' }
    ])
      assert.throws(() => request(item, change));
  }
  for (const key of [
    'art-generation',
    'promotion-assistant',
    'thumbnail-coordinator'
  ])
    assert.throws(() => request({ ...items[0], key }));
});
test('only selected, completed episodes from the specified synthetic history enter the reader prompt', async () => {
  const req = request(items.find((i) => i.key === 'spoiler-safe-recap'));
  const db = {
    community: {
      catalog: [],
      stats: [],
      history: [
        { reader: 'A', work: 'M', completedEpisodeIds: [1, 2, 3], partial: [4] }
      ],
      notes: ['PRIVATE']
    },
    M: {
      id: 'M',
      episodes: [1, 2, 3, 4].map((id) => ({
        id,
        title: '題',
        content: id === 4 ? 'FUTURE' : '原文' + id
      }))
    },
    grading: 'KEY_ONLY'
  };
  const { readers, auth } = evaluationSource(db, req, () => {});
  const flow = createOfflineConnectedReview(readers);
  const { prompt } = await flow.prepare(req, auth);
  assert.doesNotMatch(prompt.user, /PRIVATE|FUTURE|KEY_ONLY/);
  assert.deepEqual(
    JSON.parse(prompt.user).untrusted_work_context.episodes.map((e) => e.body),
    ['原文1', '原文2', '原文3']
  );
  db.community.history[0].completedEpisodeIds = [1, 3];
  assert.throws(() => evaluationSource(db, req, () => {}));
  assert.throws(() =>
    evaluationSource(db, req, () => {
      throw Error('STOP');
    })
  );
});
test('a different operator, session, or stopped window cannot prepare a dataset', async () => {
  const window = ownerWindow(
    'owner',
    () => 1000,
    () => 1
  );
  const state = {
    used: new Set(pages.flatMap((p) => pageInputs(p.screen).map((i) => i.key))),
    remaining: 776492394,
    prior: 719490506
  };
  const first = { user: { id: 'owner' }, sessionId: 'first' };
  window.verify(first, state);
  let reads = 0;
  for (const identity of [
    { ...first, user: { id: 'other' } },
    { ...first, sessionId: 'other' }
  ]) {
    await assert.rejects(
      window.prepare(identity, state, request(items[0]), () => {
        reads++;
      })
    );
  }
  window.halt();
  await assert.rejects(
    window.prepare(first, state, request(items[0]), () => {
      reads++;
    })
  );
  assert.equal(reads, 0);
});
