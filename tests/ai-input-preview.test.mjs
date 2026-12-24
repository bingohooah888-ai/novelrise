import { createServer } from 'node:http';
import { cases } from './helpers/secondary-input-cases.mjs';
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
        order() {
          return query;
        },
        in(_key, value) {
          selected = value;
          return query;
        },
        async maybeSingle() {
          if (state.fail)
            return { error: { message: 'PRIVATE_DATABASE_DIAGNOSTIC' } };
          if (table === 'novel_thumbnail_templates')
            return {
              data: {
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
              }
            };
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
          if (table === 'novel_thumbnail_assets')
            return {
              data: ['background', 'base_book', 'symbol', 'cover'].map(
                (layer, i) => ({
                  id: 'asset-' + i,
                  template_key: 'book-v1',
                  layer_type: layer,
                  availability_status: 'active',
                  label: layer
                })
              )
            };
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
      if (name === 'novelight_author_exposure_funnel_v2')
        return {
          data: [
            {
              novel_id: '1',
              first_episode_reads_10s: 100,
              continued_to_episode_2: 60
            }
          ]
        };
      if (name === 'novelight_author_analytics_timeseries')
        return {
          data: Array.from({ length: 7 }, (_, i) => ({
            bucket_date: '2026-01-0' + (i + 1),
            current_first_episode_reads_10s: 100,
            current_continued_to_episode_2: 60,
            previous_first_episode_reads_10s: 80,
            previous_continued_to_episode_2: 40
          }))
        };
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
              can_moderate: true,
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

test('loopback HTTP: 33 input routes, operator and admin boundaries, STOP and recovery', async (t) => {
  const f = fixture();
  const env = f.env;
  env.NOVELIGHT_AI_INPUT_SOURCE_NOVEL_IDS = '["1"]';
  env.NOVELIGHT_ADMIN_USER_IDS = ACTOR;
  env.NOVELIGHT_AI_SECONDARY_INPUT_ENABLED = 'true';
  env.SUPABASE_SECRET_KEY = 'sb_secret_fixture';
  const session = '44444444-4444-4444-8444-444444444444';
  const client = f.dependencies.createClientImpl(
    STAGING,
    env.SUPABASE_PUBLISHABLE_KEY,
    { auth: { persistSession: false } }
  );
  let revoked = false,
    reads = 0,
    fail = false;
  client.auth.getClaims = async () => ({
    data: {
      claims: {
        iss: STAGING + '/auth/v1',
        sub: f.state.actor,
        session_id: session,
        role: 'authenticated',
        aud: 'authenticated',
        iat: 1799999900,
        exp: 1800000200
      }
    }
  });
  const service = {
    auth: client.auth,
    async rpc(name, args) {
      assert.equal(name, 'novelight_ai_session_exists');
      return {
        data:
          !revoked && args.p_actor_id === ACTOR && args.p_session_id === session
      };
    }
  };
  const handler = createAiInputPreviewHandler({
    env,
    nowEpochSeconds: f.dependencies.nowEpochSeconds,
    createClientImpl: (url, key) => {
      assert.equal(url, STAGING);
      return key === env.SUPABASE_SECRET_KEY ? service : client;
    },
    secondaryReaders: () =>
      Object.fromEntries(
        cases.map(([, reader]) => [
          reader,
          {
            review: assert.fail,
            prepare() {
              reads++;
              if (fail) throw Error('private');
              return {
                requestHash: 'c'.repeat(64),
                prompt: { system: 'private', user: 'private' }
              };
            }
          }
        ])
      )
  });
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const part of req) body += part;
    // Simulate the trusted Preview reverse proxy at the loopback boundary.
    req.headers.host = env.VERCEL_URL;
    req.body = body;
    res.status = (code) => {
      res.statusCode = code;
      return res;
    };
    res.json = (data) => res.end(JSON.stringify(data));
    await handler(req, res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const post = async (featureKey, selection, token = TOKEN) => {
    const response = await globalThis.fetch(
      'http://127.0.0.1:' + server.address().port + '/api/ai-input-preview',
      {
        method: 'POST',
        headers: {
          origin: 'https://' + env.VERCEL_URL,
          'content-type': 'application/json',
          'x-novelight-input-preview': '1',
          ...(token ? { authorization: 'Bearer ' + token } : {})
        },
        body: JSON.stringify({ featureKey, selection })
      }
    );
    const value = await response.json();
    assert.doesNotMatch(
      JSON.stringify(value),
      /private|PRIVATE_SOURCE|sb_secret|synthetic-input-token/
    );
    return { status: response.status, value };
  };
  const manuscript = { novelId: '1', episodeIds: ['11'] };
  const inputs = {
    ...selections,
    'character-consistency': manuscript,
    'timeline-foreshadowing': manuscript,
    'writing-assistant': manuscript,
    'prepublish-check': manuscript,
    'promotion-assistant': { ...manuscript, format: 'intro50' },
    'analytics-copilot': { ...manuscript, days: 7 },
    'reader-dropoff-analysis': { ...manuscript, days: 7 },
    'virtual-beta-reader': manuscript,
    'publishing-preparation': manuscript,
    'title-synopsis-ab': { novelId: '1' },
    'comment-summary': { novelId: '1', commentIds: [COMMENT] },
    'comment-reply-assistant': { novelId: '1', commentId: COMMENT },
    'author-growth-report': { novelId: '1', days: 7 },
    'thumbnail-coordinator': {
      novelId: '1',
      templateKey: 'book-v1',
      theme: '冒険'
    },
    ...Object.fromEntries(cases.map(([key, , selection]) => [key, selection]))
  };
  assert.equal(Object.keys(inputs).length, 33);
  const errors = [];
  for (const [key, input] of Object.entries(inputs)) {
    const { status, value } = await post(key, input);
    if (status !== 200) {
      errors.push([key, status]);
      continue;
    }
    assert.equal(value.aiEnabled, false);
    assert.match(value.sourceHash, /^[a-f0-9]{64}$/);
    if (cases.some(([k]) => k === key))
      assert.deepEqual(Object.keys(value).sort(), [
        'aiEnabled',
        'featureKey',
        'sourceHash'
      ]);
  }
  assert.deepEqual(errors, []);
  delete env.NOVELIGHT_AI_INPUT_SOURCE_NOVEL_IDS;
  assert.equal(
    (await post('discovery-assistant', { query: '冒険' })).status,
    403
  );
  assert.equal(reads, 11);
  const check = async (status, token = TOKEN) =>
    assert.equal((await post('report-triage', {}, token)).status, status);
  await check(401, '');
  env.NOVELIGHT_ADMIN_USER_IDS = COMMENT;
  await check(403);
  env.NOVELIGHT_ADMIN_USER_IDS = ACTOR;
  f.state.actor = COMMENT;
  await check(403);
  f.state.actor = ACTOR;
  revoked = true;
  await check(403);
  revoked = false;
  env.NOVELIGHT_AI_ENABLED = 'true';
  await check(404);
  env.NOVELIGHT_AI_ENABLED = 'false';
  delete env.NOVELIGHT_AI_SECONDARY_INPUT_ENABLED;
  await check(400);
  env.NOVELIGHT_AI_SECONDARY_INPUT_ENABLED = 'true';
  assert.equal(reads, 11);
  fail = true;
  await check(403);
  fail = false;
  await check(200);
  assert.equal(reads, 13);
});

test('verification only: internal account, private anchor, isolated read-only scope and revocation', async () => {
  const { run, env, dependencies, state } = fixture();
  const marker = 'a'.repeat(32),
    draftId = '1',
    first = '11',
    second = '12',
    inquiryId = '3';
  const config = {
    uid: ACTOR,
    adminUid: ACTOR,
    ...(() => {
      const comment = '33333333-3333-4333-8333-333333333333',
        body = '黒い王。',
        title = '架空作品',
        ep = (id, n, content) => ({
          id,
          novel_id: draftId,
          title,
          content,
          episode_number: n,
          status: 'published',
          first_published_at: null,
          scheduled_publish_at: null
        });
      return {
        marker,
        draftId,
        inquiryId,
        tables: {
          novels: [
            {
              id: draftId,
              title,
              status: 'published',
              content_rating: 'general',
              first_published_at: null
            }
          ],
          episodes: [ep(first, 1, '凛は門に立つ。'), ep(second, 2, body)],
          novel_comments: [
            {
              id: comment,
              novel_id: draftId,
              body,
              deleted_at: null,
              author_hidden_at: null
            }
          ],
          profiles: [{ plan: 'standard' }]
        },
        rpc: {
          novelight_comment_feed: [
            {
              id: comment,
              body,
              is_spoiler: false,
              is_hidden: false,
              can_moderate: true
            }
          ],
          novelight_reader_history_stats: {
            semantics: { history_kind: 'first_valid_read_per_episode' },
            summary: { valid_read_episode_count: 1 },
            history: [
              {
                novel_id: draftId,
                episode_id: first,
                episode_number: 1,
                first_valid_read_at: '2026-01-01T00:00:00Z'
              }
            ]
          },
          novelight_character_feed: [
            {
              id: 1,
              name: '黒い王',
              latest_episode_id: second,
              appears_current_episode: true
            }
          ],
          novelight_author_analytics_timeseries: Array.from(
            { length: 7 },
            (_, i) => ({
              bucket_date: '2026-01-0' + (i + 1),
              current_first_episode_reads_10s: 100,
              current_continued_to_episode_2: 60,
              previous_first_episode_reads_10s: 80,
              previous_continued_to_episode_2: 40
            })
          ),
          novelight_author_exposure_funnel_v2: [
            {
              novel_id: draftId,
              first_episode_reads_10s: 100,
              continued_to_episode_2: 60
            }
          ],
          novelight_author_reader_cohorts: [
            'new_to_work',
            'returning_to_work'
          ].map((cohort_group) => ({
            novel_id: draftId,
            days: 30,
            cohort_group,
            started: 100,
            continued: 50
          }))
        }
      };
    })()
  };
  Object.assign(env, {
    NOVELIGHT_AI_INPUT_VERIFICATION: JSON.stringify(config),
    NOVELIGHT_AI_SECONDARY_INPUT_ENABLED: 'true',
    NOVELIGHT_AI_INPUT_SOURCE_NOVEL_IDS: '["2"]'
  });
  const user = {
    id: ACTOR,
    app_metadata: { internal_e2e: true },
    email: 'nl-input-' + ACTOR + '@example.invalid'
  };
  let anchor = true;
  delete dependencies.checkSession;
  env.SUPABASE_SECRET_KEY = 'sb_secret_test';
  dependencies.createClientImpl = () => ({
    rpc: async (name) => {
      assert.equal(name, 'novelight_ai_session_exists');
      return { data: state.active };
    },
    auth: {
      getClaims: async () => ({
        data: {
          claims: {
            iss: STAGING + '/auth/v1',
            sub: ACTOR,
            session_id: '99999999-9999-4999-8999-999999999999',
            role: 'authenticated',
            aud: 'authenticated',
            iat: 1799999900,
            exp: 1800000200
          }
        }
      }),
      getUser: async () => ({ data: { user } })
    },
    from(table) {
      assert.equal(table, 'novels');
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        maybeSingle() {
          return {
            data: anchor ? { id: 1, title: 'input-check-' + marker } : null
          };
        }
      };
    }
  });
  const { createHash } = await import('node:crypto');
  const excerpt = {
    reviewedBodyHash: createHash('sha256')
      .update(JSON.stringify('黒い王。'))
      .digest('hex'),
    ranges: [{ offset: 0, length: 1 }],
    privacyReviewed: true
  };
  const inputs = {
    ...selections,
    'analytics-copilot': { ...selections['work-analysis'], days: 7 },
    'reader-dropoff-analysis': { ...selections['work-analysis'], days: 7 },
    'author-growth-report': { novelId: '1', days: 7 },
    'comment-summary': { novelId: '1', commentIds: [COMMENT] },
    'comment-reply-assistant': { novelId: '1', commentId: COMMENT },
    'comment-moderation': { commentId: COMMENT, ...excerpt },
    'policy-risk-review': { episodeId: '12', ...excerpt },
    'official-faq-assistant': { query: '投稿' }
  };
  const send = (key) =>
    run(key, (req) => {
      req.body.selection = inputs[key];
    });
  for (const key of [
    'target-reader-analysis',
    'analytics-copilot',
    'reader-dropoff-analysis',
    'author-growth-report',
    'comment-summary',
    'comment-reply-assistant',
    'who-is-this-character',
    'spoiler-safe-recap',
    'spoiler-safe-glossary',
    'spoiler-comment-detection',
    'comment-moderation',
    'policy-risk-review',
    'official-faq-assistant'
  ]) {
    const r = await send(key);
    assert.equal(r.statusCode, 200, key);
    assert.deepEqual(r.body, {
      featureKey: key,
      verificationOnly: true,
      synthetic: key !== 'official-faq-assistant',
      aiEnabled: false
    });
  }
  assert.equal(env.NOVELIGHT_ADMIN_USER_IDS, undefined);
  const denied = async () =>
    assert.equal((await send('official-faq-assistant')).statusCode, 403);
  user.app_metadata.internal_e2e = false;
  await denied();
  user.app_metadata.internal_e2e = true;
  anchor = false;
  await denied();
  anchor = true;
  state.active = false;
  await denied();
  state.active = true;
  env.NOVELIGHT_AI_INPUT_VERIFICATION = JSON.stringify({
    ...config,
    adminUid: null
  });
  await denied();
  env.NOVELIGHT_AI_INPUT_VERIFICATION = JSON.stringify(config);
  env.NOVELIGHT_AI_INPUT_EXPIRES_AT = '1800000000';
  assert.equal((await send('official-faq-assistant')).statusCode, 404);
});

