// No credentials or grants in the browser. The page chooses a key, never a reader or target.
import { isDeepStrictEqual } from 'node:util';
import { createHash, randomUUID } from 'node:crypto';
import { catalog, ownerRequest, ownerReviewText } from './owner-trial-hub.mjs';
import {
  fixtureRequest,
  fixtureSource,
  verifyFixtureAnchor
} from './owner-trial-fixtures.mjs';
import { coverSelection } from './owner-trial-cover.mjs';
import { createOfflineConnectedReview } from '../api/_lib/ai/offline-connected-review.js';
import { createOfflineArtReview } from '../api/_lib/ai/offline-art-review.js';
import { LOCAL_DRAFT } from '../api/_lib/ai/prepublish-trial-provider.js';

import {
  evaluationMode,
  evaluationSource,
  readEvaluation
} from './owner-local-evaluation.mjs';
import { supportsGenre } from '../api/_lib/ai/offline-selection-review.js';
import { checkContinuation } from './owner-local-budget.mjs';

const guard = (value) => {
  if (!value) throw Error('LOCAL_ACCESS_DENIED');
};
// These contracts only echo fixed selectors or prevalidated pairs. Use the same scoped readers,
// snapshot hash and output validators without a provider or paid ticket.
const aggregateSelectors = new Map([
  ['report-triage', (data) => ({ ids: data.slice(0, 12).map((r) => r.id) })],
  ['abuse-analysis', (data) => ({ ids: data.slice(0, 12).map((r) => r.id) })],
  [
    'error-log-summary',
    (data) => ({
      keys: data.counts
        .sort((a, b) => b.count - a.count)
        .slice(0, 5)
        .map((r) => r.key)
    })
  ],
  ['kpi-anomaly', (data) => ({ metrics: data.rows.map((r) => r.metric) })],
  [
    'spoiler-comment-detection',
    (_, input) => ({ items: input.untrusted_candidates.slice(0, 12) })
  ],
  ['target-reader-analysis', { groups: ['new_to_work', 'returning_to_work'] }],
  ['author-growth-report', { metric: 'first_to_second_continuation' }]
]);
export const isLocalAggregate = (key) => aggregateSelectors.has(key);
export async function readLocalAggregate(flow, key, { requestHash, prompt }) {
  guard(isLocalAggregate(key));
  const input = JSON.parse(prompt.user);
  const select = aggregateSelectors.get(key);
  const selection =
    typeof select === 'function' ? select(input.untrusted_data, input) : select;
  const envelope = await flow.review({
    requestHash,
    modelText: JSON.stringify(selection)
  });
  return ownerReviewText(key, envelope);
}
// Server only, after the authorized projection and before a payable handle.
// Eligibility is about available material, never the expected model answer.
export function insufficientMaterial(key, prompt) {
  const {
    untrusted_work_context: context,
    untrusted_comments: comments,
    untrusted_data: data
  } = JSON.parse(prompt.user);
  if (
    key === 'character-consistency' &&
    new Set(context.episodes.filter((e) => e.body.trim()).map((e) => e.id))
      .size < 2
  )
    return '人物描写を比較するには、異なる2話以上が必要です。';
  if (key === 'comment-summary' && comments.length < 2)
    return '要約する公開コメントが2件未満です。原文をご確認ください。';
  if (
    key === 'discovery-assistant' &&
    new Set(data.rows.map((row) => row.novelId)).size < 2
  )
    return '比較できる公開作品が2件未満です。';
  if (
    key === 'classification-anomaly' &&
    !data.genres.some(
      (genre) =>
        genre !== data.genre &&
        [data.title, data.description].some((field) =>
          supportsGenre(genre, field)
        )
    )
  )
    return '別の分類を裏付ける明確な記載がありません。';
  if (
    key === 'who-is-this-character' &&
    !context.episodes.some((e) => e.body.includes(context.characterName))
  )
    return '既読範囲に指定した人物名がありません。';
  if (key === 'title-synopsis-ab' && !context.description.trim())
    return '比較に使うあらすじがありません。';
  return '';
}

