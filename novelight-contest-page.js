// NOVELIGHT November contest landing page.
// Guest readers can browse contest entries; only authors can submit enrollment.
(function () {
  'use strict';

  const PAGE_SIZE = 6;
  const endpoint = 'novelight_public_contest_catalog_filtered';
  const R15_PREF_KEY = 'novelight:hide-r15-discovery';
  const databaseUrl = 'https://fiepaguycecrredwrcwx.supabase.co';
  const publishableKey = 'sb_publishable_8CnbGjZ-P8PYPNLhJ7igAg_XVonmJRE';

  const client = supabase.createClient(databaseUrl, publishableKey);
  const statusEl = document.getElementById('contestStatus');
  const browseLink = document.getElementById('contestBrowseLink');
  const entriesTitle = document.getElementById('entriesTitle');
  const entriesIntro = document.getElementById('contestEntriesIntro');
  const entriesEl = document.getElementById('contestEntries');
  const countEl = document.getElementById('entryCount');
  const more = document.getElementById('contestMoreButton');
  const loginPrompt = document.getElementById('contestLoginPrompt');
  const enrollmentEl = document.getElementById('contestEnrollment');
  const noteEl = document.getElementById('entryPhaseNote');
  const hideR15Control = document.getElementById('contestHideR15');
  const rankSection = document.getElementById('contestRankingSection');
  const rankList = document.getElementById('contestRankingList');
  const rankDate = document.getElementById('contestRankingDate');

  let offset = 0;
  let loading = false;
  let requestRevision = 0;
  let rankRevision = 0;
  let currentStatus = 'draft';
  let activeWorks = null;
  let authorEnrollmentLoaded = false;

  function storedHideR15() {
    try {
      return window.localStorage.getItem(R15_PREF_KEY) === '1';
    } catch {
      return false;
    }
  }

  function setHideR15(value) {
    try {
      window.localStorage.setItem(R15_PREF_KEY, value ? '1' : '0');
      return true;
    } catch {
      return false;
    }
  }

  if (hideR15Control) hideR15Control.checked = storedHideR15();

  const stateText = {
    draft: '開催準備中',
    registration: '作品エントリー受付中',
    active: 'コンテスト開催中',
    review: '集計・審査中',
    finalized: '結果確定',
    cancelled: '中止'
  };

  async function loadPublishedRanking() {
    if (!rankSection || !rankList) return;
    const revision = ++rankRevision;
    rankSection.hidden = true;
    rankList.replaceChildren();
    if (!['active', 'review'].includes(currentStatus)) return;
    try {
      const { data, error } = await client.rpc('novelight_public_contest_rankings', {
        p_include_r15: !storedHideR15()
      });
      if (revision !== rankRevision || error || data?.ok !== true ||
          !Array.isArray(data.rows)) return;
      rankDate.textContent =
        '発表基準：' + new Date(data.scheduled_publish_at).toLocaleString(
          'ja-JP', { timeZone: 'Asia/Tokyo', month: 'long', day: 'numeric',
            hour: 'numeric', minute: '2-digit' }
        ) + '（日本時間）';
      const works = await withRankingDetails(data.rows, !storedHideR15());
      if (revision !== rankRevision) return;
      for (const work of works) rankList.append(rankingCard(work));
      if (!data.rows.length) {
        const li = document.createElement('li');
        li.textContent = '現在表示できる参加作品はありません。';
        rankList.append(li);
      }
      rankSection.hidden = false;
      activatePublishedBanner(data.scheduled_publish_at);
    } catch {
      // Missing or unpublished snapshot must not leak any rank data.
      rankSection.hidden = true;
    }
  }

  function activatePublishedBanner(publishedAt) {
    const date = new Date(publishedAt);
    if (!Number.isFinite(date.getTime())) return;
    const day = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(date);
    const parts = Object.fromEntries(day.map(part => [part.type, part.value]));
    const key = parts.year + '-' + parts.month + '-' + parts.day;
    for (const banner of document.querySelectorAll('.contest-interim-banner')) {
      const time = banner.querySelector('time');
      if (time?.dateTime !== key) continue;
      const status = banner.querySelector('span');
      if (!status || status.querySelector('a')) continue;
      const link = document.createElement('a');
      link.href = '#contestRankingSection';
      link.className = 'contest-rank-banner-link';
      link.textContent = '中間ランキングを見る →';
      status.replaceChildren(link);
    }
  }

  // Enrich only the already-published ranking rows, using public work metadata.
  async function withRankingDetails(works, includeR15) {
    if (!works.length) return works;
    const ids = works.map(work => String(work.novel_id));
    const metadata = new Map();
    const authors = new Map();
    const ratings = includeR15 ? ['general', 'sensitive_15', 'mature'] : ['general'];
    try {
      const { data, error } = await client.from('novels')
        .select('id,description,thumbnail_url')
        .in('id', ids).eq('status', 'published')
        .in('content_rating', ratings).in('ai_usage', ['human', 'ai_assisted']);
      if (!error && Array.isArray(data)) {
        for (const row of data) metadata.set(String(row.id), row);
      }
    } catch {
      // The published ranking remains available if enrichment fails.
    }
    try {
      const { data, error } = await client.rpc('novelight_public_card_authors', {
        p_novel_ids: ids
      });
      if (!error && Array.isArray(data)) {
        for (const row of data) authors.set(String(row.novel_id), row.author_name);
      }
    } catch {
      // Do not request private profile data.
    }
    return works.map(work => ({
      ...work,
      description: metadata.get(String(work.novel_id))?.description || '',
      thumbnail_url: metadata.get(String(work.novel_id))?.thumbnail_url || null,
      author_name: authors.get(String(work.novel_id)) || ''
    }));
  }

  function rankingCard(work) {
    const rank = Number(work.rank);
    const score = Number(work.points);
    const prize = Number.isFinite(score) && score >= 1 &&
      Number.isInteger(rank) && rank >= 1 && rank <= 5;
    const li = document.createElement('li');
    li.className = 'contest-rank-card';
    if (prize) li.classList.add('contest-rank-card-prize');
    if (rank >= 1 && rank <= 5 && Number.isInteger(rank)) {
      li.classList.add('contest-rank-' + rank);
    }

    const place = document.createElement('div');
    place.className = 'contest-rank-place';
    if (rank >= 1 && rank <= 5) {
      const mark = document.createElement('span');
      mark.className = 'contest-rank-mark';
      mark.textContent = rank <= 3 ? '♛' : '✦';
      mark.setAttribute('aria-hidden', 'true');
      place.append(mark);
    }
    const rankLabel = document.createElement('strong');
    rankLabel.textContent = String(work.rank) + '位';
    place.append(rankLabel);

    const url = 'novel.html?id=' + encodeURIComponent(work.novel_id);
    const coverLink = document.createElement('a');
    coverLink.className = 'contest-rank-cover-link';
    coverLink.href = url;
    coverLink.setAttribute('aria-label', String(work.title || '無題の作品') + 'を読む');
    coverLink.append(entryCover(work));

    const body = document.createElement('div');
    body.className = 'contest-rank-body';
    const head = document.createElement('div');
    head.className = 'contest-rank-head';
    const identity = document.createElement('div');
    identity.className = 'contest-rank-identity';
    const title = document.createElement('a');
    title.className = 'contest-rank-title';
    title.href = url;
    title.textContent = String(work.title || '無題の作品');
    const author = document.createElement('p');
    author.className = 'contest-rank-author';
    author.textContent = work.author_name ? '作者：' + String(work.author_name) : '作者名未取得';
    identity.append(title, author);

    const metrics = document.createElement('div');
    metrics.className = 'contest-rank-metrics';
    const points = document.createElement('strong');
    points.className = 'contest-rank-score';
    points.textContent = String(work.points) + 'pt';
    const prizeSlot = document.createElement('div');
    prizeSlot.className = 'contest-rank-prize-slot';
    if (prize) {
      const badge = document.createElement('span');
      badge.className = 'contest-rank-prize-label';
      badge.textContent = '賞金圏内';
      prizeSlot.append(badge);
    }
    metrics.append(points, prizeSlot);
    head.append(identity, metrics);
    const description = document.createElement('p');
    description.className = 'contest-rank-description';
    description.textContent = work.description || 'あらすじ未取得';
    body.append(head, description);
    li.append(place, coverLink, body);
    return li;
  }

  // The contest itself controls the launch; 12/1 is not a client-only timer.
  // Existing public novels remain readable through their ordinary pages.
  function contestReadingOpen(status) {
    return ['active', 'review', 'finalized'].includes(status);
  }

  function shuffleWorks(works) {
    const result = [...works];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  async function withOfficialThumbnails(works) {
    if (!works.length) return works;
    try {
      const ids = works.map(work => String(work.novel_id));
      const { data, error } = await client.from('novels')
        .select('id,thumbnail_url').in('id', ids).eq('status', 'published');
      if (error) throw error;
      const thumbnails = new Map((data || []).map(row => [String(row.id), row.thumbnail_url]));
      return works.map(work => ({
        ...work,
        thumbnail_url: thumbnails.get(String(work.novel_id)) || null
      }));
    } catch {
      return works;
    }
  }

  function entryCover(work) {
    const cover = document.createElement('div');
    cover.className = 'contest-entry-cover';
    const placeholder = document.createElement('div');
    placeholder.className = 'contest-entry-cover-placeholder novel-cover-placeholder';
    placeholder.textContent = '✦';
    placeholder.setAttribute('aria-hidden', 'true');
    const url = String(work.thumbnail_url || '').trim();
    if (/^https:\/\//i.test(url)) {
      const image = document.createElement('img');
      image.className = 'contest-entry-cover-image novel-cover-image';
      image.alt = '';
      image.loading = 'lazy';
      image.decoding = 'async';
      image.addEventListener('error', () => {
        // Shared runtime restores the official cover if a custom cover fails.
        if (image.dataset.novelightCustomCover === '1') return;
        cover.replaceChildren(placeholder);
      });
      image.src = url;
      cover.append(image);
    } else {
      cover.append(placeholder);
    }
    return cover;
  }

  function updateReaderLayout(status) {
    const readerHero = document.getElementById('contestReaderHero');
    const legacyHero = document.getElementById('contestLegacyHero');
    const enroll = document.getElementById('enter');
    const enterLink = document.getElementById('contestEnterLink');
    if (readerHero) readerHero.hidden = status !== 'active';
    if (legacyHero) legacyHero.hidden = status === 'active';
    if (enroll) enroll.hidden = status !== 'registration';
    if (enterLink) enterLink.hidden = status !== 'registration';
    if (status === 'registration' && !authorEnrollmentLoaded) {
      authorEnrollmentLoaded = true;
      void loadAuthorEnrollment();
    }
  }

  function entryCard(work, readingOpen) {
    const article = document.createElement('article');
    article.className = 'contest-entry-card';

    const tags = document.createElement('div');
    tags.className = 'contest-entry-card-tags';

    for (const label of [
      String(work.genre || 'ジャンル未設定'),
      '公開' + String(work.published_episodes) + '話'
    ]) {
      const chip = document.createElement('span');
      chip.textContent = label;
      tags.append(chip);
    }

    if (work.content_rating === 'sensitive_15' ||
        work.content_rating === 'adult_18_nonsexual' ||
        work.content_rating === 'mature') {
      const warning = document.createElement('span');
      warning.textContent = '内容注意';
      tags.append(warning);
    }

    const title = document.createElement('h3');
    title.textContent = String(work.title || '無題の作品');

    if (readingOpen) {
      const link = document.createElement('a');
      article.className += ' contest-entry-card-reader';
      link.className = 'contest-entry-card-link';
      link.href = 'novel.html?id=' + encodeURIComponent(work.novel_id);
      link.setAttribute('aria-label', title.textContent + 'を読む');
      const copy = document.createElement('div');
      copy.className = 'contest-entry-card-copy';
      const action = document.createElement('span');
      action.className = 'contest-entry-card-action';
      action.textContent = '作品を読む →';
      copy.append(title, tags, action);
      link.append(entryCover(work), copy);
      article.append(link);
    } else {
      const notice = document.createElement('span');
      notice.className = 'contest-entry-card-action contest-entry-card-prestart';
      notice.textContent = '12月1日の開幕後に読めます';
      article.append(tags, title, notice);
    }
    return article;
  }

  async function loadEntries(reset) {
    if (loading && !reset) return;
    const myRevision = ++requestRevision;
    loading = true;
    more.disabled = true;
    if (reset) {
      offset = 0;
      activeWorks = null;
      entriesEl.replaceChildren();
    }

    try {
      if (!reset && activeWorks) {
        const rest = await withOfficialThumbnails(activeWorks.slice(offset));
        if (myRevision !== requestRevision) return;
        for (const work of rest) entriesEl.append(entryCard(work, true));
        offset = activeWorks.length;
        more.hidden = true;
        return;
      }
      const includeR15 = !storedHideR15();
      const { data, error } = await client.rpc(endpoint, {
        p_limit: PAGE_SIZE,
        p_offset: offset,
        p_include_r15: includeR15
      });
      if (myRevision !== requestRevision) return;
      if (error) throw error;
      if (!data?.ok || !Array.isArray(data.entries)) {
        throw new Error('contest_catalog_unavailable');
      }

      currentStatus = data.contest_status;
      const readingOpen = contestReadingOpen(currentStatus);
      updateReaderLayout(currentStatus);
      statusEl.textContent = stateText[currentStatus] || '開催情報を確認中';
      browseLink.textContent = readingOpen ? '参加作品を読む' : '参加作品を見る';
      entriesTitle.textContent = readingOpen ? '参加作品を読む' : 'エントリー作品一覧';
      entriesIntro.textContent = readingOpen
        ? '参加作品からランダムに5作品をご紹介。もっと見ると、すべての参加作品をご覧いただけます。'
        : '応募受付中はエントリー作品の情報を先行公開します。星灯祭の読書リンクは12月1日の開幕後からご利用いただけます。';
      void loadPublishedRanking();
      const total = Math.max(0, Number(data.total_entries) || 0);
      let works = data.entries;
      if (readingOpen && reset) {
        const all = [...works];
        while (all.length < total) {
          const page = await client.rpc(endpoint, {
            p_limit: 48,
            p_offset: all.length,
            p_include_r15: includeR15
          });
          if (myRevision !== requestRevision) return;
          if (page.error || !page.data?.ok ||
              page.data.contest_status !== currentStatus ||
              Number(page.data.total_entries) !== total ||
              !Array.isArray(page.data.entries) || !page.data.entries.length) {
            throw new Error('contest_catalog_changed');
          }
          all.push(...page.data.entries);
        }
        if (all.length !== total || new Set(all.map(work => String(work.novel_id))).size !== total) {
          throw new Error('contest_catalog_changed');
        }
        activeWorks = shuffleWorks(all);
        works = await withOfficialThumbnails(activeWorks.slice(0, 5));
        if (myRevision !== requestRevision) return;
      }

      countEl.textContent = total > 0 ? total.toLocaleString('ja-JP') + '作品が参加中' : '';

      if (!works.length && offset === 0) {
        const empty = document.createElement('p');
        empty.className = 'contest-list-message';
        empty.textContent =
          currentStatus === 'draft'
            ? 'エントリー受付開始後、参加作品を掲載します。'
            : '参加作品はまだありません。';
        entriesEl.append(empty);
      } else {
        for (const work of works) entriesEl.append(entryCard(work, readingOpen));
      }

      offset += works.length;
      more.textContent = 'もっと見る';
      more.hidden = offset >= total || works.length === 0;
    } catch (error) {
      if (myRevision !== requestRevision) return;
      console.warn('Contest catalog unavailable', error?.code || '');
      if (reset) {
        entriesEl.replaceChildren();
        activeWorks = null;
        offset = 0;
      }
      ++rankRevision;
      if (rankSection) rankSection.hidden = true;
      if (!entriesEl.children.length) {
        const message = document.createElement('p');
        message.className = 'contest-list-message';
        message.textContent =
          '参加作品の読み込みに失敗しました。時間をおいて再読み込みしてください。';
        entriesEl.append(message);
      }
      more.textContent = '再読み込みする';
      more.hidden = false;
    } finally {
      if (myRevision === requestRevision) {
        loading = false;
        more.disabled = false;
      }
    }
  }

  async function loadAuthorEnrollment() {
    if (!window.NovelightContestEntry?.mountContestPage) {
      noteEl.textContent = 'エントリー受付の準備中です。';
      return;
    }
    let session;
    try {
      const result = await client.auth.getSession();
      if (result.error) throw result.error;
      session = result.data.session;
    } catch {
      noteEl.textContent = 'ログイン状態を確認できませんでした。';
      return;
    }

    if (!session) {
      noteEl.textContent = '作者アカウントでログインすると応募できます。';
      loginPrompt.hidden = false;
      return;
    }

    noteEl.textContent = 'ご自身の作品から応募できます。';
    await window.NovelightContestEntry.mountContestPage({
      client,
      root: enrollmentEl,
      session
    });
  }

  if (hideR15Control) {
    hideR15Control.addEventListener('change', () => {
      if (!setHideR15(hideR15Control.checked)) {
        hideR15Control.checked = storedHideR15();
      }
      void loadEntries(true);
    });
    window.addEventListener('storage', (event) => {
      if (event.key !== R15_PREF_KEY) return;
      hideR15Control.checked = storedHideR15();
      void loadEntries(true);
    });
  }

  more.addEventListener('click', async () => {
    const retry = more.textContent === '再読み込みする';
    more.textContent = 'もっと見る';
    await loadEntries(retry);
  });

  void NovelightClient.recordVisit(client);
  void loadEntries(true);
})();
