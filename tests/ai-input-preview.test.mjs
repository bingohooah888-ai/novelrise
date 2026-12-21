import assert from 'node:assert/strict';
import test from 'node:test';
import { createAiInputPreviewHandler } from '../api/ai-input-preview.js';

const ACTOR = '11111111-1111-4111-8111-111111111111';
const COMMENT = '33333333-3333-4333-8333-333333333333';
const TOKEN = 'synthetic-input-token-not-a-jwt';
const STAGING = 'https://wmlzjgvxgoyrovdhbqbg.supabase.co';
const selections = {
  'work-analysis': { novelId: '1', episodeIds: ['11'] },
  'novel-bible': { novelId: '1', episodeIds: ['11'] },
  'target-reader-analysis': { novelId: '1', days: 30 },
  'who-is-this-character': {
    novelId: '1',
    episodeIds: ['11'],
    characterName: '凛'
  },
  'spoiler-safe-recap': { novelId: '1', episodeIds: ['11'] },
  'spoiler-safe-glossary': { novelId: '1', episodeIds: ['11'] },
  'spoiler-comment-detection': {
    novelId: '1',
    episodeIds: ['11'],
    commentIds: [COMMENT],
    referenceEpisodeIds: ['12']
  },
  'art-generation': {
    novelId: '1',
    purpose: 'cover',
    brief: '架空の門',
    rightsConfirmed: true
  }
};
function fixture() {
  const env = {
    VERCEL_ENV: 'preview',
    VERCEL_GIT_COMMIT_REF: 'codex/ai-minimum-20261130',
    VERCEL_URL: 'novelrise-candidate.vercel.app',
    VERCEL_GIT_COMMIT_SHA: 'a'.repeat(40),
    NOVELIGHT_AI_INPUT_SHA: 'a'.repeat(40),
    NOVELIGHT_AI_INPUT_OPERATOR_UID: ACTOR,
    NOVELIGHT_AI_INPUT_EXPIRES_AT: '1800000300',
    NOVELIGHT_AI_TEXT_EXECUTION_ENABLED: 'false',
    SUPABASE_URL: STAGING,
    NOVELIGHT_STAGING_SUPABASE_URL: STAGING,
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
    NOVELIGHT_STAGING_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
    NOVELIGHT_AI_INPUT_PREVIEW_ENABLED: 'true',
    NOVELIGHT_AI_ENABLED: 'false',
    NOVELIGHT_AI_REVIEW_ENABLED: 'false',
    NOVELIGHT_AI_ADMIN_PREVIEW_ENABLED: 'false',
    NOVELIGHT_AI_020705_ONE_SHOT_ENABLED: 'false'
  };
  const state = {
    actor: ACTOR,
    owner: ACTOR,
    active: true,
    plan: 'standard',
    history: true,
    constructed: 0,
    fail: false
  };
  const now = 1800000000;
  const episodes = [11, 12].map((id, index) => ({
    id,
    novel_id: 1,
    user_id: ACTOR,
    status: 'published',
    title: '公開話',
    content: index ? '黒い王。' : '凛は門に立つ。PRIVATE_SOURCE',
    episode_number: index + 1,
    first_published_at: null,
    scheduled_publish_at: null
  }));
  const client = {
    auth: {
      async getUser(token) {
        assert.equal(token, TOKEN);
        return { data: { user: { id: state.actor } } };
      }
    },
    from(table) {
      const where = [];
      let selected;
      const query = {
        select() {
          return query;
        },
        eq(key, value) {
          where.push([key, String(value)]);
          return query;
        },
        in(_key, value) {
          selected = value;
          return query;
        },
        async maybeSingle() {
          if (state.fail)
            return { error: { message: 'PRIVATE_DATABASE_DIAGNOSTIC' } };
          if (table === 'profiles')
            return { data: { id: state.actor, plan: state.plan } };
          assert.equal(table, 'novels');
          return {
            data: {
              id: 1,
              user_id: state.owner,
              title: '架空作品',
              description: '架空のあらすじ',
              status: 'published',
              content_rating: 'general',
              first_published_at: null
            }
          };
        },
        async limit() {
          assert.equal(table, 'episodes');
          return {
            data: episodes.filter(
              (row) =>
                (!selected || selected.includes(String(row.id))) &&
                where.every(([key, value]) => String(row[key]) === value)
            )
          };
        }
      };
      return query;
    },
    async rpc(name) {
      if (name === 'novelight_reader_history_stats')
        return {
          data: {
            semantics: { history_kind: 'first_valid_read_per_episode' },
            summary: { valid_read_episode_count: 1 },
            history: state.history
              ? [
                  {
                    novel_id: '1',
                    episode_id: '11',
                    episode_number: 1,
                    first_valid_read_at: new Date(
                      (now - 10) * 1000
                    ).toISOString()
                  }
                ]
              : []
          }
        };
      if (name === 'novelight_comment_feed')
        return {
          data: [
            {
              id: COMMENT,
              body: '黒い王。',
              is_hidden: false,
              is_spoiler: false
            }
          ]
        };
      if (name === 'novelight_character_feed')
        return {
          data: [
            {
              id: 1,
              name: '黒い王',
              latest_episode_id: '12',
              appears_current_episode: true
            }
          ]
        };
      assert.equal(name, 'novelight_author_reader_cohorts');
      return {
        data: ['new_to_work', 'returning_to_work'].map((cohort_group) => ({
          novel_id: '1',
          days: 30,
          cohort_group,
          started: 100,
          continued: 50
        }))
      };
    }
  };
  const dependencies = {
    env,
    nowEpochSeconds: () => now,
    checkSession: async () => ({
      active: state.active,
      binding: 'fixture-session'
    }),
    createClientImpl(url, key, options) {
      state.constructed++;
      assert.equal(url, STAGING);
      assert.equal(key, env.SUPABASE_PUBLISHABLE_KEY);
      assert.equal(options.auth.persistSession, false);
      return client;
    }
  };
  const request = (feature) => ({
    method: 'POST',
    headers: {
      origin: 'https://novelrise-candidate.vercel.app',
      host: 'novelrise-candidate.vercel.app',
      'content-type': 'application/json',
      'x-novelight-input-preview': '1',
      authorization: 'Bearer ' + TOKEN
    },
    body: { featureKey: feature, selection: selections[feature] }
  });
  async function run(feature, alter, deps = dependencies) {
    const req = request(feature);
    alter?.(req);
    const res = {
      statusCode: 0,
      headers: {},
      setHeader(key, value) {
        this.headers[key] = value;
      },
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(value) {
        this.body = value;
        return this;
      }
    };
    await createAiInputPreviewHandler(deps)(req, res);
    return res;
  }
  return { state, env, dependencies, run };
}

