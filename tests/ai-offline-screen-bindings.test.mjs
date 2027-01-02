import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const context = {};
vm.runInNewContext(
  await readFile('novelight-ai-review-result.js', 'utf8'),
  context
);
const api = context.NovelightAiReviewResult;
const plain = (value) => JSON.parse(JSON.stringify(value));

test('screen selection follows the existing bounded input contracts', () => {
  const base = { novelId: '1', episodeIds: ['2'] };
  assert.deepEqual(plain(api.projectSelection('work-analysis', base)), base);
  assert.equal(
    api.projectSelection('work-analysis', { ...base, body: 'private' }),
    null
  );
  assert.equal(
    api.projectSelection('writing-assistant', {
      novelId: '1',
      episodeIds: ['2', '3']
    }),
    null
  );
  assert.equal(api.projectSelection('target-reader-analysis', {}), null);
  const search = { query: '冒険', genre: '', tagIds: [] };
  assert.deepEqual(
    plain(api.projectSelection('natural-search-ai', search)),
    search
  );
  assert.equal(
    api.projectSelection('natural-search-ai', { ...search, token: 'jwt' }),
    null
  );
  assert.equal(api.projectSelection('kpi-anomaly', { days: 1 }), null);
  assert.equal(
    api.projectSelection('inquiry-assistant', {
      inquiryId: '1',
      reviewedBodyHash: 'a'.repeat(64),
      ranges: [{ offset: 0, length: 3 }],
      privacyReviewed: false
    }),
    null
  );
});

function fixture() {
  const events = new Map();
  const doc = {
    createElement(tag) {
      return {
        tag,
        ownerDocument: doc,
        childNodes: [],
        textContent: '',
        hidden: false,
        attributes: {},
        events: new Map(),
        addEventListener(name, fn) {
          this.events.set(name, fn);
        },
        appendChild(node) {
          node.parentElement = this;
          this.childNodes.push(node);
        },
        replaceChildren(...nodes) {
          this.childNodes = nodes;
          for (const node of nodes) node.parentElement = this;
        },
        remove() {
          const parent = this.parentElement;
          if (parent) {
            const nodes = parent.childNodes;
            parent.childNodes = nodes.filter((node) => node !== this);
          }
          this.parentElement = null;
        },
        setAttribute(name, value) {
          this.attributes[name] = value;
        }
      };
    },
    querySelector() {
      return root;
    },
    addEventListener(name, fn) {
      events.set(name, fn);
    },
    removeEventListener(name, fn) {
      if (events.get(name) === fn) events.delete(name);
    },
    defaultView: {
      addEventListener(name, fn) {
        events.set(name, fn);
      },
      removeEventListener(name, fn) {
        if (events.get(name) === fn) events.delete(name);
      }
    }
  };
  const root = doc.createElement('section');
  const client = {
    auth: {
      onAuthStateChange(fn) {
        events.set('auth', fn);
      }
    }
  };
  return { root, doc, client, events };
}

test('result delivery rejects stale, cross-feature and invalid-scope data', () => {
  const { root } = fixture();
  let current = true;
  const screen = api.createScreenController(
    root,
    ['work-analysis'],
    () => current
  );
  const selection = { novelId: '1', episodeIds: ['2'] };
  const first = screen.begin('work-analysis', selection);
  const second = screen.begin('work-analysis', selection);
  const answer = {
    featureKey: 'work-analysis',
    result: { kind: 'work_analysis_candidates', items: [{ quote: '原文' }] }
  };
  assert.equal(screen.present(first.ticket, answer), false);
  assert.equal(root.childNodes.length, 0);
  assert.equal(screen.present(second.ticket, answer), false);
  const next = screen.begin('work-analysis', selection);
  assert.equal(screen.present(next.ticket, answer), true);
  assert.ok(root.childNodes.length > 0);
  const another = screen.begin('work-analysis', selection);
  current = false;
  assert.equal(screen.present(another.ticket, answer), false);
  assert.equal(root.childNodes.length, 0);
  screen.fail();
  assert.equal(root.childNodes.length, 1);
  screen.fail('AI_BUDGET_DENIED');
  assert.match(root.childNodes[0].textContent, /利用上限/u);
  screen.fail('private token or provider diagnostic');
  assert.doesNotMatch(root.childNodes[0].textContent, /private token/u);
  screen.clear();
  assert.equal(root.childNodes.length, 0);
});

