export const contestPageTemplate = String.raw`<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="description" content="NOVELIGHT 第1回 星灯祭。2026年12月1日から31日まで開催。読書ポイント1pt以上の上位5位以内に各1万円、最終順位は2027年1月1日以降、審査後に発表。">
  <title>NOVELIGHT 第1回 星灯祭 | 2026年12月</title>
  <link rel="stylesheet" href="novelight-theme.css" data-novelight-theme="sitewide">
  <link rel="stylesheet" href="novelight-accessibility.css">
  <link rel="stylesheet" href="novelight-contest.css">
</head>
<body class="novelight-theme novelight-page-contest">
  <a href="#main-content" class="skip-link">本文へスキップ</a>
  <header class="contest-site-header">
    <div class="contest-header-inner">
      <a class="contest-brand" href="index.html" aria-label="NOVELIGHT ホーム">
        <img src="assets/novelight-header-logo.webp" alt="NOVELIGHT">
      </a>
      <nav class="contest-header-nav" aria-label="ページメニュー">
        <a href="#entries">参加作品</a>
        <a href="#rules">参加方法</a>
        <a href="/contest-terms">応募要項</a>
        <a href="my-novels.html">自分の作品</a>
      </nav>
    </div>
  </header>

  <main id="main-content" tabindex="-1">
    <section class="contest-reader-hero" id="contestReaderHero" aria-labelledby="contestReaderTitle" hidden>
      <div class="contest-shell contest-reader-hero-inner">
        <h1 id="contestReaderTitle" class="contest-sr-only">第1回 星灯祭 開催中</h1>
        <a class="contest-reader-hero-link" href="#entries" aria-label="星灯祭の参加作品を読みにいく">
          <img src="/assets/home/starfestival_hero_1600x900.webp" width="1600" height="900" alt="第1回 星灯祭 開催中。あなたの読書が、物語の未来を照らす。12月1日〜31日。作品を読みにいく。" decoding="async" loading="eager">
        </a>
        <p>気になる物語を、最初の1話から。会員登録なしでも無料で読めます。</p>
      </div>
    </section>
    <section class="contest-hero" id="contestLegacyHero">
      <div class="contest-hero-light" aria-hidden="true"></div>
      <div class="contest-hero-inner">
        <span class="contest-eyebrow">NOVELIGHT CONTEST / 2026年12月</span>
        <span class="contest-status" id="contestStatus">開催準備中</span>
        <h1>第1回 星灯祭</h1>
        <p class="contest-hero-lead">NOVELIGHT 第1回 星灯祭。読者に届き、続きを読みたいと思わせた物語が、上位を目指せる31日間。</p>
        <div class="contest-hero-actions">
          <a class="contest-button contest-button-primary" href="#entries" id="contestBrowseLink">参加作品を見る</a>
          <a class="contest-button contest-button-secondary" href="#enter" id="contestEnterLink" hidden>作品をエントリーする</a>
        </div>
        <div class="contest-hero-dates">
          <span><strong>応募締切</strong><time datetime="2026-11-30T23:59:59+09:00">11月30日（月）23:59</time></span>
          <span><strong>開催期間</strong><time datetime="2026-12-01T00:00:00+09:00">12月1日（火）〜31日（木）</time></span>
        </div>
      </div>
    </section>

    <section class="contest-shell contest-section" id="entries" aria-labelledby="entriesTitle">
      <div class="contest-section-heading">
        <div>
          <p class="contest-kicker">DISCOVER STORIES</p>
          <h2 id="entriesTitle">参加作品</h2>
          <p class="contest-section-copy" id="contestEntriesIntro">参加作品を読み込んでいます…</p>
        </div>
        <p id="entryCount" class="contest-entry-count" aria-live="polite"></p>
      </div>
      <label class="contest-r15-toggle" for="contestHideR15">
        <input id="contestHideR15" type="checkbox">
        <span>R15作品を表示しない</span>
      </label>
      <p class="contest-note">この設定は通常の作品一覧と共通です。R18・AI生成主体の作品は今回のコンテスト応募対象外です。</p>
      <div id="contestEntries" class="contest-entries-grid" aria-live="polite">
        <p class="contest-list-message">参加作品を読み込んでいます…</p>
      </div>
      <div class="contest-list-bottom">
        <button type="button" id="contestMoreButton" class="contest-button contest-button-secondary" hidden>もっと見る</button>
      </div>
      <div class="contest-interim-banners" role="group" aria-label="星灯祭 中間発表のご案内">
        <div class="contest-interim-banner">
          <strong>第1回 中間発表</strong>
          <time datetime="2026-12-07">12月7日</time>
          <span>以降に見れます。</span>
        </div>
        <div class="contest-interim-banner">
          <strong>第2回 中間発表</strong>
          <time datetime="2026-12-15">12月15日</time>
          <span>以降に見れます。</span>
        </div>
        <div class="contest-interim-banner">
          <strong>第3回 中間発表</strong>
          <time datetime="2026-12-22">12月22日</time>
          <span>以降に見れます。</span>
        </div>
      </div>
    </section>

    <section class="contest-shell contest-section" id="contestRankingSection" aria-labelledby="contestRankingTitle" hidden>
      <div class="contest-section-heading">
        <div><p class="contest-kicker">INTERIM RANKINGS</p>
          <h2 id="contestRankingTitle">中間ランキング TOP 10</h2>
          <p class="contest-section-copy" id="contestRankingDate"></p>
        </div>
      </div>
      <p class="contest-note">発表時点で順位・得点を固定した暫定ランキングです。受賞は独立審査後に確定します。同点は同順位。R15非表示設定は参加作品一覧と共通です。</p>
      <ol id="contestRankingList" class="contest-ranking-list" aria-live="polite"></ol>
    </section>

    <section class="contest-prize-section" aria-labelledby="prizeTitle">
      <div class="contest-shell contest-prize-layout">
        <div>
          <p class="contest-kicker">AWARDS</p>
          <h2 id="prizeTitle">1pt以上の上位5作品に、<span>それぞれ1万円。</span></h2>
          <p>有効得点1pt以上が受賞条件です。対象作品が5作品未満なら受賞数も減ります。5位境界の同点作品は同順位としてすべて受賞できます。</p>
        </div>
        <div class="contest-prize-visual">
          <small>AWARD PER WINNING WORK</small>
          <strong>¥10,000</strong>
          <span>得点1pt以上の入賞作品に</span>
        </div>
      </div>
    </section>

    <section class="contest-shell contest-section" id="rules" aria-labelledby="rulesTitle">
      <p class="contest-kicker">HOW TO WIN</p>
      <h2 id="rulesTitle">あなたの読書が、作品のポイントになる。</h2>
      <p class="contest-section-copy">特別な投票は不要です。気になる作品を読むだけで応援できます。通常の読書と共通の有効読書判定を満たした話が対象です。同じ読者が1作品で有効読了した<strong>異なる話数と合計本文文字数の両方</strong>によって得点が変わり、最も高い到達段階のポイントだけを採用します。</p>
      <p class="contest-note">2026年12月6日改定：読者の参加状況を踏まえて得点条件を見直しました。新ルールは12月1日からの保存済み有効読了記録にも適用します。開催途中の変更となることをお詫び申し上げます。</p>
      <div class="contest-points-grid">
        <article class="contest-points-card">
          <span class="contest-points-level">STEP 01</span>
          <h3>1話以上</h3>
          <strong>1<span>pt</span></strong>
          <p>有効読了した本文合計500文字以上</p>
        </article>
        <article class="contest-points-card">
          <span class="contest-points-level">STEP 02</span>
          <h3>2話以上</h3>
          <strong>2<span>pt</span></strong>
          <p>有効読了した本文合計1,000文字以上</p>
        </article>
        <article class="contest-points-card">
          <span class="contest-points-level">STEP 03</span>
          <h3>3話以上</h3>
          <strong>3<span>pt</span></strong>
          <p>有効読了した本文合計1,500文字以上</p>
        </article>
        <article class="contest-points-card">
          <span class="contest-points-level">STEP 04</span>
          <h3>4話以上</h3>
          <strong>4<span>pt</span></strong>
          <p>有効読了した本文合計2,000文字以上</p>
        </article>
        <article class="contest-points-card">
          <span class="contest-points-level">STEP 05</span>
          <h3>5話以上</h3>
          <strong>5<span>pt</span></strong>
          <p>有効読了した本文合計2,500文字以上</p>
        </article>
      </div>
      <p class="contest-note">本文200文字未満の話は話数・文字数のどちらにも含めません。ログインしていない読者も対象です。1読者・1作品あたり最大5pt。同じ話の読み直しは加算されず、文字数水増しなど不正が疑われる記録は運営審査の対象になります。</p>
    </section>

    <section class="contest-timeline">
      <div class="contest-shell">
        <p class="contest-kicker">RANKING SCHEDULE</p>
        <h2>順位は3回の中間発表で更新。</h2>
        <div class="contest-timeline-grid">
          <div><small>第1回</small><strong>12月7日</strong><span>午前10時前後 公開予定</span></div>
          <div><small>第2回</small><strong>12月15日</strong><span>正午12:00 更新</span></div>
          <div><small>第3回</small><strong>12月22日</strong><span>正午12:00 更新</span></div>
          <div><small>最終順位発表</small><strong>2027年1月1日以降</strong><span>12月31日終了・審査後に発表</span></div>
        </div>
        <p class="contest-note">中間ランキングは12月7日から12月31日まで表示を継続します。発表回ごとの集計結果を次回更新まで固定します。第1回は開催期間中のPVによる暫定順位を掲載します。公開済みの順位はこのページから確認できます。</p>
      </div>
    </section>

    <section class="contest-section contest-enroll-section" id="enter" aria-labelledby="enterTitle" hidden>
      <div class="contest-shell contest-enroll-inner">
        <div class="contest-section-heading">
          <div>
            <p class="contest-kicker">FOR AUTHORS</p>
            <h2 id="enterTitle">あなたの物語を、届けよう。</h2>
            <p class="contest-section-copy">応募できるのは<strong>公開済み10話以上の全年齢・R15作品</strong>（人間執筆またはAI補助）。R18・AI生成主体の作品は対象外です。作者1人1作品、既存作品も参加できます。</p>
          </div>
          <a href="my-novels.html" class="contest-text-link">自分の作品ページから応募 →</a>
        </div>
        <div class="contest-enroll-panel">
          <div class="contest-panel-title">
            <h3>エントリー作品を選択</h3>
            <span id="entryPhaseNote">受付状況を確認しています…</span>
          </div>
          <div id="contestLoginPrompt" class="contest-login-prompt" hidden>
            <p>作品をエントリーするには、作者アカウントでログインしてください。</p>
            <a class="contest-button contest-button-primary" href="login.html?redirect=contest.html">ログインしてエントリー</a>
            <a class="contest-text-link" href="signup.html">新規会員登録</a>
          </div>
          <div id="contestEnrollment" class="contest-enroll-works" aria-live="polite"></div>
          <p class="contest-note">コンテスト終了まで公開10話以上を維持してください。締切後の作品変更・取消はできません。応募時には正式な応募要項への同意が必要です。</p>
        </div>
      </div>
    </section>

    <section class="contest-shell contest-footnote">
      <p>参加・読書は無料です。応募受付は11月30日（月）23:59に終了しました。受賞連絡はNOVELIGHT登録メールに送信し、受賞者は通知から1か月以内に返信してください。賞金は返信受信から1か月以内に楽天銀行から国内銀行口座へ振り込み、手数料は運営が負担します。ご参加には公式応募要項への明示同意が必要です。<a href="/contest-terms">正式応募要項</a>、<a href="terms.html">利用規約</a>と<a href="content-guidelines.html">投稿ガイドライン</a>もご確認ください。</p>
    </section>
  </main>

  <footer class="contest-footer">
    <a href="index.html">NOVELIGHT</a>
    <span>すべての物語に、光を。</span>
    <a href="contact.html">お問い合わせ</a>
  </footer>
  <script src="/assets/vendor/supabase-js-2.112.3.js"></script>
  <script src="novelight-client.js"></script>
  <script src="novelight-contest-entry.js"></script>
  <script src="novelight-contest-page.js"></script>
  <script src="novelight-thumbnail-runtime.js" data-novelight-thumbnail-runtime="covers"></script>
</body>
</html>
`;