test('operator panel requires a live pinned owner and returns no account or content', async () => {
  const probe = (f, body = { action: 'operator-access' }) =>
    f.run(null, (req) => {
      req.body = body;
    });
  const f = fixture();
  const allowed = await probe(f);
  assert.equal(allowed.statusCode, 200);
  assert.deepEqual(allowed.body, {
    operatorInput: true,
    aiEnabled: false,
    expiresAt: 1800000300
  });
  for (const change of [
    ({ state }) => {
      state.actor = COMMENT;
    },
    ({ state }) => {
      state.active = false;
    },
    ({ env }) => {
      env.NOVELIGHT_AI_INPUT_SHA = 'b'.repeat(40);
    },
    ({ env }) => {
      env.NOVELIGHT_AI_INPUT_EXPIRES_AT = '1800000000';
    },
    ({ env }) => {
      env.NOVELIGHT_AI_ENABLED = 'true';
    },
    ({ env }) => {
      env.NOVELIGHT_AI_TEXT_EXECUTION_ENABLED = 'true';
    }
  ]) {
    const blocked = fixture();
    change(blocked);
    assert.ok([403, 404].includes((await probe(blocked)).statusCode));
  }
  assert.equal(
    (await probe(f, { action: 'operator-access', actorId: ACTOR })).statusCode,
    400
  );
});