const hints = {
  'writing-assistant': '原文と推敲案を比較します。本文は変更しません。',
  'prepublish-check':
    '誤記や重複の候補を投稿前に確認します。投稿を止める判定はしません。',
  'analytics-copilot':
    '7日間の閲覧数と、第1話の表現についての仮説を分けて読みます。',
  'reader-dropoff-analysis':
    '7日間の継続記録と、第1話から続きを読みたくなる手掛かりを確認します。',
  'target-reader-analysis':
    '30日間の新規・再訪別の継続率を比較します。読者の属性は推測しません。',
  'natural-search-ai': '「冒険」という条件に合う根拠を公開情報から探します。',
  'discovery-assistant':
    '「架空の門」を手掛かりに、候補の異なる魅力を公開情報で見比べます。',
  'who-is-this-character': '既読の第1話から「凛」が登場する箇所を抜粋します。',
  'spoiler-safe-recap':
    '既読の第1話を原文順に振り返ります。飛ばした未読話は含みません。',
  'spoiler-safe-glossary':
    '既読の第1話で使われた用語と原文を対にして確認します。',
  'thumbnail-coordinator':
    '公式の背景や本、装飾を組み合わせた見本を確認します。画像生成や保存は行いません。',
  'title-synopsis-ab':
    '作品のタイトルとあらすじの候補を組ごとに比較します。公開テストは行いません。',
  'comment-summary':
    '公開コメント1件の反応を引用で整理します。読者全体の評価には使えません。',
  'comment-reply-assistant':
    '公開コメント1件への返信を下書きします。送信前にご自身で確認してください。',
  'spoiler-comment-detection':
    '既読の第1話を基準にコメント1件を照合し、未読の内容を伏せて注意を表示します。',
  'author-growth-report':
    '全作品の継続率を7日ごとに比較します。改善の証明には使えません。',
  'comment-moderation':
    '確認済みのコメント抜粋と規約を照合します。処分は前後の文脈も確認して判断してください。',
  'report-triage':
    '未処理・確認中の通報を取得順に最大12件表示します。優先順位は付けません。',
  'abuse-analysis':
    '有効・確認済みの兆候を取得順に最大12件表示します。処分は行いません。',
  'classification-anomaly':
    '現分類と候補を本文紹介の根拠で比較します。分類は変更しません。',
  'policy-risk-review':
    '確認済みの本文抜粋と条項を照合します。発言者と文脈も確認してください。',
  'inquiry-assistant':
    '匿名化した問い合わせから種別と案内の根拠を確認します。対応の確約や送信は行いません。',
  'official-faq-assistant':
    '「投稿」に関する公式ヘルプの該当箇所を抜粋します。',
  'error-log-summary':
    '1日分の障害を件数の多い順に最大5区分表示します。生ログは表示しません。',
  'kpi-anomaly':
    '7日間の指標を前期間と比較します。両期間とも50件以上の項目が対象です。',
  'art-generation': '1024×1024・低画質・PNG 1枚。画面を閉じると見本は消えます。'
};
const notes = 'story-notes.html';
const image = 'art-generation';
const labels = {
  'story-notes.html': '創作ノート',
  'episode-edit.html': '話の編集',
  'novel-edit.html': '作品編集',
  'analytics.html': 'アクセス分析',
  'novel.html': '作品コメント',
  'episode.html': '読書',
  'search.html': '作品検索',
  'admin-reports.html': '通報管理',
  'admin-inquiries.html': 'お問い合わせ',
  'admin-analytics.html': '詳細分析',
  'admin-trust-safety.html': 'Trust & Safety'
};
const rows = catalog();
const screens = new Map(rows.map((r) => [r.key, r]));
export const pages = Object.entries(labels).map(([screen, label]) => ({
  screen,
  label,
  href:
    '/' + screen + (screen === notes ? '?novel_id=' + LOCAL_DRAFT.workId : '')
}));
guard(
  screens.size === 33 && rows.every((r) => Object.hasOwn(labels, r.screen))
);
export function pageInputs(screen) {
  guard(Object.hasOwn(labels, screen));
  return rows
    .filter((r) => r.screen === screen)
    .map(({ key, label, fixture }) => ({
      key,
      label:
        {
          'target-reader-analysis': '新規・再訪の継続率比較',
          'author-growth-report': '作者全体の継続率推移',
          'reader-dropoff-analysis': '第1話からの継続と見直し',
          'kpi-anomaly': '主要指標の変動確認',
          'error-log-summary': 'サムネイル障害の件数',
          'spoiler-safe-glossary': '既読の用語と用例'
        }[key] || label,
      fixture,
      hint: hints[key],
      rights: key === image,
      source: fixture
        ? '隔離された合成データのみ'
        : key === image
          ? '青い花と灯台。架空の風景。'
          : key === 'thumbnail-coordinator'
            ? '灯台のある村・公式の表紙素材（幻想）'
            : key === 'title-synopsis-ab'
              ? '灯台のある村・作品情報'
              : '灯台のある村・第1話'
    }));
}
export function resolveLocalInput(body) {
  const row = screens.get(body?.featureKey);
  guard(row && row.screen !== notes);
  const { key, screen, fixture } = row;
  const expected = { action: 'prepare-input', screen, featureKey: key };
  if (key === image) expected.rightsConfirmed = true;
  guard(isDeepStrictEqual(body, expected));
  if (fixture) return fixtureRequest(key);
  if (key === image)
    return { featureKey: key, selection: coverSelection(body.rightsConfirmed) };
  if (key === 'prepublish-check')
    return {
      featureKey: key,
      selection: ownerRequest('writing-assistant').selection
    };
  return ownerRequest(key);
}

