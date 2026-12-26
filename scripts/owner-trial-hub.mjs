// Local, input-only. This module never acquires a Provider or a dispatch grant.
import { AI_FEATURES } from '../api/_lib/ai/registry.js';
import '../novelight-ai-review-result.js';
import {
  AI_TEXT_CONTRACTS,
  createOfflineConnectedReview
} from '../api/_lib/ai/offline-connected-review.js';
import { createOfflineOwnerEvidenceReader } from '../api/_lib/ai/offline-evidence-review.js';
import {
  LOCAL_DRAFT,
  TEXT_BATCH_BUDGET,
  TEXT_CARRIED_RESERVATION as carry,
  isCarriedTextReservation
} from '../api/_lib/ai/prepublish-trial-provider.js';
import {
  trialUsageNanoUsd,
  TRIAL_TEXT,
  TRIAL_MAX_INPUT_TOKENS,
  TRIAL_CAP_MICROS
} from '../api/_lib/ai/prepublish-trial.js';

const reasons = {
  text: '本人の非公開合成作品・第1話のみ',
  promotion: '同じ第1話から50字紹介用の入力を準備',
  metadata: '合成作品のタイトルとあらすじのみ',
  thumbnail: '公式テンプレート book-v1 と利用可能な素材のみ',
  used: '本人試用済み。操作IDを変更しても再利用不可',
  stats: 'Standard / Premium と公開作品の期間集計が必要',
  cohort: 'Standard / Premium と読者コホート集計が必要',
  growth: 'Standard / Premium と作者全体の期間集計が必要',
  comments: '公開作品と本人が管理できる非表示・ネタバレでないコメントが必要',
  search: '利用に同意のある公開作品と表示資格の確認が必要',
  history: '閲覧可能な公開話と本人の既読範囲が必要',
  spoiler: '公開話・既読範囲・対象コメントの確認が必要',
  image: 'ローカル専用。権利確認・画像専用の許可と会計が必要'
};
const rules = {
  'work-analysis': ['作品分析', 'text'],
  'novel-bible': ['作品カルテ', 'text'],
  'character-consistency': ['人物の整合性', 'text'],
  'timeline-foreshadowing': ['時系列と伏線', 'text'],
  'writing-assistant': ['執筆支援', 'text'],
  'prepublish-check': ['投稿前チェック', 'used'],
  'promotion-assistant': ['宣伝文の作成', 'promotion'],
  'analytics-copilot': ['アクセス分析', 'stats'],
  'reader-dropoff-analysis': ['読者の離脱分析', 'stats'],
  'target-reader-analysis': ['想定読者の分析', 'cohort'],
  'virtual-beta-reader': ['仮想の試読者', 'text'],
  'natural-search-ai': ['自然文検索', 'search'],
  'discovery-assistant': ['作品発見', 'search'],
  'who-is-this-character': ['登場人物の確認', 'history'],
  'spoiler-safe-recap': ['既読範囲の振り返り', 'history'],
  'spoiler-safe-glossary': ['既読範囲の用語集', 'history'],
  'thumbnail-coordinator': ['サムネイル素材提案', 'thumbnail'],
  'title-synopsis-ab': ['タイトル・あらすじ比較', 'metadata'],
  'comment-summary': ['コメント要約', 'comments'],
  'comment-reply-assistant': ['コメント返信案', 'comments'],
  'spoiler-comment-detection': ['ネタバレ注意判定', 'spoiler'],
  'author-growth-report': ['作者成長レポート', 'growth'],
  'publishing-preparation': ['出版準備', 'text'],
  'comment-moderation': ['コメント審査', 'admin', '審査対象コメント'],
  'report-triage': ['通報の仕分け', 'admin', '対象の通報'],
  'abuse-analysis': ['不正利用の分析', 'admin', 'リスク指標'],
  'classification-anomaly': ['分類の異常検知', 'admin', '対象作品と分類情報'],
  'policy-risk-review': ['規約リスク確認', 'admin', '対象作品とエピソード'],
  'inquiry-assistant': ['問い合わせ支援', 'admin', '専用の架空問い合わせ'],
  'official-faq-assistant': ['公式FAQ支援', 'admin', '公式ヘルプ'],
  'error-log-summary': ['エラーログ要約', 'admin', '匿名化した障害集計'],
  'kpi-anomaly': ['KPI異常検知', 'admin', '期間別の利用集計'],
  'art-generation': ['画像生成', 'image']
};
const eligible = new Set(['text', 'metadata', 'promotion', 'thumbnail']);
const stop = () => {
  throw Error('OWNER_TRIAL_STOP');
};
export const budget = Object.freeze({
  prior: 631271700,
  remaining: 864711200,
  hold: TEXT_BATCH_BUDGET.providerHoldMicroUSD * 1000,
  baselineCount: 72,
  baselineMicros: 292350471
});
export function fixtureRole(key) {
  if (!Object.hasOwn(rules, key)) return null;
  const group = rules[key][1];
  return eligible.has(group) || group === 'used' || group === 'image'
    ? null
    : AI_FEATURES[key].audience;
}
function authorsDone(used) {
  return Object.keys(rules).every(
    (k) => !eligible.has(rules[k][1]) || used.has(k)
  );
}
export function catalog() {
  if (
    Object.keys(AI_FEATURES).length !== 33 ||
    Object.keys(rules).length !== 33
  )
    stop();
  return Object.values(AI_FEATURES).map(({ key, audience }) => {
    if (!Object.hasOwn(rules, key)) stop();
    const [label, group, need] = rules[key];
    const input = eligible.has(group);
    const screen = globalThis.NovelightAiReviewResult.screenFor(key);
    if (!screen) stop();
    if (
      (group === 'admin') !== (audience === 'admin') ||
      (input &&
        (audience !== 'author' ||
          AI_TEXT_CONTRACTS[key]?.reader !== 'owner')) ||
      (group !== 'image' && !AI_TEXT_CONTRACTS[key])
    )
      stop();
    return {
      key,
      screen,
      label,
      role: { reader: '読者', author: '作者', admin: '管理者' }[audience],
      input,
      fixture: Boolean(fixtureRole(key)),
      reason: need
        ? '読み取り専用の管理認可と' + need + 'が必要'
        : reasons[group],
      state:
        group === 'used' ? '使用済み' : input ? '入力確認待ち' : '条件待ち',
      enabled: false
    };
  });
}
function selectInput(key) {
  const selection = { novelId: String(LOCAL_DRAFT.workId) };
  switch (rules[key]?.[1]) {
    case 'metadata':
      return selection;
    case 'thumbnail':
      return { ...selection, templateKey: 'book-v1', theme: '幻想' };
    case 'promotion':
      selection.format = 'intro50';
      break;
    case 'text':
      break;
    default:
      stop();
  }
  return { ...selection, episodeIds: [String(LOCAL_DRAFT.episodeId)] };
}

