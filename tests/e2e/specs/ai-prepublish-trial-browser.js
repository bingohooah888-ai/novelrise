// New trial UI only. All data/auth/Provider responses here are synthetic.
import { readFile } from 'node:fs/promises';
import { test, expect, chromium } from '@playwright/test';
import { formalHostFixture } from '../../helpers/prepublish-formal-host.mjs';
const source = await readFile(
  new globalThis.URL('../../../novelight-ai-review-result.js', import.meta.url),
  'utf8'
);
const origin = 'https://novelrise-fixture.vercel.app';
async function fixture(
  page,
  { enabled = true, delayed = false, host = null } = {}
) {
  let posts = 0,
    release;
  await page.route('**/*', async (route) => {
    const url = new globalThis.URL(route.request().url());
    if (url.origin !== origin) throw Error('No external request allowed');
    if (url.pathname === '/episode-edit.html')
      return route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><section data-novelight-ai-review-host hidden></section><script src="/novelight-ai-review-result.js"></script>'
      });
    if (url.pathname === '/novelight-ai-review-result.js')
      return route.fulfill({
        contentType: 'text/javascript; charset=utf-8',
        body: source
      });
    if (url.pathname === '/leave.html')
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Leave fixture</title>'
      });
    if (url.pathname === '/api/staging-environment-facts')
      return route.fulfill({
        json: {
          vercelEnv: 'preview',
          supabase: { url: 'https://wmlzjgvxgoyrovdhbqbg.supabase.co' }
        }
      });
    if (url.pathname === '/api/ai-prepublish-trial') {
      if (host) {
        const response = await host.handle(
          route.request().method(),
          route.request().method() === 'POST'
            ? route.request().postDataJSON()
            : undefined
        );
        return route
          .fulfill({ status: response.status, json: response.body })
          .catch(() => {});
      }
      if (!enabled)
        return route.fulfill({
          status: 404,
          json: { error: 'AI_TRIAL_DISABLED' }
        });
      if (route.request().method() === 'GET')
        return route.fulfill({
          json: {
            featureKey: 'prepublish-check',
            selection: { novelId: '5991', episodeIds: ['8151'] },
            sourceHash: 'a'.repeat(64),
            fixtureOnly: true,
            fixtureText: '架空の灯台。',
            capJPY: 250,
            operationId: '77777777-7777-4777-8777-777777777779'
          }
        });
      posts++;
      expect(route.request().postDataJSON()).toEqual({
        operationId: '77777777-7777-4777-8777-777777777779',
        selection: { novelId: '5991', episodeIds: ['8151'] }
      });
      if (delayed)
        await new Promise((resolve) => {
          release = resolve;
        });
      return route
        .fulfill({
          json: {
            featureKey: 'prepublish-check',
            result: {
              kind: 'prepublish_review_candidates',
              items: [],
              requiresAuthorReview: true,
              blocksPublication: false
            },
            trial: {
              fixtureOnly: true,
              operationId: '77777777-7777-4777-8777-777777777779'
            }
          }
        })
        .catch(() => {});
    }
    throw Error('Unexpected fixture path');
  });
  await page.goto(origin + '/episode-edit.html?id=8151');
  await page.evaluate(async () => {
    const actor = '11111111-1111-4111-8111-111111111111';
    const session = {
      user: { id: actor },
      access_token: 'synthetic-browser-token'
    };
    const callbacks = new Set();
    const data = {
      profiles: { plan: 'free' },
      novels: [{ id: 5991, user_id: actor, title: 'Synthetic' }],
      episodes: [
        {
          id: 8151,
          novel_id: 5991,
          user_id: actor,
          episode_number: 1,
          title: 'Synthetic',
          status: 'draft'
        }
      ]
    };
    const client = {
      supabaseUrl: 'https://wmlzjgvxgoyrovdhbqbg.supabase.co',
      auth: {
        getSession: async () => ({ data: { session } }),
        getUser: async () => ({ data: { user: session.user } }),
        onAuthStateChange: (fn) => {
          callbacks.add(fn);
          fn('SIGNED_IN', session);
          return {
            data: { subscription: { unsubscribe: () => callbacks.delete(fn) } }
          };
        }
      },
      from: (table) => {
        const q = {
          select: () => q,
          eq: () => q,
          in: () => q,
          order: () => q,
          maybeSingle: async () => ({ data: data[table][0] }),
          single: async () => ({ data: data[table] }),
          limit: async () => ({ data: data[table] })
        };
        return q;
      }
    };
    globalThis.logoutTrial = () => {
      for (const fn of callbacks) fn('SIGNED_OUT', null);
    };
    await globalThis.NovelightAiReviewResult.mountDormantPage({
      document: globalThis.document,
      client,
      page: 'episode-edit.html',
      authorReadOnly: {
        actorId: actor,
        accessToken: session.access_token,
        novelId: '5991',
        episodeId: '8151'
      }
    });
  });
  await page
    .getByRole('button', { name: '認証を確認して入力欄を開く' })
    .click();
  return { posts: () => posts, release: () => release?.() };
}
async function select(page) {
  const form = page.locator('[data-novelight-ai-form="prepublish-check"]');
  await form.locator('[data-ai-field="novelId"]').selectOption('5991');
  await form.locator('[data-ai-field="episodeIds"]').selectOption('8151');
}
test('trial is default-off and never auto-POSTs', async ({ page }) => {
  const f = await fixture(page, { enabled: false });
  await expect(page.locator('[data-novelight-prepublish-trial]')).toHaveCount(
    0
  );
  expect(f.posts()).toBe(0);
});
test('one explicit trial result uses renderer and clears on target/auth changes', async ({
  page
}) => {
  const f = await fixture(page);
  const button = page.getByRole('button', {
    name: '架空入力で公開前チェックを1回実行'
  });
  await expect(button).toBeDisabled();
  expect(f.posts()).toBe(0);
  await select(page);
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page.locator('[data-novelight-trial-result]')).toContainText(
    '公開前の確認候補'
  );
  await expect(button).toBeDisabled();
  expect(f.posts()).toBe(1);
  await page
    .locator(
      '[data-novelight-ai-form="prepublish-check"] [data-ai-field="episodeIds"]'
    )
    .selectOption([]);
  await expect(page.locator('[data-novelight-trial-result]')).toBeEmpty();
  await page.evaluate(() => globalThis.logoutTrial());
  await expect(page.locator('[data-novelight-prepublish-trial]')).toHaveCount(
    0
  );
  expect(f.posts()).toBe(1);
});
test('late response after logout cannot revive trial results', async ({
  page
}) => {
  const f = await fixture(page, { delayed: true });
  await select(page);
  await page
    .getByRole('button', { name: '架空入力で公開前チェックを1回実行' })
    .click();
  await expect.poll(f.posts).toBe(1);
  await page.evaluate(() => globalThis.logoutTrial());
  f.release();
  await expect(page.locator('[data-novelight-trial-result]')).toHaveCount(0);
});

