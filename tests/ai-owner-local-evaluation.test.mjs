import { evaluationDispatch } from '../scripts/owner-trial-text.mjs';
import {
  TRIAL_TIMING,
  TRIAL_MAX_INPUT_TOKENS
} from '../api/_lib/ai/prepublish-trial.js';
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

test('long evaluation: checks consume dispatch time only; timeout keeps claim and forbids repeats', async () => {
  const key = 'character-consistency';
  const req = request(items.find((i) => i.key === key && i.sample === 'F1+7'));
  const quotes = ['ナギの瞳は琥珀色。', 'ナギの瞳は青色。'];
  const db = {
    community: { stats: [], catalog: [] },
    F: {
      episodes: [1, 7].map((id, i) => ({
        id,
        title: '街',
        content: quotes[i].padEnd(i ? 3308 : 3434, '風')
      }))
    }
  };
  const { readers, auth } = evaluationSource(db, req, () => {});
  const prep = await createOfflineConnectedReview(readers).prepare(req, auth);
  assert.ok(Buffer.byteLength(prep.prompt.user) > 20000);
  for (const delay of [19000, 20001, null]) {
    let clock = Date.now(),
      send = 0,
      claim = 0,
      settle = 0,
      attempt;
    const audit = [];
    const mock = evaluationDispatch(
      async () => {
        assert.equal(claim, 1);
        clock += delay === null ? TRIAL_TIMING.dispatchMs + 1 : 2000;
      },
      async (args) => {
        attempt = args;
        send++;
        assert.equal(args.timeoutMs, 20000);
        assert.equal(args.user, prep.prompt.user);
        clock += delay;
        return {
          text: JSON.stringify({
            items: [
              {
                kind: 'name',
                first: { episodeId: '1', quote: quotes[0], offset: 0 },
                second: { episodeId: '7', quote: quotes[1], offset: 0 },
                observation: 'ナギの瞳の色の描写が異なります。'
              }
            ]
          }),
          terminal: true,
          usage: { inputTokens: 6426, outputTokens: 800 }
        };
      }
    );
    const flow = createOfflineConnectedReview(readers, {
      enabled: true,
      externalProcessingApproved: true,
      expectedSourceHash: prep.requestHash,
      resolveScope: async () => ({
        principal: { id: '11111111-1111-4111-8111-111111111111' },
        workId: 7072,
        revision: prep.requestHash
      }),
      now: () => clock,
      timing: {
        ...TRIAL_TIMING,
        absoluteDeadlineMs: clock + TRIAL_TIMING.totalMs
      },
      budget: {
        reserve: () => ({ id: 'mock' }),
        claim: () => ++claim === 1,
        settle: () => {
          settle++;
        }
      },
      audit: { record: (e) => audit.push(e.outcome) },
      providers: { openai: mock },
      routes: {
        [key]: [
          {
            provider: 'openai',
            model: 'gpt-5.6-luna',
            timeoutMs: TRIAL_TIMING.providerMs,
            maxInputTokens: TRIAL_MAX_INPUT_TOKENS,
            maxOutputTokens: 4096,
            inputMicrosPerMillion: 254100000,
            outputMicrosPerMillion: 457380000,
            priceValidUntil: new Date(clock + 600000).toISOString()
          }
        ]
      }
    });
    const result = flow.execute(req, auth, {
      operationId: '22222222-2222-4222-8222-222222222222',
      isCurrent: () => true
    });
    if (delay === 19000) assert.ok(await result);
    else await assert.rejects(result);
    assert.equal(claim, 1);
    assert.equal(settle, delay === 19000 ? 1 : 0);
    assert.deepEqual(audit, [delay === 19000 ? 'success' : 'failed']);
    await assert.rejects(mock.prepareDispatch(attempt), /OWNER_TEXT_STOP/);
    if (attempt) assert.throws(() => mock.generate(attempt), /OWNER_TEXT_STOP/);
    assert.equal(send, delay === null ? 0 : 1);
  }
});

test('a failed check or changed text cannot reuse an evaluation dispatch', async () => {
  const args = {
    requestId: 'fixed',
    dispatchDeadlineMs: Date.now() + 15000,
    user: '承認した入力'
  };
  let sent = 0;
  for (const denied of [true, false]) {
    const mock = evaluationDispatch(
      async () => {
        if (denied) throw Error('STOP');
      },
      () => sent++
    );
    assert.throws(() => mock.generate(args), /OWNER_TEXT_STOP/);
    if (denied) await assert.rejects(mock.prepareDispatch(args), /STOP/);
    else await mock.prepareDispatch(args);
    assert.throws(
      () => mock.generate({ ...args, user: '変更' }),
      /OWNER_TEXT_STOP/
    );
    assert.throws(() => mock.generate(args), /OWNER_TEXT_STOP/);
    await assert.rejects(mock.prepareDispatch(args), /OWNER_TEXT_STOP/);
  }
  assert.equal(sent, 0);
});