test('input-only host is OFF by default and requires an independently supplied live session observer', async () => {
  const f = fixture();
  delete f.env.NOVELIGHT_AI_INPUT_PREVIEW_ENABLED;
  assert.equal((await f.run('novel-bible')).statusCode, 404);
  assert.equal(f.state.constructed, 0);
  f.env.NOVELIGHT_AI_INPUT_PREVIEW_ENABLED = 'true';
  assert.equal(
    (
      await f.run('novel-bible', null, {
        ...f.dependencies,
        checkSession: undefined
      })
    ).statusCode,
    503
  );
  assert.equal(f.state.constructed, 0);
});

for (const feature of Object.keys(selections))
  test(
    'formal input-only host connects ' +
      feature +
      ' without exposing source or prompts',
    async () => {
      const f = fixture();
      const res = await f.run(feature);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.aiEnabled, false);
      assert.match(res.body.sourceHash, /^[a-f0-9]{64}$/);
      assert.deepEqual(res.body.selection, selections[feature]);
      assert.deepEqual(
        Object.keys(res.body).sort(),
        ['featureKey', 'selection', 'sourceHash', 'aiEnabled'].sort()
      );
      assert.doesNotMatch(
        JSON.stringify(res.body),
        /PRIVATE_SOURCE|instructions|prompt|fixture-session|synthetic-input-token/
      );
      assert.equal(res.headers['Cache-Control'], 'no-store');
    }
  );

test('input-only host rejects ownership, plan, progress, logout and backend errors independently', async () => {
  for (const [feature, change] of [
    [
      'novel-bible',
      (s) => {
        s.owner = 'other';
      }
    ],
    [
      'target-reader-analysis',
      (s) => {
        s.plan = 'free';
      }
    ],
    [
      'spoiler-safe-recap',
      (s) => {
        s.history = false;
      }
    ],
    [
      'spoiler-safe-glossary',
      (s) => {
        s.active = false;
      }
    ],
    [
      'novel-bible',
      (s) => {
        s.fail = true;
      }
    ]
  ]) {
    const f = fixture();
    change(f.state);
    const res = await f.run(feature);
    assert.equal(res.statusCode, 403);
    assert.deepEqual(res.body, { error: 'AI_INPUT_PREVIEW_UNAVAILABLE' });
  }
});

test('input-only host rejects cross-origin, tokenless, oversized and arbitrary instructions', async () => {
  const f = fixture();
  for (const [status, alter] of [
    [
      403,
      (r) => {
        r.headers.origin = 'https://foreign.invalid';
      }
    ],
    [
      403,
      (r) => {
        delete r.headers.origin;
      }
    ],
    [
      401,
      (r) => {
        delete r.headers.authorization;
      }
    ],
    [
      405,
      (r) => {
        r.method = 'GET';
      }
    ],
    [
      400,
      (r) => {
        r.body = { ...r.body, system: 'override' };
      }
    ],
    [
      400,
      (r) => {
        r.body = ' '.repeat(8193);
      }
    ],
    [
      403,
      (r) => {
        r.body.selection = {
          ...r.body.selection,
          content: 'forged manuscript'
        };
      }
    ]
  ])
    assert.equal((await f.run('novel-bible', alter)).statusCode, status);
});

