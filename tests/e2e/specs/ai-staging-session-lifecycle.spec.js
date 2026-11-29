// Local regression only: synthetic sessions and HTTP responses, no live service.
import { readFile } from 'node:fs/promises';
import { expect, test } from '../fixtures/diagnostic-fixture.js';

const source = await readFile(
  new globalThis.URL('../../../novelight-ai-review-result.js', import.meta.url),
  'utf8'
);
const origin = 'https://candidate.vercel.app';

async function fixture(page) {
  await page.route('**/*', async (route) => {
    const url = new globalThis.URL(route.request().url());
    if (url.origin !== origin) throw new Error('Unexpected external request');
    if (url.pathname === '/admin-inquiries.html') {
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><meta charset="utf-8"><section data-novelight-ai-review-host hidden></section><script src="/novelight-ai-review-result.js"></script>'
      });
    }
    if (url.pathname === '/novelight-ai-review-result.js') {
      return route.fulfill({ contentType: 'text/javascript', body: source });
    }
    if (url.pathname === '/api/staging-environment-facts') {
      return route.fulfill({
        json: {
          vercelEnv: 'preview',
          supabase: { url: 'https://wmlzjgvxgoyrovdhbqbg.supabase.co' }
        }
      });
    }
    if (url.pathname === '/api/admin-access') {
      expect(route.request().headers().authorization).toBe(
        'Bearer synthetic-a'
      );
      return route.fulfill({ json: { admin: true } });
    }
    throw new Error('Unexpected fixture route');
  });
  await page.goto(origin + '/admin-inquiries.html');
  await page.evaluate(async () => {
    const session = { user: { id: 'admin-a' }, access_token: 'synthetic-a' };
    const callbacks = new Set();
    const client = {
      supabaseUrl: 'https://wmlzjgvxgoyrovdhbqbg.supabase.co',
      auth: {
        getSession: async () => ({ data: { session } }),
        getUser: async () => ({ data: { user: session.user } }),
        onAuthStateChange(fn) {
          callbacks.add(fn);
          return {
            data: { subscription: { unsubscribe: () => callbacks.delete(fn) } }
          };
        }
      }
    };
    const api = globalThis.NovelightAiReviewResult;
    const options = {
      document: globalThis.document,
      client,
      page: 'admin-inquiries.html'
    };
    const ticket = api.beginStagingReadOnlyPage(options);
    const emit = (event, next) => {
      for (const fn of callbacks) fn(event, next);
    };
    // Same order as the retained real Staging diagnostic, with bounded waits.
    emit('SIGNED_IN', session);
    emit('INITIAL_SESSION', session);
    globalThis.dispatchEvent(
      new globalThis.PageTransitionEvent('pageshow', { persisted: false })
    );
    const loaded = {
      ...options,
      stagingReadOnly: {
        ticket,
        actorId: session.user.id,
        accessToken: session.access_token,
        targets: []
      }
    };
    if (!(await api.mountDormantPage(loaded)))
      throw new Error('Initial mount failed');
    globalThis.localAuthRegression = { api, options, loaded, emit, session };
  });
  await page
    .getByRole('button', { name: '認証を確認して入力欄を開く' })
    .click();
  const input = page.locator('[data-ai-field="query"]');
  await input.fill('公式ヘルプ');
  await expect(
    page.getByRole('button', { name: 'AI実行停止中' })
  ).toBeDisabled();
  return page.locator('[data-novelight-ai-review-host]');
}

for (const event of [
  'different-user',
  'different-token',
  'SIGNED_OUT',
  'TOKEN_REFRESHED',
  'pagehide',
  'pageshow',
  'newer-read'
]) {
  test(`exact initial session opens; ${event} purges input and rejects old GET`, async ({
    page
  }) => {
    const host = await fixture(page);
    const outcome = await page.evaluate(async (event) => {
      const { api, options, loaded, emit, session } =
        globalThis.localAuthRegression;
      const field = globalThis.document.querySelector(
        '[data-ai-field="query"]'
      );
      if (!field.value) throw new Error('No populated input');
      if (event === 'different-user') {
        emit('SIGNED_IN', {
          user: { id: 'admin-b' },
          access_token: 'synthetic-b'
        });
      } else if (event === 'different-token') {
        emit('SIGNED_IN', { user: session.user, access_token: 'synthetic-b' });
      } else if (event === 'newer-read') {
        api.beginStagingReadOnlyPage(options);
      } else if (event === 'pagehide' || event === 'pageshow') {
        globalThis.dispatchEvent(
          new globalThis.PageTransitionEvent(event, { persisted: true })
        );
      } else {
        emit(event, event === 'SIGNED_OUT' ? null : session);
      }
      return {
        detached: !field.isConnected,
        wiped: field.value === '',
        oldGetRejected: !(await api.mountDormantPage(loaded))
      };
    }, event);
    expect(outcome).toEqual({
      detached: true,
      wiped: true,
      oldGetRejected: true
    });
    await expect(host).toBeHidden();
    await expect(host.locator('input,textarea,select')).toHaveCount(0);
  });
}

test('session change during actor verification never opens an input field', async ({
  page
}) => {
  await fixture(page);
  await page.evaluate(async () => {
    const { api, options, loaded, session } = globalThis.localAuthRegression;
    options.client.auth.getSession = async () => ({
      data: {
        session: {
          ...session,
          access_token: 'synthetic-b'
        }
      }
    });
    const ticket = api.beginStagingReadOnlyPage(options);
    const accepted = await api.mountDormantPage({
      ...loaded,
      stagingReadOnly: { ...loaded.stagingReadOnly, ticket }
    });
    if (accepted) throw new Error('Mismatched successful GET accepted');
  });
  await expect(page.locator('[data-novelight-ai-review-host]')).toBeHidden();
});
