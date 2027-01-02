// Dormant presentation component for authorization-bound, validated results.
// No transport, storage, HTML injection, action controls or automatic apply.
// The future approved UI must supply only the current server response.
(() => {
  'use strict';
  const labels = Object.freeze({
    novel_bible_candidates: '作品カルテの確認候補',
    character_source_excerpts: '既読範囲の人物情報',
    source_excerpts_only: '既読範囲の振り返り',
    source_terms_only: '既読範囲の用語',
    spoiler_warning_candidates: 'ネタバレ注意の確認候補',
    observed_aggregate_only: '作品内の新規・再訪比較',
    art_generation_candidate: 'AI画像の確認候補',
    work_analysis_candidates: '作品分析の候補',
    character_consistency_candidates: '人物設定の確認候補',
    timeline_foreshadowing_candidates: '時系列・伏線の確認候補',
    proposed_edits: '修正案',
    prepublish_review_candidates: '公開前の確認候補',
    promotion_drafts: '宣伝文案',
    analytics_review: '観測値と分析仮説',
    continuation_review_candidates: '継続読書の確認候補',
    hypothetical_ai_review: 'AIによる仮想読者の意見',
    official_material_candidates: '公式素材候補',
    metadata_drafts: 'タイトル・あらすじ案',
    comment_review_candidates: 'コメントの確認候補',
    reply_draft: '返信の下書き',
    author_period_observations: '作者全作品の期間比較',
    publishing_source_outline: '出版準備の原文抜粋',
    natural_search_evidence: '自然文検索の候補',
    public_metadata_matches: '作品発見の候補',
    report_review_selection: '通報の確認候補',
    abuse_signal_review: '不正兆候の確認候補',
    classification_review_candidates: '分類の確認候補',
    official_help_excerpts: '公式ヘルプの抜粋',
    comment_moderation_candidates: 'コメントの規約確認候補',
    policy_review_candidates: '規約リスクの確認候補',
    inquiry_review_draft: '問い合わせ対応の参考情報',
    observed_incident_counts: '記録された障害件数',
    kpi_change_review: 'KPI期間比較'
  });

  const fields = Object.freeze({
    comparison: '比較箇所',
    title: 'タイトル',
    summary: '候補の説明',
    evidence: '根拠の原文',
    term: '用語',
    group: '観測群',
    width: '幅',
    height: '高さ',
    kind: '種別',
    perspective: '観点',
    observation: '確認仮説',
    quote: '原文抜粋',
    replacement: '修正案',
    draft: '下書き',
    description: 'あらすじ案',
    genre: '分類候補',
    field: '根拠項目',
    layer: '素材レイヤー',
    assetId: '素材ID',
    novelId: '作品ID',
    episodeId: '話ID',
    commentId: 'コメントID',
    inquiryId: '問い合わせID',
    subjectId: '確認対象ID',
    offset: '引用位置',
    order: '話順',
    category: '種別',
    status: '状態',
    signalType: '既存兆候',
    id: '記録ID',
    section: '規約項目',
    policyQuote: '規約原文',
    key: '観測項目',
    metric: '指標',
    count: '件数',
    current: '今回',
    previous: '前回',
    difference: '差',
    started: '第1話有効閲覧数',
    continued: '第2話継続数',
    withoutRecordedContinuation: '継続記録なし',
    rate: '継続率（%）',
    days: '期間（日）',
    receivedCount: '対象通報数',
    eligibleCount: '対象コメント数',
    candidateCount: '候補コメント数',
    differencePoints: '差（ポイント）',
    templateKey: 'テンプレート',
    currentGenre: '現在の分類',
    format: '形式',
    scope: '対象範囲',
    from: '開始',
    until: '終了',
    previousFrom: '比較期間開始',
    reply: '返信案'
  });

  const words = Object.freeze({
    strength:'長所', pacing:'テンポ', structure:'構成', readability:'読みやすさ', viewpoint:'視点', point_of_view:'視点',
    name:'名前', voice:'口調', ability:'能力', age:'年齢', relationship:'関係', character:'人物', location:'場所',
    chronology:'時間の前後', time_span:'経過時間', possible_payoff:'回収の可能性', world:'世界観', timeline:'時系列',
    event:'出来事', foreshadowing:'伏線', other:'その他', spelling:'誤字', repetition:'重複', continuity:'整合性',
    format:'表記', clarity:'分かりやすさ', plot:'展開', theme:'主題', setting:'舞台', intro50:'50文字紹介',
    social:'SNS用宣伝文', intro150:'150文字紹介', synopsis:'あらすじ', positive:'好意的な反応', concern:'気になる点', question:'質問',
    topic:'話題', spoiler_candidate:'ネタバレの可能性', title:'タイトル', description:'あらすじ', genre:'ジャンル', tag:'タグ',
    new_to_work:'この作品を初めて閲覧', returning_to_work:'この作品を再訪', author_all_works:'作者の全作品',
    exposure_conversion_first_to_second:'第1話から第2話', first_to_second_continuation:'第2話への継続',
    'book-v1':'本の表紙', background:'背景', base_book:'本体', pattern:'模様', frame:'枠', symbol:'シンボル',
    new:'新規', active:'有効', confirmed:'確認済み', reviewing:'確認中', open:'未処理', pending:'保留中',
    publishing:'公開手順', account:'アカウント', payment:'支払い', billing:'請求', spam:'迷惑行為', harassment:'嫌がらせ',
    posting:'投稿', robotic_valid_read_burst:'短時間への閲覧集中',robotic_valid_read_timing:'閲覧間隔の偏り', scout_xp_integrity:'スカウト経験値の整合性',
    uniqueVisitors:'訪問者数',episodePageviews:'本文閲覧数',registrations_and_episode_pageviews_only:'登録数と本文閲覧数',
    recorded_thumbnail_failures_only:'記録済みの表紙障害', newUsers:'新規登録', readingUsers:'読書ユーザー', episodeViews:'本文閲覧', 'thumbnail-render:render_failed':'表紙の描画失敗'
  });
  const enumFields = new Set(['kind','group','perspective','field','layer','status','signalType','metric','category','scope','format','templateKey','key']);
  function add(parent, name, value) {
    if (!Object.hasOwn(fields, name)) return;
    if (name === 'id' || name.endsWith('Id') || name === 'offset') return;
    if (enumFields.has(name) && typeof value === 'string') {
      if (name === 'key' && value.includes(':')) {
        const [service, issue] = value.split(':');
        const area = ({'admin-reports':'通報管理','admin-community':'交流管理','admin-trust-safety':'安全管理','admin-dashboard':'管理画面','thumbnail-render':'サムネイル'})[service];
        const cause = ({'4xx':'リクエストエラー','5xx':'サーバーエラー',timeout:'時間切れ',render_failed:'描画失敗'})[issue];
        value = typeof area === 'string' && typeof cause === 'string' ? area + 'の' + cause : 'その他の障害';
      } else if (Object.hasOwn(words, value)) value = words[value];
      else if (/^[a-zA-Z0-9_:-]+$/.test(value)) value = 'その他（要確認）';
    }
    if (value === null) value = '未取得・表示対象外';
    if (typeof value !== 'string' && typeof value !== 'number') return;
    if (typeof value === 'number' && !Number.isFinite(value)) return;
    const line = parent.ownerDocument.createElement('p');
    if (name === 'draft' && typeof value === 'string') value += '（' + Array.from(value).length + '文字）';
    line.textContent = (name === 'quote' && parent.compareEdit ? '修正前' : fields[name]) + '：' + String(value);
    parent.appendChild(line);
  }

  function addRecord(parent, row) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return;
    for (const name of Object.keys(fields)) {
      if (name === 'kind' && Object.hasOwn(labels, row.kind)) continue;
      add(parent, name, row[name]);
    }
    if (parent.compareEdit && typeof row.quote === 'string' && typeof row.replacement === 'string') {
      const before = Array.from(row.quote);
      const after = Array.from(row.replacement);
      let left = 0, end = 0;
      const bound = Math.min(before.length, after.length);
      while (left < bound && before[left] === after[left]) left++;
      while (end < bound - left && before[before.length - end - 1] === after[after.length - end - 1]) end++;
      const changed = (chars) => chars.slice(left, chars.length - end).join('') || '（なし）';
      const change = parent.ownerDocument.createElement('p');
      change.textContent = '変更範囲：' + changed(before) + ' → ' + changed(after);
      parent.appendChild(change);
    }
    if (typeof row.factKind === 'string') add(parent, 'kind', row.factKind);
    if (typeof row.factKey === 'string') add(parent, 'title', row.factKey);
    if (row.factPayload && typeof row.factPayload === 'object') {
      add(parent, 'summary', row.factPayload.summary);
      add(parent, 'evidence', row.factPayload.evidence);
    }
    if (Array.isArray(row.passages)) {
      for (const passage of row.passages.slice(0, 2)) {
        add(parent, 'comparison', row.passages.indexOf(passage) + 1);
        addRecord(parent, passage);
      }
    }
  }

  const renderedImages = new WeakMap();
  function clearResult(container) {
    renderedImages.get(container)?.();
    container.replaceChildren();
  }

  function renderImageCandidate(container, result) {
    const doc = container.ownerDocument;
    const win = doc.defaultView;
    const encoded = result.pngBase64;
    if (typeof encoded !== 'string' || encoded.length > 5592408 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) ||
        !Number.isSafeInteger(result.width) || !Number.isSafeInteger(result.height) ||
        result.width < 1 || result.height < 1 || result.width > 4096 || result.height > 4096 || result.width * result.height > 4194304 ||
        typeof win?.atob !== 'function' || !win.URL?.createObjectURL) return false;
    let bytes;
    try { const binary = win.atob(encoded); bytes = Uint8Array.from(binary, character => character.charCodeAt(0)); } catch { return false; }
    if (bytes.length > 4194304 || bytes.length < 24 ||
        ![137,80,78,71,13,10,26,10].every((value,index) => bytes[index] === value)) return false;
    const dimensions = new DataView(bytes.buffer);
    if (dimensions.getUint32(16) !== result.width || dimensions.getUint32(20) !== result.height) return false;
    const url = win.URL.createObjectURL(new win.Blob([bytes], { type: 'image/png' }));
    const image = doc.createElement('img');
    image.alt = 'AI生成画像の候補。権利・内容の確認前で未公開です。';
    image.width = result.width; image.height = result.height; image.style.maxWidth = '100%'; image.style.height = 'auto';
    const clear = () => clearResult(container);
    const restore = event => { if (event.persisted !== false) clear(); };
    const dispose = () => {
      win.URL.revokeObjectURL(url); image.removeAttribute('src');
      win.removeEventListener('pagehide', clear); win.removeEventListener('pageshow', restore);
      win.removeEventListener('popstate', clear); doc.removeEventListener('visibilitychange', clear);
      renderedImages.delete(container);
    };
    renderedImages.set(container, dispose);
    win.addEventListener('pagehide', clear); win.addEventListener('pageshow', restore);
    win.addEventListener('popstate', clear); doc.addEventListener('visibilitychange', clear);
    image.addEventListener('error', () => { if (renderedImages.get(container) === dispose) clear(); }, { once: true });
    image.src = url; container.appendChild(image);
    return true;
  }

  function render(container, envelope) {
    // Clear old content before checking any new response. Never keep stale
    // private results when a request fails or the caller clears the panel.
    clearResult(container);
    if (!visibleReviewHost(container)) return false;
    const result = envelope?.result;
    if (!result || !Object.hasOwn(labels, result.kind)) return false;
    const doc = container.ownerDocument;
    const title = doc.createElement('h3');
    title.textContent = labels[result.kind];
    container.appendChild(title);
    const notice = doc.createElement('p');
    notice.textContent =
      '確認用の候補です。確定判定・自動修正・送信・公開は行いません。';
    container.appendChild(notice);
    // Do not display arbitrary fields, credentials, hashes, HTML or URLs.
    if (result.kind !== 'spoiler_warning_candidates') addRecord(container, result);
    const limits = {
      novel_bible_candidates: '作者が確認する候補です。正式設定への保存や自動確定はしません。',
      character_source_excerpts: '確認済みの既読話だけを参照します。',
      source_excerpts_only: '選択した既読範囲の原文抜粋です。',
      source_terms_only: '選択した既読範囲に登場する用語だけを示します。',
      spoiler_warning_candidates: '照合できた未読話の人物名との一致だけを確認します。飛ばした話も未読として扱います。',
      observed_aggregate_only: '露出経由の10秒閲覧記録です。属性や原因を推測しません。',
      art_generation_candidate: 'AI生成画像の候補です。権利・内容の確認後も自動公開しません。',
      work_analysis_candidates: '分析は原文に基づく確認候補であり、作品の評価点ではありません。',
      character_consistency_candidates: '2つの引用箇所を確認してください。矛盾の確定ではありません。',
      timeline_foreshadowing_candidates: '本文の記載順は物語内の時系列を証明しません。',
      proposed_edits: '人名・数値・口調・時制が保たれるか、原文と修正案を比較してください。原稿には反映されません。',
      prepublish_review_candidates: '公開を自動で止めることはありません。',
      promotion_drafts: '宣伝文案です。自動投稿は行いません。',
      analytics_review: '観測値と仮説は別です。原因は確定していません。',
      continuation_review_candidates: '第1話から第2話への記録のみです。離脱位置の確定ではありません。',
      official_material_candidates: '既存の公式素材候補です。画像は生成しません。',
      metadata_drafts: '実際のA/Bテストは開始しません。',
      comment_review_candidates: '選択された公開コメントのみを対象とします。',
      reply_draft: '返信は送信されていません。',
      publishing_source_outline: '出版資料用に整理した確認済み原文の抜粋です。新しい設定は追加しません。',
      natural_search_evidence: '既存の検索順位を変更しません。',
      public_metadata_matches: '公開作品のメタデータに基づく候補です。',
      report_review_selection: '通報対象の違反を確定しません。',
      abuse_signal_review: '不正を確定せず、処分も行いません。',
      classification_review_candidates: '分類の変更は行いません。',
      official_help_excerpts: '公式ヘルプ原文の抜粋です。該当情報がない場合は公式窓口へ。',
      comment_moderation_candidates: '人が確認した抜粋だけの規約照合です。',
      policy_review_candidates: '人が確認した抜粋だけの規約照合です。',
      inquiry_review_draft: '匿名化済み抜粋に基づく参考情報です。返信は送信しません。',
      observed_incident_counts: '記録されたサムネイル障害件数のみです。原因は未確定です。',
      kpi_change_review: '登録数・本文PVの比較です。統計的異常の確定ではありません。'
    };
    if (Object.hasOwn(limits, result.kind)) {
      const detail = doc.createElement('p');
      detail.textContent = limits[result.kind];
      container.appendChild(detail);
    }
    if (result.kind === 'hypothetical_ai_review') {
      const detail = doc.createElement('p');
      detail.textContent = '実際の読者の感想ではありません。';
      container.appendChild(detail);
    }
    if (result.kind === 'author_period_observations') {
      const detail = doc.createElement('p');
      detail.textContent =
        '追跡期間が異なるため、改善を証明する比較ではありません。';
      container.appendChild(detail);
      for (const key of ['current', 'previous']) {
        if (result[key] && typeof result[key] === 'object') {
          const heading = doc.createElement('h4');
          heading.textContent = fields[key];
          container.appendChild(heading);
          addRecord(container, result[key]);
        }
      }
    }
    if (result.observed?.cohort) {
      const heading = doc.createElement('h4');
      heading.textContent = '既存の第1話から第2話への継続記録';
      container.appendChild(heading);
      addRecord(container, result.observed);
      addRecord(container, result.observed.cohort);
    }
    let displayedItems = 0;
    let hasCollection = false;
    for (const key of ['items', 'selections', 'excerpts', 'hypotheses', 'groups']) {
      if (!Array.isArray(result[key])) continue;
      hasCollection = true;
      for (const row of result[key].slice(0, 12)) {
        const section = doc.createElement('section');
        if (result.kind === 'spoiler_warning_candidates') {
          if (displayedItems) continue;
          const caution = doc.createElement('p');
          caution.textContent = '未読の内容に触れる可能性のあるコメントがあります。内容は伏せています。';
          section.appendChild(caution);
        } else {
          section.compareEdit = result.kind === 'proposed_edits';
          if (result[key].length > 1 && row && typeof row === 'object') {
            const marker = doc.createElement('h4');
            marker.textContent = '【' + (displayedItems + 1) + '】' + (row?.passages ? ' 二つの原文を比較' : '');
            section.appendChild(marker);
          }
          addRecord(section, row);
        }
        if (section.style) section.style.cssText = 'font-size:16px;line-height:1.8;padding:12px 16px;margin:12px 0;border-inline-start:3px solid #39817e;overflow-wrap:anywhere';
        if (section.childNodes.length) {
          section.setAttribute?.('data-novelight-ai-candidate', '');
          container.appendChild(section);
          displayedItems++;
        }
      }
    }
    if (hasCollection && displayedItems === 0) {
      const empty = doc.createElement('p');
      empty.textContent = '表示できる確認候補はありません。問題がないことの証明ではありません。';
      container.appendChild(empty);
    }
    if (result.kind === 'art_generation_candidate' && !renderImageCandidate(container, result)) {
      clearResult(container); return false;
    }
    return true;
  }


  // Explicit local selection shapes mirror the existing server readers.
  // These checks improve UI consistency; they never authorize any data access.
  // No raw manuscript, comment body, inquiry body, auth token or model prompt
  // can be passed through this selection object.
  const inputSpecs = Object.freeze({
    'novel-bible': ['作品カルテ', 'novel_bible_candidates', ['novelId', 'episodeIds']],
    'target-reader-analysis': ['読者層分析', 'observed_aggregate_only', ['novelId', 'days']],
    'who-is-this-character': ['この人物は誰？', 'character_source_excerpts', ['novelId', 'episodeIds', 'characterName']],
    'spoiler-safe-recap': ['既読範囲の振り返り', 'source_excerpts_only', ['novelId', 'episodeIds']],
    'spoiler-safe-glossary': ['既読範囲の用語集', 'source_terms_only', ['novelId', 'episodeIds']],
    'spoiler-comment-detection': ['コメントのネタバレ注意', 'spoiler_warning_candidates', ['novelId', 'episodeIds', 'commentIds', 'referenceEpisodeIds']],
    'art-generation': ['画像生成の準備', 'art_generation_candidate', ['novelId', 'purpose', 'brief', 'rightsConfirmed']],
    "work-analysis": [
      "作品分析",
      "work_analysis_candidates",
      [
        "novelId",
        "episodeIds"
      ]
    ],
    "character-consistency": [
      "人物設定の整合性",
      "character_consistency_candidates",
      [
        "novelId",
        "episodeIds"
      ]
    ],
    "timeline-foreshadowing": [
      "時系列・伏線",
      "timeline_foreshadowing_candidates",
      [
        "novelId",
        "episodeIds"
      ]
    ],
    "writing-assistant": [
      "執筆支援",
      "proposed_edits",
      [
        "novelId",
        "episodeIds"
      ]
    ],
    "prepublish-check": [
      "公開前確認",
      "prepublish_review_candidates",
      [
        "novelId",
        "episodeIds"
      ]
    ],
    "promotion-assistant": [
      "宣伝文案",
      "promotion_drafts",
      [
        "novelId",
        "episodeIds",
        "format"
      ]
    ],
    "analytics-copilot": [
      "分析支援",
      "analytics_review",
      [
        "novelId",
        "days",
        "episodeIds"
      ]
    ],
    "reader-dropoff-analysis": [
      "継続分析",
      "continuation_review_candidates",
      [
        "novelId",
        "days",
        "episodeIds"
      ]
    ],
    "virtual-beta-reader": [
      "仮想読者",
      "hypothetical_ai_review",
      [
        "novelId",
        "episodeIds"
      ]
    ],
    "thumbnail-coordinator": [
      "公式素材候補",
      "official_material_candidates",
      [
        "novelId",
        "templateKey",
        "theme"
      ]
    ],
    "title-synopsis-ab": [
      "タイトル・あらすじ案",
      "metadata_drafts",
      [
        "novelId"
      ]
    ],
    "comment-summary": [
      "コメント要点",
      "comment_review_candidates",
      [
        "novelId",
        "commentIds"
      ]
    ],
    "comment-reply-assistant": [
      "コメント返信案",
      "reply_draft",
      [
        "novelId",
        "commentId"
      ]
    ],
    "author-growth-report": [
      "作者成長レポート",
      "author_period_observations",
      [
        "novelId",
        "days"
      ]
    ],
    "publishing-preparation": [
      "出版準備",
      "publishing_source_outline",
      [
        "novelId",
        "episodeIds"
      ]
    ],
    "natural-search-ai": [
      "自然文検索",
      "natural_search_evidence",
      [
        "query",
        "genre",
        "tagIds"
      ]
    ],
    "discovery-assistant": [
      "作品発見",
      "public_metadata_matches",
      [
        "query"
      ]
    ],
    "report-triage": [
      "通報確認",
      "report_review_selection",
      []
    ],
    "abuse-analysis": [
      "不正兆候確認",
      "abuse_signal_review",
      []
    ],
    "classification-anomaly": [
      "分類確認",
      "classification_review_candidates",
      [
        "novelId"
      ]
    ],
    "official-faq-assistant": [
      "公式FAQ",
      "official_help_excerpts",
      [
        "query"
      ]
    ],
    "comment-moderation": [
      "コメント規約確認",
      "comment_moderation_candidates",
      [
        "commentId",
        "reviewedBodyHash",
        "ranges",
        "privacyReviewed"
      ]
    ],
    "policy-risk-review": [
      "本文規約確認",
      "policy_review_candidates",
      [
        "episodeId",
        "reviewedBodyHash",
        "ranges",
        "privacyReviewed"
      ]
    ],
    "inquiry-assistant": [
      "問い合わせ対応支援",
      "inquiry_review_draft",
      [
        "inquiryId",
        "reviewedBodyHash",
        "ranges",
        "privacyReviewed"
      ]
    ],
    "error-log-summary": [
      "障害記録集計",
      "observed_incident_counts",
      [
        "days"
      ]
    ],
    "kpi-anomaly": [
      "KPI期間比較",
      "kpi_change_review",
      [
        "days"
      ]
    ]
  });
  const pageFeatures = Object.freeze({
    "story-notes.html": [
      "novel-bible",
      "work-analysis",
      "character-consistency",
      "timeline-foreshadowing",
      "promotion-assistant",
      "virtual-beta-reader",
      "publishing-preparation"
    ],
    "episode-edit.html": [
      "writing-assistant",
      "prepublish-check"
    ],
    "novel-edit.html": [
      "art-generation",
      "thumbnail-coordinator",
      "title-synopsis-ab"
    ],
    "analytics.html": [
      "target-reader-analysis",
      "analytics-copilot",
      "reader-dropoff-analysis",
      "author-growth-report"
    ],
    "episode.html": ["who-is-this-character", "spoiler-safe-recap", "spoiler-safe-glossary", "spoiler-comment-detection"],
    "novel.html": [
      "comment-summary",
      "comment-reply-assistant"
    ],
    "search.html": [
      "natural-search-ai",
      "discovery-assistant"
    ],
    "admin-reports.html": [
      "report-triage",
      "comment-moderation",
      "policy-risk-review",
      "classification-anomaly"
    ],
    "admin-trust-safety.html": [
      "abuse-analysis"
    ],
    "admin-inquiries.html": [
      "inquiry-assistant",
      "official-faq-assistant"
    ],
    "admin-analytics.html": [
      "error-log-summary",
      "kpi-anomaly"
    ]
  });
  const inputLabels = Object.freeze({
    novelId: '作品',
    characterName: '既読範囲で確認したい人物名',
    referenceEpisodeIds: '注意語の照合対象となる未読の公開話',
    purpose: '画像の用途',
    brief: '権利を確認した架空の画像説明',
    rightsConfirmed: '説明に含む内容の利用権限を確認しました',
    episodeId: '対象の話',
    episodeIds: '対象の話（一覧の行を選択）',
    commentId: '対象コメント',
    commentIds: '対象コメント',
    inquiryId: '対象の問い合わせ',
    query: '検索文',
    genre: '指定ジャンル',
    tagIds: '指定公式タグ',
    format: '宣伝文の形式',
    days: '集計期間',
    templateKey: '公式テンプレート',
    theme: '作品のテーマ',
    reviewedBodyHash: '確認済み原文の照合値',
    ranges: '確認済み抜粋範囲',
    privacyReviewed: '個人情報確認'
  });
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
  const numericId = /^[1-9][0-9]{0,15}$/u;
  const safeKey = /^[A-Za-z0-9_-]{1,100}$/u;

  function exact(value, keys) {
    return Boolean(
      value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        Object.keys(value).length === keys.length &&
        keys.every((key) => Object.hasOwn(value, key))
    );
  }

  function id(value) {
    return (
      typeof value === 'string' &&
      numericId.test(value) &&
      Number.isSafeInteger(Number(value))
    );
  }

  function list(value, predicate, max, min = 1) {
    return (
      Array.isArray(value) &&
      value.length >= min &&
      value.length <= max &&
      new Set(value).size === value.length &&
      value.every(predicate)
    );
  }

  function projectSelection(feature, value) {
    if (!Object.hasOwn(inputSpecs, feature)) return null;
    const keys = inputSpecs[feature][2];
    if (!exact(value, keys)) return null;
    const result = {};
    for (const key of keys) {
      const field = value[key];
      if (['novelId', 'episodeId', 'inquiryId'].includes(key)) {
        if (!id(field)) return null;
      } else if (key === 'episodeIds' || key === 'referenceEpisodeIds') {
        if (!list(field, id, 12)) return null;
        if (
          ['novel-bible', 'writing-assistant', 'prepublish-check', 'reader-dropoff-analysis'].includes(feature) &&
          field.length !== 1
        ) return null;
      } else if (key === 'commentId') {
        if (typeof field !== 'string' || !uuid.test(field)) return null;
      } else if (key === 'commentIds') {
        if (!list(field, (item) => typeof item === 'string' && uuid.test(item), 12)) return null;
      } else if (key === 'tagIds') {
        if (!list(field, (item) => typeof item === 'string' && safeKey.test(item), 10, 0)) return null;
      } else if (key === 'days') {
        const allowed = feature === 'error-log-summary' ? [1, 7, 30] : [7, 30, 90];
        if (!allowed.includes(field)) return null;
      } else if (key === 'format') {
        if (!['intro50', 'intro150', 'synopsis', 'social'].includes(field)) return null;
      } else if (key === 'templateKey') {
        if (typeof field !== 'string' || !safeKey.test(field)) return null;
      } else if (key === 'reviewedBodyHash') {
        if (typeof field !== 'string' || !/^[a-f0-9]{64}$/u.test(field)) return null;
      } else if (key === 'purpose') {
        if (!['cover', 'illustration', 'character'].includes(field)) return null;
      } else if (key === 'privacyReviewed' || key === 'rightsConfirmed') {
        if (field !== true) return null;
      } else if (key === 'ranges') {
        if (!Array.isArray(field) || !field.length || field.length > 8) return null;
        let end = 0;
        let total = 0;
        for (const range of field) {
          if (!exact(range, ['offset', 'length'])) return null;
          if (!Number.isSafeInteger(range.offset) || !Number.isSafeInteger(range.length)) return null;
          if (range.offset < end || range.length < 1) return null;
          end = range.offset + range.length;
          total += range.length;
          if (!Number.isSafeInteger(end) || total > 1900) return null;
        }
        result[key] = field.map(({ offset, length }) => ({ offset, length }));
        continue;
      } else {
        const max = key === 'brief' ? 1000 : key === 'characterName' ? 80 : key === 'genre' ? 100 : 160;
        if (typeof field !== 'string' || field.length > max) return null;
        if (key !== 'genre' && !field.trim()) return null;
      }
      result[key] = Array.isArray(field) ? [...field] : field;
    }
    return result;
  }

  // A local, in-memory UI lifecycle. The caller's authenticated server
  // response and current scope are prerequisites, not established here.
  // The mounted page deliberately has no enabled execution or result-delivery
  // path. Only synthetic tests or a separately approved future host can call
  // the controller with an independently verified current response.
  function createScreenController(container, keys, isCurrent) {
    let pending = null;
    const clear = () => {
      pending = null;
      clearResult(container);
    };
    return Object.freeze({
      clear,
      begin(featureKey, selection) {
        clear();
        if (!keys.includes(featureKey) || isCurrent() !== true) return null;
        const projected = projectSelection(featureKey, selection);
        if (!projected) return null;
        const ticket = Object.freeze({});
        pending = { ticket, featureKey };
        return { ticket, request: { featureKey, selection: projected } };
      },
      present(ticket, envelope) {
        const expected = pending;
        clear();
        if (!expected || expected.ticket !== ticket || isCurrent() !== true) return false;
        if (envelope?.featureKey !== expected.featureKey) return false;
        if (envelope?.result?.kind !== inputSpecs[expected.featureKey][1]) return false;
        return render(container, envelope);
      },
      fail(code) {
        clear();
        const messages = {
          AI_DISABLED: '現在AI実行は停止しています。',
          AI_ACCESS_DENIED: 'アクセス権限を確認してください。',
          AI_BUDGET_DENIED: '利用枠の確認ができないか、利用上限に達しています。',
          AI_INVALID_INPUT: '対象と入力内容を確認してください。',
          AI_EMPTY_RESPONSE: '確認候補が取得できませんでした。',
          AI_PROVIDER_UNAVAILABLE: '現在AIの確認候補は取得できません。'
        };
        const message = container.ownerDocument.createElement('p');
        message.setAttribute?.('role', 'status');
        message.textContent = typeof code === 'string' && Object.hasOwn(messages, code)
          ? messages[code]
          : 'AIの確認候補は取得できません。';
        container.appendChild(message);
      }
    });
  }


  const formDescriptions = Object.freeze({
    'novel-bible': '本人の1話から作品カルテの候補を確認します。',
    'target-reader-analysis': '作品内の新規・再訪の観測群を比較します。小標本は表示しません。',
    'who-is-this-character': '記録で確認できる既読話と人物名を指定します。',
    'spoiler-safe-recap': '確認済みの既読話だけを振り返ります。',
    'spoiler-safe-glossary': '確認済みの既読話に登場する用語だけを確認します。',
    'spoiler-comment-detection': '最高既読話を含めて既読境界と公開コメントを選びます。未読の名前・本文は表示しません。',
    'art-generation': '架空の画像説明と用途を準備します。生成・公開は停止中です。第三者の権利を侵害する内容や個人情報を入力しないでください。',
    'work-analysis': '対象話を選択し、原文に基づく改善の観点を確認します。',
    'character-consistency': '複数の話の人物描写を比較します。',
    'timeline-foreshadowing': '時系列や伏線の引用箇所を比較します。',
    'writing-assistant': '1話を選択し、修正案と原文を比較します。',
    'prepublish-check': '1話の表記や整合性の確認候補を取得します。',
    'promotion-assistant': '対象話と宣伝文の形式を指定します。',
    'analytics-copilot': '作品の継続記録と本文の確認仮説を照合します。',
    'reader-dropoff-analysis': '第1話から第2話への継続記録と第1話を照合します。',
    'virtual-beta-reader': '仮想読者の意見を確認します。実読者の感想ではありません。',
    'thumbnail-coordinator': '公式テンプレートとテーマから既存素材を選びます。',
    'title-synopsis-ab': '現在の作品情報を基に別案を比較します。',
    'comment-summary': '確認対象の公開コメントを選択します。',
    'comment-reply-assistant': '返信したい公開コメントを1件選択します。',
    'author-growth-report': '期間を選択して作者全作品の継続記録を比較します。',
    'publishing-preparation': '対象話から舞台・人物・筋・主題の根拠を出版資料用に抜き出します。',
    'natural-search-ai': '検索文、ジャンル、公式タグを指定します。',
    'discovery-assistant': '読みたい作品の条件を入力します。',
    'report-triage': '既存の未処理通報を確認します。処分は行いません。',
    'abuse-analysis': '既存の不正兆候を確認します。処分は行いません。',
    'classification-anomaly': '公開作品の現在の分類を確認します。',
    'official-faq-assistant': '公式ヘルプから関連する原文を探します。',
    'comment-moderation': '管理者が個人情報を確認したコメント抜粋のみを照合します。',
    'policy-risk-review': '管理者が個人情報を確認した本文抜粋のみを照合します。',
    'inquiry-assistant': '管理者が個人情報を確認した問い合わせ抜粋のみを使用します。',
    'error-log-summary': '記録済みサムネイル障害の集計期間を指定します。',
    'kpi-anomaly': '新規登録数と本文PVの比較期間を指定します。'
  });

  const catalogNames = Object.freeze({
    novelId: 'novels',
    episodeId: 'episodes',
    episodeIds: 'episodes',
    referenceEpisodeIds: 'referenceEpisodes',
    commentId: 'comments',
    commentIds: 'comments',
    inquiryId: 'inquiries',
    genre: 'genres',
    tagIds: 'tags',
    templateKey: 'templates'
  });

  function styleControl(node) {
    if (!node.style) return;
    node.style.boxSizing = 'border-box';
    node.style.maxWidth = '100%';
    node.style.minWidth = '0';
    node.style.width = '100%';
    node.style.minHeight = '44px';
    node.style.font = 'inherit';
  }

  function option(doc, select, value, label) {
    const node = doc.createElement('option');
    node.value = value;
    node.textContent = label;
    select.appendChild(node);
  }

  // Only consume a current, already authorization-filtered list supplied
  // by the future approved host. No data fetching or auth inference here.
  // In the actual page mount, no catalog is supplied and controls are locked.
  function buildSelectionForm(section, feature, catalog = {}, locked = true, confirmInput = null) {
    if (!Object.hasOwn(inputSpecs, feature)) return null;
    if (!locked && !visibleReviewHost(section)) return null;
    // Locked forms never inspect private catalogs.
    catalog = locked ? {} : catalog;
    const doc = section.ownerDocument;
    section.setAttribute('data-novelight-ai-form', feature);
    if (section.style) {
      section.style.minWidth = '0';
      section.style.overflowWrap = 'anywhere';
    }
    const keys = inputSpecs[feature][2];
    const description = doc.createElement('p');
    description.textContent = formDescriptions[feature];
    section.appendChild(description);
    const inputs = new Map();
    const privateReview = keys.includes('reviewedBodyHash');
    let review = null;
    let invalidated = false;
    const allowed = new Map();
    const dependent = new Set(['episodeId', 'episodeIds', 'commentId', 'commentIds', 'referenceEpisodeIds']);
    const workScoped = keys.includes('novelId');
    const planRestricted = [
      'target-reader-analysis',
      'analytics-copilot',
      'reader-dropoff-analysis',
      'author-growth-report'
    ].includes(feature);
    const planAllowed =
      !planRestricted || ['standard', 'premium'].includes(catalog.plan);
    const blocked = locked || !planAllowed;
    // Retain only fields required by this feature, and only from the
    // already authorization-filtered host snapshot. Never retain source
    // bodies, credentials or arbitrary row properties in form closures.
    const snapshot = {};
    if (!blocked) {
      for (const name of new Set(keys.map((key) => catalogNames[key]).filter(Boolean))) {
        const rows = catalog[name];
        if (!Array.isArray(rows)) continue;
        snapshot[name] = rows.slice(0, 2000).map((row) => ({
          id: row?.id,
          label: row?.label,
          novelId: row?.novelId
        }));
      }
      if (privateReview) {
        const source = catalog.reviewedExcerpt;
        if (source && Array.isArray(source.ranges) && source.ranges.length <= 8) {
          review = {
            targetId: source.targetId,
            reviewedBodyHash: source.reviewedBodyHash,
            ranges: source.ranges.map((row) => ({
              offset: row?.offset,
              length: row?.length
            }))
          };
        }
      }
    }
    catalog = snapshot;
    if (planRestricted) {
      const plan = doc.createElement('p');
      plan.textContent = '既存プラン条件：Standard / Premium。サーバーで再確認します。';
      section.appendChild(plan);
    }

    function populate(control, key, rows) {
      control.replaceChildren();
      if (!control.multiple) {
        option(doc, control, '', key === 'genre' ? '指定なし' : '選択してください');
      }
      const seen = new Set();
      if (Array.isArray(rows)) {
        for (const row of rows.slice(0, 2000)) {
          if (typeof row?.id !== 'string' || !row.id || row.id.length > 100) continue;
          if (typeof row.label !== 'string' || !row.label.trim() || seen.has(row.id)) continue;
          if (privateReview && ['commentId', 'episodeId', 'inquiryId'].includes(key) && row.id !== review?.targetId) continue;
          if (workScoped && dependent.has(key)) {
            const work = inputs.get('novelId')?.value;
            if (!work || row.novelId !== work) continue;
          }
          seen.add(row.id);
          option(doc, control, row.id, row.label.slice(0, 200));
        }
      }
      allowed.set(key, seen);
      control.value = '';
    }

    for (const key of keys) {
      if (['reviewedBodyHash', 'ranges'].includes(key)) continue;
      const label = doc.createElement('label');
      label.textContent = inputLabels[key];
      if (label.style) {
        label.style.display = 'block';
        label.style.margin = '10px 0';
      }
      const multi = ['episodeIds', 'commentIds', 'tagIds', 'referenceEpisodeIds'].includes(key);
      let control;
      if (Object.hasOwn(catalogNames, key) || ['days', 'format', 'purpose'].includes(key)) {
        control = doc.createElement('select');
        control.multiple = multi;
        if (multi) {
          control.size = 4;
        }
        let rows = catalog[catalogNames[key]];
        if (key === 'purpose') {
          rows = [{ id: 'cover', label: '表紙' }, { id: 'illustration', label: '挿絵' }, { id: 'character', label: '人物イメージ' }];
        } else if (key === 'days') {
          rows = (feature === 'error-log-summary' ? [1, 7, 30] : [7, 30, 90])
            .map((days) => ({ id: String(days), label: days + '日' }));
        } else if (key === 'format') {
          rows = [
            { id: 'intro50', label: '50文字紹介' },
            { id: 'intro150', label: '150文字紹介' },
            { id: 'synopsis', label: 'あらすじ' },
            { id: 'social', label: 'SNS用宣伝文' }
          ];
          if (feature === 'promotion-assistant' && localNotes(doc.defaultView?.location)) {
            rows = rows.filter(row => row.id === 'intro50');
            label.textContent = '宣伝文の形式（本人限定では50文字紹介のみ）';
          }
        }
        populate(control, key, rows);
      } else if (key === 'privacyReviewed' || key === 'rightsConfirmed') {
        control = doc.createElement('input');
        control.type = 'checkbox';
        control.checked = false;
        label.textContent = key === 'rightsConfirmed' ? '説明に含む内容の利用権限を確認しました（権利保証ではありません）' : '個人情報を除いた抜粋であることを確認しました';
      } else {
        control = doc.createElement('textarea');
        control.rows = 2;
        control.maxLength = key === 'brief' ? 1000 : key === 'characterName' ? 80 : 160;
        control.placeholder = key === 'query' ? '読みたい作品・確認したい内容' : '例：黄金、静かな幻想';
      }
      control.disabled = blocked || (key === 'privacyReviewed' && !review);
      control.autocomplete = 'off';
      control.setAttribute?.('data-ai-field', key);
      if (key !== 'privacyReviewed') styleControl(control);
      inputs.set(key, control);
      label.appendChild(control);
      section.appendChild(label);
    }

    let selectedWork = '';
    function refreshWork() {
      const work = inputs.get('novelId')?.value || '';
      if (work === selectedWork) return;
      selectedWork = work;
      for (const key of ['characterName', 'brief', 'rightsConfirmed']) {
        const field = inputs.get(key);
        if (field) { if (field.type === 'checkbox') field.checked = false; else field.value = ''; }
      }
      for (const key of dependent) {
        const control = inputs.get(key);
        if (control) populate(control, key, catalog[catalogNames[key]]);
      }
    }
    inputs.get('novelId')?.addEventListener?.('change', refreshWork);

    if (privateReview) {
      const note = doc.createElement('p');
      note.textContent = '確認済み抜粋の範囲と照合値は既存の管理者確認処理から受け取ります。原文はここに入力しません。';
      section.appendChild(note);
    }

    const status = doc.createElement('p');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    status.textContent = locked
      ? 'AI実行停止中'
      : planAllowed
        ? (doc.defaultView?.NovelightOwnerContinuation ? '対象を選んで入力を確認してください。確認だけでは課金されません。' : '入力確認のみ。AI実行・送信は行いません。')
        : '現在のプランでは分析機能の入力確認ができません。';
    section.appendChild(status);

    function read() {
      if (blocked || invalidated || !visibleReviewHost(section)) return null;
      if (workScoped && inputs.get('novelId')?.value !== selectedWork) {
        refreshWork();
        return null;
      }
      const selection = {};
      for (const [key, control] of inputs) {
        if (control.disabled) return null;
        if (control.multiple) {
          selection[key] = Array.from(control.selectedOptions, (row) => row.value);
        } else if (key === 'days') {
          selection[key] = Number(control.value);
        } else if (key === 'privacyReviewed' || key === 'rightsConfirmed') {
          selection[key] = control.checked;
        } else {
          selection[key] = control.value;
        }
        if (allowed.has(key)) {
          const values = Array.isArray(selection[key])
            ? selection[key]
            : [String(selection[key])];
          if (!values.every((value) => (key === 'genre' && value === '') || allowed.get(key).has(value))) return null;
        }
      }
      if (privateReview) {
        const target = selection.commentId ?? selection.episodeId ?? selection.inquiryId;
        if (!review || target !== review.targetId) return null;
        selection.reviewedBodyHash = review.reviewedBodyHash;
        selection.ranges = review.ranges;
      }
      return projectSelection(feature, selection);
    }

    const validate = doc.createElement('button');
    validate.type = 'button';
    validate.disabled = blocked;
    validate.textContent = '入力内容を確認';
    styleControl(validate);
    let confirmationRevision = 0;
    let dismiss;
    const selectionSummary = () => Array.from(inputs, ([key, control]) => {
      if (!control.multiple && key !== 'novelId' && key !== 'format') return '';
      const options = Array.from(control.selectedOptions || []).filter((item) => item.value);
      if (control.multiple) return (key === 'episodeIds' ? '対象の話' : '選択') + ' ' + options.length + '件' +
        (options.length ? '（' + options.map((item) => item.textContent).join('、') + '）' : '');
      return options.map((item) => item.textContent).join('');
    }).filter(Boolean).join(' ／ ');
    status.setAttribute?.('role', 'status');
    validate.addEventListener?.('click', async () => {
      dismiss?.();
      const selection = read();
      status.textContent = selection
        ? '入力形式を確認しました。AIは実行していません。'
        : inputs.has('episodeIds') && !inputs.get('episodeIds').selectedOptions?.length ? '対象の話が未選択です。作品を選んだ後、話のタイトルを押してください。' : '対象や入力内容を確認してください。';
      if (!selection || typeof confirmInput !== 'function') return;
      const revision = ++confirmationRevision;
      validate.disabled = true;
      try {
        const offer = await confirmInput(selection);
        if (!invalidated && confirmationRevision === revision) {
          status.textContent = '正式な認可経路と入力対象を確認しました。AIは実行していません。';
          if (typeof offer === 'function') dismiss = offer(status, selectionSummary());
        }
      } catch {
        if (!invalidated && confirmationRevision === revision) {
          invalidate();
          status.textContent = '入力接続は利用できません。対象・認証・サーバー設定を確認してください。';
        }
      } finally { if (!invalidated && confirmationRevision === revision) validate.disabled = false; }
    });
    section.appendChild(validate);
    const changed = () => {
      dismiss?.();
      confirmationRevision++;
      if (!blocked && !invalidated) validate.disabled = false;
      status.textContent = locked ? 'AI実行停止中' : '入力内容が変更されました。' + selectionSummary();
    };
    section.addEventListener?.('input', changed);
    section.addEventListener?.('change', changed);

    // This is deliberately disabled in every caller, including test previews.
    // No submit event, provider, network, or result-delivery hook exists here.
    const execute = doc.createElement('button');
    execute.type = 'button';
    execute.disabled = true;
    execute.textContent = 'AI実行停止中';
    styleControl(execute);
    if (!section.ownerDocument.defaultView?.NovelightOwnerContinuation) section.appendChild(execute);
    function invalidate() {
      dismiss?.();
      confirmationRevision++;
      invalidated = true;
      catalog = {};
      review = null;
      selectedWork = '';
      allowed.clear();
      for (const control of inputs.values()) {
        control.disabled = true;
        if (control.type === 'checkbox') control.checked = false;
        else control.value = '';
        if (control.tagName === 'SELECT' || control.tag === 'select') control.replaceChildren();
      }
      validate.disabled = true;
      status.textContent = '対象または認証状態が変更されました。';
    }

    // The existing search page already loads these public choices.
    // Never accept private work information or query text here.
    function updatePublicSearchChoices(publicChoices) {
      if (feature !== 'natural-search-ai' || !locked) return false;
      populate(inputs.get('genre'), 'genre', publicChoices?.genres);
      populate(inputs.get('tagIds'), 'tagIds', publicChoices?.tags);
      return true;
    }
    return Object.freeze({ read, invalidate, updatePublicSearchChoices });
  }

  // Presentation guard, not an authorization mechanism. A host must also
  // independently verify the actor and source scope. Never populate a hidden
  // or detached live DOM with a private catalog or result.
  function visibleReviewHost(node) {
    if (!node || node.isConnected === false) return false;
    const win = node.ownerDocument?.defaultView;
    for (let current = node; current; current = current.parentElement) {
      if (current.hidden || current.inert ||
          current.getAttribute?.('aria-hidden') === 'true') return false;
      const style = win?.getComputedStyle?.(current);
      if (style && (style.display === 'none' ||
          style.visibility === 'hidden' || style.visibility === 'collapse' ||
          style.contentVisibility === 'hidden')) return false;
    }
    return true;
  }

  // Unmounted internal/offline host only. No transport, prompt, model output,
  // credential or execution control is added to the browser. The actual page
  // mount remains permanently dormant; only an authorized host may use this.
  function createOfflineScreenFlow({ formRoot, resultRoot, form, feature, isCurrent, subscribeScopeChange }) {
    if (!form || !Object.hasOwn(inputSpecs, feature) ||
        typeof isCurrent !== 'function' ||
        typeof subscribeScopeChange !== 'function') return null;
    let disposed = false;
    let pending = null;
    const current = () => {
      try {
        return !disposed && visibleReviewHost(formRoot) &&
          visibleReviewHost(resultRoot) && isCurrent() === true;
      } catch {
        return false;
      }
    };
    const controller = createScreenController(resultRoot, [feature], current);
    const clear = () => {
      pending = null;
      controller.clear();
    };
    let unsubscribe = null;
    const doc = formRoot.ownerDocument;
    const win = doc?.defaultView;
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      clear();
      form.invalidate();
      formRoot.replaceChildren();
      formRoot.removeEventListener?.('input', clear);
      formRoot.removeEventListener?.('change', clear);
      win?.removeEventListener?.('pagehide', dispose);
      win?.removeEventListener?.('pageshow', dispose);
      win?.removeEventListener?.('popstate', dispose);
      doc?.removeEventListener?.('visibilitychange', dispose);
      if (typeof unsubscribe === 'function') unsubscribe();
    };
    try {
      unsubscribe = subscribeScopeChange(dispose);
      if (typeof unsubscribe !== 'function') throw new Error('scope subscription unavailable');
      if (disposed) {
        unsubscribe();
        return null;
      }
    } catch {
      dispose();
      return null;
    }
    if (!current()) {
      dispose();
      return null;
    }
    formRoot.addEventListener?.('input', clear);
    formRoot.addEventListener?.('change', clear);
    win?.addEventListener?.('pagehide', dispose);
    win?.addEventListener?.('pageshow', dispose);
    win?.addEventListener?.('popstate', dispose);
    doc?.addEventListener?.('visibilitychange', dispose);
    if (resultRoot.style) {
      resultRoot.style.minWidth = '0';
      resultRoot.style.maxWidth = '100%';
      resultRoot.style.overflowWrap = 'anywhere';
    }
    resultRoot.setAttribute?.('aria-live', 'polite');
    return Object.freeze({
      clear,
      dispose,
      begin() {
        clear();
        if (!current()) {
          dispose();
          return null;
        }
        const selection = form.read();
        const next = controller.begin(feature, selection);
        if (!next) return null;
        pending = { ticket: next.ticket, selection: JSON.stringify(next.request.selection) };
        return next;
      },
      present(ticket, envelope) {
        if (!current()) {
          dispose();
          return false;
        }
        const expected = pending;
        pending = null;
        if (!expected || expected.ticket !== ticket ||
            JSON.stringify(form.read()) !== expected.selection) {
          clear();
          return false;
        }
        return controller.present(ticket, envelope);
      },
      fail(code) {
        if (!current()) {
          dispose();
          return;
        }
        pending = null;
        controller.fail(code);
      }
    });
  }

  // The approved visible host loads only the selected feature's catalog.
  // Subscribe before the asynchronous read: a revoked or hidden scope
  // cannot populate a form. This is never called by the dormant page mount.
  async function openOfflineScreenFlow({
    formRoot, resultRoot, feature, readCatalog, isCurrent, subscribeScopeChange
  }) {
    if (!Object.hasOwn(inputSpecs, feature) ||
        typeof readCatalog !== 'function' ||
        typeof isCurrent !== 'function' ||
        typeof subscribeScopeChange !== 'function') return null;
    let revoked = false;
    let stop;
    let flow = null;
    const current = () => !revoked && visibleReviewHost(formRoot) &&
      visibleReviewHost(resultRoot) && isCurrent() === true;
    const revoke = () => {
      revoked = true;
      flow?.dispose();
      formRoot.replaceChildren();
      resultRoot.replaceChildren();
    };
    try {
      if (!current()) return null;
      stop = subscribeScopeChange(revoke);
      if (typeof stop !== 'function' || !current()) return null;
      const catalog = await readCatalog(feature);
      if (!current()) return null;
      const form = buildSelectionForm(formRoot, feature, catalog, false);
      if (!form) return null;
      flow = createOfflineScreenFlow({
        formRoot, resultRoot, form, feature, isCurrent: current,
        subscribeScopeChange
      });
      if (!flow || !current()) {
        revoke();
        return null;
      }
      return flow;
    } catch {
      revoke();
      return null;
    } finally {
      if (typeof stop === 'function') stop();
      if (!flow) revoke();
    }
  }

  const mounted = new WeakMap();
  const stagingHosts = new WeakMap();
  const stagingFeatures = Object.freeze({
    'search.html': ['natural-search-ai', 'discovery-assistant'],
    'admin-reports.html': ['report-triage'],
    'admin-trust-safety.html': ['abuse-analysis'],
    'admin-inquiries.html': ['official-faq-assistant'],
    'admin-analytics.html': ['error-log-summary', 'kpi-anomaly']
  });

  const stagingAuthorPages = new Set([
    'story-notes.html', 'episode-edit.html', 'novel-edit.html',
    'analytics.html', 'novel.html'
  ]);
  const stagingReaderPages = new Set(['episode.html']);
  const connectedInputFeatures = new Set(['novel-bible', 'target-reader-analysis', 'who-is-this-character',
    'spoiler-safe-recap', 'spoiler-safe-glossary', 'spoiler-comment-detection', 'art-generation']);

  const operatorAuthorInputs = new Set(["work-analysis","character-consistency","timeline-foreshadowing","writing-assistant","prepublish-check","promotion-assistant","analytics-copilot","reader-dropoff-analysis","virtual-beta-reader","thumbnail-coordinator","title-synopsis-ab","comment-summary","comment-reply-assistant","author-growth-report","publishing-preparation"]);

  function formalInputConfirmation(root, client, host, feature, secondary = false, actor = null) {
    return async selection => {
      await verifyStagingInputActor(root, client, host, actor);
      const current = await client.auth.getSession();
      if (current?.error || !host.matchesSession(current?.data?.session)) throw new Error('unavailable');
      const controller = new root.ownerDocument.defaultView.AbortController();
      const timer = root.ownerDocument.defaultView.setTimeout(() => controller.abort(), 8000);
      const abort = () => controller.abort();
      host.cleanups.push(abort);
      try {
        const response = await root.ownerDocument.defaultView.fetch('/api/ai-input-preview', {
          method: 'POST', cache: 'no-store', credentials: 'same-origin', signal: controller.signal,
          headers: { 'Content-Type': 'application/json', 'X-Novelight-Input-Preview': '1',
            Authorization: 'Bearer ' + current.data.session.access_token },
          body: JSON.stringify({ featureKey: feature, selection })
        });
        if (!response.ok) throw new Error('unavailable');
        const value = await response.json();
        await verifyStagingInputActor(root, client, host, actor);
        if (!host.current() || value.featureKey !== feature || value.aiEnabled !== false ||
            !/^[a-f0-9]{64}$/.test(value.sourceHash || '') ||
            (secondary ? Object.hasOwn(value, 'selection') : JSON.stringify(value.selection) !== JSON.stringify(selection))) throw new Error('unavailable');
        const view = root.ownerDocument.defaultView;
        if (value.insufficient && value.mayRequest === false && localNotes(view.location)) {
          return status => { status.textContent = 'AI未実行・料金なし。' + value.insufficient; };
        }
        if (value.mayRequest === true && localNotes(view.location)) {
          return (status, summary) => view.NovelightOwnerContinuation?.(value, inputSpecs[feature][0], null, status, summary);
        }
      } finally {
        root.ownerDocument.defaultView.clearTimeout(timer);
        const index = host.cleanups.indexOf(abort);
        if (index >= 0) host.cleanups.splice(index, 1);
      }
    };
  }

  // This is only the existing Staging page's input-confirmation surface.
  // The browser bootstrap already validates the preview configuration.
  // Do not add a data route, send a selection, accept a candidate, or
  // enable AI. The existing server APIs remain the authorization boundary.
  function localNotes(location) {
    return location?.protocol === 'http:' && location.hostname === '127.0.0.1' &&
      location.port && location.pathname === '/story-notes.html';
  }

  function stagingInputHost(document, client, page) {
    const location = document?.defaultView?.location;
    if ((!Object.hasOwn(stagingFeatures, page) && !stagingAuthorPages.has(page) && !stagingReaderPages.has(page)) ||
        (!localNotes(location) && (location?.protocol !== 'https:' ||
          !location.hostname.endsWith('.vercel.app'))) ||
        location.hostname === 'novelrise.vercel.app' ||
        location.pathname.split('/').pop() !== page ||
        !/^https:\/\/[a-z]{20}\.supabase\.co$/.test(client?.supabaseUrl || '') ||
        client.supabaseUrl === 'https://fiepaguycecrredwrcwx.supabase.co') {
      return null;
    }
    return document.querySelector('[data-novelight-ai-review-host]');
  }

  // Called before each existing authorized GET. Old responses cannot
  // restore an input panel after a newer request, navigation or auth change.
  function stagingSessionScope(session) {
    if (typeof session?.user?.id !== 'string' || !session.user.id ||
        session.user.is_anonymous === true ||
        typeof session.access_token !== 'string' || !session.access_token) return null;
    return { actorId: session.user.id, accessToken: session.access_token };
  }

  function sameStagingSession(left, right) {
    return Boolean(left && right && left.actorId === right.actorId &&
      left.accessToken === right.accessToken);
  }

  function beginStagingReadOnlyPage({ document, client, page }) {
    const root = stagingInputHost(document, client, page);
    if (!root) return null;
    stagingHosts.get(root)?.dispose();
    root.hidden = true;
    root.replaceChildren();
    const ticket = Object.freeze({});
    const doc = root.ownerDocument;
    const win = doc.defaultView;
    let disposed = false;
    let subscription;
    let authScope = null;
    const forms = [];
    const cleanups = [];
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      authScope = null;
      for (const cleanup of [...cleanups]) cleanup();
      for (const form of forms) form.invalidate();
      root.replaceChildren();
      root.hidden = true;
      win.removeEventListener('pagehide', dispose);
      win.removeEventListener('pageshow', onPageShow);
      win.removeEventListener('popstate', dispose);
      doc.removeEventListener('visibilitychange', dispose);
      subscription?.unsubscribe?.();
      if (stagingHosts.get(root)?.ticket === ticket) stagingHosts.delete(root);
    };
    // The initial pageshow can precede the authorized GET response.
    // Only history restoration must revoke the current input ticket.
    const onPageShow = (event) => {
      if (event.persisted !== false) dispose();
    };
    const current = () => !disposed && stagingHosts.get(root)?.ticket === ticket;
    // Auth recovery may emit SIGNED_IN before INITIAL_SESSION / the first GET.
    // Accept only one exact user + access-token scope, never an event name alone.
    const acceptSession = (session) => {
      const scope = stagingSessionScope(session);
      if (!current() || !scope || (authScope && !sameStagingSession(authScope, scope))) {
        dispose();
        return false;
      }
      authScope = scope;
      return true;
    };
    const matchesSession = (session) => sameStagingSession(authScope, stagingSessionScope(session));
    stagingHosts.set(root, { ticket, current, dispose, forms, cleanups, acceptSession, matchesSession, sourceUrl: client.supabaseUrl });
    try {
      win.addEventListener('pagehide', dispose);
      win.addEventListener('pageshow', onPageShow);
      win.addEventListener('popstate', dispose);
      doc.addEventListener('visibilitychange', dispose);
      const registration = client.auth.onAuthStateChange((event, session) => {
        if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN') acceptSession(session);
        else dispose();
      });
      subscription = registration?.data?.subscription;
      if (typeof subscription?.unsubscribe !== 'function' || !current()) {
        subscription?.unsubscribe?.();
        dispose();
        return null;
      }
      return ticket;
    } catch {
      dispose();
      return null;
    }
  }

  function clearStagingReadOnlyPage({ document, client, page }) {
    const root = stagingInputHost(document, client, page);
    if (root) stagingHosts.get(root)?.dispose();
  }

  // Read the existing Preview environment facts before any additional
  // authentication or target reads. Browser URL alone does not prove the
  // server-side admin API uses Staging.
  async function verifyStagingInputServer(root) {
    const win = root.ownerDocument.defaultView;
    const response = await win.fetch('/api/staging-environment-facts', {
      cache: 'no-store', credentials: 'same-origin'
    });
    if (!response.ok) throw new Error('unavailable');
    const facts = await response.json();
    const host = stagingHosts.get(root);
    const normal = facts.supabase?.url === 'https://wmlzjgvxgoyrovdhbqbg.supabase.co';
    const isolated = facts.isolatedText?.sourceUrl === facts.supabase?.url &&
      facts.isolatedText?.accountingUrl === 'https://wmlzjgvxgoyrovdhbqbg.supabase.co' &&
      facts.isolatedText?.sourceActorAuthority === 'source-auth' &&
      facts.isolatedText?.financialActorAuthority === 'accounting-auth-and-owner-scope';
    const local = localNotes(win.location);
    if ((local ? (!normal || facts.runtime !== 'owner-loopback' || facts.operatorInput !== true ||
          facts.aiTextExecutionEnabled !== false) : facts.vercelEnv !== 'preview') ||
        facts.supabase?.url !== host?.sourceUrl || (!normal && !isolated)) {
      throw new Error('unavailable');
    }
    if (host) host.secondaryInput = normal && facts.operatorInput === true && facts.secondaryInput === true;
    if (host) host.operatorInput = normal && facts.operatorInput === true;
    if (host) host.textExecutionEnabled = facts.aiTextExecutionEnabled === true;
  }

  // This check grants visibility only. Every selection still goes through
  // the original server-side session, audience and source checks.
  async function verifyOperatorPanel(root, client, host, session) {
    if (!host.current() || !host.matchesSession(session)) throw new Error('unavailable');
    if (!host.operatorInput) return;
    if (host.textExecutionEnabled) throw new Error('unavailable');
    const win = root.ownerDocument.defaultView;
    const response = await win.fetch('/api/ai-input-preview', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'X-Novelight-Input-Preview': '1',
        Authorization: 'Bearer ' + session.access_token },
      body: JSON.stringify({ action: 'operator-access' })
    });
    if (!response.ok) throw new Error('unavailable');
    const access = await response.json();
    const after = await client.auth.getSession();
    const remaining = access.expiresAt * 1000 - Date.now();
    if (access.operatorInput !== true || access.aiEnabled !== false ||
        !Number.isSafeInteger(access.expiresAt) || remaining <= 0 || remaining > 3600000 ||
        after?.error || !host.matchesSession(after?.data?.session) || !host.current()) {
      throw new Error('unavailable');
    }
    if (localNotes(win.location)) {
      if (!Number.isSafeInteger(access.remainingNanoUsd) || access.remainingNanoUsd < 0) throw new Error('unavailable');
      host.localBalance = (access.remainingNanoUsd / 1e9).toFixed(9);
    }
    const timer = win.setTimeout(host.dispose, remaining);
    host.cleanups.push(() => win.clearTimeout(timer));
  }

  // Explicit consent, prepare, then a single user-triggered POST. Uses the
  // existing form/ticket/renderer and lifecycle erasure, never trial fixtures.
  function mountTextExecution(root, client, host, section, feature, form) {
    if (host.textExecutionEnabled !== true || feature === 'art-generation') return null;
    const doc = root.ownerDocument;
    const resultRoot = doc.createElement('div');
    const consentLabel = doc.createElement('label');
    const consent = doc.createElement('input');
    consent.type = 'checkbox';
    consentLabel.append(consent, '選択した入力をOpenAIへ送信することに同意します。標準の監視保持があり、保存OFFは保持ゼロを意味しません。');
    const prepare = doc.createElement('button');
    prepare.type = 'button'; prepare.textContent = 'AI送信対象を確認する';
    const execute = doc.createElement('button');
    execute.type = 'button'; execute.textContent = '確認した入力でAIを1回実行する'; execute.disabled = true;
    const status = doc.createElement('p'); status.setAttribute('aria-live', 'polite');
    section.append(consentLabel, prepare, execute, status, resultRoot);
    let revision = 0, pending = null, attempted = false, busy = false;
    const abort = new doc.defaultView.AbortController();
    const clear = () => { revision++; pending = null; execute.disabled = true; status.textContent = ''; };
    const flow = createOfflineScreenFlow({formRoot: section, resultRoot, form, feature,
      isCurrent: host.current, subscribeScopeChange: dispose => {
        const stop = () => { clear(); abort.abort(); dispose(); };
        host.cleanups.push(stop);
        return () => { const i = host.cleanups.indexOf(stop); if (i >= 0) host.cleanups.splice(i, 1); };
      }});
    if (!flow) return null;
    section.addEventListener('input', clear); section.addEventListener('change', clear);
    const send = async (body) => {
      const token = await verifyStagingInputActor(root, client, host, null);
      const timer = doc.defaultView.setTimeout(() => abort.abort(), 160000);
      try {
        const r = await doc.defaultView.fetch('/api/ai-text-review', {method: 'POST', cache: 'no-store',
          credentials: 'same-origin', signal: abort.signal,
          headers: {'Content-Type': 'application/json', 'X-Novelight-Text-Review': '1', Authorization: 'Bearer ' + token},
          body: JSON.stringify(body)});
        if (!r.ok) throw new Error('unavailable');
        const value = await r.json();
        await verifyStagingInputActor(root, client, host, null);
        return value;
      } finally { doc.defaultView.clearTimeout(timer); }
    };
    prepare.addEventListener('click', async () => {
      if (busy || attempted || !consent.checked || !host.current()) return;
      clear(); const current = revision; const ticket = flow.begin();
      if (!ticket) return;
      busy = true; prepare.disabled = true;
      try {
        const value = await send({action: 'prepare', ...ticket.request, consent: true});
        if (current !== revision || !host.current() || !consent.checked) return;
        if (value.featureKey !== feature || !/^[a-f0-9]{64}$/.test(value.sourceHash || '') ||
            !/^[a-f0-9-]{36}$/.test(value.operationId || '') || value.model !== 'gpt-5.6-luna' ||
            value.capJPY !== 250 || !(Date.parse(value.expiresAt) > Date.now())) throw new Error('unavailable');
        if (value.executionEnabled !== true) { status.textContent = '入力対象を確認しました。AI実行は停止しています。'; return; }
        pending = {ticket, value}; execute.disabled = false;
        status.textContent = '最大250円を内部予約します。円建て請求確定額の保証ではありません。';
      } catch { if (current === revision) status.textContent = '送信対象を確認できませんでした。'; }
      finally { busy = false; prepare.disabled = attempted; }
    });
    execute.addEventListener('click', async () => {
      if (!pending || busy || attempted || !consent.checked || !host.current()) return;
      const selected = pending; const current = revision;
      pending = null; busy = true; attempted = true; prepare.disabled = true; execute.disabled = true;
      try {
        const value = await send({action: 'execute', ...selected.ticket.request, consent: true,
          operationId: selected.value.operationId, sourceHash: selected.value.sourceHash});
        if (current !== revision || !host.current()) return;
        if (value.operationId !== selected.value.operationId || value.sourceHash !== selected.value.sourceHash ||
            !flow.present(selected.ticket.ticket, {featureKey: value.featureKey, result: value.result})) throw new Error('unavailable');
        status.textContent = 'AIの候補です。内容を確認してから利用してください。';
      } catch { if (current === revision) { flow.clear(); status.textContent = '結果を確認できませんでした。自動再送は行いません。'; } }
      finally { busy = false; }
    });
    return flow;
  }

  async function verifyStagingInputActor(root, client, host, actor) {
    if (!host.current() || !visibleReviewHost(root)) throw new Error('unavailable');
    const before = await client.auth.getSession();
    const session = before?.data?.session;
    if (before?.error || !host.matchesSession(session) ||
        (actor && session.user?.id !== actor)) throw new Error('unavailable');
    const verified = await client.auth.getUser(session.access_token);
    const user = verified?.data?.user;
    if (verified?.error || !user?.id || user.is_anonymous === true ||
        user.id !== session.user?.id || (actor && user.id !== actor)) {
      throw new Error('unavailable');
    }
    if (actor) {
      const response = await root.ownerDocument.defaultView.fetch('/api/admin-access', {
        headers: { Authorization: 'Bearer ' + session.access_token, Accept: 'application/json' },
        cache: 'no-store', credentials: 'same-origin'
      });
      if (!response.ok || (await response.json()).admin !== true) {
        throw new Error('unavailable');
      }
    }
    const after = await client.auth.getSession();
    if (after?.error || !host.matchesSession(after?.data?.session) ||
        !host.current() || !visibleReviewHost(root)) throw new Error('unavailable');
    return session.access_token;
  }

  // Existing report and inquiry lists supply only their already authorized
  // identifiers. Do not collect email, subject, body or unrelated rows here.
  function stagingTargets(rows, key, feature) {
    const seen = new Set();
    const targets = [];
    for (const row of Array.isArray(rows) ? rows.slice(0, 200) : []) {
      const targetId = String(row?.[key] ?? '');
      if (!id(targetId) || seen.has(targetId)) continue;
      if (!['new', 'reviewing'].includes(row.status)) continue;
      if (feature === 'inquiry-assistant' &&
          !['課金・解約', '投稿・作品', '不具合・技術的な問題', 'その他'].includes(row.category)) continue;
      const novelId = String(row?.novel_id_snapshot ?? '');
      if (feature !== 'inquiry-assistant' && !id(novelId)) continue;
      seen.add(targetId);
      targets.push({ id: targetId, novelId });
    }
    return targets;
  }

  async function readStagingGeneralNovel(client, novelId) {
    // Same authenticated RLS read used on novel.html, restricted to a
    // previously returned report target and general published metadata.
    const response = await client.from('novels').select('id,title,status,content_rating')
      .eq('id', novelId).eq('status', 'published').eq('content_rating', 'general').maybeSingle();
    const row = response?.data;
    if (response?.error || String(row?.id) !== novelId ||
        row.status !== 'published' || row.content_rating !== 'general') throw new Error('unavailable');
    return row;
  }

  // One visible, explicitly reviewed excerpt; no automatic redaction or
  // submission. Server canonical-body/hash checks still apply in a future
  // separately approved handoff. All content is discarded on scope changes.
  function mountStagingTargetReview({ root, client, host, actor, feature, targets }) {
    const doc = root.ownerDocument;
    const section = doc.createElement('section');
    const heading = doc.createElement('h3');
    heading.textContent = inputSpecs[feature][0];
    section.appendChild(heading);
    root.appendChild(section);
    const select = doc.createElement('select');
    styleControl(select);
    option(doc, select, '', '確認対象を選択してください');
    for (const target of targets) option(doc, select, target.id, '確認対象 #' + target.id);
    const load = doc.createElement('button');
    load.type = 'button';
    load.textContent = '選択した対象の読み取り確認';
    styleControl(load);
    load.disabled = targets.length === 0;
    const status = doc.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = targets.length ? '対象の認可と公開条件を確認します。' : '取得済みの対象一覧に確認可能な候補がありません。';
    const content = doc.createElement('div');
    section.append(select, load, status, content);
    let generation = 0;
    let currentForm = null;
    let currentTextFlow = null;
    let source = null;
    let sourceBody = '';
    const reset = () => {
      generation += 1;
      currentTextFlow?.dispose();
      currentTextFlow = null;
      currentForm?.invalidate();
      currentForm = null;
      if (source) source.value = '';
      source = null;
      sourceBody = '';
      content.replaceChildren();
    };
    host.cleanups.push(reset);
    select.addEventListener('change', reset);
    const active = (revision) => generation === revision &&
      host.current() && visibleReviewHost(section);
    const check = async (revision) => {
      if (!active(revision)) throw new Error('unavailable');
      const token = await verifyStagingInputActor(root, client, host, actor);
      if (!active(revision)) throw new Error('unavailable');
      return token;
    };
    const showForm = (catalog) => {
      const formRoot = doc.createElement('div');
      content.appendChild(formRoot);
      currentForm = buildSelectionForm(formRoot, feature, catalog, false,
          host.secondaryInput ? formalInputConfirmation(root, client, host, feature, true, actor) : null);
      if (!currentForm) throw new Error('unavailable');
      currentTextFlow = mountTextExecution(root, client, host, formRoot, feature, currentForm);
    };
    function reviewExcerpt(targetId, body, revision) {
      if (typeof body !== 'string' || !body.trim() || body.length > 200000 ||
          !active(revision)) throw new Error('unavailable');
      content.replaceChildren();
      const instructions = doc.createElement('p');
      instructions.textContent = '確認する範囲（最大1900文字）を選択してください。個人情報・機密情報を含む範囲は選択しないでください。';
      const field = doc.createElement('textarea');
      field.readOnly = true;
      field.rows = 8;
      field.value = body;
      // Textareas normalize CRLF. Do not attest offsets against a changed body.
      if (field.value !== body) throw new Error('unavailable');
      styleControl(field);
      source = field;
      sourceBody = body;
      body = '';
      const confirm = doc.createElement('button');
      confirm.type = 'button';
      confirm.textContent = '選択範囲を確認する（送信なし）';
      styleControl(confirm);
      content.append(instructions, field, confirm);
      confirm.addEventListener('click', async () => {
        if (!active(revision) || source !== field || confirm.disabled) return;
        confirm.disabled = true;
        try {
          const offset = field.selectionStart;
          const length = field.selectionEnd - offset;
          const excerpt = sourceBody.slice(offset, offset + length);
          if (!Number.isSafeInteger(offset) || offset < 0 || length < 1 ||
              length > 1900 || !excerpt.trim() ||
              /@|https?:\/\/|[0-9０-９]{5,}/iu.test(excerpt) ||
              /(?:[0-9０-９][\s().\-－ー]*){7}/u.test(excerpt)) {
            status.textContent = '確認範囲を選び直してください。';
            confirm.disabled = false;
            return;
          }
          const win = doc.defaultView;
          const digest = await win.crypto.subtle.digest('SHA-256', new win.TextEncoder().encode(JSON.stringify(sourceBody)));
          const reviewedBodyHash = Array.from(new Uint8Array(digest), (value) =>
            value.toString(16).padStart(2, '0')).join('');
          await check(revision);
          const catalogName = feature === 'comment-moderation' ? 'comments' :
            feature === 'policy-risk-review' ? 'episodes' : 'inquiries';
          field.value = '';
          source = null;
          sourceBody = '';
          content.replaceChildren();
          showForm({
            [catalogName]: [{ id: targetId, label: '確認対象 #' + targetId }],
            reviewedExcerpt: { targetId, reviewedBodyHash, ranges: [{ offset, length }] }
          });
          status.textContent = '確認済み範囲を入力欄に反映しました。AI実行は停止中です。';
        } catch {
          if (active(revision)) {
            reset();
            status.textContent = '認証または原文照合に失敗しました。対象を読み直してください。';
          }
        }
      });
    }
    load.addEventListener('click', async () => {
      reset();
      const revision = generation;
      const target = targets.find((row) => row.id === select.value);
      if (!target || !active(revision)) return;
      load.disabled = true;
      status.textContent = '読み取り条件を確認中…';
      try {
        const token = await check(revision);
        if (feature === 'inquiry-assistant') {
          // Existing admin detail GET independently rechecks its allowlist.
          const response = await doc.defaultView.fetch('/api/admin-inquiries?id=' + encodeURIComponent(target.id), {
            headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
            cache: 'no-store', credentials: 'same-origin'
          });
          if (!response.ok) throw new Error('unavailable');
          const row = (await response.json()).inquiry;
          if (String(row?.id) !== target.id || !['new', 'reviewing'].includes(row.status) ||
              !['課金・解約', '投稿・作品', '不具合・技術的な問題', 'その他'].includes(row.category)) {
            throw new Error('unavailable');
          }
          await check(revision);
          reviewExcerpt(target.id, row.message, revision);
        } else {
          const novel = await readStagingGeneralNovel(client, target.novelId);
          if (feature === 'classification-anomaly') {
            await check(revision);
            showForm({ novels: [{ id: target.novelId, label: String(novel.title || '確認対象作品') }] });
          } else if (feature === 'policy-risk-review') {
            const response = await client.from('episodes')
              .select('id,novel_id,content,status,scheduled_publish_at')
              .eq('id', target.id).eq('novel_id', target.novelId).eq('status', 'published').maybeSingle();
            const row = response?.data;
            if (response?.error || String(row?.id) !== target.id ||
                String(row.novel_id) !== target.novelId || row.status !== 'published' ||
                (row.scheduled_publish_at !== null && !(Date.parse(row.scheduled_publish_at) <= Date.now()))) {
              throw new Error('unavailable');
            }
            await readStagingGeneralNovel(client, target.novelId);
            await check(revision);
            reviewExcerpt(target.id, row.content, revision);
          } else {
            // Existing reader-visible comment feed. Only public, non-spoiler
            // candidates from the report's published general novel are used.
            const response = await client.rpc('novelight_comment_feed', {
              p_novel_id: target.novelId, p_limit: 50
            });
            if (response?.error || !Array.isArray(response?.data) || response.data.length > 50) {
              throw new Error('unavailable');
            }
            const comments = response.data.filter((row) => typeof row?.id === 'string' &&
              uuid.test(row.id) && row.is_hidden === false && row.is_spoiler === false &&
              typeof row.body === 'string');
            await readStagingGeneralNovel(client, target.novelId);
            await check(revision);
            const picker = doc.createElement('select');
            styleControl(picker);
            option(doc, picker, '', '公開コメント候補を選択');
            const ids = new Set();
            for (const row of comments) {
              if (ids.has(row.id)) throw new Error('unavailable');
              ids.add(row.id);
              option(doc, picker, row.id, '公開コメント候補 ' + ids.size);
            }
            content.appendChild(picker);
            // Keep only the visible selection metadata. Re-read the selected
            // comment using the same bounded feed when explicitly selected.
            picker.addEventListener('change', async () => {
              const commentId = picker.value;
              if (!ids.has(commentId) || !active(revision)) return;
              picker.disabled = true;
              try {
                await check(revision);
                await readStagingGeneralNovel(client, target.novelId);
                const fresh = await client.rpc('novelight_comment_feed', {
                  p_novel_id: target.novelId, p_limit: 50
                });
                const matches = Array.isArray(fresh?.data) && fresh.data.length <= 50
                  ? fresh.data.filter((row) => row.id === commentId && row.is_hidden === false &&
                      row.is_spoiler === false && typeof row.body === 'string') : [];
                if (fresh?.error || matches.length !== 1) throw new Error('unavailable');
                await readStagingGeneralNovel(client, target.novelId);
                await check(revision);
                reviewExcerpt(commentId, matches[0].body, revision);
              } catch {
                if (active(revision)) {
                  status.textContent = '対象コメントを確認できませんでした。';
                  picker.disabled = false;
                }
              }
            });
          }
        }
        if (active(revision)) status.textContent = '対象の読み取り確認が完了しました。AIは実行していません。';
      } catch {
        if (active(revision)) {
          reset();
          status.textContent = '対象の認可・公開条件・読み取り状態を確認できませんでした。';
        }
      } finally {
        if (host.current()) load.disabled = targets.length === 0;
      }
    });
  }

  async function mountStagingReadOnlyPage({ document, client, page, publicChoices, stagingReadOnly }) {
    const root = stagingInputHost(document, client, page);
    if (!root) return false;
    const reader = page === 'search.html';
    let ticket = stagingReadOnly?.ticket;
    if (reader) ticket = beginStagingReadOnlyPage({ document, client, page });
    const host = stagingHosts.get(root);
    if (!ticket || host?.ticket !== ticket || !host.current()) return false;
    const actor = reader ? null : stagingReadOnly?.actorId;
    if (!reader && (typeof actor !== 'string' || !actor)) {
      host.dispose();
      return false;
    }
    // Re-check outside the synchronous auth callback. Bind the successful GET's
    // exact session, including its token, before exposing even the input opener.
    try {
      const current = await client.auth.getSession();
      if (!host.current()) return false;
      const session = current?.data?.session;
      if (current?.error || !host.acceptSession(session) ||
          (!reader && !sameStagingSession(stagingSessionScope(session), stagingReadOnly))) {
        host.dispose();
        return false;
      }
      await verifyStagingInputServer(root);
      await verifyOperatorPanel(root, client, host, session);
    } catch {
      host.dispose();
      return false;
    }
    const doc = root.ownerDocument;
    const heading = doc.createElement('h2');
    heading.textContent = 'Staging限定・AI入力確認（実行停止中）';
    const notice = doc.createElement('p');
    notice.textContent = '既存認証の範囲で入力形式だけを確認します。AI実行・回答取得・送信はできません。';
    const open = doc.createElement('button');
    open.type = 'button';
    open.textContent = '認証を確認して入力欄を開く';
    styleControl(open);
    root.replaceChildren(heading, notice, open);
    root.hidden = false;
    open.addEventListener('click', async () => {
      if (!host.current() || !visibleReviewHost(root) || open.disabled) return;
      open.disabled = true;
      try {
        await verifyStagingInputServer(root);
        await verifyStagingInputActor(root, client, host, actor);
        const choices = reader ? {
          genres: publicChoices?.genres,
          tags: publicChoices?.tags
        } : {};
        open.remove();
        for (const feature of stagingFeatures[page]) {
          const section = doc.createElement('section');
          const title = doc.createElement('h3');
          title.textContent = inputSpecs[feature][0];
          section.appendChild(title);
          root.appendChild(section);
          const form = buildSelectionForm(section, feature, choices, false,
            host.secondaryInput ? formalInputConfirmation(root, client, host, feature, true, actor) : null);
          if (!form) throw new Error('unavailable');
          host.forms.push(form);
          mountTextExecution(root, client, host, section, feature, form);
        }
        if (page === 'admin-reports.html') {
          for (const [feature, key] of [
            ['classification-anomaly', 'novel_id_snapshot'],
            ['policy-risk-review', 'episode_id_snapshot'],
            ['comment-moderation', 'novel_id_snapshot']
          ]) {
            mountStagingTargetReview({ root, client, host, actor, feature,
              targets: stagingTargets(stagingReadOnly?.targets, key, feature) });
          }
        }
        if (page === 'admin-inquiries.html') {
          mountStagingTargetReview({ root, client, host, actor, feature: 'inquiry-assistant',
            targets: stagingTargets(stagingReadOnly?.targets, 'id', 'inquiry-assistant') });
        }
      } catch {
        host.dispose();
      }
    });
    return true;
  }

  // All production placements are permanently hidden while Gate A is frozen.
  // The existing page code invokes this only from its current access/load
  // path. There is no URL switch, environment switch, or browser-side enable.
  // No private value is read from the page, collected, transmitted or stored.

  // Owner choices are metadata only, under the current authenticated RLS
  // client. Never accept a browser catalog, a collaborator or a service key.
  async function readStagingAuthorChoices({ root, client, host, page, scope }) {
    const actorId = scope.actorId;
    const check = async () => {
      await verifyStagingInputActor(root, client, host, null);
    };
    const catalog = {};
    await check();
    if (page === 'analytics.html') {
      const result = await client.from('profiles').select('plan')
        .eq('id', actorId).single();
      await check();
      if (result?.error || !result?.data) throw new Error('unavailable');
      catalog.plan = String(result.data.plan || '').toLowerCase();
      if (!['standard', 'premium'].includes(catalog.plan)) return catalog;
    }
    let query = client.from('novels').select('id,user_id,title').eq('user_id', actorId);
    if (page !== 'analytics.html') query = query.eq('id', scope.novelId);
    const works = await query.order('id', { ascending: true }).limit(200);
    await check();
    if (works?.error || !Array.isArray(works?.data) || works.data.length > 200 ||
        (page !== 'analytics.html' && works.data.length !== 1)) {
      throw new Error('unavailable');
    }
    const workIds = new Set();
    catalog.novels = works.data.map((row) => {
      const novelId = String(row?.id ?? '');
      if (!id(novelId) || row.user_id !== actorId || workIds.has(novelId) ||
          (page !== 'analytics.html' && novelId !== scope.novelId)) {
        throw new Error('unavailable');
      }
      workIds.add(novelId);
      return { id: novelId, label: String(row.title || '作品 #' + novelId) };
    });
    if (['story-notes.html', 'episode-edit.html', 'analytics.html'].includes(page)) {
      catalog.episodes = [];
      if (workIds.size) {
        let episodes = client.from('episodes').select('id,novel_id,user_id,title,episode_number')
          .eq('user_id', actorId).in('novel_id', [...workIds]);
        if (page === 'episode-edit.html') episodes = episodes.eq('id', scope.episodeId);
        const result = await episodes.order('id', { ascending: true }).limit(2000);
        await check();
        if (result?.error || !Array.isArray(result?.data) || result.data.length > 2000 ||
            (page === 'episode-edit.html' && result.data.length !== 1)) {
          throw new Error('unavailable');
        }
        const seen = new Set();
        catalog.episodes = result.data.map((row) => {
          const episodeId = String(row?.id ?? '');
          const novelId = String(row?.novel_id ?? '');
          if (!id(episodeId) || row.user_id !== actorId || !workIds.has(novelId) ||
              seen.has(episodeId) ||
              (page === 'episode-edit.html' && episodeId !== scope.episodeId)) {
            throw new Error('unavailable');
          }
          seen.add(episodeId);
          return { id: episodeId, novelId,
            label: String(row.title || '第' + row.episode_number + '話') };
        });
      }
    }
    if (page === 'novel-edit.html') {
      // Reuse the official composer's eligibility/geometry checks.
      const composer = root.ownerDocument.defaultView.NovelightThumbnailComposer;
      const library = typeof composer?.loadLibrary === 'function'
        ? await composer.loadLibrary(client) : null;
      await check();
      catalog.templates = library?.ready === true && Array.isArray(library.templates)
        ? library.templates.filter((row) => typeof row?.template_key === 'string' &&
            safeKey.test(row.template_key) && row.availability_status === 'active')
          .map((row) => ({ id: row.template_key, label: row.template_key })) : [];
    }
    if (page === 'novel.html') {
      // The existing owner-visible feed supplies its own moderation eligibility.
      // Retain IDs only, never display or retain comment bodies or user details.
      const result = await client.rpc('novelight_comment_feed', {
        p_novel_id: scope.novelId, p_limit: 50
      });
      await check();
      if (result?.error || !Array.isArray(result?.data) || result.data.length > 50) {
        throw new Error('unavailable');
      }
      const seen = new Set();
      catalog.comments = result.data.filter((row) =>
        typeof row?.id === 'string' && uuid.test(row.id) &&
        row.can_moderate === true && row.is_hidden === false && row.is_spoiler === false &&
        typeof row.body === 'string' && row.body.trim() && row.body.length <= 4000
      ).map((row) => {
        if (seen.has(row.id)) throw new Error('unavailable');
        seen.add(row.id);
        return { id: row.id, novelId: scope.novelId, label: '公開コメント候補 ' + seen.size };
      });
    }
    await check();
    return catalog;
  }

  async function mountPrepublishTrial(root, client, host) {
    // Discovery is read-only and default 404. Never auto-start a paid request.
    let scope;
    const headers = async () => {
      await verifyStagingInputActor(root, client, host, null);
      const current = await client.auth.getSession();
      if (current?.error || !host.matchesSession(current?.data?.session)) throw new Error('unavailable');
      return { 'X-Novelight-Prepublish-Trial': '1', Authorization: 'Bearer ' + current.data.session.access_token };
    };
    try {
      const response = await root.ownerDocument.defaultView.fetch('/api/ai-prepublish-trial', {
        method: 'GET', cache: 'no-store', credentials: 'same-origin', headers: await headers(),
        signal: root.ownerDocument.defaultView.AbortSignal.timeout(15000)
      });
      if (!response.ok) return;
      scope = await response.json();
      if (!host.current() || scope.featureKey !== 'prepublish-check' || scope.fixtureOnly !== true || scope.capJPY !== 250 || !/^[a-f0-9]{64}$/.test(scope.sourceHash || '')) return;
    } catch { return; }
    const doc = root.ownerDocument;
    const section = doc.createElement('section');
    section.setAttribute('data-novelight-prepublish-trial', '');
    const notice = doc.createElement('p');
    notice.textContent = '運営限定・架空入力の1回試験。作品本文は送信しません。上限250円。保存OFFでも標準監視保持は残ります。';
    const fixture = doc.createElement('pre');
    fixture.textContent = scope.fixtureText;
    const button = doc.createElement('button');
    button.type = 'button'; button.textContent = '架空入力で公開前チェックを1回実行';
    styleControl(button);
    const result = doc.createElement('div');
    result.setAttribute('data-novelight-trial-result', '');
    let consumed = false;
    let controller = null;
    const selected = () => {
      const form = root.querySelector('[data-novelight-ai-form="prepublish-check"]');
      const work = form?.querySelector('[data-ai-field="novelId"]');
      const episodes = form?.querySelector('[data-ai-field="episodeIds"]');
      return work?.value === scope.selection.novelId && Array.from(episodes?.selectedOptions || []).map(o => o.value).join(',') === scope.selection.episodeIds.join(',');
    };
    const changed = () => { clearResult(result); controller?.abort(); button.disabled = consumed || !selected() || !host.current(); };
    root.addEventListener('change', changed);
    root.addEventListener('input', changed);
    host.cleanups.push(() => { controller?.abort(); clearResult(result); fixture.textContent = ''; button.disabled = true; root.removeEventListener('change', changed); root.removeEventListener('input', changed); scope = null; });
    button.addEventListener('click', async () => {
      if (consumed || !host.current() || !selected()) return;
      consumed = true; button.disabled = true;
      controller = new root.ownerDocument.defaultView.AbortController();
      const operation = scope.operationId;
      try {
        const response = await root.ownerDocument.defaultView.fetch('/api/ai-prepublish-trial', {
          method: 'POST', cache: 'no-store', credentials: 'same-origin',
          // Host75s absolute + known-receipt cleanup10s < Vercel90s < browser95s.
          signal: root.ownerDocument.defaultView.AbortSignal.any([controller.signal, root.ownerDocument.defaultView.AbortSignal.timeout(95000)]),
          headers: { ...await headers(), 'Content-Type': 'application/json' },
          body: JSON.stringify({ operationId: operation, selection: scope.selection })
        });
        if (!response.ok) throw new Error('unavailable');
        const envelope = await response.json();
        await headers();
        if (!host.current() || controller.signal.aborted || !selected() || envelope.featureKey !== 'prepublish-check' || envelope.trial?.fixtureOnly !== true || envelope.trial.operationId !== operation) throw new Error('unavailable');
        if (!render(result, envelope)) throw new Error('unavailable');
      } catch { clearResult(result); }
    });
    section.appendChild(notice); section.appendChild(fixture); section.appendChild(button); section.appendChild(result);
    root.appendChild(section); changed();
  }

  async function mountStagingAuthorPage({ document, client, page, authorReadOnly }) {
    const root = stagingInputHost(document, client, page);
    if (!root || !stagingAuthorPages.has(page)) return false;
    // The page supplies only the scope of its already successful owner read.
    // Independently verify that exact session and ownership on the input path.
    const scope = {
      actorId: authorReadOnly?.actorId,
      accessToken: authorReadOnly?.accessToken,
      novelId: authorReadOnly?.novelId,
      episodeId: authorReadOnly?.episodeId
    };
    const ticket = beginStagingReadOnlyPage({ document, client, page });
    const host = stagingHosts.get(root);
    if (!ticket || host?.ticket !== ticket || !host.current()) return false;
    if (typeof scope.actorId !== 'string' || !scope.actorId ||
        typeof scope.accessToken !== 'string' || !scope.accessToken ||
        (page !== 'analytics.html' && !id(scope.novelId)) ||
        (page === 'episode-edit.html' && !id(scope.episodeId))) {
      host.dispose();
      return false;
    }
    try {
      await verifyStagingInputServer(root);
      const current = await client.auth.getSession();
      const session = current?.data?.session;
      if (current?.error || !host.current() ||
          !sameStagingSession(stagingSessionScope(session), scope) ||
          !host.acceptSession(session)) {
        host.dispose();
        return false;
      }
      const verified = await client.auth.getUser(session.access_token);
      const user = verified?.data?.user;
      const after = await client.auth.getSession();
      if (verified?.error || user?.id !== scope.actorId || user.is_anonymous === true ||
          after?.error || !host.matchesSession(after?.data?.session) || !host.current()) {
        host.dispose();
        return false;
      }
      await verifyOperatorPanel(root, client, host, session);
      const doc = root.ownerDocument;
      const heading = doc.createElement('h2');
      const localPaid = host.localBalance && typeof doc.defaultView?.NovelightOwnerContinuation === 'function';
      heading.textContent = localPaid ? '本人限定　残予算 $' + host.localBalance : host.localBalance
        ? '本人限定・入力確認のみ　残予算 $' + host.localBalance + '（実行停止中）'
        : 'Staging限定・作者AI入力確認（実行停止中）';
      const notice = doc.createElement('p');
      notice.textContent = localPaid ? '入力確認は無料です。有料実行の前に送信範囲と料金を確認できます。' : '本人の作品・話・対象コメントの選択肢だけを確認します。AI実行・送信はできません。';
      const open = doc.createElement('button');
      open.type = 'button';
      open.textContent = '認証を確認して入力欄を開く';
      styleControl(open);
      root.replaceChildren(heading, notice, open);
      root.hidden = false;
      open.addEventListener('click', async () => {
        if (!host.current() || !visibleReviewHost(root) || open.disabled) return;
        open.disabled = true;
        try {
          await verifyStagingInputServer(root);
          const choices = await readStagingAuthorChoices({ root, client, host, page, scope });
          if (!host.current() || !visibleReviewHost(root)) throw new Error('unavailable');
          open.remove();
          for (const feature of pageFeatures[page]) {
            const section = doc.createElement('section');
            const title = doc.createElement('h3');
            title.textContent = inputSpecs[feature][0];
            section.appendChild(title);
            root.appendChild(section);
            const form = buildSelectionForm(section, feature, choices, false,
              connectedInputFeatures.has(feature) || (host.operatorInput && operatorAuthorInputs.has(feature)) ? formalInputConfirmation(root, client, host, feature) : null);
            if (!form) throw new Error('unavailable');
            host.forms.push(form);
            mountTextExecution(root, client, host, section, feature, form);
          }
          if (page === 'episode-edit.html') await mountPrepublishTrial(root, client, host);
        } catch {
          host.dispose();
        }
      });
      // The access token is only retained by the existing in-memory auth scope.
      scope.accessToken = null;
      return true;
    } catch {
      host.dispose();
      return false;
    }
  }

  async function mountStagingReaderPage({ document, client, page, readerReadOnly }) {
    const root = stagingInputHost(document, client, page);
    if (!root || !stagingReaderPages.has(page)) return false;
    const ticket = beginStagingReadOnlyPage({ document, client, page });
    const host = stagingHosts.get(root);
    const scope = { ...readerReadOnly };
    if (!ticket || host?.ticket !== ticket || !id(scope.novelId) || !id(scope.episodeId)) {
      host?.dispose(); return false;
    }
    try {
      await verifyStagingInputServer(root);
      const current = await client.auth.getSession();
      const session = current?.data?.session;
      if (current?.error || !sameStagingSession(stagingSessionScope(session), scope) || !host.acceptSession(session)) throw new Error('unavailable');
      const identity = await client.auth.getUser(session.access_token);
      if (identity?.error || identity?.data?.user?.id !== scope.actorId || identity.data.user.is_anonymous === true) throw new Error('unavailable');
      const after = await client.auth.getSession();
      if (after?.error || !host.matchesSession(after?.data?.session) || !host.current()) throw new Error('unavailable');
      await verifyOperatorPanel(root, client, host, session);
      scope.accessToken = null;
      const doc = root.ownerDocument;
      const heading = doc.createElement('h2'); heading.textContent = 'Staging限定・既読範囲の入力確認';
      const notice = doc.createElement('p'); notice.textContent = '記録で確認できる既読話だけを選択できます。AI実行は停止中です。';
      const open = doc.createElement('button'); open.type = 'button';
      open.textContent = '認証を確認して入力欄を開く'; styleControl(open);
      root.replaceChildren(heading, notice, open); root.hidden = false;
      open.addEventListener('click', async () => {
        if (!host.current() || open.disabled || !visibleReviewHost(root)) return;
        open.disabled = true;
        const check = () => verifyStagingInputActor(root, client, host, null);
        try {
          await check();
          const work = await client.from('novels').select('id,status,content_rating').eq('id', scope.novelId).maybeSingle();
          await check();
          if (work?.error || String(work?.data?.id) !== scope.novelId || work.data.status !== 'published' || work.data.content_rating !== 'general') throw new Error('unavailable');
          const history = await client.rpc('novelight_reader_history_stats', { p_limit: 100 });
          await check();
          if (history?.error || history?.data?.semantics?.history_kind !== 'first_valid_read_per_episode' ||
              !Array.isArray(history?.data?.history) || history.data.history.length > 100) throw new Error('unavailable');
          const readIds = new Set(); let highest = 0;
          for (const row of history.data.history) {
            if (String(row.novel_id) !== scope.novelId) continue;
            if (!id(String(row.episode_id)) || !id(String(row.episode_number)) || readIds.has(String(row.episode_id))) throw new Error('unavailable');
            readIds.add(String(row.episode_id)); highest = Math.max(highest, Number(row.episode_number));
          }
          const episodes = await client.from('episodes').select('id,novel_id,status,episode_number,first_published_at,scheduled_publish_at')
            .eq('novel_id', scope.novelId).eq('status', 'published').order('id', { ascending: true }).limit(200);
          await check();
          if (episodes?.error || !Array.isArray(episodes?.data) || episodes.data.length > 200 ||
              !episodes.data.some(row => String(row.id) === scope.episodeId)) throw new Error('unavailable');
          const choices = { novels: [{ id: scope.novelId, label: '現在の公開作品' }], episodes: [], referenceEpisodes: [], comments: [] };
          const seen = new Set(); const now = Date.now();
          for (const row of episodes.data) {
            const episodeId = String(row.id);
            if (!id(episodeId) || !id(String(row.episode_number)) || seen.has(episodeId) || String(row.novel_id) !== scope.novelId || row.status !== 'published') throw new Error('unavailable');
            seen.add(episodeId);
            if ([row.first_published_at, row.scheduled_publish_at].some(value => value !== null && !(typeof value === 'string' && Date.parse(value) <= now))) continue;
            const item = { id: episodeId, novelId: scope.novelId, label: '第' + row.episode_number + '話' };
            if (readIds.has(episodeId)) choices.episodes.push(item);
            else if (history.data.summary?.valid_read_episode_count === history.data.history.length && Number(row.episode_number) > highest) choices.referenceEpisodes.push(item);
          }
          try {
            const feed = await client.rpc('novelight_comment_feed', { p_novel_id: scope.novelId, p_limit: 50 });
            if (!feed?.error && Array.isArray(feed?.data) && feed.data.length <= 50) {
              const comments = new Set();
              for (const row of feed.data) {
                if (typeof row.id !== 'string' || !uuid.test(row.id) || comments.has(row.id) || row.is_hidden !== false || row.is_spoiler !== false) continue;
                comments.add(row.id); choices.comments.push({ id: row.id, novelId: scope.novelId, label: '公開コメント ' + comments.size });
              }
            }
          } catch { /* Other reader features remain available without comments. */ }
          await check(); open.remove();
          for (const feature of pageFeatures[page]) {
            const section = doc.createElement('section'); const title = doc.createElement('h3'); title.textContent = inputSpecs[feature][0];
            section.appendChild(title); root.appendChild(section);
            const form = buildSelectionForm(section, feature, choices, false, formalInputConfirmation(root, client, host, feature));
            if (!form) throw new Error('unavailable'); host.forms.push(form);
            mountTextExecution(root, client, host, section, feature, form);
          }
        } catch { host.dispose(); }
      });
      return true;
    } catch { host.dispose(); return false; }
  }

  function mountDormantPage(options) {
    try {
      if (stagingInputHost(options.document, options.client, options.page)) {
        if (stagingReaderPages.has(options.page)) return mountStagingReaderPage(options).catch(() => false);
        if (stagingAuthorPages.has(options.page)) {
          return mountStagingAuthorPage(options).catch(() => false);
        }
        return mountStagingReadOnlyPage(options).catch(() => false);
      }
      return mountHiddenScreen(options);
    } catch {
      // An unavailable dormant UI must never break the existing page.
      return false;
    }
  }

  function mountHiddenScreen({ document, client, page, publicChoices }) {
    const keys = pageFeatures[page];
    if (!keys || !document || !client?.auth?.onAuthStateChange) return false;
    const root = document.querySelector('[data-novelight-ai-review-host]');
    if (!root) return false;
    const previous = mounted.get(root);
    if (previous) {
      previous.clear();
      if (page === 'search.html' && publicChoices) {
        previous.searchForm?.updatePublicSearchChoices(publicChoices);
      }
      return false;
    }
    root.hidden = true;
    root.replaceChildren();
    const heading = document.createElement('h2');
    heading.textContent = 'AI支援（開発中・利用不可）';
    root.appendChild(heading);
    const forms = [];
    let searchForm = null;
    for (const feature of keys) {
      const section = document.createElement('section');
      const title = document.createElement('h3');
      title.textContent = inputSpecs[feature][0];
      section.appendChild(title);
      const form = buildSelectionForm(section, feature);
      forms.push(form);
      if (page === 'search.html' && feature === 'natural-search-ai') {
        searchForm = form;
        if (publicChoices) form.updatePublicSearchChoices(publicChoices);
      }
      root.appendChild(section);
    }
    const result = document.createElement('div');
    result.setAttribute('aria-live', 'polite');
    root.appendChild(result);
    // Deliberately no authorized live caller; scope cannot become true.
    const controller = createScreenController(result, keys, () => false);
    const clear = () => {
      controller.clear();
      for (const form of forms) form.invalidate();
      root.hidden = true;
    };
    const win = document.defaultView;
    win?.addEventListener('pagehide', clear);
    win?.addEventListener('pageshow', clear);
    win?.addEventListener('popstate', clear);
    document.addEventListener('visibilitychange', clear);
    document.addEventListener('input', controller.clear, true);
    document.addEventListener('change', controller.clear, true);
    client.auth.onAuthStateChange(clear);
    mounted.set(root, { clear, searchForm });
    return true;
  }

  globalThis.NovelightAiReviewResult = Object.freeze({
    // Read-only screen metadata. This never mounts or enables a route.
    screenFor(feature) {
      const pages = Object.keys(pageFeatures).filter(page => pageFeatures[page].includes(feature));
      return pages.length === 1 ? pages[0] : null;
    },
    render,
    projectSelection,
    createScreenController,
    buildSelectionForm,
    createOfflineScreenFlow,
    mountTextExecution,
    openOfflineScreenFlow,
    beginStagingReadOnlyPage,
    clearStagingReadOnlyPage,
    mountDormantPage
  });
})();