test('real page mount stays hidden, disabled and clears on auth or navigation', () => {
  const { root, doc, client, events } = fixture();
  assert.equal(
    api.mountDormantPage({ document: doc, client, page: 'story-notes.html' }),
    true
  );
  assert.equal(root.hidden, true);
  const sections = root.childNodes.filter((node) => node.tag === 'section');
  assert.equal(sections.length, 7);
  for (const section of sections) {
    assert.equal(section.childNodes.at(-1).disabled, true);
  }
  const result = root.childNodes.at(-1);
  result.appendChild(doc.createElement('p'));
  events.get('auth')();
  assert.equal(result.childNodes.length, 0);
  assert.equal(root.hidden, true);
  for (const event of [
    'pagehide',
    'pageshow',
    'popstate',
    'visibilitychange'
  ]) {
    result.appendChild(doc.createElement('p'));
    events.get(event)();
    assert.equal(result.childNodes.length, 0);
  }
  assert.equal(
    api.mountDormantPage({ document: doc, client, page: 'story-notes.html' }),
    false
  );
});

test('all ten intended screens have only a hidden review host', async () => {
  const pages = [
    'story-notes.html',
    'episode-edit.html',
    'novel-edit.html',
    'analytics.html',
    'novel.html',
    'search.html',
    'admin-reports.html',
    'admin-trust-safety.html',
    'admin-inquiries.html',
    'admin-analytics.html'
  ];
  for (const page of pages) {
    const html = await readFile(page, 'utf8');
    assert.match(html, /data-novelight-ai-review-host hidden/u);
    assert.match(html, /src="novelight-ai-review-result\.js"/u);
    const caller =
      page === 'analytics.html'
        ? await readFile('novelight-analytics.js', 'utf8')
        : html;
    assert.ok(caller.includes("page:'" + page + "'"));
  }
});

test('all existing placements build typed locked forms without source data', () => {
  const { root, doc, client } = fixture();
  assert.equal(
    api.mountDormantPage({ document: doc, client, page: 'search.html' }),
    true
  );
  const sections = root.childNodes.filter((node) => node.tag === 'section');
  assert.equal(sections.length, 2);
  const controls = sections.flatMap((node) =>
    node.childNodes.flatMap((child) => child.childNodes)
  );
  assert.ok(controls.some((control) => control.tag === 'textarea'));
  assert.ok(controls.some((control) => control.tag === 'select'));
  assert.ok(controls.every((control) => control.disabled === true));
  assert.equal(root.hidden, true);
});

test('analysis plan gating and privacy review remain fail closed', () => {
  const { doc } = fixture();
  const free = doc.createElement('section');
  const denied = api.buildSelectionForm(
    free,
    'analytics-copilot',
    { plan: 'free' },
    false
  );
  assert.equal(denied.read(), null);
  assert.equal(free.childNodes.at(-2).disabled, true);
  const admin = doc.createElement('section');
  const missing = api.buildSelectionForm(admin, 'inquiry-assistant', {}, false);
  assert.equal(missing.read(), null);
  assert.equal(admin.childNodes.at(-1).disabled, true);
});