// Integer nano-USD. The settled first run and the full historic hold are
// already in the baseline. Unknown outcomes are never inferred to be free.
export function reconcile(actor, prior, rows) {
  if (
    !actor ||
    actor === carry.actorId ||
    !isCarriedTextReservation(prior) ||
    prior.status !== 'reserved' ||
    prior.trial_receipt !== null ||
    prior.charged_micros !== 0 ||
    prior.settled_at !== null ||
    !Array.isArray(rows)
  )
    stop();
  const used = new Set();
  const receipts = new Set();
  let totalMicros = budget.baselineMicros;
  let delta = 0;
  let providerNanoUsd = 0;
  for (const row of rows) {
    const key = row.feature_key;
    if (
      row.actor_id !== actor ||
      row.work_id !== LOCAL_DRAFT.workId ||
      !Object.hasOwn(rules, key) ||
      used.has(key) ||
      row.status !== 'settled' ||
      !row.settled_at ||
      row.dispatch_claimed !== true ||
      row.ceiling_micros !== TRIAL_CAP_MICROS ||
      !Number.isSafeInteger(row.charged_micros) ||
      row.charged_micros < 0 ||
      row.charged_micros > row.ceiling_micros
    )
      stop();
    const r = row.trial_receipt;
    if (
      r?.outcome !== 'terminal_receipt' ||
      typeof r.responseId !== 'string' ||
      !/^resp_[A-Za-z0-9_-]{1,150}$/.test(r.responseId) ||
      receipts.has(r.responseId)
    )
      stop();
    const official = trialUsageNanoUsd(r);
    if (key === 'prepublish-check') {
      if (
        r.inputTokens !== 320 ||
        r.cachedInputTokens !== 0 ||
        (r.cacheWriteTokens !== null && r.cacheWriteTokens !== 0) ||
        r.outputTokens !== 188 ||
        row.charged_micros !== 167300
      )
        stop();
    } else {
      if (
        (!eligible.has(rules[key][1]) &&
          !(fixtureRole(key) && authorsDone(used))) ||
        budget.remaining - delta < budget.hold ||
        totalMicros + TEXT_BATCH_BUDGET.reservationMicros >
          carry.runtimeCapMicros
      )
        stop();
      // Full existing internal safety coefficients, rounded up per request.
      totalMicros += row.charged_micros;
      const debit = Math.ceil(
        (row.charged_micros * 1000) / TEXT_BATCH_BUDGET.coefficientRatio
      );
      // The existing SQL debit already covers the provider cost. Never add
      // the write premium to it again, or release the safety margin.
      if (official > debit || official > budget.hold) stop();
      providerNanoUsd += official;
      delta += debit;
      if (
        row.charged_micros !==
        Math.ceil(
          (r.inputTokens * 254100000 + r.outputTokens * 457380000) / 1000000
        )
      )
        stop();
    }
    receipts.add(r.responseId);
    used.add(key);
  }
  if (!used.has('prepublish-check') || delta > budget.remaining) stop();
  return {
    used,
    providerNanoUsd,
    totalMicros,
    prior: budget.prior + delta,
    remaining: budget.remaining - delta
  };
}