// One local process binds to exactly one verified Auth session. A new launch
// starts a new read-only window; previous one-shot receipts never grant access.
export function ownerWindow(actor, expiresAt, now = Date.now) {
  const until = () =>
    typeof expiresAt === 'function' ? expiresAt() : expiresAt;
  const consumed = new Set();
  let session,
    pending,
    stopped = false,
    busy = false;
  const id = randomUUID();
  const verify = (identity, state) => {
    guard(
      !stopped &&
        now() < until() * 1000 &&
        identity.user.id === actor &&
        identity.sessionId &&
        (!session || session === identity.sessionId) &&
        Number.isSafeInteger(state.remaining) &&
        state.remaining >= 0 &&
        state.remaining <= 824468322 &&
        Number.isSafeInteger(state.prior) &&
        state.prior + state.remaining === 1495982900 &&
        state.used.size === 33 &&
        rows.every((r) => state.used.has(r.key))
    );
    session = identity.sessionId;
  };
  return {
    verify,
    halt() {
      stopped = true;
      pending = undefined;
    },
    active: () => !stopped && now() < until() * 1000,
    prepared(identity, state, key, digest) {
      verify(identity, state);
      guard(
        !busy && pending && pending.key === key && pending.digest === digest
      );
      return structuredClone(pending);
    },
    stop(identity) {
      guard(
        identity.user.id === actor &&
          !!session &&
          identity.sessionId === session
      );
      stopped = true;
      pending = undefined;
    },
    // Server only. A durable reservation and dispatch claim are still required.
    admit(identity, state, sha, grant) {
      verify(identity, state);
      guard(!busy && pending);
      const { key, digest } = pending;
      const sample = pending.request.selection?.sample;
      if (evaluationMode) {
        guard(sample && !consumed.has(key + '#' + sample));
        consumed.add(key + '#' + sample);
      }
      pending = undefined;
      const hash = checkContinuation(
        grant,
        identity,
        state,
        sha,
        key,
        digest,
        now()
      );
      const slot = key + '/' + grant.ordinal;
      guard(!consumed.has(hash) && !consumed.has(slot));
      consumed.add(hash);
      consumed.add(slot);
      return hash;
    },
    async prepare(identity, state, request, read) {
      verify(identity, state);
      guard(!busy && screens.has(request.featureKey));
      busy = true;
      pending = undefined;
      try {
        if (evaluationMode)
          guard(
            !consumed.has(request.featureKey + '#' + request.selection?.sample)
          );
        const result = await read();
        verify(identity, state);
        guard(/^[a-f0-9]{64}$/.test(result.requestHash));
        // A fresh handle pins this input. It grants no permission on its own.
        const digest = createHash('sha256')
          .update(
            JSON.stringify([
              id,
              session,
              request.featureKey,
              randomUUID(),
              result.requestHash
            ])
          )
          .digest('hex');
        if (result.insufficient) return digest;
        if (isLocalAggregate(request.featureKey)) {
          guard(result.aggregateDisplay);
          return digest;
        }
        pending = {
          key: request.featureKey,
          digest,
          request: structuredClone(request),
          inputHash: result.requestHash,
          synthetic: result.synthetic
        };
        return digest;
      } finally {
        busy = false;
      }
    }
  };
}

export async function prepareLocalInput(
  request,
  { ctx, nonce, service, active }
) {
  const key = request.featureKey;
  const row = screens.get(key);
  guard(active() && row);
  const check = () => guard(active());
  let result, aggregateDisplay, insufficient;
  const synthetic = row.fixture
    ? { actor: randomUUID(), binding: randomUUID(), nonce: randomUUID() }
    : undefined;
  if (key === image) {
    const art = createOfflineArtReview({
      ownerReader: ctx.owner,
      reviewImage: () => guard(false)
    });
    result = await art.prepare(request.selection, nonce);
  } else {
    const sample = evaluationMode
      ? evaluationSource(await readEvaluation(service), request, check)
      : null;
    if (sample?.suppressed) {
      await ctx.check();
      await ctx.fixture();
      check();
      return {
        requestHash: sample.requestHash,
        aggregateDisplay: sample.suppressed
      };
    }
    const { readers, auth } =
      sample ||
      (row.fixture
        ? fixtureSource(
            key,
            await verifyFixtureAnchor(service),
            check,
            synthetic
          )
        : { readers: { owner: ctx.owner }, auth: { token: nonce } });
    check();
    const flow = createOfflineConnectedReview(readers).openSession(
      request,
      auth,
      active
    );
    try {
      result = await flow.prepare();
      insufficient = insufficientMaterial(key, result.prompt);
      if (isLocalAggregate(key)) {
        check();
        await ctx.check();
        aggregateDisplay = await readLocalAggregate(flow, key, result);
      }
    } finally {
      flow.close();
    }
  }
  check();
  await ctx.check();
  await ctx.fixture();
  check();
  return {
    requestHash: result.requestHash,
    synthetic,
    ...(insufficient ? { insufficient } : {}),
    ...(aggregateDisplay ? { aggregateDisplay } : {})
  };
}