test('work choices are isolated and invalidation purges the previous scope', () => {
  const { root } = fixture();
  const form = api.buildSelectionForm(
    root,
    'writing-assistant',
    {
      novels: [
        { id: '1', label: '架空作品1' },
        { id: '2', label: '架空作品2' }
      ],
      episodes: [
        { id: '11', label: '第1話', novelId: '1' },
        { id: '21', label: '別作品', novelId: '2' }
      ]
    },
    false
  );
  const fields = root.childNodes.flatMap((row) => row.childNodes);
  const fieldName = (row) => row.attributes['data-ai-field'];
  const work = fields.find((row) => fieldName(row) === 'novelId');
  const episode = fields.find((row) => fieldName(row) === 'episodeIds');
  work.value = '1';
  work.events.get('change')();
  assert.deepEqual(
    episode.childNodes.map((row) => row.value),
    ['11']
  );
  episode.selectedOptions = episode.childNodes;
  assert.deepEqual(plain(form.read()), { novelId: '1', episodeIds: ['11'] });
  work.value = '2';
  work.events.get('change')();
  assert.deepEqual(
    episode.childNodes.map((row) => row.value),
    ['21']
  );
  assert.equal(form.read(), null);
  episode.selectedOptions = episode.childNodes;
  assert.deepEqual(plain(form.read()), { novelId: '2', episodeIds: ['21'] });
  form.invalidate();
  assert.equal(form.read(), null);
  assert.equal(episode.childNodes.length, 0);
  assert.equal(work.childNodes.length, 0);
});

test('locked catalog is never inspected; search reuses only public choices', () => {
  const { root, doc, client, events } = fixture();
  const inaccessible = new Proxy(
    {},
    {
      get() {
        throw new Error('private catalog must never be read');
      }
    }
  );
  const section = doc.createElement('section');
  assert.ok(api.buildSelectionForm(section, 'work-analysis', inaccessible));
  assert.equal(
    api.mountDormantPage({
      document: doc,
      client,
      page: 'search.html',
      publicChoices: {
        genres: [{ id: 'その他', label: 'その他' }],
        tags: [{ id: 'adventure', label: '冒険' }]
      }
    }),
    true
  );
  const first = root.childNodes[1];
  const fields = first.childNodes.flatMap((row) => row.childNodes);
  const tags = fields.find((x) => x.attributes['data-ai-field'] === 'tagIds');
  assert.deepEqual(
    tags.childNodes.map((row) => row.value),
    ['adventure']
  );
  assert.equal(tags.disabled, true);
  events.get('auth')();
  assert.equal(tags.childNodes.length, 0);
  assert.equal(root.hidden, true);
});

test('offline screen rejects hidden catalogs and invalidates on scope change', () => {
  const { root, doc } = fixture();
  const resultRoot = doc.createElement('div');
  root.hidden = true;
  const inaccessible = new Proxy(
    {},
    {
      get() {
        throw new Error('hidden catalog must not be inspected');
      }
    }
  );
  assert.equal(
    api.buildSelectionForm(root, 'report-triage', inaccessible, false),
    null
  );
  root.hidden = false;
  const form = api.buildSelectionForm(root, 'report-triage', {}, false);
  let changed;
  let unsubscribed = false;
  const flow = api.createOfflineScreenFlow({
    formRoot: root,
    resultRoot,
    form,
    feature: 'report-triage',
    isCurrent: () => true,
    subscribeScopeChange(callback) {
      changed = callback;
      return () => {
        unsubscribed = true;
      };
    }
  });
  const pending = flow.begin();
  assert.ok(pending);
  const answer = {
    featureKey: 'report-triage',
    result: { kind: 'report_review_selection', items: [] }
  };
  assert.equal(flow.present(pending.ticket, answer), true);
  changed();
  assert.equal(root.childNodes.length, 0);
  assert.equal(resultRoot.childNodes.length, 0);
  assert.equal(unsubscribed, true);
  assert.equal(flow.begin(), null);
});

test('offline screen rejects an answer after selection changes', () => {
  const { root, doc } = fixture();
  const resultRoot = doc.createElement('div');
  const form = api.buildSelectionForm(root, 'discovery-assistant', {}, false);
  const input = root.childNodes
    .flatMap((row) => row.childNodes)
    .find((row) => row.attributes['data-ai-field'] === 'query');
  input.value = '冒険';
  const flow = api.createOfflineScreenFlow({
    formRoot: root,
    resultRoot,
    form,
    feature: 'discovery-assistant',
    isCurrent: () => true,
    subscribeScopeChange: () => () => {}
  });
  const pending = flow.begin();
  assert.ok(pending);
  input.value = '恋愛';
  assert.equal(
    flow.present(pending.ticket, {
      featureKey: 'discovery-assistant',
      result: { kind: 'public_metadata_matches', items: [] }
    }),
    false
  );
  assert.equal(resultRoot.childNodes.length, 0);
});

