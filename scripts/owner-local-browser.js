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
    end > Date.now() + 1800000
  )
    deny();
  const storageKey = 'novelight-local-owner-' + config.expiresAt;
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
    const { data, error } = await client.auth.getSession();
    const session = data?.session;
    if (error || !session || closed || Date.now() >= end) deny();
    const response = await w.fetch('/api/ai-input-preview', {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      signal: w.AbortSignal.timeout(17000),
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
      result.aiEnabled !== false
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
      'display:block!important;background:#fff;color:#163345;padding:22px;border:1px solid #cedbe0;border-radius:14px;margin:16px auto;max-width:880px;text-align:left;line-height:1.65';
    root.hidden = false;
    root.setAttribute('aria-label', page.label + '・本人限定AI入力');
    root.textContent = '本人認証と会計を照合しています…';
    const erase = () => {
      closed = true;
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
      title.style.cssText = 'font-size:21px;margin:0;color:#143449';
      el(
        'div',
        '入力確認のみ　残予算 $' + (state.remainingNanoUsd / 1e9).toFixed(9),
        root
      );
      for (const item of state.inputs) {
        const section = el('section', '', root);
        section.style.cssText =
          'padding:16px 0;border-top:1px solid #dce4e8;margin-top:14px';
        el('strong', item.label, section);
        el('div', item.source, section);
        if (item.capacity === false)
          el('div', '残予算または予約枠が不足しています。', section);
        let consent;
        if (item.rights) {
          const label = el(
            'label',
            'この架空素材の利用権を確認しました（生成・外部送信なし）',
            section
          );
          consent = doc.createElement('input');
          consent.type = 'checkbox';
          label.prepend(consent);
          label.style.display = 'block';
        }
        const button = el('button', '入力内容を確認', section);
        button.type = 'button';
        button.style.cssText =
          'background:#104558;color:white;padding:9px 16px;border:0;border-radius:6px;margin-top:8px;cursor:pointer';
        const status = el('span', '　AI実行停止中', section);
        status.setAttribute('role', 'status');
        if (consent) {
          button.disabled = true;
          consent.onchange = () => {
            button.disabled = !consent.checked;
            status.textContent = '　AI実行停止中';
          };
        }
        button.onclick = async () => {
          if (
            closed ||
            button.disabled ||
            root.inert ||
            (consent && !consent.checked)
          )
            return;
          root.inert = true;
          status.textContent = '　確認中…';
          try {
            const result = await ask({
              action: 'prepare-input',
              screen: page.screen,
              featureKey: item.key,
              ...(consent ? { rightsConfirmed: consent.checked } : {})
            });
            if (
              result.featureKey !== item.key ||
              !/^[a-f0-9]{64}$/.test(result.sourceHash)
            )
              deny();
            status.textContent = '　入力確認済み・AI未実行';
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
      'NOVELIGHT　ローカル・Staging本人限定　読み取り専用・AI実行停止中　' +
      new Date(end).toLocaleTimeString('ja-JP') +
      ' まで　';
    const page = config.pages.find(
      (p) => p.href === w.location.pathname + w.location.search
    );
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
        const next = config.pages[nav.selectedIndex];
        if (next && /^\/[a-z-]+\.html(?:\?novel_id=7072)?$/.test(next.href))
          w.location.assign(next.href);
      };
      if (page.screen !== 'story-notes.html') void connect(page, bar);
    }
    w.document.body.prepend(bar);
    w.setTimeout(exit, Math.max(0, end - Date.now()));
  };
  w.document.addEventListener('DOMContentLoaded', mount, { once: true });
})();
