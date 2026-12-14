import assert from 'node:assert/strict';
import test from 'node:test';
import { createOfflineReaderEvidenceReader } from '../api/_lib/ai/offline-reader-evidence.js';
import { createOfflineOwnerEvidenceReader } from '../api/_lib/ai/offline-evidence-review.js';
import { createOfflineConnectedReview } from '../api/_lib/ai/offline-connected-review.js';
import { aiReviewCode } from '../api/_lib/ai/context.js';

const ACTOR = '11111111-1111-4111-8111-111111111111';
const OWNER = '22222222-2222-4222-8222-222222222222';
const TOKEN = 'synthetic-reader-token-not-a-jwt';
const COMMENT = '33333333-3333-4333-8333-333333333333';
const NOW = 1800000000;
const date = new Date((NOW - 100) * 1000).toISOString();
function fixture() {
  const state = {
    active: true,
    binding: 'session-a',
    actor: ACTOR,
    calls: [],
    novel: {
      id: 1,
      user_id: OWNER,
      status: 'published',
      content_rating: 'general',
      first_published_at: null,
      private_note: 'SECRET'
    },
    episodes: [
      {
        id: 11,
        novel_id: 1,
        user_id: OWNER,
        status: 'published',
        episode_number: 1,
        title: '門',
        content: '凛は門に立つ。',
        first_published_at: null,
        scheduled_publish_at: null
      },
      {
        id: 12,
        novel_id: 1,
        user_id: OWNER,
        status: 'published',
        episode_number: 2,
        title: '未来',
        content: '黒い王が現れる。FUTURE_SECRET',
        first_published_at: null,
        scheduled_publish_at: null
      }
    ],
    history: [
      {
        novel_id: '1',
        episode_id: '11',
        episode_number: 1,
        first_valid_read_at: date
      }
    ],
    count: 1,
    plan: 'standard',
    bypass: false,
    mutateAfterHistory: null,
    historyCalls: 0
  };
  const client = {
    auth: {
      async getUser(token) {
        assert.equal(token, TOKEN);
        return { data: { user: { id: state.actor } }, error: null };
      }
    },
    async rpc(name) {
      state.calls.push(name);
      if (name === 'novelight_author_reader_cohorts')
        return {
          data: [
            {
              novel_id: '1',
              days: 30,
              cohort_group: 'new_to_work',
              started: 100,
              continued: 60
            },
            {
              novel_id: '1',
              days: 30,
              cohort_group: 'returning_to_work',
              started: 100,
              continued: 40
            }
          ],
          error: null
        };
      if (name === 'novelight_reader_history_stats') {
        state.historyCalls++;
        const result = {
          data: {
            summary: { valid_read_episode_count: state.count },
            semantics: { history_kind: 'first_valid_read_per_episode' },
            history: globalThis.structuredClone(state.history)
          },
          error: null
        };
        if (state.historyCalls === 1) state.mutateAfterHistory?.();
        return result;
      }
      if (name === 'novelight_comment_feed')
        return {
          data: [
            {
              id: COMMENT,
              body: '黒い王を見た。',
              is_hidden: false,
              is_spoiler: false
            }
          ],
          error: null
        };
      if (name === 'novelight_character_feed')
        return {
          data: [
            {
              id: 5,
              name: '黒い王',
              latest_episode_id: '12',
              appears_current_episode: true
            }
          ],
          error: null
        };
      assert.fail('unexpected RPC');
    },
    from(table) {
      const filters = [];
      let selected;
      const query = {
        select() {
          return query;
        },
        eq(key, value) {
          filters.push([key, String(value)]);
          return query;
        },
        in(key, value) {
          assert.equal(key, 'id');
          selected = value;
          return query;
        },
        async maybeSingle() {
          if (table === 'profiles')
            return { data: { id: state.actor, plan: state.plan }, error: null };
          assert.equal(table, 'novels');
          return { data: globalThis.structuredClone(state.novel), error: null };
        },
        async limit() {
          assert.equal(table, 'episodes');
          const rows = state.bypass
            ? state.episodes
            : state.episodes.filter(
                (row) =>
                  (!selected || selected.includes(String(row.id))) &&
                  filters.every(([key, value]) => String(row[key]) === value)
              );
          const result = {
            data: globalThis.structuredClone(rows),
            error: null
          };
          state.mutateAfterEpisodes?.();
          return result;
        }
      };
      return query;
    }
  };
  const dependencies = {
    createReaderClient: async () => client,
    verifyUser: (token) => client.auth.getUser(token),
    createAuthorClient: async () => client,
    checkSession: async () => ({
      active: state.active,
      binding: state.binding
    }),
    nowEpochSeconds: () => NOW
  };
  return {
    state,
    reader: createOfflineReaderEvidenceReader(dependencies),
    owner: createOfflineOwnerEvidenceReader(dependencies)
  };
}
const selection = { novelId: 1, episodeIds: [11] };
const quote = { episodeId: '11', offset: 0, quote: '凛は門' };

