import { isDeepStrictEqual } from 'node:util';
// Staging fixture only. No user credentials, shared admin allowlist or live execution.
import { createHash, randomUUID } from 'node:crypto';
import { createTextReaders } from '../api/_lib/ai/text-execution.js';
import { createOfflineConnectedReview } from '../api/_lib/ai/offline-connected-review.js';
import { createOfflineArtReview } from '../api/_lib/ai/offline-art-review.js';
import { STAGING } from '../api/_lib/ai/prepublish-trial.js';
import { catalog, fixtureRole } from './owner-trial-hub.mjs';

const deny = () => {
  throw Error('FIXTURE_UNAVAILABLE');
};
const hash = (s) => createHash('sha256').update(s).digest('hex');
const pin = '1053814b84ff4e2e98fe1ab20f90b48485745de9b1dc2ff8c97b46368336c816';
const draftId = '7074',
  first = '9327',
  second = '9328';
const title = '架空の門・統合確認用',
  description = '検証用の架空作品。凛が門へ向かう冒険。';
const body = '黒い王。',
  comment = '33333333-3333-4333-8333-333333333333';
const manuscript = { novelId: draftId, episodeIds: [first] };
const excerpt = {
  reviewedBodyHash: hash(JSON.stringify(body)),
  ranges: [{ offset: 0, length: 1 }],
  privacyReviewed: true
};
const selections = {
  'analytics-copilot': { ...manuscript, days: 7 },
  'reader-dropoff-analysis': { ...manuscript, days: 7 },
  'author-growth-report': { novelId: draftId, days: 7 },
  'target-reader-analysis': { novelId: draftId, days: 30 },
  'comment-summary': { novelId: draftId, commentIds: [comment] },
  'comment-reply-assistant': { novelId: draftId, commentId: comment },
  'who-is-this-character': { ...manuscript, characterName: '凛' },
  'spoiler-safe-recap': manuscript,
  'spoiler-safe-glossary': manuscript,
  'spoiler-comment-detection': {
    ...manuscript,
    commentIds: [comment],
    referenceEpisodeIds: [second]
  },
  'natural-search-ai': { query: '冒険', genre: '', tagIds: [] },
  'discovery-assistant': { query: '架空の門' },
  'report-triage': {},
  'abuse-analysis': {},
  'classification-anomaly': { novelId: draftId },
  'official-faq-assistant': { query: '投稿' },
  'comment-moderation': { commentId: comment, ...excerpt },
  'policy-risk-review': { episodeId: second, ...excerpt },
  'inquiry-assistant': { inquiryId: '3', ...excerpt },
  'error-log-summary': { days: 1 },
  'kpi-anomaly': { days: 7 }
};
const adminTables = {
  'report-triage': ['content_reports'],
  'abuse-analysis': ['trust_risk_signals'],
  'classification-anomaly': ['novels'],
  'official-faq-assistant': [],
  'comment-moderation': ['novel_comments', 'novels'],
  'policy-risk-review': ['episodes', 'novels'],
  'inquiry-assistant': ['contact_inquiries'],
  'error-log-summary': ['thumbnail_render_failures'],
  'kpi-anomaly': ['user_lifecycle', 'episode_pv_events']
};