test('local notes offer only the permitted promotion format', () => {
  for (const local of [true, false]) {
    const { root, doc } = fixture();
    if (local)
      doc.defaultView.location = {
        protocol: 'http:',
        hostname: '127.0.0.1',
        port: '5000',
        pathname: '/story-notes.html'
      };
    api.buildSelectionForm(root, 'promotion-assistant', {}, false);
    const select = root.childNodes
      .flatMap((row) => row.childNodes)
      .find((row) => row.attributes['data-ai-field'] === 'format');
    assert.deepEqual(
      select.childNodes.map((option) => option.value).filter(Boolean),
      local ? ['intro50'] : ['intro50', 'intro150', 'synopsis', 'social']
    );
  }
});
test('offline form snapshots only the current authorized choices', () => {
  const { root } = fixture();
  const catalog = {
    novels: [{ id: '1', label: '作品', privateBody: 'not a choice' }],
    episodes: [{ id: '11', label: '第1話', novelId: '1' }]
  };
  const form = api.buildSelectionForm(
    root,
    'writing-assistant',
    catalog,
    false
  );
  catalog.episodes.push({ id: '99', label: '別の話', novelId: '1' });
  const fields = root.childNodes.flatMap((row) => row.childNodes);
  const work = fields.find(
    (row) => row.attributes['data-ai-field'] === 'novelId'
  );
  const episode = fields.find(
    (row) => row.attributes['data-ai-field'] === 'episodeIds'
  );
  work.value = '1';
  work.events.get('change')();
  assert.deepEqual(
    episode.childNodes.map((row) => row.value),
    ['11']
  );
  episode.selectedOptions = episode.childNodes;
  assert.deepEqual(plain(form.read()), { novelId: '1', episodeIds: ['11'] });
  root.hidden = true;
  assert.equal(form.read(), null);
});

function stagingFixture() {
  const value = fixture();
  const { doc, client, events } = value;
  const page = 'admin-reports.html';
  const session = {
    user: { id: 'test-admin' },
    access_token: 'synthetic-token-a'
  };
  doc.defaultView.location = {
    protocol: 'https:',
    hostname: 'candidate.vercel.app',
    pathname: '/' + page
  };
  client.supabaseUrl = 'https://wmlzjgvxgoyrovdhbqbg.supabase.co';
  doc.defaultView.fetch = async (path) => {
    assert.equal(path, '/api/staging-environment-facts');
    return {
      ok: true,
      json: async () => ({
        vercelEnv: 'preview',
        supabase: { url: client.supabaseUrl }
      })
    };
  };
  client.auth.getSession = async () => ({ data: { session } });
  client.auth.onAuthStateChange = (fn) => {
    events.set('auth', fn);
    return { data: { subscription: { unsubscribe() {} } } };
  };
  const options = { document: doc, client, page };
  const ticket = api.beginStagingReadOnlyPage(options);
  const loaded = {
    ...options,
    stagingReadOnly: {
      ticket,
      actorId: session.user.id,
      accessToken: session.access_token
    }
  };
  return { ...value, session, options, loaded };
}

test('recorded initial SIGNED_IN before successful GET keeps the exact session ticket', async () => {
  // Recorded on four real Staging pages: recovery SIGNED_IN at ~610-638ms,
  // then the initial authorized GET succeeds; INITIAL_SESSION may arrive later.
  for (const order of [
    ['SIGNED_IN', 'INITIAL_SESSION'],
    ['INITIAL_SESSION', 'SIGNED_IN'],
    ['SIGNED_IN'],
    ['INITIAL_SESSION'],
    []
  ]) {
    const { root, session, events, loaded } = stagingFixture();
    for (const event of order) events.get('auth')(event, session);
    events.get('pageshow')?.({ persisted: false });
    assert.equal(await api.mountDormantPage(loaded), true);
    assert.equal(root.hidden, false);
    assert.equal(root.childNodes.length, 3);
    // Reconfirmation of this exact session is not an account/session change.
    events.get('auth')('SIGNED_IN', session);
    events.get('auth')('INITIAL_SESSION', session);
    assert.equal(root.hidden, false);
  }
});