for (const [feature, kind, item] of [
  ['who-is-this-character', 'character_source_excerpts', quote],
  ['spoiler-safe-recap', 'source_excerpts_only', quote],
  ['spoiler-safe-glossary', 'source_terms_only', { ...quote, term: '門' }]
]) {
  test(
    feature + ' uses verified read membership and exact source evidence',
    async () => {
      const { reader } = fixture();
      const chosen =
        feature === 'who-is-this-character'
          ? { ...selection, characterName: '凛' }
          : selection;
      const api = createOfflineConnectedReview({ readerEvidence: reader });
      const request = { featureKey: feature, selection: chosen };
      const prepared = await api.prepare(request, { token: TOKEN });
      assert.ok(!prepared.prompt.user.includes('SECRET'));
      const result = await api.review(
        request,
        { token: TOKEN },
        {
          requestHash: prepared.requestHash,
          modelText: JSON.stringify({ items: [item] })
        }
      );
      assert.equal(result.result.kind, kind);
      await assert.rejects(
        api.review(
          request,
          { token: TOKEN },
          {
            requestHash: prepared.requestHash,
            modelText: JSON.stringify({ items: [{ ...item, episodeId: '12' }] })
          }
        )
      );
    }
  );
}
test('spoiler warning uses real UUID feed IDs without sending unread terms or bodies', async () => {
  const { reader } = fixture();
  const chosen = {
    ...selection,
    commentIds: [COMMENT],
    referenceEpisodeIds: [12]
  };
  const api = createOfflineConnectedReview({ readerEvidence: reader });
  const request = {
    featureKey: 'spoiler-comment-detection',
    selection: chosen
  };
  const prepared = await api.prepare(request, { token: TOKEN });
  assert.ok(!prepared.prompt.user.includes('黒い王'));
  assert.ok(!prepared.prompt.user.includes('FUTURE_SECRET'));
  const result = await api.review(
    request,
    { token: TOKEN },
    {
      requestHash: prepared.requestHash,
      modelText: JSON.stringify({
        items: [{ commentId: COMMENT, referenceId: '1' }]
      })
    }
  );
  assert.deepEqual(result.result, {
    kind: 'spoiler_warning_candidates',
    items: [{ commentId: COMMENT }]
  });
});
test('novel bible reuses the owner reader and existing inference validator', async () => {
  const { state, owner } = fixture();
  state.novel.user_id = ACTOR;
  state.episodes[0].user_id = ACTOR;
  const api = createOfflineConnectedReview({ owner });
  const request = { featureKey: 'novel-bible', selection };
  const prepared = await api.prepare(request, { token: TOKEN });
  const modelText = JSON.stringify({
    items: [
      { kind: 'character', key: '凛', summary: '門に立つ', evidence: '凛は門' }
    ]
  });
  const result = await api.review(
    request,
    { token: TOKEN },
    { requestHash: prepared.requestHash, modelText }
  );
  assert.equal(result.result.kind, 'novel_bible_candidates');
  assert.equal(result.result.items[0].requiresAuthorReview, true);
  state.novel.user_id = OWNER;
  await assert.rejects(api.prepare(request, { token: TOKEN }));
});
test('unknown progress, forged selection and other-work rows fail closed', async () => {
  for (const [index, change] of [
    (s) => {
      s.history = [];
    },
    (s) => {
      s.episodes[0].novel_id = 2;
      s.bypass = true;
    },
    (s) => {
      s.episodes[0].scheduled_publish_at = new Date(
        (NOW + 10) * 1000
      ).toISOString();
    },
    (s) => {
      s.novel.content_rating = 'adult';
    },
    (s) => {
      s.active = false;
    }
  ].entries()) {
    const { state, reader } = fixture();
    change(state);
    await assert.rejects(
      reader.prepare('spoiler-safe-recap', selection, TOKEN),
      (error) =>
        aiReviewCode(error) ===
        (index === 4 ? 'AI_REVIEW_AUTHORIZATION' : 'AI_REVIEW_SOURCE')
    );
  }
  const { reader } = fixture();
  await assert.rejects(
    reader.prepare(
      'spoiler-safe-recap',
      { ...selection, completedEpisodeIds: [12] },
      TOKEN
    )
  );
});
test('revoked progress or session during/after prepare cannot restore stale output', async () => {
  const first = fixture();
  first.state.mutateAfterHistory = () => {
    first.state.history = [];
  };
  await assert.rejects(
    first.reader.prepare('spoiler-safe-recap', selection, TOKEN)
  );
  for (const change of [
    (s) => {
      s.binding = 'different-session';
    },
    (s) => {
      s.episodes[0].content += '改稿';
    },
    (s) => {
      s.actor = OWNER;
    }
  ]) {
    const { state, reader } = fixture();
    const prepared = await reader.prepare(
      'spoiler-safe-recap',
      selection,
      TOKEN
    );
    change(state);
    await assert.rejects(
      reader.review('spoiler-safe-recap', selection, TOKEN, {
        requestHash: prepared.requestHash,
        modelText: JSON.stringify({ items: [quote] })
      })
    );
  }
});
test('truncated history is not treated as a complete spoiler boundary', async () => {
  const { state, reader } = fixture();
  state.count = 101;
  await assert.rejects(
    reader.prepare(
      'spoiler-comment-detection',
      { ...selection, commentIds: [COMMENT], referenceEpisodeIds: [12] },
      TOKEN
    )
  );
});

