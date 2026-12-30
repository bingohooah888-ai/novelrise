// Served only by owner-local-pages.mjs, never a production bootstrap.
(() => {
  'use strict';
  const w = globalThis;
  const staging = 'https://wmlzjgvxgoyrovdhbqbg.supabase.co';
  const deny = () => {
    throw Error('LOCAL_STOP');
  };
  const make = w.supabase.createClient.bind(w.supabase);
  w.supabase.createClient = deny;
  if (w.location.hostname !== '127.0.0.1' || w.location.protocol !== 'http:')
    deny();
  const request = new w.XMLHttpRequest();
  request.open('GET', '/api/staging-browser-config', false);
  request.send(null);
  const config = JSON.parse(request.responseText);
  const end = config.expiresAt * 1000;
  if (
    request.status !== 200 ||
    config.supabaseUrl !== staging ||
    !/^sb_publishable_[\w-]+$/.test(config.supabasePublishableKey) ||
    !Number.isSafeInteger(end) ||
    end <= Date.now() ||
    end > Date.now() + (config.textWindow && config.started ? 3600000 : 1800000)
  )
    deny();
  const storageKey =
    'novelight-local-owner-' + (config.storageId ?? config.expiresAt);
  const client = make(staging, config.supabasePublishableKey, {
    auth: {
      storage: w.sessionStorage,
      storageKey,
      autoRefreshToken: false,
      detectSessionInUrl: false
    },
    global: {
      fetch: (url, options = {}) => {
        const target = new w.URL(url);
        const method = options.method || 'GET';
        const path = target.pathname;
        const logout =
          method === 'POST' &&
          path === '/auth/v1/logout' &&
          target.search === '?scope=local';
        const read =
          method === 'GET' &&
          ['/auth/v1/user', '/rest/v1/novels', '/rest/v1/episodes'].includes(
            path
          );
        const rpc =
          method === 'POST' &&
          [
            '/rest/v1/rpc/novelight_author_character_list',
            '/rest/v1/rpc/novelight_private_story_notes'
          ].includes(path);
        const login =
          method === 'POST' &&
          path === '/auth/v1/token' &&
          target.search === '?grant_type=password';
        if (
          target.origin !== staging ||
          (!logout && (Date.now() >= end || !(login || read || rpc)))
        )
          deny();
        return w.fetch(url, { ...options, redirect: 'error' });
      }
    }
  });
  const signIn = client.auth.signInWithPassword.bind(client.auth);
  const exit = async () => {
    w.document.body.textContent = 'サインアウトしています…';
    let ok = false;
    try {
      ok = !(await client.auth.signOut({ scope: 'local' })).error;
    } catch {
      /* do not claim remote logout */
    }
    w.sessionStorage.removeItem(storageKey);
    w.document.body.textContent = ok
      ? '本人限定の確認を終了しました。'
      : '端末内の認証を消去しました。サーバーでの失効は未確認です。';
  };
  client.auth.signInWithPassword = async (credentials) => {
    const result = await signIn(credentials);
    if (result.error) return result;
    try {
      const response = await w.fetch('/api/ai-input-preview', {
        method: 'POST',
        cache: 'no-store',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          'X-Novelight-Input-Preview': '1',
          Authorization: 'Bearer ' + result.data.session.access_token
        },
        body: JSON.stringify({ action: 'operator-access' })
      });
      const state = await response.json();
      if (
        response.ok &&
        state.operatorInput === true &&
        state.aiEnabled === false &&
        state.expiresAt === config.expiresAt
      )
        return result;
    } catch {
      /* fail closed */
    }
    await exit();
    deny();
  };
  w.supabase.createClient = () => client;
  const doc = w.document;
  let closed = false;
  async function ask(body) {
    const paid = body.action === 'confirm-paid';
    if (paid && config.continuation !== true) deny();
    const { data, error } = await client.auth.getSession();
    const session = data?.session;
    if (error || !session || closed || Date.now() >= end) deny();
    const response = await w.fetch('/api/ai-input-preview', {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      signal: w.AbortSignal.timeout(paid ? 170000 : 17000),
      headers: {
        'Content-Type': 'application/json',
        'X-Novelight-Input-Preview': '1',
        Authorization: 'Bearer ' + session.access_token
      },
      body: JSON.stringify(body)
    });
    if (!response.ok) deny();
    const result = await response.json();
    const after = await client.auth.getSession();
    if (
      after.error ||
      after.data?.session?.access_token !== session.access_token ||
      closed ||
      Date.now() >= end ||
      (paid
        ? result.featureKey !== body.featureKey ||
          result.sourceHash !== body.sourceHash
        : result.aiEnabled !== false)
    )
      deny();
    return result;
  }
  const el = (tag, text, parent) => {
    const node = doc.createElement(tag);
    node.textContent = text;
    parent.appendChild(node);
    return node;
  };
  let counter, balanceLabel;
  const usageLabel = () =>
    '　精算済み ' +
    config.attempts +
    '/' +
    config.limit +
    '　今回の残枠 $' +
    ((config.remaining - config.floor) / 1e9).toFixed(9) +
    '　';
  let currentPanel,
    sending = false;
  async function showCover(panel, preview) {
    const caption = el('p', '公式素材を組み合わせています…', panel);
    const canvas = el('canvas', '', panel);
    canvas.hidden = true;
    const cancelled = () => closed || currentPanel !== panel;
    try {
      const { template, assets } = preview;
      const selection = { template_key: 'book-v1' };
      for (const asset of assets) {
        if (
          !['background', 'base_book', 'frame', 'pattern', 'symbol'].includes(
            asset.id
          ) ||
          !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/u.test(
            asset.image_url
          )
        )
          deny();
        selection[asset.id + '_asset_id'] = asset.id;
      }
      await w.NovelightThumbnailComposer.renderSelectionToCanvas({
        canvas,
        library: { templates: [template], assets },
        selection,
        preview: true,
        shouldCancel: cancelled
      });
      if (cancelled() || Date.now() >= end) return;
      caption.textContent =
        '表紙の完成見本（未保存） ' +
        assets
          .map((a) => a.label)
          .filter(Boolean)
          .join('・');
      canvas.setAttribute('aria-label', '公式素材を合成した表紙の見本');
      canvas.style.cssText = 'width: min(100%, 360px);height:auto';
      canvas.hidden = false;
    } catch {
      caption.textContent =
        '素材の見本を表示できません。精算済みのため再実行は不要です。';
    }
  }
  function offer(value, label, consent, status, summary) {
    const report = (message) => {
      if (status) status.textContent = '　' + message;
    };
    if (
      closed ||
      sending ||
      !value.mayRequest ||
      config.continuation !== true
    ) {
      report('入力確認済み・有料実行は対象外または停止中');
      return;
    }
    if (
      config.textWindow &&
      (!config.started || config.attempts >= config.limit)
    ) {
      report(
        config.started
          ? '入力確認済み・利用回数の上限です'
          : '入力確認済み・利用開始前です'
      );
      return;
    }
    // Story notes builds its own heading after the user opens the input form.
    balanceLabel ??= doc.querySelector('[data-novelight-ai-review-host] > h2');
    currentPanel?.dismiss?.();
    const panel = el('section', '', doc.body);
    currentPanel = panel;
    panel.setAttribute('aria-label', label);
    panel.setAttribute('role', 'region');
    panel.style.cssText =
      'position:fixed;inset:auto 0 2%;margin:auto;width:min(94vw,780px);box-sizing:border-box;z-index:99998;padding:clamp(14px,3vw,26px);background:white;color:#143449;max-height:72vh;overflow:auto;border:1px solid #608293;border-radius:16px;box-shadow:0 10px 48px #0124;font:16px/1.8 sans-serif;overflow-wrap:anywhere;text-align:left';
    const image = value.featureKey === 'art-generation';
    const warning =
      label +
      (summary ? ' ／ ' + summary : '') +
      '　承認済みの合成入力をOpenAIに送信します。予約上限250円。' +
      (image
        ? '1024×1024・低画質・PNG 1枚。閉じると消去。$0.16384は審査基準で、請求上限ではありません。審査拒否時にも課金される場合があります。'
        : 'テキスト1件。') +
      '自動保存・再送なし。';
    report('入力確認済み・有料実行の承認待ち');
    const heading = el('strong', label + ' ｜ 送信前の確認', panel);
    heading.style.cssText = 'display:block;font-size:18px;margin-bottom:10px';
    const details = el('p', warning, panel);
    const button = el('button', '別途承認した有料実行を1回確認', panel);
    const close = el('button', '閉じる', panel);
    for (const action of [button, close])
      action.style.cssText =
        'padding:10px 15px;margin:0 8px 6px 0;border-radius:8px;font-size:16px;cursor:pointer;background:#104558;color:white;border:0';
    panel.dismiss = () => {
      if (currentPanel !== panel || sending) return;
      currentPanel = null;
      if (!button.disabled) report('確認を終了・未送信');
      panel.remove();
    };
    close.onclick = panel.dismiss;
    const output = el('div', '', panel);
    output.setAttribute('role', 'status');
    output.style.cssText =
      'font:16px/1.85 sans-serif;white-space:pre-wrap;overflow-wrap:anywhere;letter-spacing:.02em';
    button.focus?.();
    output.style.whiteSpace = 'pre-wrap';
    button.onclick = async (event) => {
      if (
        !event.isTrusted ||
        closed ||
        sending ||
        button.disabled ||
        currentPanel !== panel ||
        Date.now() >= end ||
        (image && !consent?.checked) ||
        !w.confirm(warning + ' 今回の有料実行を承認しますか？')
      )
        return;
      sending = true;
      const host = doc.querySelector('[data-novelight-ai-review-host]');
      if (host) host.inert = true;
      report('実行・精算を確認中');
      heading.textContent = label + ' ｜ 処理中';
      button.disabled = close.disabled = true;
      output.textContent =
        '本人認証・許可・会計を照合中です。再送しないでください。';
      try {
        const result = await ask({
          action: 'confirm-paid',
          featureKey: value.featureKey,
          sourceHash: value.sourceHash,
          confirmed: true
        });
        if (
          !Number.isSafeInteger(result.remainingNanoUsd) ||
          result.remainingNanoUsd < 0 ||
          !Number.isSafeInteger(config.remaining) ||
          result.remainingNanoUsd >= config.remaining
        )
          deny();
        if (config.textWindow) {
          if (
            !Number.isSafeInteger(config.limit) ||
            !Number.isSafeInteger(config.attempts) ||
            result.attempts !== config.attempts + 1 ||
            result.attempts > config.limit ||
            !Number.isSafeInteger(config.floor) ||
            result.remainingNanoUsd < config.floor ||
            (!image &&
              result.reviewRejected !== true &&
              (typeof result.display !== 'string' || !result.display.trim()))
          )
            deny();
          if (balanceLabel)
            balanceLabel.textContent =
              '本人限定　残予算 $' + (result.remainingNanoUsd / 1e9).toFixed(9);
          config.remaining = result.remainingNanoUsd;
          config.attempts = result.attempts;
          counter.textContent = usageLabel();
        }
        button.hidden = true;
        details.hidden = true;
        heading.textContent = label + ' ｜ 精算済み';
        output.textContent =
          '精算後の残予算 $' +
          (result.remainingNanoUsd / 1e9).toFixed(9) +
          '\n';
        if (!image && result.reviewRejected === true) {
          config.continuation = false;
          report('精算済み・結果の検証で停止。再送禁止');
          output.textContent +=
            '1件精算済み。生成結果が検証を通らなかったため、表示せず停止しました。再送せず、サインアウトして終了してください。';
          return;
        }
        if (image) {
          if (!/^[A-Za-z0-9+/]+=*$/u.test(result.png || '')) deny();
          const img = el('img', '', panel);
          img.alt = '本人限定・未保存の画像候補';
          img.style.maxWidth = '100%';
          img.src = 'data:image/png;base64,' + result.png;
        } else if (doc.createDocumentFragment) {
          for (const [index, block] of result.display
            .split(/\r?\n\r?\n/u)
            .entries()) {
            const part = el('div', block, output);
            part.style.cssText =
              index === 0
                ? 'font-weight:bold;font-size:18px;margin:14px 0 6px'
                : 'margin-top:10px;padding:10px 14px;border-left:3px solid #35817d;background:#f2f8f8;color:#143449';
          }
        } else output.textContent += result.display;
        report('精算済み・結果を受信');
        panel.scrollTop = 0;
        if (value.featureKey === 'thumbnail-coordinator')
          void showCover(panel, result.preview);
      } catch {
        config.continuation = false;
        heading.textContent = label + ' ｜ 停止';
        report('停止・精算状況は要照合。再送禁止');
        if (counter) counter.textContent = '　精算状況は要照合　';
        if (balanceLabel) balanceLabel.textContent = '残予算は要照合です';
        output.textContent =
          '停止しました。送信・精算の有無を照合するまで再実行しないでください。';
      } finally {
        sending = false;
        if (host) host.inert = false;
        close.disabled = false;
      }
    };
    w.addEventListener('pagehide', () => panel.remove(), { once: true });
    return panel.dismiss;
  }
  if (config.continuation === true) w.NovelightOwnerContinuation = offer;
  async function connect(page, bar) {
    const root = doc.querySelector('[data-novelight-ai-review-host]');
    const main = doc.querySelector('main');
    if (!root || !main) deny();
    // Keep the existing placement and visual theme. Live administration,
    // editing, subscriptions and publication are unavailable in this mode.
    for (const control of doc.querySelectorAll(
      'button,input,select,textarea,a'
    )) {
      if (!bar.contains(control)) control.inert = true;
    }
    main.prepend(root);
    root.style.cssText =
      'display:block!important;background:#fff;color:#163345;padding:22px;border:1px solid #cedbe0;border-radius:14px;margin:16px auto;max-width:880px;text-align:left;line-height:1.75;font-size:16px;overflow-wrap:anywhere';
    if (config.evaluationMode) root.style.gridColumn = '1 / -1';
    root.hidden = false;
    root.setAttribute('aria-label', page.label + '・本人限定AI入力');
    root.textContent = '本人認証と会計を照合しています…';
    const erase = () => {
      closed = true;
      currentPanel?.remove();
      root.replaceChildren();
      root.hidden = true;
      root.style.display = 'none';
    };
    w.addEventListener('pagehide', erase, { once: true });
    w.addEventListener('pageshow', (event) => {
      if (event.persisted) w.location.reload();
    });
    client.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' || event === 'TOKEN_REFRESHED') erase();
    });
    try {
      const state = await ask({ action: 'page-inputs', screen: page.screen });
      if (
        state.screen !== page.screen ||
        !state.inputs.length ||
        !Number.isSafeInteger(state.remainingNanoUsd)
      )
        deny();
      root.replaceChildren();
      const title = el('h2', page.label + '　本人限定AI', root);
      title.style.cssText = 'font-size:22px;margin:0;color:#143449';
      balanceLabel = el(
        'div',
        (config.continuation
          ? '本人限定　残予算 $'
          : '入力確認のみ　残予算 $') +
          (state.remainingNanoUsd / 1e9).toFixed(9),
        root
      );
      for (const item of state.inputs) {
        const section = el('section', '', root);
        section.style.cssText =
          'padding:16px 0;border-top:1px solid #dce4e8;margin-top:14px';
        el('strong', item.label, section);
        el('div', item.source, section);
        if (item.hint) el('div', item.hint, section);
        if (!item.aggregate && item.capacity === false)
          el('div', '残予算または予約枠が不足しています。', section);
        let consent;
        if (item.rights) {
          const label = el(
            'label',
            config.continuation
              ? 'この架空素材の利用権を確認しました。生成には別途承認が必要です。'
              : 'この架空素材の利用権を確認しました（生成・外部送信なし）',
            section
          );
          consent = doc.createElement('input');
          consent.type = 'checkbox';
          label.prepend(consent);
          label.style.display = 'block';
        }
        const button = el(
          'button',
          item.aggregate
            ? item.key === 'spoiler-comment-detection'
              ? '注意候補を見る（AI料金なし）'
              : '記録を見る（AI料金なし）'
            : '入力内容を確認',
          section
        );
        button.type = 'button';
        button.style.cssText =
          'background:#104558;color:white;padding:9px 16px;border:0;border-radius:6px;margin-top:8px;cursor:pointer';
        const status = el('span', '　入力待ち', section);
        status.setAttribute('role', 'status');
        if (consent) {
          button.disabled = true;
          consent.onchange = () => {
            currentPanel?.dismiss?.();
            button.disabled = !consent.checked;
            status.textContent = consent.checked
              ? '　権利確認済み・入力待ち'
              : '　利用権の確認が必要です';
          };
        }
        button.onclick = async () => {
          if (
            closed ||
            button.disabled ||
            sending ||
            root.inert ||
            (consent && !consent.checked)
          )
            return;
          currentPanel?.dismiss?.();
          root.inert = true;
          status.textContent = '　確認中…';
          try {
            const result = await ask({
              action: 'prepare-input',
              screen: page.screen,
              featureKey: item.key,
              ...(config.evaluationMode ? { sample: item.sample } : {}),
              ...(consent ? { rightsConfirmed: consent.checked } : {})
            });
            if (
              result.featureKey !== item.key ||
              !/^[a-f0-9]{64}$/.test(result.sourceHash)
            )
              deny();
            if (result.insufficient && result.mayRequest === false) {
              status.textContent = 'AI未実行・料金なし。' + result.insufficient;
              return;
            }
            if (item.aggregate) {
              if (result.mayRequest !== false || !result.aggregateDisplay)
                deny();
              status.style.cssText =
                'display:block;white-space:pre-wrap;line-height:1.8;margin-top:12px';
              status.textContent =
                'AI料金なし・回数消費なし\n' + result.aggregateDisplay;
              return;
            }
            status.textContent = result.mayRequest
              ? '　入力確認済み・AI未実行'
              : '　入力確認済み・有料実行は対象外または準備中';
            offer(
              result,
              item.label,
              consent,
              status,
              [item.source, item.hint].filter(Boolean).join(' ／ ')
            );
          } catch {
            status.textContent = '　確認できません。AI未実行';
          } finally {
            root.inert = false;
          }
        };
      }
    } catch {
      root.textContent = '本人認証または利用条件を確認できません。AI実行停止中';
    }
  }
  const mount = () => {
    const bar = w.document.createElement('div');
    bar.style.cssText =
      'position:sticky;top:0;z-index:99999;padding:10px;background:#103951;color:white;text-align:center;font:14px sans-serif';
    bar.textContent =
      (config.textWindow && !config.started
        ? 'NOVELIGHT 本人限定・準備中（利用時間未開始）　準備期限 '
        : config.continuation
          ? 'NOVELIGHT ローカル・本人限定　有料実行は個別承認制　'
          : 'NOVELIGHT　ローカル・Staging本人限定　読み取り専用・AI実行停止中　') +
      new Date(end).toLocaleTimeString('ja-JP') +
      ' まで　';
    const page = config.pages.find(
      (p) => p.href === w.location.pathname + w.location.search
    );
    if (page && config.textWindow) {
      if (!config.started) {
        const start = el(
          'button',
          (config.imageOnly ? '画像' : 'テキスト') + 'の本人限定利用を開始',
          bar
        );
        start.type = 'button';
        const note = el('span', '　開始だけでは生成しません。', bar);
        start.onclick = async (e) => {
          if (
            !e.isTrusted ||
            start.disabled ||
            closed ||
            !w.confirm(
              '承認された条件で本人限定の利用を開始します。開始後の延長はできません。生成には毎回確認が必要です。'
            )
          )
            return;
          start.disabled = true;
          try {
            const result = await ask({ action: 'start-text' });
            if (result.started !== true) deny();
            w.location.reload();
          } catch {
            note.textContent =
              '　開始状態を確認できません。再送せず、画面を更新してください。';
          }
        };
      } else counter = el('span', usageLabel(), bar);
    }
    if (page) {
      w.document.querySelectorAll('button').forEach((button) => {
        if (
          !button.closest('[data-novelight-ai-review-host]') &&
          /保存|削除|公開|登録/.test(button.textContent)
        )
          button.disabled = true;
      });
      const button = w.document.createElement('button');
      button.type = 'button';
      button.textContent = 'サインアウトして終了';
      button.onclick = async () => {
        if (button.disabled) return;
        button.disabled = true;
        try {
          const { data } = await client.auth.getSession();
          if (data.session)
            await w.fetch('/api/ai-input-preview', {
              method: 'POST',
              redirect: 'error',
              signal: w.AbortSignal.timeout(3000),
              headers: {
                'Content-Type': 'application/json',
                'X-Novelight-Input-Preview': '1',
                Authorization: 'Bearer ' + data.session.access_token
              },
              body: JSON.stringify({ action: 'stop' })
            });
        } finally {
          closed = true;
          await exit();
        }
      };
      bar.appendChild(button);
      const nav = el('select', '', bar);
      nav.style.cssText =
        'max-width:220px;width:auto;padding:5px;margin-left:10px;background:white;color:#113449;';
      nav.setAttribute('aria-label', '本人限定の接続画面');
      for (const p of config.pages) {
        const option = el('option', p.label, nav);
        option.value = p.href;
        option.selected = p === page;
      }
      nav.onchange = () => {
        if (sending) {
          nav.value = page.href;
          return;
        }
        const next = config.pages[nav.selectedIndex];
        if (next && /^\/[a-z-]+\.html(?:\?novel_id=7072)?$/.test(next.href))
          w.location.assign(next.href);
      };
      if (config.evaluationMode || page.screen !== 'story-notes.html')
        void connect(page, bar);
    }
    w.document.body.prepend(bar);
    w.setTimeout(exit, Math.max(0, end - Date.now()));
  };
  w.document.addEventListener('DOMContentLoaded', mount, { once: true });
})();