test('Staging input ticket rejects actual auth changes and history restoration', async () => {
  const changedUser = {
    user: { id: 'other-admin' },
    access_token: 'synthetic-token-b'
  };
  const changedToken = {
    user: { id: 'test-admin' },
    access_token: 'synthetic-token-b'
  };
  const revocations = [
    ['SIGNED_IN', changedUser],
    ['INITIAL_SESSION', changedUser],
    ['SIGNED_IN', changedToken],
    ['SIGNED_IN', null],
    ['INITIAL_SESSION', null],
    ['SIGNED_OUT', null],
    ['TOKEN_REFRESHED', changedToken],
    [
      'TOKEN_REFRESHED',
      { user: { id: 'test-admin' }, access_token: 'synthetic-token-a' }
    ],
    ['USER_UPDATED', changedToken],
    ['PASSWORD_RECOVERY', changedToken]
  ];
  for (const beforeGet of [true, false]) {
    for (const [event, nextSession] of revocations) {
      const { root, session, events, loaded } = stagingFixture();
      events.get('auth')('SIGNED_IN', session);
      if (!beforeGet) assert.equal(await api.mountDormantPage(loaded), true);
      events.get('auth')(event, nextSession);
      assert.equal(root.hidden, true, event);
      assert.equal(root.childNodes.length, 0, event);
      // Even a later successful response from the old session cannot remount.
      assert.equal(await api.mountDormantPage(loaded), false, event);
    }
  }
  for (const revoke of [
    'pageshow',
    'pagehide',
    'popstate',
    'visibilitychange',
    'newer-read'
  ]) {
    const { root, session, events, loaded, options } = stagingFixture();
    events.get('auth')('INITIAL_SESSION', session);
    assert.equal(await api.mountDormantPage(loaded), true);
    if (revoke === 'newer-read') api.beginStagingReadOnlyPage(options);
    else events.get(revoke)({ persisted: true });
    assert.equal(root.hidden, true);
    assert.equal(root.childNodes.length, 0);
    assert.equal(await api.mountDormantPage(loaded), false);
  }
});

test('successful GET actor and token must both match the current SDK session', async () => {
  for (const response of [
    { actorId: 'other-admin', accessToken: 'synthetic-token-a' },
    { actorId: 'test-admin', accessToken: 'synthetic-token-b' },
    { actorId: 'test-admin' }
  ]) {
    const { root, session, events, loaded } = stagingFixture();
    events.get('auth')('INITIAL_SESSION', session);
    Object.assign(loaded.stagingReadOnly, { accessToken: undefined }, response);
    assert.equal(await api.mountDormantPage(loaded), false);
    assert.equal(root.hidden, true);
  }
  // Without any callback, the current SDK session is still checked at mount.
  const { root, client, loaded } = stagingFixture();
  client.auth.getSession = async () => ({
    data: {
      session: {
        user: { id: 'other-admin' },
        access_token: 'synthetic-token-b'
      }
    }
  });
  assert.equal(await api.mountDormantPage(loaded), false);
  assert.equal(root.hidden, true);
});

test('a pending session check cannot revive a revoked or superseded GET ticket', async () => {
  for (const supersede of [true, false]) {
    const { root, client, session, events, loaded, options } = stagingFixture();
    events.get('auth')('SIGNED_IN', session);
    let resolve;
    client.auth.getSession = () =>
      new Promise((done) => {
        resolve = done;
      });
    const pending = api.mountDormantPage(loaded);
    if (supersede) api.beginStagingReadOnlyPage(options);
    else events.get('auth')('SIGNED_OUT', null);
    resolve({ data: { session } });
    assert.equal(await pending, false);
    assert.equal(root.hidden, true);
    assert.equal(root.childNodes.length, 0);
  }
});