test('a source unpublished or edited during loading is rejected before prompt delivery', async () => {
  for (const change of [
    (state) => {
      state.episodes[0].status = 'draft';
    },
    (state) => {
      state.episodes[0].content += '改稿';
    }
  ]) {
    const { state, reader } = fixture();
    state.mutateAfterEpisodes = () => change(state);
    await assert.rejects(
      reader.prepare('spoiler-safe-recap', selection, TOKEN),
      (error) => aiReviewCode(error) === 'AI_REVIEW_SOURCE'
    );
  }
});
test('target reader comparison uses an owned Standard cohort RPC and rejects Free', async () => {
  const { state, owner } = fixture();
  state.novel.user_id = ACTOR;
  const api = createOfflineConnectedReview({ owner });
  const request = {
    featureKey: 'target-reader-analysis',
    selection: { novelId: 1, days: 30 }
  };
  const prepared = await api.prepare(request, { token: TOKEN });
  const result = await api.review(
    request,
    { token: TOKEN },
    {
      requestHash: prepared.requestHash,
      modelText: JSON.stringify({
        groups: ['new_to_work', 'returning_to_work']
      })
    }
  );
  assert.equal(result.result.interpretation, 'observed_difference_not_causal');
  assert.ok(!prepared.prompt.user.includes('viewer'));
  state.plan = 'free';
  await assert.rejects(api.prepare(request, { token: TOKEN }));
});

test('formal execution host reuses the source Reader, minimum Router and validated result handoff', async () => {
  const f = fixture();
  const now = Date.parse('2026-11-30T00:00:00Z');
  let posts = 0;
  let current = true;
  const execution = {
    enabled: true,
    externalProcessingApproved: true,
    now: () => now,
    resolveScope: async () => ({
      principal: { id: f.state.actor },
      workId: 1,
      revision: 'source',
      readerScope: null
    }),
    budget: {
      async reserve() {
        return { id: 'fixture' };
      },
      async claim() {
        return true;
      },
      async settle() {}
    },
    audit: { async record() {} },
    routes: {
      'spoiler-safe-recap': [
        {
          provider: 'openai',
          model: 'fixture-model',
          inputMicrosPerMillion: 1000000,
          outputMicrosPerMillion: 2000000,
          maxOutputTokens: 100,
          timeoutMs: 1000,
          priceValidUntil: new Date(now + 60000).toISOString()
        }
      ]
    },
    providers: {
      openai: {
        async generate() {
          posts++;
          return {
            terminal: true,
            text: JSON.stringify({ items: [quote] }),
            usage: { inputTokens: 20, outputTokens: 10 }
          };
        }
      }
    }
  };
  const request = { featureKey: 'spoiler-safe-recap', selection };
  const options = {
    operationId: 'abcdefab-1234-4567-89ab-abcdefabcdef',
    isCurrent: () => current
  };
  const host = createOfflineConnectedReview(
    { readerEvidence: f.reader },
    execution
  );
  const result = await host.execute(request, { token: TOKEN }, options);
  assert.equal(result.result.kind, 'source_excerpts_only');
  assert.equal(posts, 1);
  execution.providers.openai.generate = async () => {
    posts++;
    current = false;
    return {
      terminal: true,
      text: 'PRIVATE',
      usage: { inputTokens: 20, outputTokens: 10 }
    };
  };
  await assert.rejects(
    host.execute(request, { token: TOKEN }, options),
    /^Error: AI_OFFLINE_HANDOFF_UNAVAILABLE$/
  );
  assert.equal(posts, 2);
  const disabled = createOfflineConnectedReview({ readerEvidence: f.reader });
  await assert.rejects(
    disabled.execute(request, { token: TOKEN }, options),
    /AI_DISABLED/
  );
});
