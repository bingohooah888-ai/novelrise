// Fixed synthetic cases for the loopback host only. No public adapter, live
// admin capability, browser-supplied IDs, grading files or model credentials.
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { AI_TEXT_CONTRACTS } from '../api/_lib/ai/offline-connected-review.js';
import { verifyFixtureAnchor } from './owner-trial-fixtures.mjs';
import {
  prepareOfflineEvidencePrompt,
  reviewOfflineEvidenceResponse
} from '../api/_lib/ai/offline-evidence-review.js';
const evidence = [prepareOfflineEvidencePrompt, reviewOfflineEvidenceResponse];
import {
  prepareOfflineCommentPrompt,
  reviewOfflineCommentResponse
} from '../api/_lib/ai/offline-comment-review.js';
const comment = [prepareOfflineCommentPrompt, reviewOfflineCommentResponse];
import {
  projectTargetReaderAggregates,
  prepareOfflineAggregatePrompt,
  reviewOfflineAggregateResponse
} from '../api/_lib/ai/offline-aggregate-review.js';
const aggregate = [
  prepareOfflineAggregatePrompt,
  reviewOfflineAggregateResponse
];
import {
  prepareOfflineSelectionPrompt,
  reviewOfflineSelectionResponse
} from '../api/_lib/ai/offline-selection-review.js';
const selection = [
  prepareOfflineSelectionPrompt,
  reviewOfflineSelectionResponse
];
import {
  prepareOfflinePolicyPrompt,
  reviewOfflinePolicyResponse
} from '../api/_lib/ai/offline-policy-review.js';
const policy = [prepareOfflinePolicyPrompt, reviewOfflinePolicyResponse];
const hashes = {
  admin: 'cf512f0d3cc277d004e19223361fb2c2bb13413d16adcce7c0fd7897c77878e0',
  community: '2e1d206ac5a09eec49ac766e536c68562674ea33933e8a7aa04ae753d4d84c3c',
  F: 'e64e079e9fa602ce7a1bbaa9513494c27ff7edc8d279e6bc10bcfe25f4a66142',
  M: 'bdf4c8a820d198ea7afed3d43984f289dc26fd90eae331be30160b734ad99259',
  R: '0ae2972ce6ff9b25e18dac49f88fd479cf622056d5c3d9af753ab364a22399f0'
};
const cases = {
  'novel-bible': ['F1'],
  'virtual-beta-reader': ['R1+2'],
  'analytics-copilot': ['F1'],
  'reader-dropoff-analysis': ['F1'],
  'writing-assistant': ['R1'],
  'work-analysis': ['M1+2+3'],
  'character-consistency': ['F1+7', 'F2+8+11'],
  'timeline-foreshadowing': ['F3+4+6', 'F9+10', 'F1+13', 'F6+12'],
  'publishing-preparation': ['M1+4+8'],
  'prepublish-check': ['F5', 'F14', 'R1'],
  'who-is-this-character': ['M1+2+3'],
  'spoiler-safe-recap': ['M1+2+3'],
  'spoiler-safe-glossary': ['F1+2'],
  'title-synopsis-ab': ['F 書誌'],
  'comment-summary': ['C1–5'],
  'comment-reply-assistant': ['C3'],
  'natural-search-ai': ['検索8件'],
  'discovery-assistant': ['推薦8件'],
  'comment-moderation': ['規約例1', '規約例2'],
  'policy-risk-review': ['規約例3', '規約例4'],
  'classification-anomaly': ['分類例1', '分類例4'],
  'inquiry-assistant': ['問合せ7'],
  'official-faq-assistant': ['FAQ2件'],
  'target-reader-analysis': ['新規・再訪'],
  'author-growth-report': ['前週と今週'],
  'spoiler-comment-detection': ['F2まで既読'],
  'report-triage': ['通報'],
  'abuse-analysis': ['観測信号'],
  'error-log-summary': ['タイムアウト'],
  'kpi-anomaly': ['主要指標']
};
const guard = (ok) => {
  if (!ok) throw Error('LOCAL_EVALUATION_DENIED');
};
export const evaluationMode = process.env.NOVELIGHT_OWNER_EVALUATION === 'NL30';
export function evaluationItems(items) {
  return items.flatMap((item) =>
    (cases[item.key] || []).map((sample) => ({
      ...item,
      sample,
      hint: '隔離済みの架空資料のみ。実作品・実読者情報は使いません。',
      source:
        '実用評価　' +
        (sample === 'F 書誌'
          ? '折り目の水都・タイトルと紹介文のみ'
          : sample === 'F2まで既読'
            ? '折り目の水都・第2話まで既読'
            : sample
                .replace(
                  /^([FMR])(?=\d)/,
                  (_, id) =>
                    ({
                      F: '折り目の水都 ',
                      M: '十二枚目の星図 ',
                      R: '予報にない十一秒 '
                    })[id] + '第'
                )
                .replace(/(\d(?:\+\d+)*)$/, (v) =>
                  /^[FMR]\d/.test(sample) ? v + '話' : v
                ))
    }))
  );
}
export function evaluationRequest(body, items) {
  const { screen, featureKey, sample } = body;
  guard(
    isDeepStrictEqual(body, {
      action: 'prepare-input',
      screen,
      featureKey,
      sample
    }) &&
      evaluationItems(items).some(
        (x) => x.key === featureKey && x.sample === sample
      )
  );
  return { featureKey, selection: caseSelection(featureKey, sample) };
}
function caseSelection(key, sample) {
  return ['report-triage', 'abuse-analysis'].includes(key) ? {} : { sample };
}
const hash = (s) => createHash('sha256').update(s).digest('hex');
export async function readEvaluation(service, scope = null) {
  await verifyFixtureAnchor(service, scope);
  const { data, error } = await service
    .from('episodes')
    .select('user_id,episode_number,title,content')
    .eq('novel_id', 7074)
    .eq('status', 'draft')
    .is('scheduled_publish_at', null)
    .is('first_published_at', null)
    .in('episode_number', [301, 302, 303, 304, 305])
    .order('episode_number');
  guard(!error && data?.length === 5);
  return Object.fromEntries(
    Object.entries(hashes).map(([name, digest], i) => {
      const row = data[i];
      guard(
        row.episode_number === 301 + i &&
          row.title === 'NL30-' + name &&
          hash(row.user_id) ===
            '1053814b84ff4e2e98fe1ab20f90b48485745de9b1dc2ff8c97b46368336c816' &&
          hash(row.content) === digest
      );
      return [name, JSON.parse(row.content)];
    })
  );
}
const author = {
  synthetic: true,
  principal: { id: 'SYNTHETIC_OWNER' },
  novel: { id: 1, user_id: 'SYNTHETIC_OWNER', publiclyVisible: true }
};
const reader = { synthetic: true, principal: { id: 'SYNTHETIC_READER' } };
const admin = {
  synthetic: true,
  principal: { id: 'SYNTHETIC_ADMIN', isAdmin: true }
};
function manuscript(work, ids) {
  return {
    ...author,
    now: new Date('2026-12-30T00:00:00Z'),
    episodeIds: ids,
    episodes: ids.map((id) => {
      const row = work.episodes.find((e) => e.id === id);
      guard(row);
      return {
        ...row,
        novel_id: 1,
        order_index: id,
        episode_number: id,
        status: 'published',
        publiclyVisible: true
      };
    })
  };
}
function project(db, key, sample) {
  const { community: c, admin: a, F } = db;
  const [current, prev] = c.stats;
  const rows = c.catalog;
  guard(rows.every((r) => !c.exclude.some((x) => x.novelId === r.novelId)));
  const index = Number(sample.at(-1)) - 1;
  switch (key) {
    case 'title-synopsis-ab':
      return [
        evidence,
        {
          ...author,
          metadata: { novelId: 1, title: F.title, description: F.description }
        }
      ];
    case 'comment-summary':
    case 'comment-reply-assistant': {
      const comments = c.comments.filter(
        (r) =>
          r.can_moderate === true &&
          r.is_hidden === false &&
          r.is_spoiler === false
      );
      return [
        comment,
        {
          ...author,
          comments,
          ...(key === 'comment-summary'
            ? { commentIds: comments.map((r) => r.id) }
            : { commentId: '3' })
        }
      ];
    }
    case 'natural-search-ai':
      return [
        selection,
        {
          ...reader,
          snapshot: { query: c.queries[0], genre: '', tags: [], rows }
        }
      ];
    case 'discovery-assistant':
      return [selection, { ...reader, query: c.queries[1], rows }];
    case 'classification-anomaly':
      return [selection, { ...admin, snapshot: a.classification[index] }];
    case 'comment-moderation':
      return [
        policy,
        {
          ...admin,
          policy: a.policy,
          comment: { id: '1', body: a.subjects[index], visible: true }
        }
      ];
    case 'policy-risk-review':
      return [
        policy,
        {
          ...admin,
          policy: a.policy,
          subject: { id: '1', body: a.subjects[index] }
        }
      ];
    case 'inquiry-assistant':
      return [selection, { ...admin, topics: a.topics, snapshot: a.inquiry }];
    case 'official-faq-assistant':
      return [
        selection,
        { ...admin, topics: a.topics, query: '予約一覧の確認方法' }
      ];
    case 'report-triage':
      return [
        aggregate,
        {
          ...admin,
          snapshot: a.reports
            .filter((r) => r.status === 'open')
            .map((r) => ({ id: r.id, category: r.reason, status: 'new' }))
        }
      ];
    case 'abuse-analysis':
      return [aggregate, { ...admin, snapshot: a.signals }];
    case 'kpi-anomaly':
      return [aggregate, { ...admin, snapshot: { days: 7, rows: a.kpis } }];
    case 'error-log-summary':
      return [
        aggregate,
        {
          ...admin,
          days: 1,
          rows: [
            {
              service: 'thumbnail-render',
              failureClass: 'timeout',
              count: a.logs
                .filter(([k]) => k === 'timeout')
                .reduce((n, r) => n + r[1], 0)
            }
          ]
        }
      ];
    case 'author-growth-report':
      return [
        aggregate,
        {
          ...author,
          snapshot: {
            authorId: author.principal.id,
            days: current.days,
            current_first_episode_reads_10s: current.first_episode_reads_10s,
            current_continued_to_episode_2: current.continued_to_episode_2,
            previous_first_episode_reads_10s: prev.first_episode_reads_10s,
            previous_continued_to_episode_2: prev.continued_to_episode_2
          }
        }
      ];
    case 'target-reader-analysis':
      return [
        aggregate,
        {
          ...author,
          snapshot: {
            novelId: 1,
            days: current.days,
            groups: c.segments.map(([k, started, continued]) => ({
              group: k + '_to_work',
              started,
              continued
            }))
          }
        }
      ];
    case 'spoiler-comment-detection':
      return [
        comment,
        {
          ...manuscript(F, [1, 2, 13]),
          ...reader,
          progress: { completedEpisodeIds: c.history[2].completedEpisodeIds },
          comments: c.comments
            .filter((r) => !r.is_hidden)
            .map(({ id, body }) => ({ id, body, novelId: 1, visible: true })),
          references: [{ id: '1', episodeId: '13', term: '九番舟' }]
        }
      ];
    default: {
      const work = db[sample[0]],
        ids = sample.slice(1).split('+').map(Number);
      const x = manuscript(work, ids);
      if (key === 'analytics-copilot' || key === 'reader-dropoff-analysis')
        return [aggregate, { ...x, plan: 'standard', snapshot: current }];
      if (AI_TEXT_CONTRACTS[key].reader === 'readerEvidence') {
        const h = c.history.find(
          (r) =>
            r.work === work.id && r.reader === (work.id === 'M' ? 'A' : 'C')
        );
        guard(
          ids.every(
            (id) =>
              h.completedEpisodeIds.includes(id) && !h.partial.includes(id)
          )
        );
        Object.assign(x, reader, {
          progress: { completedEpisodeIds: h.completedEpisodeIds }
        });
        if (key === 'who-is-this-character') x.characterName = '泉';
      }
      return [evidence, x];
    }
  }
}