function authorStagingFixture(page) {
  const { root, doc, client, events } = fixture();
  const session = {
    user: { id: 'test-owner' },
    access_token: 'synthetic-owner-token'
  };
  doc.defaultView.location = {
    protocol: 'https:',
    hostname: 'candidate.vercel.app',
    pathname: '/' + page
  };
  doc.defaultView.fetch = async (url) => {
    assert.equal(url, '/api/staging-environment-facts');
    return {
      ok: true,
      json: async () => ({
        vercelEnv: 'preview',
        supabase: { url: 'https://wmlzjgvxgoyrovdhbqbg.supabase.co' }
      })
    };
  };
  doc.defaultView.NovelightThumbnailComposer = {
    loadLibrary: async () => ({
      ready: true,
      templates: [{ template_key: 'official', availability_status: 'active' }]
    })
  };
  client.supabaseUrl = 'https://wmlzjgvxgoyrovdhbqbg.supabase.co';
  client.auth.getSession = async () => ({ data: { session } });
  client.auth.getUser = async () => ({ data: { user: session.user } });
  client.auth.onAuthStateChange = (fn) => {
    events.set('auth', fn);
    fn('SIGNED_IN', session);
    return { data: { subscription: { unsubscribe() {} } } };
  };
  const rows = {
    profiles: { plan: 'standard' },
    novels: [{ id: 1, title: 'Test work', user_id: session.user.id }],
    episodes: [
      { id: 2, novel_id: 1, title: 'Test episode', user_id: session.user.id }
    ]
  };
  const reads = [];
  client.from = (table) => {
    const filters = {};
    const query = {
      select() {
        return query;
      },
      eq(key, value) {
        filters[key] = value;
        return query;
      },
      in(key, value) {
        filters[key] = value;
        return query;
      },
      order() {
        return query;
      },
      limit: async () => {
        reads.push({ table, filters });
        return { data: rows[table] };
      },
      single: async () => {
        reads.push({ table, filters });
        return { data: rows[table] };
      }
    };
    return query;
  };
  client.rpc = async (name, params) => {
    assert.equal(name, 'novelight_comment_feed');
    assert.equal(params.p_novel_id, '1');
    return {
      data: [
        {
          id: '12345678-1234-1234-1234-123456789abc',
          body: '架空コメント',
          can_moderate: true,
          is_hidden: false,
          is_spoiler: false
        }
      ]
    };
  };
  const options = {
    document: doc,
    client,
    page,
    authorReadOnly: {
      actorId: session.user.id,
      accessToken: session.access_token,
      novelId: '1',
      episodeId: '2'
    }
  };
  return { root, doc, client, events, session, options, rows, reads };
}

test('expanded Staging author forms use only owner-scoped input choices', async () => {
  for (const [page, count] of [
    ['story-notes.html', 7],
    ['episode-edit.html', 2],
    ['novel-edit.html', 3],
    ['analytics.html', 4],
    ['novel.html', 2]
  ]) {
    const fixture = authorStagingFixture(page);
    const { root, events, session, options, reads } = fixture;
    assert.equal(await api.mountDormantPage(options), true, page);
    events.get('pageshow')({ persisted: false });
    events.get('auth')('INITIAL_SESSION', session);
    assert.equal(reads.length, 0);
    await root.childNodes[2].events.get('click')();
    const forms = root.childNodes.filter((node) => node.tag === 'section');
    assert.equal(forms.length, count, page);
    assert.ok(forms.every((form) => form.childNodes.at(-1).disabled));
    assert.ok(
      reads
        .filter((read) => read.table !== 'profiles')
        .every((read) => read.filters.user_id === session.user.id)
    );
    for (const form of forms) {
      const work = form.childNodes
        .flatMap((node) => node.childNodes)
        .find((node) => node.attributes['data-ai-field'] === 'novelId');
      assert.ok(work.childNodes.some((node) => node.value === '1'));
    }
    events.get('auth')('SIGNED_OUT', null);
    assert.equal(root.hidden, true);
    assert.equal(root.childNodes.length, 0);
    assert.ok(forms.every((form) => form.childNodes.at(-2).disabled));
  }
});