export async function readBudget(service, actor, expectedScope = null) {
  const table = () => service.from('novelight_ai_usage_requests');
  const columns =
    'id,actor_id,work_id,feature_key,request_hash,status,ceiling_micros,dispatch_claimed,charged_micros,settled_at,trial_receipt';
  const [old, rows, history, scope, settings] = await Promise.all([
    table().select(columns).eq('id', carry.id).single(),
    table()
      .select(columns, { count: 'exact' })
      .eq('actor_id', actor)
      .order('created_at')
      .limit(34),
    table()
      .select('status,charged_micros,ceiling_micros', { count: 'exact' })
      .limit(budget.baselineCount + 31),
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
    [old, rows, history, scope, settings].some((q) => q.error) ||
    rows.count !== rows.data?.length ||
    !Array.isArray(history.data) ||
    history.count !== history.data.length ||
    history.count !== budget.baselineCount + rows.count - 1 ||
    history.data.filter((r) => r.status === 'reserved').length !== 1 ||
    JSON.stringify(scope.data) !== JSON.stringify(expectedScope) ||
    settings.data?.enabled !== false ||
    Object.keys(settings.data).length !== 5 ||
    Object.entries(settings.data).some(([k, v]) => k !== 'enabled' && v !== 0)
  )
    stop();
  const state = reconcile(actor, old.data, rows.data);
  const total = history.data.reduce((sum, r) => {
    const cost = r.status === 'reserved' ? r.ceiling_micros : r.charged_micros;
    if (
      !['reserved', 'settled'].includes(r.status) ||
      !Number.isSafeInteger(cost) ||
      cost < 0 ||
      !Number.isSafeInteger(sum + cost)
    )
      stop();
    return sum + cost;
  }, 0);
  if (total !== state.totalMicros) stop();
  return state;
}

// Independent alternatives, never a batch grant. Only the existing ledger
// can consume an allowance. Do not multiply either balance by the row count.
export function nextWindow(state) {
  const maxQuote = Math.ceil(
    (TRIAL_MAX_INPUT_TOKENS * 254100000 + 4096 * 457380000) / 1000000
  );
  if (
    !Number.isSafeInteger(state.totalMicros) ||
    state.totalMicros < budget.baselineMicros ||
    !Number.isSafeInteger(state.remaining) ||
    state.remaining < 0 ||
    state.remaining > budget.remaining ||
    state.prior + state.remaining !== budget.prior + budget.remaining ||
    maxQuote > TRIAL_CAP_MICROS ||
    !state.used.has('prepublish-check')
  )
    stop();
  const slots = Math.min(
    1,
    Math.floor(state.remaining / budget.hold),
    Math.floor((carry.runtimeCapMicros - state.totalMicros) / TRIAL_CAP_MICROS)
  );
  return Object.freeze({
    simultaneous: slots > 0 ? 1 : 0,
    alternatives: Object.freeze(
      catalog()
        .filter(
          (row) =>
            slots > 0 &&
            (authorsDone(state.used) ? row.fixture : row.input) &&
            !state.used.has(row.key)
        )
        .map((row) => row.key)
    ),
    enabled: false
  });
}

// Caller supplies the authenticated RLS client only. Every prepared prompt
// stays in-process. Never expose even the request hash to the desktop.
export async function openOwnerInputs({
  client,
  actor,
  nonce,
  authorize,
  sessionActive,
  ledger,
  active
}) {
  const guard = async () => {
    if (!active()) stop();
    const auth = await authorize(nonce);
    if (!active() || auth?.user?.id !== actor || !auth.sessionId) stop();
    return auth;
  };
  const first = await guard();
  const check = async () => {
    const current = await guard();
    if (current.sessionId !== first.sessionId) stop();
    return current.user;
  };
  const state = await ledger();
  const plan = nextWindow(state);
  const { workId, episodeId } = LOCAL_DRAFT;
  const fixture = async () => {
    const [n, e] = await Promise.all([
      client
        .from('novels')
        .select('title,description,status')
        .eq('user_id', actor)
        .eq('id', workId)
        .single(),
      client
        .from('episodes')
        .select('title,content,status,episode_number')
        .eq('user_id', actor)
        .eq('novel_id', workId)
        .eq('id', episodeId)
        .single()
    ]);
    if (
      n.error ||
      e.error ||
      n.data?.status !== 'draft' ||
      e.data?.status !== 'draft' ||
      n.data.title !== '本人限定・灯台のある村（合成作品）' ||
      n.data.description !== '投稿前チェック専用の架空作品。非公開。' ||
      e.data.title !== '灯台の青い花' ||
      e.data.episode_number !== 1 ||
      e.data.content !== TRIAL_TEXT
    )
      stop();
  };
  await fixture();
  let denied = false;
  const owner = createOfflineOwnerEvidenceReader({
    verifyUser: async (token) => {
      if (token !== nonce || !active()) {
        denied = true;
        stop();
      }
      return { data: { user: first.user } };
    },
    checkSession: async ({ bearerToken, actorId, novelId }) => {
      try {
        if (
          bearerToken !== nonce ||
          actorId !== actor ||
          String(novelId) !== String(workId)
        )
          stop();
        if (!active() || (await sessionActive()) !== true || !active()) stop();
        return { active: true, binding: first.sessionId };
      } catch {
        denied = true;
        stop();
      }
    },
    createAuthorClient: async () => client,
    nowEpochSeconds: () => Math.floor(Date.now() / 1000)
  });
  return { owner, first, fixture, check, state, plan, denied: () => denied };
}

export function ownerRequest(featureKey) {
  const selection = selectInput(featureKey);
  const projected = globalThis.NovelightAiReviewResult.projectSelection(
    featureKey,
    selection
  );
  if (
    !projected ||
    Object.keys(projected).length !== Object.keys(selection).length ||
    Object.keys(selection).some(
      (k) => JSON.stringify(projected[k]) !== JSON.stringify(selection[k])
    )
  )
    stop();
  return { featureKey, selection: projected };
}

// Use exactly the browser renderer's allowlist, notices and grouping. This
// local text target has no HTML parser, URL loader, navigation or storage.
export function ownerReviewText(feature, envelope) {
  if (!fixtureRole(feature) && feature !== 'prepublish-check')
    ownerRequest(feature);
  if (
    envelope?.featureKey !== feature ||
    envelope?.result?.kind !== AI_TEXT_CONTRACTS[feature].kind
  )
    stop();
  const doc = {
    createElement(tag) {
      if (!['h3', 'h4', 'p', 'section'].includes(tag)) stop();
      return {
        ownerDocument: doc,
        childNodes: [],
        textContent: '',
        appendChild(child) {
          this.childNodes.push(child);
        },
        replaceChildren() {
          this.childNodes.length = 0;
        }
      };
    }
  };
  const root = doc.createElement('section');
  if (!globalThis.NovelightAiReviewResult.render(root, envelope)) stop();
  const lines = (node) =>
    node.childNodes.length
      ? node.childNodes.map(lines).join(node === root ? '\r\n\r\n' : '\r\n')
      : node.textContent;
  return lines(root);
}

export async function prepareHub(options) {
  const { active, ledger, nonce } = options;
  const { owner, fixture, check, state, plan, denied } =
    await openOwnerInputs(options);
  const rows = catalog();
  const reader = createOfflineConnectedReview({ owner });
  for (const row of rows) {
    if (!active()) stop();
    if (state.used.has(row.key)) {
      row.state = '使用済み';
      row.input = false;
      continue;
    }
    if (!row.input) continue;
    const session = reader.openSession(
      ownerRequest(row.key),
      { token: nonce },
      active
    );
    try {
      const { prompt } = await session.prepare();
      // Same small-input limit as the text router, including protocol margin.
      if (Buffer.byteLength(prompt.system + prompt.user, 'utf8') + 1024 > 36000)
        stop();
      row.state = '入力確認済み';
      row.reason += plan.alternatives.includes(row.key)
        ? ' ／ 次回候補・各1回まで（未許可）'
        : ' ／ 予約余力なし';
    } catch {
      if (denied() || !active()) stop();
      row.state = '入力要確認';
    } finally {
      session.close();
    }
  }
  await fixture();
  await check();
  const after = await ledger();
  if (
    !active() ||
    after.remaining !== state.remaining ||
    after.totalMicros !== state.totalMicros ||
    after.used.size !== state.used.size ||
    [...after.used].some((key) => !state.used.has(key))
  )
    stop();
  return {
    status: 'checked',
    rows,
    prior: after.prior,
    remaining: after.remaining,
    enabled: false
  };
}

if (
  process.argv[2] === '--catalog' &&
  process.argv[1]?.endsWith('owner-trial-hub.mjs')
) {
  console.log(
    JSON.stringify({
      status: 'initial',
      rows: catalog(),
      // Display-only snapshot after 32 settlements. Login reloads the ledger.
      prior: 665314578,
      remaining: 830668322,
      enabled: false
    })
  );
}
