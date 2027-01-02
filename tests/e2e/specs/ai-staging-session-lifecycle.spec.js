// Local regression only: synthetic sessions and HTTP responses, no live service.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { projectAdminReviewedExcerpt } from '../../../api/_lib/ai/offline-policy-review.js';
import { expect, test } from '../fixtures/diagnostic-fixture.js';

const source = await readFile(
  new globalThis.URL('../../../novelight-ai-review-result.js', import.meta.url),
  'utf8'
);
const origin = 'https://candidate.vercel.app';

async function fixture(page, inquiry = null) {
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
          aiTextExecutionEnabled: Boolean(inquiry),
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
    if (inquiry && url.pathname === '/api/admin-inquiries') {
      return route.fulfill({
        json: {
          inquiry: {
            id: 3,
            status: 'new',
            category: '投稿・作品',
            message: inquiry.body
          }
        }
      });
    }
    if (inquiry && url.pathname === '/api/ai-text-review') {
      const body = route.request().postDataJSON();
      expect(body.action).toBe('prepare');
      expect(body.featureKey).toBe('inquiry-assistant');
      expect(route.request().headers().authorization).toBe(
        'Bearer synthetic-a'
      );
      inquiry.onPrepare(body.selection);
      return route.fulfill({
        json: {
          featureKey: body.featureKey,
          sourceHash: 'a'.repeat(64),
          operationId: '11111111-1111-4111-8111-111111111111',
          executionEnabled: false,
          model: 'gpt-5.6-luna',
          capJPY: 250,
          expiresAt: new Date(Date.now() + 60000).toISOString()
        }
      });
    }
    throw new Error('Unexpected fixture route');
  });
  await page.goto(origin + '/admin-inquiries.html');
  await page.evaluate(async (hasInquiry) => {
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
        targets: hasInquiry
          ? [{ id: '3', status: 'new', category: '投稿・作品' }]
          : []
      }
    };
    if (!(await api.mountDormantPage(loaded)))
      throw new Error('Initial mount failed');
    globalThis.localAuthRegression = { api, options, loaded, emit, session };
  }, Boolean(inquiry));
  await page
    .getByRole('button', { name: '認証を確認して入力欄を開く' })
    .click();
  const input = page.locator('[data-ai-field="query"]');
  await input.fill('公式ヘルプ');
  if (!inquiry)
    await expect(
      page.getByRole('button', { name: 'AI実行停止中' })
    ).toBeDisabled();
  return page.locator('[data-novelight-ai-review-host]');
}

test('reviewed inquiry browser digest matches canonical Reader without normalizing text', async ({
  page
}) => {
  const body =
    '予約公開の「設定」を確認します。"引用"と\\記号\n凛😀と𠮷、か\u3099。';
  let calls = 0;
  let selection;
  await fixture(page, {
    body,
    onPrepare(value) {
      calls++;
      selection = value;
      expect(value.inquiryId).toBe('3');
      expect(projectAdminReviewedExcerpt(body, value)).toBe(body);
    }
  });
  const section = page
    .getByRole('heading', { name: '問い合わせ対応支援', exact: true })
    .locator('..');
  await section.locator(':scope > select').selectOption('3');
  await section
    .getByRole('button', { name: '選択した対象の読み取り確認', exact: true })
    .click();
  const excerpt = section.locator('textarea[readonly]');
  await expect(excerpt).toHaveValue(body);
  await excerpt.evaluate((el) => {
    el.focus();
    el.setSelectionRange(0, el.value.length);
  });
  await section
    .getByRole('button', {
      name: '選択範囲を確認する（送信なし）',
      exact: true
    })
    .click();
  const form = page.locator('[data-novelight-ai-form="inquiry-assistant"]');
  await form.locator('[data-ai-field="inquiryId"]').selectOption('3');
  await form.locator('[data-ai-field="privacyReviewed"]').check();
  await form.locator('input[type="checkbox"]').last().check();
  await form
    .getByRole('button', { name: 'AI送信対象を確認する', exact: true })
    .click();
  await expect(form).toContainText(
    '入力対象を確認しました。AI実行は停止しています。'
  );
  expect(calls).toBe(1);
  expect(selection.reviewedBodyHash).toBe(
    createHash('sha256').update(JSON.stringify(body)).digest('hex')
  );
  expect(selection.ranges).toEqual([{ offset: 0, length: body.length }]);
  for (const candidate of [
    { ...selection, privacyReviewed: false },
    {
      ...selection,
      reviewedBodyHash: createHash('sha256').update(body).digest('hex')
    },
    { ...selection, ranges: [{ offset: 0, length: body.length + 1 }] }
  ])
    expect(() => projectAdminReviewedExcerpt(body, candidate)).toThrow();
  expect(() => projectAdminReviewedExcerpt(body + '変更', selection)).toThrow();
  // Keep the existing refusal when the textarea would normalize the source.
  await fixture(page, {
    body: body.replace('\n', '\r\n'),
    onPrepare() {
      throw new Error('Normalized source must not be submitted');
    }
  });
  const blocked = page
    .getByRole('heading', { name: '問い合わせ対応支援', exact: true })
    .locator('..');
  await blocked.locator(':scope > select').selectOption('3');
  await blocked
    .getByRole('button', { name: '選択した対象の読み取り確認', exact: true })
    .click();
  await expect(blocked.getByRole('status')).toContainText(
    '確認できませんでした'
  );
  await expect(blocked.locator('textarea[readonly]')).toHaveCount(0);
  expect(calls).toBe(1);
});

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