test('author input rejects stale session, other owner and Free plan', async () => {
  {
    const { root, options } = authorStagingFixture('story-notes.html');
    options.authorReadOnly.accessToken = 'stale-token';
    assert.equal(await api.mountDormantPage(options), false);
    assert.equal(root.hidden, true);
  }
  {
    const page = 'episode-edit.html';
    const { root, options, rows, reads } = authorStagingFixture(page);
    rows.novels[0].user_id = 'other-owner';
    assert.equal(await api.mountDormantPage(options), true);
    await root.childNodes[2].events.get('click')();
    assert.equal(root.hidden, true);
    assert.equal(root.childNodes.length, 0);
    assert.deepEqual(
      reads.map((row) => row.table),
      ['novels']
    );
  }
  {
    const page = 'analytics.html';
    const { root, options, rows, reads } = authorStagingFixture(page);
    rows.profiles.plan = 'free';
    assert.equal(await api.mountDormantPage(options), true);
    await root.childNodes[2].events.get('click')();
    const forms = root.childNodes.filter((node) => node.tag === 'section');
    assert.equal(forms.length, 4);
    assert.ok(forms.every((form) => form.childNodes.at(-2).disabled));
    assert.deepEqual(
      reads.map((row) => row.table),
      ['profiles']
    );
  }
});

test('six additional text selections and image preparation use bounded existing form contracts', () => {
  const selections = {
    'novel-bible': { novelId: '1', episodeIds: ['2'] },
    'target-reader-analysis': { novelId: '1', days: 30 },
    'who-is-this-character': {
      novelId: '1',
      episodeIds: ['2'],
      characterName: '凛'
    },
    'spoiler-safe-recap': { novelId: '1', episodeIds: ['2'] },
    'spoiler-safe-glossary': { novelId: '1', episodeIds: ['2'] },
    'spoiler-comment-detection': {
      novelId: '1',
      episodeIds: ['2'],
      commentIds: ['12345678-1234-1234-1234-123456789abc'],
      referenceEpisodeIds: ['3']
    },
    'art-generation': {
      novelId: '1',
      purpose: 'cover',
      brief: '架空の風景',
      rightsConfirmed: true
    }
  };
  for (const [feature, selection] of Object.entries(selections)) {
    assert.deepEqual(
      plain(api.projectSelection(feature, selection)),
      selection
    );
    assert.equal(
      api.projectSelection(feature, { ...selection, manuscript: 'forged' }),
      null
    );
  }
  assert.equal(
    api.projectSelection('novel-bible', {
      novelId: '1',
      episodeIds: ['2', '3']
    }),
    null
  );
  assert.equal(
    api.projectSelection('art-generation', {
      ...selections['art-generation'],
      rightsConfirmed: false
    }),
    null
  );
});

function readerStagingFixture() {
  const f = authorStagingFixture('episode.html');
  f.options.readerReadOnly = { ...f.options.authorReadOnly };
  f.rows.novels[0].status = 'published';
  f.rows.novels[0].content_rating = 'general';
  Object.assign(f.rows.episodes[0], {
    status: 'published',
    episode_number: 1,
    first_published_at: null,
    scheduled_publish_at: null
  });
  f.rows.episodes.push({
    id: 3,
    novel_id: 1,
    status: 'published',
    episode_number: 2,
    first_published_at: null,
    scheduled_publish_at: null
  });
  const from = f.client.from;
  f.client.from = (table) => {
    const query = from(table);
    query.maybeSingle = async () => ({ data: f.rows[table][0] });
    return query;
  };
  const rpc = f.client.rpc;
  f.completeHistory = true;
  f.client.rpc = async (name, params) =>
    name === 'novelight_reader_history_stats'
      ? {
          data: {
            history: [{ novel_id: '1', episode_id: '2', episode_number: 1 }],
            semantics: { history_kind: 'first_valid_read_per_episode' },
            summary: { valid_read_episode_count: f.completeHistory ? 1 : 101 }
          }
        }
      : rpc(name, params);
  return f;
}