export async function verifyFixtureAnchor(service, expectedScope = null) {
  if (service.supabaseUrl !== STAGING) deny();
  const [n, e, scope, settings] = await Promise.all([
    service
      .from('novels')
      .select('id,user_id')
      .eq('id', draftId)
      .eq('title', title)
      .eq('description', description)
      .eq('status', 'draft')
      .is('first_published_at', null)
      .single(),
    service
      .from('episodes')
      .select('id,user_id,content,episode_number')
      .eq('novel_id', draftId)
      .in('id', [first, second])
      .eq('status', 'draft')
      .is('first_published_at', null)
      .is('scheduled_publish_at', null)
      .order('episode_number'),
    service.rpc('novelight_ai_trial_scope'),
    service
      .from('novelight_ai_runtime_settings')
      .select(
        'enabled,user_day_cap_micros,user_month_cap_micros,global_day_cap_micros,global_month_cap_micros'
      )
      .eq('singleton', 1)
      .single()
  ]);
  if (
    [n, e, scope, settings].some((x) => x.error) ||
    (expectedScope !== null &&
      expectedScope.target !== 'local-owner-continuation-v1') ||
    !isDeepStrictEqual(scope.data, expectedScope) ||
    settings.data?.enabled !== false ||
    Object.keys(settings.data).length !== 5 ||
    Object.entries(settings.data).some(
      ([k, v]) => k !== 'enabled' && v !== 0
    ) ||
    hash(n.data.user_id) !== pin ||
    String(n.data.id) !== draftId ||
    e.data.length !== 2 ||
    !e.data.every(
      (x, i) =>
        String(x.id) === [first, second][i] &&
        x.user_id === n.data.user_id &&
        x.episode_number === i + 1 &&
        x.content === ['凛は門に立つ。', body][i]
    )
  )
    deny();
  // This is a fixture identity check, never a login or owner credential.
  const id = n.data.user_id;
  const [account, profile] = await Promise.all([
    service.auth.admin.getUserById(id),
    service
      .from('profiles')
      .select('plan')
      .eq('id', id)
      .is('stripe_customer_id', null)
      .is('stripe_subscription_id', null)
      .is('subscription_status', null)
      .single()
  ]);
  const user = account.data?.user;
  if (
    account.error ||
    profile.error ||
    profile.data?.plan !== 'free' ||
    user?.id !== id ||
    user.email !== 'nl-input-' + id + '@example.invalid' ||
    user.app_metadata?.internal_e2e !== true
  )
    deny();
  return e.data.map((x) => x.content);
}

// The private draft stays private. Published flags and Standard apply only
// to the bounded in-memory copy. No fallback to a DB client or shared API.
function sources(actor, contents) {
  const card = {
    novel_id: draftId,
    title,
    description,
    genre: '異世界ファンタジー',
    official_tag_names: [],
    custom_tag_names: [],
    official_tag_ids: [],
    content_rating: 'general'
  };
  const tables = {
    novels: [
      {
        id: draftId,
        user_id: actor,
        title,
        description,
        genre: card.genre,
        status: 'published',
        content_rating: 'general',
        first_published_at: null
      }
    ],
    episodes: contents.map((content, i) => ({
      id: [first, second][i],
      novel_id: draftId,
      user_id: actor,
      title,
      content,
      episode_number: i + 1,
      status: 'published',
      first_published_at: null,
      scheduled_publish_at: null
    })),
    profiles: [{ id: actor, plan: 'standard' }],
    novel_comments: [
      {
        id: comment,
        novel_id: draftId,
        body,
        deleted_at: null,
        author_hidden_at: null
      }
    ],
    contact_inquiries: [
      { id: 3, message: body, status: 'new', category: '投稿・作品' }
    ],
    content_reports: [{ id: comment, category: 'spam', status: 'new' }],
    trust_risk_signals: [
      { id: comment, status: 'active', signal_type: 'robotic_valid_read_burst' }
    ],
    thumbnail_render_failures: [],
    user_lifecycle: [],
    episode_pv_events: []
  };
  const rpc = {
    novelight_neutral_search_v2: [card],
    novelight_search_card_metadata: [card],
    novelight_hidden_novel_ids: [],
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
    novelight_author_reader_cohorts: ['new_to_work', 'returning_to_work'].map(
      (cohort_group) => ({
        novel_id: draftId,
        days: 30,
        cohort_group,
        started: 100,
        continued: 50
      })
    )
  };
  return { tables, rpc };
}
function snapshotClient(key, actor, token, contents, guard) {
  const { tables, rpc } = sources(actor, contents);
  const admin = Object.hasOwn(adminTables, key);
  return {
    auth: {
      getUser(t) {
        guard();
        if (t !== token) deny();
        return { data: { user: { id: actor, is_anonymous: false } } };
      }
    },
    from(table) {
      guard();
      if (
        !Object.hasOwn(tables, table) ||
        (admin
          ? !adminTables[key].includes(table)
          : !['profiles', 'novels', 'episodes', 'novel_comments'].includes(
              table
            ))
      )
        deny();
      let rows = tables[table];
      return {
        select() {
          return this;
        },
        order() {
          return this;
        },
        gte() {
          return this;
        },
        lt() {
          guard();
          return { count: table === 'thumbnail_render_failures' ? 5 : 100 };
        },
        eq(k, v) {
          return this.in(k, [v]);
        },
        in(k, vs) {
          rows = rows.filter((row) =>
            vs.some((v) => String(v) === String(row[k]))
          );
          return this;
        },
        limit(n) {
          guard();
          return { data: rows.slice(0, n) };
        },
        maybeSingle() {
          guard();
          return { data: rows.length === 1 ? rows[0] : null };
        }
      };
    },
    rpc(name) {
      guard();
      if (admin || !Object.hasOwn(rpc, name)) deny();
      return { data: rpc[name] };
    }
  };
}
export function fixtureRequest(featureKey) {
  if (!fixtureRole(featureKey) || !Object.hasOwn(selections, featureKey))
    deny();
  return { featureKey, selection: structuredClone(selections[featureKey]) };
}