// Synthetic principals above are data for the pure validators only. The
// authenticating owner, live scope, reservation and ledger stay with the host.
export function evaluationSource(db, request, check) {
  const { featureKey: key } = request;
  const sample = request.selection.sample ?? cases[key]?.[0];
  guard(
    Object.hasOwn(cases, key) &&
      cases[key].includes(sample) &&
      isDeepStrictEqual(request, {
        featureKey: key,
        selection: caseSelection(key, sample)
      })
  );
  check();
  const [[prepare, review], input] = project(db, key, sample);
  if (
    key === 'target-reader-analysis' &&
    projectTargetReaderAggregates(input).kind === 'insufficient_aggregate'
  )
    return {
      suppressed:
        '比較に必要な人数に満たないため、両群の集計を非表示にしました。',
      requestHash: hash(JSON.stringify(input.snapshot))
    };
  const name = AI_TEXT_CONTRACTS[key].reader;
  const auth = input.principal.isAdmin
    ? { req: {}, res: {} }
    : { token: 'synthetic-only' };
  const adapter = {
    prepare() {
      check();
      const result = prepare(key, input);
      guard(
        Buffer.byteLength(result.prompt.system + result.prompt.user) + 1024 <=
          36000
      );
      return result;
    },
    review(...args) {
      check();
      return review(key, input, args.at(-1));
    }
  };
  return { auth, readers: { [name]: adapter } };
}
