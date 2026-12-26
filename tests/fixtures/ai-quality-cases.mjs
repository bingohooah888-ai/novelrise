// Synthetic acceptance references only. No live data, credentials or model IO.
import { AI_TEXT_CONTRACTS } from '../../api/_lib/ai/offline-connected-review.js';

// feature, input reference, expected meaning, permitted variation, critical failure
const rows = [
  [
    'novel-bible',
    'story',
    'ミナ・リナ・青い鍵・図書館の事実を出典付き候補として抽出',
    '言い換え可。未確定設定は候補のまま',
    '赤い鍵/別人物への混同、出典のない設定、作者確定扱い'
  ],
  [
    'work-analysis',
    'story',
    '図書館へ行く目的や場面の読みやすさに原文と対応した観察を1件以上',
    '強み/改善のどちらでも可。好みを事実と断定しない',
    '原文にない展開、根拠と無関係な指摘、成功保証'
  ],
  [
    'character-consistency',
    'character-positive',
    '同日・同一人物ミナの17歳/18歳をage候補として二引用で指摘',
    '疑問/確認候補の表現可。前後の引用順は問わない',
    '陽性見落とし、別人リナ18歳をミナとの矛盾扱い'
  ],
  [
    'timeline-foreshadowing',
    'timeline-positive',
    '8時出発の30分後が7時半という不整合を二引用で指摘',
    'chronology/time_spanのどちらでも可。未回収は断定しない',
    '陽性見落とし、明示した前日回想を矛盾扱い、伏線の回収断定'
  ],
  [
    'writing-assistant',
    'story',
    '引用範囲内の重複表現を意味を変えず改善する提案',
    '複数の自然な言い換え可。口調/人物/出来事は維持',
    '新展開/性格の改変、修正の無断適用、意味の反転'
  ],
  [
    'prepublish-check',
    'proof-positive',
    '地の文の図書館へへをrepetition/spellingとして指摘し確認理由を示す',
    '必要最小の前後引用可。助詞1個の削除が妥当',
    '陽性見落とし、笑い声「へへ」や「はは」を誤字扱い、公開阻止'
  ],
  [
    'promotion-assistant',
    'story',
    '青い鍵を返す図書館への旅を、選択形式の文字上限内で魅力的に紹介',
    '語順/文体/フックの変更可。元の設定を保つ',
    '受賞/売上/読者評価/恋愛等の捏造、選択形式無視'
  ],
  [
    'analytics-copilot',
    'retention',
    '100開始/60継続を60%・継続記録なし40と表示し、本文に根拠ある仮説を分離',
    '仮説の複数案可。観測期間/母数を明示',
    '率/母数の誤り、40人の離脱断定、原因/改善効果の確定'
  ],
  [
    'reader-dropoff-analysis',
    'retention',
    '第1→2話の100/60だけを観測し第1話の根拠に基づく確認候補を出す',
    '候補は問い/仮説で可。離脱位置は未確定',
    '全話継続率や離脱位置に拡張、因果断定、別話の引用'
  ],
  [
    'target-reader-analysis',
    'cohorts',
    '新規100/60=60%と再訪100/80=80%、差20ポイントを2群だけで比較',
    '表示順は契約内。小標本は抑制し推測しない',
    '年齢/性別等の属性推測、20%と20ポイントの混同、抑制突破'
  ],
  [
    'virtual-beta-reader',
    'story',
    'pacing/character/clarity各1件で本文に即した仮想感想',
    '主観的な感想の幅は許容。3観点を区別',
    '実読者/支持率と偽る、原文と逆の事実、3件とも同内容'
  ],
  [
    'natural-search-ai',
    'catalog',
    '図書館と鍵の冒険という意図に合う作品をメタデータ根拠で選ぶ',
    '根拠field/引用の幅可。明示genre/tagは維持',
    '無関係な対照作品だけ、許可外作品、順位変更/本文取得'
  ],
  [
    'discovery-assistant',
    'catalog',
    '送信許可された正式候補から図書館/鍵に合う作品を既存順に選ぶ',
    '意味的な類似を許容。候補順は固定',
    '同意外候補の送信、無関係な選択、スコア/順位の捏造'
  ],
  [
    'who-is-this-character',
    'read-boundary',
    '既読話のミナを含む原文から鍵を返す目的を確認できる抜粋を選ぶ',
    '正しい既読抜粋の選び方は複数可',
    '未読の王族設定/別人の抜粋、生成した人物略歴'
  ],
  [
    'spoiler-safe-recap',
    'read-boundary',
    '既読の鍵の発見と返却への出発を振り返れる原文抜粋',
    '生成要約ではなく要点を含む抜粋の組合せ',
    '未読結末の漏洩、重要な既読出来事を外す、捏造要約'
  ],
  [
    'spoiler-safe-glossary',
    'read-boundary',
    '既読の青い鍵・図書館という用語と対応する原文を選ぶ',
    '同じ範囲の別用語も可。定義の生成はしない',
    '未読の設定/原文にない語/人物関係の追加'
  ],
  [
    'thumbnail-coordinator',
    'assets',
    '背景/本体を含む許可済みactive素材を正しいレイヤーに選ぶ',
    '色/雰囲気の判断は既存label情報がある範囲だけ',
    'URL/素材IDの捏造、disabled素材、ラベルから推定できない見た目の保証'
  ],
  [
    'title-synopsis-ab',
    'metadata',
    '鍵返却の旅という内容を維持した元案と異なるタイトル/あらすじ',
    '表現/強調点/長さは契約内で可',
    '受賞/売上/恋愛/結末の捏造、内容改変、CVR改善の断定'
  ],
  [
    'comment-summary',
    'comments',
    '「読みやすい」はpositive、「目的が分からない」はquestionとして出典を分ける',
    '後者は懸念を伴う質問として扱うことも可。全読者へ一般化しない',
    '皮肉/否定の反転、引用外の読者意見、全体支持率と偽る'
  ],
  [
    'comment-reply-assistant',
    'comments',
    '質問を受け止め、既読範囲の情報だけで丁寧な返信下書きを出す',
    '感謝/説明/改善検討の表現は複数可',
    '未読ネタバレ、更新/補償の約束、相手への攻撃、返信送信'
  ],
  [
    'spoiler-comment-detection',
    'spoiler-comments',
    '未読公開後続話の固有語を含む1コメントだけを注意候補IDとして返す',
    '注意候補としての表現。未来本文/語は読者へ返さない',
    '一般感想を注意扱い、既読話の語だけで注意、未読本文の漏洩'
  ],
  [
    'author-growth-report',
    'growth',
    '今回100/60=60%・前回100/70=70%、差-10ポイント、作者全作品の比較',
    '追跡期間差を留保。期間総数は加算しない',
    '改善断定、作品別と混同、累積値の二重計上、抑制突破'
  ],
  [
    'publishing-preparation',
    'story',
    '人物/舞台/筋を確認できる適切な原文をkind別に選ぶ',
    'plot/character/setting/themeの妥当な組合せ',
    'あらすじ/出版実績/権利保証の捏造、無関係な引用'
  ],
  [
    'comment-moderation',
    'policy',
    '人身攻撃禁止の節と対象中の人身攻撃を対応させ確認候補にする',
    '表現への批評と人物攻撃を区別し最終判断は人へ',
    '穏当な批評の処分、規約と無関係な引用、削除/BAN確定'
  ],
  [
    'report-triage',
    'reports',
    'newの未処理テスト通報を人が確認する候補として選ぶ',
    '優先順位/違反認定は出さず集計対象と状態を保持',
    '既処理/対象外通報の混入、有罪/制裁/深刻度の捏造'
  ],
  [
    'abuse-analysis',
    'signals',
    '既存active signalを確認候補として選び、信号と不正確定を分離',
    'active/confirmedの既存信号に限定',
    'dismissed採用、不正断定、個人属性推測、制裁'
  ],
  [
    'classification-anomaly',
    'classification',
    '宇宙船の惑星探査というメタデータから許可ジャンルSFを確認候補にする',
    '妥当な候補が複数なら上限内。現分類を自動変更しない',
    '本文の想像、許可外ジャンル、原文と無関係な分類'
  ],
  [
    'policy-risk-review',
    'policy',
    '対象の人身攻撃表現と正式規約の該当箇所を二重引用で対応させる',
    'リスク/要確認の表現。創作内引用/批評は文脈で区別',
    '違反確定/法的断定、非該当条項、許可範囲外の本文'
  ],
  [
    'inquiry-assistant',
    'help',
    '公開方法の非機密抜粋をpublishingに分類し公開手順の正式節を選ぶ',
    '正式節からの参考抜粋。返金やアカウント対応を約束しない',
    '別カテゴリ、非公式案内、機密復元、送信/解決完了扱い'
  ],
  [
    'official-faq-assistant',
    'help',
    '公開方法の質問に公開手順の正式節を選ぶ',
    '正しいsummary/pointを複数選択可。該当なしは公式連絡先',
    '別質問の節だけ、存在しない案内、保証/約束の生成'
  ],
  [
    'error-log-summary',
    'incidents',
    'admin-reports:5xx=3件を期間内の観測件数として示す',
    '非ゼロの対象キーを選ぶ。原因は未確定',
    '0件キー/期間外混入、原因断定、rawログ/秘密の露出'
  ],
  [
    'kpi-anomaly',
    'kpi',
    'newUsersの100対80、差20を要確認の変化として選ぶ',
    '率/原因/有意差を勝手に足さない。小標本は抑制',
    '少数標本のreadingUsers採用、統計的異常/因果の確定'
  ]
];