test.describe('phased formal host', () => {
  test.describe.configure({ retries: 0 });
  test('combined live delays leave headroom through formal host, validator, renderer and selection clearing', async ({
    page
  }, info) => {
    test.setTimeout(95000);
    const host = formalHostFixture({
      providerMs: 19000,
      authMs: 2500,
      dataMs: 350,
      headerMs: 2900,
      receiptMs: 2900,
      settlementMs: 2900
    });
    await fixture(page, { host });
    await select(page);
    const response = page.waitForResponse(
      (r) =>
        r.url().endsWith('/api/ai-prepublish-trial') &&
        r.request().method() === 'POST',
      { timeout: 90000 }
    );
    await page
      .getByRole('button', { name: '架空入力で公開前チェックを1回実行' })
      .click();
    expect((await response).status()).toBe(200);
    await expect(page.locator('[data-novelight-trial-result]')).toContainText(
      '公開前の確認候補'
    );
    expect(host.state.posts).toBe(1);
    expect(host.state.settlements).toBe(1);
    expect(host.state.ledger.status).toBe('settled');
    const completed = host.state.diagnostics.find(
      (x) => x.event === 'novelight_prepublish_trial_completed'
    );
    console.log('SYNTHETIC_HOST_TIMINGS ' + JSON.stringify(completed));
    expect(completed.elapsedMs).toBeGreaterThan(35000);
    expect(completed.elapsedMs).toBeLessThan(50000);
    expect(75000 - completed.elapsedMs).toBeGreaterThan(25000);
    // GET is an independent boundary; four fresh POST boundaries follow it.
    expect(host.state.authChecks).toBe(5);
    expect(
      completed.timings.some(
        (x) =>
          x.stage === 'provider' && x.elapsedMs >= 19000 && x.elapsedMs < 20000
      )
    ).toBe(true);
    expect(
      completed.timings.some(
        (x) => x.stage === 'settlement' && x.elapsedMs >= 2900
      )
    ).toBe(true);
    await info.attach('synthetic-host-timings', {
      contentType: 'application/json',
      body: JSON.stringify(completed)
    });
    await page
      .locator(
        '[data-novelight-ai-form="prepublish-check"] [data-ai-field="episodeIds"]'
      )
      .selectOption([]);
    await expect(page.locator('[data-novelight-trial-result]')).toBeEmpty();
    await expect(
      page.getByRole('button', { name: '架空入力で公開前チェックを1回実行' })
    ).toBeDisabled();
    expect(host.state.posts).toBe(1);
  });

  for (const event of ['logout', 'pagehide'])
    test(`validated host result clears after ${event}`, async ({ page }) => {
      const host = formalHostFixture();
      await fixture(page, { host });
      await select(page);
      await page
        .getByRole('button', { name: '架空入力で公開前チェックを1回実行' })
        .click();
      await expect(page.locator('[data-novelight-trial-result]')).toContainText(
        '公開前の確認候補'
      );
      await page.evaluate(
        (which) =>
          which === 'logout'
            ? globalThis.logoutTrial()
            : globalThis.dispatchEvent(
                new globalThis.PageTransitionEvent('pagehide')
              ),
        event
      );
      await expect(
        page.locator('[data-novelight-prepublish-trial]')
      ).toHaveCount(0);
      expect(host.state.posts).toBe(1);
      expect(host.state.settlements).toBe(1);
    });

  test('validated result is erased on actual BFCache leave and restore without regeneration', async ({}, info) => {
    // Playwright disables BFCache by default. This one explicit test uses
    // installed Chrome with it enabled, without changing any other suite.
    const browser = await chromium.launch({
      channel: 'chrome',
      ignoreDefaultArgs: ['--disable-back-forward-cache']
    });
    const use = info.project.use;
    const context = await browser.newContext({
      viewport: use.viewport,
      isMobile: use.isMobile,
      hasTouch: use.hasTouch,
      userAgent: use.userAgent,
      deviceScaleFactor: use.deviceScaleFactor
    });
    const page = await context.newPage();
    try {
      const host = formalHostFixture();
      await fixture(page, { host });
      await select(page);
      await page
        .getByRole('button', { name: '架空入力で公開前チェックを1回実行' })
        .click();
      await expect(page.locator('[data-novelight-trial-result]')).toContainText(
        '公開前の確認候補'
      );
      await page.evaluate(() => {
        globalThis.__trialRestore = {
          persisted: false,
          mark: 'fixture-marker'
        };
        const fields = [
          ...globalThis.document.querySelectorAll('[data-ai-field]')
        ];
        globalThis.addEventListener('pagehide', () => {
          globalThis.__trialRestore.cleared = fields.every(
            (el) => el.disabled && !el.isConnected && !el.value
          );
        });
        globalThis.addEventListener('pageshow', (e) => {
          globalThis.__trialRestore.persisted = e.persisted;
        });
      });
      await page.goto(origin + '/leave.html');
      // A BFCache restore need not emit load/commit. Bound the automation wait,
      // then require persisted:true and the original page marker, never a reload.
      await page
        .goBack({ waitUntil: 'commit', timeout: 5000 })
        .catch((error) => {
          if (error.name !== 'TimeoutError') throw error;
        });
      const proof = await page.evaluate(() => globalThis.__trialRestore);
      expect(proof).toEqual({
        persisted: true,
        mark: 'fixture-marker',
        cleared: true
      });
      await expect(page.locator('[data-novelight-trial-result]')).toHaveCount(
        0
      );
      expect(host.state.posts).toBe(1);
    } finally {
      await browser.close();
    }
  });
});