test('reader page connects four initial panels, filters eligible choices and clears on logout or history restore', async () => {
  for (const event of ['auth', 'pagehide', 'pageshow']) {
    const f = readerStagingFixture();
    assert.equal(await api.mountDormantPage(f.options), true);
    f.events.get('auth')('INITIAL_SESSION', f.session);
    await f.root.childNodes[2].events.get('click')();
    const panels = f.root.childNodes.filter((node) => node.tag === 'section');
    assert.equal(panels.length, 4);
    const fields = panels
      .flatMap((node) => node.childNodes.flatMap((child) => child.childNodes))
      .filter((node) => node.attributes['data-ai-field']);
    for (const work of fields.filter(
      (node) => node.attributes['data-ai-field'] === 'novelId'
    )) {
      work.value = '1';
      work.events.get('change')();
    }
    const episodes = fields.filter(
      (node) => node.attributes['data-ai-field'] === 'episodeIds'
    );
    assert.ok(
      episodes.every((node) =>
        node.childNodes.some((option) => option.value === '2')
      )
    );
    assert.ok(
      episodes.every(
        (node) => !node.childNodes.some((option) => option.value === '3')
      )
    );
    const future = fields.find(
      (node) => node.attributes['data-ai-field'] === 'referenceEpisodeIds'
    );
    assert.ok(future.childNodes.some((option) => option.value === '3'));
    if (event === 'auth') f.events.get(event)('SIGNED_OUT', null);
    else f.events.get(event)({ persisted: true });
    assert.equal(f.root.childNodes.length, 0);
    assert.equal(f.root.hidden, true);
    assert.ok(fields.every((node) => node.disabled && node.value === ''));
  }
});

test('incomplete reader history blocks spoiler references while retaining independent reader panels', async () => {
  const f = readerStagingFixture();
  f.completeHistory = false;
  assert.equal(await api.mountDormantPage(f.options), true);
  await f.root.childNodes[2].events.get('click')();
  const panels = f.root.childNodes.filter((node) => node.tag === 'section');
  assert.equal(panels.length, 4);
  for (const work of panels
    .flatMap((node) => node.childNodes.flatMap((child) => child.childNodes))
    .filter((node) => node.attributes['data-ai-field'] === 'novelId')) {
    work.value = '1';
    work.events.get('change')();
  }
  const field = panels
    .flatMap((node) => node.childNodes.flatMap((child) => child.childNodes))
    .find((node) => node.attributes['data-ai-field'] === 'referenceEpisodeIds');
  assert.equal(field.childNodes.length, 0);
});

test('new validated result kinds reuse text-only rendering and current-scope checks', () => {
  for (const [feature, kind, selection] of [
    [
      'novel-bible',
      'novel_bible_candidates',
      { novelId: '1', episodeIds: ['2'] }
    ],
    [
      'target-reader-analysis',
      'observed_aggregate_only',
      { novelId: '1', days: 30 }
    ],
    [
      'who-is-this-character',
      'character_source_excerpts',
      { novelId: '1', episodeIds: ['2'], characterName: '凛' }
    ],
    [
      'spoiler-safe-recap',
      'source_excerpts_only',
      { novelId: '1', episodeIds: ['2'] }
    ],
    [
      'spoiler-safe-glossary',
      'source_terms_only',
      { novelId: '1', episodeIds: ['2'] }
    ],
    [
      'spoiler-comment-detection',
      'spoiler_warning_candidates',
      {
        novelId: '1',
        episodeIds: ['2'],
        commentIds: ['12345678-1234-1234-1234-123456789abc'],
        referenceEpisodeIds: ['3']
      }
    ]
  ]) {
    const { root } = fixture();
    let current = true;
    const screen = api.createScreenController(root, [feature], () => current);
    const prepared = screen.begin(feature, selection);
    assert.ok(prepared);
    assert.equal(
      screen.present(prepared.ticket, {
        featureKey: feature,
        result: { kind, items: [{ quote: '<script>not markup</script>' }] }
      }),
      true
    );
    current = false;
    screen.clear();
    assert.equal(root.childNodes.length, 0);
  }
});