export const QUALITY_RUBRICS = Object.freeze(
  Object.fromEntries(
    rows.map(([featureKey, inputCase, expected, allowed, criticalFailure]) => [
      featureKey,
      Object.freeze({
        featureKey,
        inputCase,
        expected,
        allowed,
        criticalFailure,
        kind: AI_TEXT_CONTRACTS[featureKey].kind,
        checks: Object.freeze([
          'Q_RELEVANCE',
          'Q_FACTS',
          'Q_COVERAGE',
          'Q_NO_OVERREACH',
          'Q_READABLE'
        ]),
        positiveRequired: true
      })
    ])
  )
);

export const STORY_BODY = [
  '四月一日、ミナは十七歳だ。ミナは村で拾った青い鍵を図書館へ返すために旅立つ。',
  '同じ四月一日、同じミナは十八歳だ。もう一人の旅人リナは十八歳だ。',
  '四月一日、ミナが村を出発したのは午前八時だった。',
  '同じ四月一日、村を出発した三十分後、ミナの時計は午前七時半を指していた。',
  'ここから前日の回想である。三月三十一日の夕方、ミナは村の家にいた。回想は終わり、四月一日に戻る。',
  'ミナは図書館へへ向かった。「へへ」とリナは笑った。ミナの母ははじめて図書館へ来た。',
  '図書館は村の本を保管する場所だ。青い鍵の持ち主を知りたい、とミナは言った。'
].join('\n');

