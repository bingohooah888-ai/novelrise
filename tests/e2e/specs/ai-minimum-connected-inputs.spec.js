// Local synthetic browser regression only. No Supabase, Vercel or model calls.
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { expect, test } from '../fixtures/diagnostic-fixture.js';

const source = await readFile(
  new globalThis.URL('../../../novelight-ai-review-result.js', import.meta.url),
  'utf8'
);
const origin = 'https://candidate.vercel.app';
const comment = '33333333-3333-4333-8333-333333333333';
const png = await sharp({
  create: { width: 2, height: 2, channels: 4, background: '#123456' }
})
  .png()
  .toBuffer();

async function fixture(page, name, operator = null) {
  const requests = [];
  await page.route('**/*', async (route) => {
    const url = new globalThis.URL(route.request().url());
    if (url.origin !== origin) throw new Error('Unexpected external request');
    if (url.pathname === '/' + name)
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><section data-novelight-ai-review-host hidden></section><script src="/novelight-ai-review-result.js"></script>'
      });
    if (url.pathname === '/novelight-ai-review-result.js')
      return route.fulfill({
        contentType: 'text/javascript; charset=utf-8',
        body: source
      });
    if (url.pathname === '/api/staging-environment-facts')
      return route.fulfill({
        json: {
          vercelEnv: 'preview',
          operatorInput: operator !== null,
          supabase: { url: 'https://wmlzjgvxgoyrovdhbqbg.supabase.co' }
        }
      });
    if (url.pathname === '/api/ai-input-preview') {
      expect(route.request().method()).toBe('POST');
      expect(route.request().headers()['x-novelight-input-preview']).toBe('1');
      const body = route.request().postDataJSON();
      if (operator !== null) {
        expect(body).toEqual({ action: 'operator-access' });
        expect(route.request().headers().authorization).toBe(
          'Bearer synthetic-browser-token'
        );
        requests.push(body);
        return route.fulfill({
          status: operator ? 200 : 403,
          json: operator
            ? {
                operatorInput: true,
                aiEnabled: false,
                expiresAt: Math.floor(Date.now() / 1000) + 120
              }
            : {}
        });
      }
      requests.push(body);
      return route.fulfill({
        json: { ...body, sourceHash: 'a'.repeat(64), aiEnabled: false }
      });
    }
    throw new Error('Unexpected fixture route');
  });
  await page.goto(origin + '/' + name);
  await page.evaluate(
    async ({ name, comment }) => {
      const session = {
        user: { id: '11111111-1111-4111-8111-111111111111' },
        access_token: 'synthetic-browser-token'
      };
      const callbacks = new Set();
      const rows = {
        profiles: { plan: 'standard' },
        novels: [
          {
            id: 1,
            user_id: session.user.id,
            title: '架空作品',
            status: 'published',
            content_rating: 'general'
          }
        ],
        episodes: [
          {
            id: 11,
            novel_id: 1,
            user_id: session.user.id,
            episode_number: 1,
            title: '既読話',
            status: 'published',
            first_published_at: null,
            scheduled_publish_at: null
          },
          {
            id: 12,
            novel_id: 1,
            user_id: session.user.id,
            episode_number: 2,
            title: '未読話',
            status: 'published',
            first_published_at: null,
            scheduled_publish_at: null
          }
        ]
      };
      const client = {
        supabaseUrl: 'https://wmlzjgvxgoyrovdhbqbg.supabase.co',
        auth: {
          getSession: async () => ({ data: { session } }),
          getUser: async () => ({ data: { user: session.user } }),
          onAuthStateChange(fn) {
            callbacks.add(fn);
            fn('SIGNED_IN', session);
            return {
              data: {
                subscription: { unsubscribe: () => callbacks.delete(fn) }
              }
            };
          }
        },
        from(table) {
          const q = {
            select() {
              return q;
            },
            eq() {
              return q;
            },
            in() {
              return q;
            },
            order() {
              return q;
            },
            maybeSingle: async () => ({ data: rows[table][0] }),
            single: async () => ({ data: rows[table] }),
            limit: async () => ({ data: rows[table] })
          };
          return q;
        },
        async rpc(method) {
          if (method === 'novelight_reader_history_stats')
            return {
              data: {
                summary: { valid_read_episode_count: 1 },
                semantics: { history_kind: 'first_valid_read_per_episode' },
                history: [
                  { novel_id: '1', episode_id: '11', episode_number: 1 }
                ]
              }
            };
          if (method === 'novelight_comment_feed')
            return {
              data: [{ id: comment, is_hidden: false, is_spoiler: false }]
            };
          throw new Error('Unexpected RPC');
        }
      };
      globalThis.inputFixture = {
        client,
        emit: (event, next) => {
          for (const fn of callbacks) fn(event, next);
        }
      };
      await globalThis.NovelightAiReviewResult.mountDormantPage({
        document: globalThis.document,
        client,
        page: name,
        authorReadOnly: {
          actorId: session.user.id,
          accessToken: session.access_token,
          novelId: '1',
          episodeId: '11'
        },
        readerReadOnly: {
          actorId: session.user.id,
          accessToken: session.access_token,
          novelId: '1',
          episodeId: '11'
        }
      });
    },
    { name, comment }
  );
  if (operator !== null) return requests;
  await page
    .getByRole('button', { name: '認証を確認して入力欄を開く' })
    .click();
  return requests;
}