test('production, wrong project, AI ON or mismatched publishable scope cannot construct a client', async () => {
  for (const change of [
    (e) => {
      e.VERCEL_ENV = 'production';
    },
    (e) => {
      e.SUPABASE_URL = 'https://fiepaguycecrredwrcwx.supabase.co';
    },
    (e) => {
      e.NOVELIGHT_AI_ENABLED = 'true';
    },
    (e) => {
      e.NOVELIGHT_STAGING_SUPABASE_PUBLISHABLE_KEY = 'different';
    }
  ]) {
    const f = fixture();
    change(f.env);
    assert.notEqual((await f.run('novel-bible')).statusCode, 200);
    assert.equal(f.state.constructed, 0);
  }
});

test('default server composition verifies signed claims and uses only the service boolean observer RPC', async () => {
  const sessionId = '44444444-4444-4444-8444-444444444444';
  const now = 1800000000;
  for (const mode of [
    'active',
    'revoked',
    'error',
    'wrong-issuer',
    'wrong-subject'
  ]) {
    const f = fixture();
    f.env.SUPABASE_SECRET_KEY = 'sb_secret_fixture';
    const create = f.dependencies.createClientImpl;
    const calls = [];
    const dependencies = {
      ...f.dependencies,
      checkSession: undefined,
      createClientImpl(url, key, options) {
        assert.equal(url, STAGING);
        if (key === f.env.SUPABASE_SECRET_KEY)
          return {
            async rpc(name, args) {
              calls.push({ name, args });
              return {
                data: mode !== 'revoked',
                error:
                  mode === 'error'
                    ? { message: 'PRIVATE_OBSERVER_DIAGNOSTIC' }
                    : null
              };
            }
          };
        const client = create(url, key, options);
        client.auth.getClaims = async (bearer) => {
          assert.equal(bearer, TOKEN);
          return {
            data: {
              claims: {
                iss:
                  mode === 'wrong-issuer'
                    ? 'https://foreign.invalid/auth/v1'
                    : STAGING + '/auth/v1',
                sub:
                  mode === 'wrong-subject'
                    ? '22222222-2222-4222-8222-222222222222'
                    : ACTOR,
                session_id: sessionId,
                role: 'authenticated',
                aud: 'authenticated',
                iat: now - 1,
                exp: now + 1000
              }
            }
          };
        };
        return client;
      }
    };
    const response = await f.run('novel-bible', null, dependencies);
    assert.equal(response.statusCode, mode === 'active' ? 200 : 403);
    for (const call of calls)
      assert.deepEqual(call, {
        name: 'novelight_ai_session_exists',
        args: { p_session_id: sessionId, p_actor_id: ACTOR }
      });
    if (mode.startsWith('wrong')) assert.equal(calls.length, 0);
    assert.doesNotMatch(
      JSON.stringify(response.body),
      /PRIVATE_OBSERVER|sb_secret|44444444|synthetic-input-token/
    );
  }
});

test('operator input pins runtime and rejects missing, stale or different approvals before reading', async () => {
  for (const change of [
    { NOVELIGHT_AI_INPUT_OPERATOR_UID: undefined },
    { NOVELIGHT_AI_INPUT_SHA: 'b'.repeat(40) },
    { VERCEL_URL: 'novelrise-other.vercel.app' },
    { VERCEL_GIT_COMMIT_REF: 'main' },
    { NOVELIGHT_AI_INPUT_EXPIRES_AT: '1800000000' },
    { NOVELIGHT_AI_INPUT_EXPIRES_AT: '1800003601' },
    { NOVELIGHT_AI_TEXT_EXECUTION_ENABLED: 'true' }
  ]) {
    const f = fixture();
    Object.assign(f.env, change);
    assert.equal((await f.run('novel-bible')).statusCode, 404);
    assert.equal(f.state.constructed, 0);
  }
  const f = fixture();
  f.env.NOVELIGHT_AI_INPUT_OPERATOR_UID = COMMENT;
  assert.equal((await f.run('novel-bible')).statusCode, 403);
});
test('operator input discards interrupted or stopped reads and recovers without replay', async () => {
  for (const mode of ['close', 'stop', 'expiry', 'failure']) {
    const f = fixture();
    let interrupt;
    const deps = {
      ...f.dependencies,
      checkSession: async () => {
        if (mode === 'stop') f.env.NOVELIGHT_AI_INPUT_PREVIEW_ENABLED = 'false';
        if (mode === 'expiry')
          f.env.NOVELIGHT_AI_INPUT_EXPIRES_AT = '1800000000';
        if (mode === 'close') interrupt();
        if (mode === 'failure') throw Error('private');
        return { active: true, binding: 'fixture-session' };
      }
    };
    const denied = await f.run(
      'novel-bible',
      (r) => {
        r.once = (event, fn) => {
          if (event === 'aborted') interrupt = fn;
        };
      },
      deps
    );
    assert.equal(denied.statusCode, 403);
    assert.deepEqual(denied.body, { error: 'AI_INPUT_PREVIEW_UNAVAILABLE' });
    f.env.NOVELIGHT_AI_INPUT_PREVIEW_ENABLED = 'true';
    f.env.NOVELIGHT_AI_INPUT_EXPIRES_AT = '1800000300';
    assert.equal((await f.run('novel-bible')).statusCode, 200);
  }
});