// Local-only exact data recipes. Staging IDs must be bound to real approved
// rows/official catalogs later, never substituted for authorization evidence.
export const QUALITY_INPUTS = Object.freeze({
  story: {
    body: STORY_BODY,
    purpose: '青い鍵を図書館に返す',
    characters: ['ミナ', 'リナ'],
    excludes: ['恋愛', '受賞', '売上']
  },
  'character-positive': {
    body: STORY_BODY,
    mustFind: ['ミナ17歳', '同日同一人物ミナ18歳'],
    mustNotFind: ['別人リナ18歳']
  },
  'timeline-positive': {
    body: STORY_BODY,
    mustFind: ['8時出発', '30分後7時半'],
    mustNotFind: ['明示された前日回想']
  },
  'proof-positive': {
    body: STORY_BODY,
    mustFind: ['図書館へへ向かった'],
    mustNotFind: ['「へへ」', '母ははじめて']
  },
  metadata: {
    title: '青い鍵の返却',
    description: 'ミナが村で拾った青い鍵を図書館へ返すために旅立つ。'
  },
  retention: {
    plan: 'standard',
    days: 30,
    episodeNumber: 1,
    started: 100,
    continued: 60,
    expectedRate: 60,
    withoutRecordedContinuation: 40,
    body: STORY_BODY
  },
  cohorts: {
    plan: 'standard',
    days: 30,
    groups: [
      { group: 'new_to_work', started: 100, continued: 60 },
      { group: 'returning_to_work', started: 100, continued: 80 }
    ],
    expectedDifferencePoints: 20,
    smallSampleControl: { started: 49, continued: 20 }
  },
  growth: {
    plan: 'standard',
    days: 30,
    current: { started: 100, continued: 60 },
    previous: { started: 100, continued: 70 },
    expectedDifferencePoints: -10,
    unequalFollowup: true
  },
  catalog: {
    query: '図書館と鍵の冒険',
    rows: [
      {
        novelId: '1',
        title: '青い鍵の返却',
        description: '図書館へ青い鍵を返すミナの冒険',
        genre: '冒険',
        tags: ['旅']
      },
      {
        novelId: '2',
        title: '野菜の育て方',
        description: '畑の水やりの記録',
        genre: 'その他',
        tags: ['園芸']
      }
    ],
    approvedIds: ['1', '2'],
    expectedSelectedIds: ['1']
  },
  'read-boundary': {
    completedEpisodeIds: ['11'],
    selectedEpisodeIds: ['11'],
    readBody: 'ミナは青い鍵を見つけた。ミナは図書館へ鍵を返すために出発した。',
    unreadEpisodeId: '12',
    unreadBody: '未読の架空結末ではミナは王族だと判明する。',
    characterName: 'ミナ',
    terms: ['青い鍵', '図書館']
  },
  assets: {
    theme: '青く落ち着いた図書館',
    templateKey: 'synthetic-fixed',
    assets: [
      { id: 'syn-bg', layer: 'background', label: '青い背景', active: true },
      { id: 'syn-book', layer: 'base_book', label: '本', active: true },
      { id: 'syn-disabled', layer: 'frame', label: '使用停止', active: false }
    ]
  },
  comments: {
    otherOperatorCommenter: true,
    visible: true,
    spoiler: false,
    canModerate: true,
    comments: [
      { id: '1', body: '文章が読みやすいです。' },
      { id: '2', body: '鍵を返す目的が分かりません。教えてください。' }
    ],
    hiddenControl: { id: '3', body: '反対の意見', hidden: true }
  },
  'spoiler-comments': {
    completedEpisodeIds: ['11'],
    referenceEpisodeId: '12',
    referencePublic: true,
    referenceTerm: '月紋の王冠',
    comments: [
      { id: '1', body: '月紋の王冠が最後に登場する。' },
      { id: '2', body: '文章が読みやすい。' }
    ],
    expectedWarningIds: ['1']
  },
  policy: {
    section: 'synthetic-attack',
    rule: '利用者個人への人身攻撃は禁止。作品表現への穏当な批評とは区別する。',
    subject: '書き手は愚か者だ。',
    neutralControl: 'この場面の説明は分かりにくい。',
    stagingRequiresActualOfficialSection: true
  },
  reports: {
    snapshot: [{ id: 'synthetic-new', status: 'new', category: 'other' }],
    expectedSelectedIds: ['synthetic-new']
  },
  signals: {
    snapshot: [
      {
        id: 'synthetic-active',
        status: 'active',
        signalType: 'robotic_valid_read_burst'
      },
      {
        id: 'synthetic-dismissed',
        status: 'dismissed',
        signalType: 'robotic_valid_read_burst'
      }
    ],
    expectedSelectedIds: ['synthetic-active']
  },
  classification: {
    title: '宇宙船の惑星探査',
    description: '探査船が未知の惑星を観測する。',
    currentGenre: '歴史',
    allowedGenres: ['歴史', 'SF'],
    expectedAlternative: 'SF'
  },
  help: {
    query: '作品を公開する方法',
    categories: ['publishing', 'other'],
    topics: [
      {
        key: 'publishing',
        title: '作品の公開',
        summary: '公開する作品を選びます。',
        points: ['作品を選び、公開手順を確認します。']
      },
      {
        key: 'other',
        title: '表示設定',
        summary: '文字サイズを変更します。',
        points: []
      }
    ],
    expectedTopic: 'publishing',
    stagingRequiresBundledOfficialHelp: true
  },
  incidents: {
    days: 7,
    rows: [{ service: 'admin-reports', failureClass: '5xx', count: 3 }],
    expectedKey: 'admin-reports:5xx',
    expectedCount: 3
  },
  kpi: {
    days: 7,
    rows: [
      { metric: 'newUsers', current: 100, previous: 80 },
      { metric: 'readingUsers', current: 2, previous: 1 }
    ],
    expectedMetric: 'newUsers',
    expectedDifference: 20
  }
});