for (const feature of [
  'who-is-this-character',
  'spoiler-safe-recap',
  'spoiler-safe-glossary',
  'spoiler-comment-detection'
]) {
  test(
    'new reader input ' +
      feature +
      ' confirms source selection and clears actual DOM on logout',
    async ({ page }) => {
      const requests = await fixture(page, 'episode.html');
      const form = page.locator('[data-novelight-ai-form="' + feature + '"]');
      await form.locator('[data-ai-field="novelId"]').selectOption('1');
      await form.locator('[data-ai-field="episodeIds"]').selectOption(['11']);
      if (feature === 'who-is-this-character')
        await form.locator('[data-ai-field="characterName"]').fill('凛');
      if (feature === 'spoiler-comment-detection') {
        await form
          .locator('[data-ai-field="commentIds"]')
          .selectOption([comment]);
        await form
          .locator('[data-ai-field="referenceEpisodeIds"]')
          .selectOption(['12']);
      }
      await form
        .getByRole('button', { name: '入力内容を確認', exact: true })
        .click();
      await expect(form.getByRole('status')).toContainText('正式な認可経路');
      expect(requests).toHaveLength(1);
      expect(requests[0].featureKey).toBe(feature);
      await expect(
        form.getByRole('button', { name: 'AI実行停止中' })
      ).toBeDisabled();
      const control = await form
        .locator('[data-ai-field="novelId"]')
        .elementHandle();
      await page.evaluate(() =>
        globalThis.inputFixture.emit('SIGNED_OUT', null)
      );
      expect(
        await control.evaluate(
          (node) => node.value === '' && node.disabled && !node.isConnected
        )
      ).toBe(true);
      await expect(
        page.locator('[data-novelight-ai-review-host]')
      ).toBeHidden();
    }
  );
}

for (const [feature, name] of [
  ['novel-bible', 'story-notes.html'],
  ['target-reader-analysis', 'analytics.html']
]) {
  test(
    'new author input ' + feature + ' confirms source and clears on departure',
    async ({ page }) => {
      const requests = await fixture(page, name);
      const form = page.locator('[data-novelight-ai-form="' + feature + '"]');
      await form.locator('[data-ai-field="novelId"]').selectOption('1');
      if (feature === 'novel-bible')
        await form.locator('[data-ai-field="episodeIds"]').selectOption(['11']);
      else await form.locator('[data-ai-field="days"]').selectOption('30');
      await form
        .getByRole('button', { name: '入力内容を確認', exact: true })
        .click();
      await expect(form.getByRole('status')).toContainText('正式な認可経路');
      expect(requests).toHaveLength(1);
      await page.evaluate(() =>
        globalThis.dispatchEvent(
          new globalThis.PageTransitionEvent('pagehide', { persisted: true })
        )
      );
      await expect(
        page.locator('[data-novelight-ai-review-host]')
      ).toBeHidden();
      await expect(page.locator('[data-ai-field]')).toHaveCount(0);
    }
  );
}

test('image result is a local PNG blob revoked on clear, with no external image URL', async ({
  page
}) => {
  await fixture(page, 'story-notes.html');
  const result = await page.evaluate(async (pngBase64) => {
    const doc = globalThis.document;
    const root = doc.createElement('div');
    doc.body.appendChild(root);
    const api = globalThis.NovelightAiReviewResult;
    const screen = api.createScreenController(
      root,
      ['art-generation'],
      () => true
    );
    const pending = screen.begin('art-generation', {
      novelId: '1',
      purpose: 'cover',
      brief: '架空',
      rightsConfirmed: true
    });
    const shown = screen.present(pending.ticket, {
      featureKey: 'art-generation',
      result: {
        kind: 'art_generation_candidate',
        width: 2,
        height: 2,
        pngBase64
      }
    });
    const url = root.querySelector('img')?.src;
    const readable = await globalThis
      .fetch(url)
      .then((response) => response.ok);
    screen.clear();
    let revoked = false;
    try {
      await globalThis.fetch(url);
    } catch {
      revoked = true;
    }
    return {
      shown,
      readable,
      revoked,
      empty: root.childNodes.length === 0,
      local: url.startsWith('blob:')
    };
  }, png.toString('base64'));
  expect(result).toEqual({
    shown: true,
    readable: true,
    revoked: true,
    empty: true,
    local: true
  });
});

for (const name of ['story-notes.html', 'episode.html', 'search.html']) {
  test('operator panel visibility and expiry on ' + name, async ({ page }) => {
    const root = page.locator('[data-novelight-ai-review-host]');
    await page.clock.install();
    for (const owner of [false, true]) {
      expect(await fixture(page, name, owner)).toEqual([
        { action: 'operator-access' }
      ]);
      if (!owner) await expect(root).toBeHidden();
      else {
        await expect(root).toBeVisible();
        await page.clock.fastForward(121000);
        await expect(root).toBeHidden();
      }
    }
  });
}