// No session token or service client can enter the emulated reader.
export function fixtureSource(key, contents, check, synthetic) {
  fixtureRequest(key);
  if (
    contents?.length !== 2 ||
    contents[0] !== '凛は門に立つ。' ||
    contents[1] !== body
  )
    deny();
  const actor = synthetic?.actor ?? randomUUID(),
    token = synthetic?.nonce ?? randomUUID(),
    binding = synthetic?.binding ?? randomUUID();
  const admin = Object.hasOwn(adminTables, key);
  if (admin !== (fixtureRole(key) === 'admin')) deny();
  const source = snapshotClient(key, actor, token, contents, check);
  const readers = createTextReaders({
    author: source,
    admin: admin ? source : null,
    env: admin ? { NOVELIGHT_ADMIN_USER_IDS: actor } : {},
    sourceNovelIds: [draftId],
    checkSession: async ({ actorId, bearerToken }) => {
      check();
      if (actorId !== actor || bearerToken !== token) deny();
      return { active: true, binding };
    }
  });
  const auth = admin
    ? {
        req: { headers: { authorization: 'Bearer ' + token } },
        res: { setHeader() {}, status: deny }
      }
    : { token };

  return { auth, readers };
}

export async function prepareFixtures(
  service,
  active,
  keys = Object.keys(selections),
  checkCurrent = async () => true
) {
  const until = Date.now() + 120000;
  let closed = false;
  const guard = () => {
    if (
      closed ||
      Date.now() >= until ||
      active() !== true ||
      process.env.VERCEL ||
      process.env.VERCEL_ENV ||
      ['staging', 'production'].includes(process.env.NODE_ENV)
    )
      deny();
  };
  guard();
  if ((await checkCurrent()) !== true) deny();
  const contents = await verifyFixtureAnchor(service);
  const rows = catalog().filter(
    (r) => !r.input && r.key !== 'prepublish-check'
  );
  if (
    rows.length !== 22 ||
    new Set(keys).size !== keys.length ||
    keys.some((k) => !Object.hasOwn(selections, k))
  )
    deny();
  try {
    for (const row of rows) {
      guard();
      const key = row.key;
      if (key === 'art-generation') {
        // Do not assert rights on the owner's behalf. Check only rejection.
        let accessed = false;
        const art = createOfflineArtReview({
          ownerReader: {
            prepare() {
              accessed = true;
              deny();
            }
          },
          reviewImage: deny
        });
        let rejected = false;
        try {
          await art.prepare(
            {
              novelId: draftId,
              purpose: 'cover',
              brief: '架空の門',
              rightsConfirmed: false
            },
            randomUUID()
          );
        } catch {
          rejected = true;
        }
        if (!rejected || accessed) deny();
        row.state = '権利確認待ち';
        continue;
      }
      if (!keys.includes(key)) continue;
      if ((await checkCurrent()) !== true) deny();
      guard();
      let open = true;
      const check = () => {
        guard();
        if (!open) deny();
      };
      const { readers, auth } = fixtureSource(key, contents, check);
      const session = createOfflineConnectedReview(readers).openSession(
        fixtureRequest(key),
        auth,
        () => {
          check();
          return true;
        }
      );
      try {
        const { prompt } = await session.prepare();
        if (Buffer.byteLength(prompt.system + prompt.user) + 1024 > 36000)
          deny();
        row.state = '合成入力確認済み';
      } catch {
        row.state = '合成入力要確認';
      } finally {
        open = false;
        session.close();
      }
    }
    guard();
    await verifyFixtureAnchor(service);
    if ((await checkCurrent()) !== true) deny();
    guard();
    return { enabled: false, synthetic: true, rows };
  } finally {
    closed = true;
  }
}