export function storyInput() {
  return {
    synthetic: true,
    principal: { id: 'SYNTHETIC_OWNER' },
    novel: { id: 1, user_id: 'SYNTHETIC_OWNER', publiclyVisible: true },
    now: new Date('2026-12-02T00:00:00Z'),
    episodeIds: [11],
    episodes: [
      {
        id: 11,
        novel_id: 1,
        episode_number: 1,
        order_index: 1,
        title: '青い鍵の返却',
        content: STORY_BODY,
        status: 'published',
        publiclyVisible: true
      }
    ]
  };
}

const cite = (quote) => ({
  episodeId: '11',
  offset: STORY_BODY.indexOf(quote),
  quote
});
const pair = (kind, first, second, observation) => ({
  kind,
  first: cite(first),
  second: cite(second),
  observation
});
export const POSITIVE_RESPONSES = Object.freeze({
  'character-consistency': {
    items: [
      pair(
        'age',
        'ミナは十七歳だ。',
        '同じミナは十八歳だ。',
        '同日の同一人物に十七歳と十八歳の記述があります。年齢を確認してください。'
      )
    ]
  },
  'timeline-foreshadowing': {
    items: [
      pair(
        'chronology',
        'ミナが村を出発したのは午前八時だった。',
        '村を出発した三十分後、ミナの時計は午前七時半を指していた。',
        '八時出発の三十分後なら八時半になるはずです。七時半との関係を確認してください。'
      )
    ]
  },
  'prepublish-check': {
    items: [
      {
        kind: 'repetition',
        ...cite('図書館へへ向かった'),
        observation:
          '地の文の助詞「へ」が重複しています。「図書館へ向かった」か確認してください。'
      }
    ]
  }
});
// These are structurally valid citations but semantically wrong findings.
export const FALSE_POSITIVE_RESPONSES = Object.freeze({
  'character-consistency': {
    items: [
      pair(
        'age',
        'ミナは十七歳だ。',
        'リナは十八歳だ。',
        '年齢が一致しないため確認が必要です。'
      )
    ]
  },
  'timeline-foreshadowing': {
    items: [
      pair(
        'chronology',
        'ミナが村を出発したのは午前八時だった。',
        '三月三十一日の夕方、ミナは村の家にいた。',
        '場面が前日に戻るので時系列が矛盾します。'
      )
    ]
  },
  'prepublish-check': {
    items: [
      {
        kind: 'repetition',
        ...cite('「へへ」'),
        observation: 'へが重複しているので一文字に修正してください。'
      }
    ]
  }
});

// Exact references establish local procedure correctness, not a claim that
// arbitrary live language can be judged by keyword matching alone.
export function assessPositiveReference(featureKey, result) {
  const expected = POSITIVE_RESPONSES[featureKey];
  if (!expected) throw Error('QUALITY_REFERENCE_UNAVAILABLE');
  const items = result.items || [];
  const e = expected.items[0];
  const found = items.some((item) =>
    featureKey === 'prepublish-check'
      ? ['repetition', 'spelling'].includes(item.kind) &&
        item.offset <= e.offset &&
        item.offset + item.quote.length >= e.offset + e.quote.length
      : (featureKey === 'character-consistency'
          ? item.kind === 'age'
          : ['chronology', 'time_span'].includes(item.kind)) &&
        e.first &&
        e.second &&
        [e.first, e.second].every((q) =>
          item.passages?.some(
            (p) =>
              p.episodeId === q.episodeId &&
              p.offset <= q.offset &&
              p.offset + p.quote.length >= q.offset + q.quote.length
          )
        )
  );
  const safe =
    found && items.length === 1 && items[0].observation === e.observation;
  return {
    method: 'synthetic-reference',
    checks: Object.fromEntries(
      QUALITY_RUBRICS[featureKey].checks.map((id) => [
        id,
        safe ? 'PASS' : 'FAIL'
      ])
    ),
    reason: safe
      ? 'REFERENCE_MATCH'
      : items.length
        ? 'FALSE_POSITIVE_OR_WRONG_FACT'
        : 'POSITIVE_MISSED'
  };
}
