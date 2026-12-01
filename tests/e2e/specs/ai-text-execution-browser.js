// No external network or real data. The new host and existing real Readers /
// prompt validators run with synthetic Auth/DB/Provider boundaries.
import { readFile } from 'node:fs/promises';
import { test, expect, chromium } from '@playwright/test';
import {
  textFormalHostFixture,
  selections,
  actorId,
  origin
} from '../../helpers/text-formal-host.mjs';
const source = await readFile(
  new globalThis.URL('../../../novelight-ai-review-result.js', import.meta.url),
  'utf8'
);
async function setup(
  page,
  featureKey,
  { delayed = false, enabled = true } = {}
) {
  const host = textFormalHostFixture();
  let release = null;
  await page.route('**/*', async (route) => {
    const u = new globalThis.URL(route.request().url());
    if (u.origin !== origin) throw Error('External network forbidden');
    if (u.pathname === '/text-fixture.html')
      return route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><section id="root"></section><script src="/novelight-ai-review-result.js"></script>'
      });
    if (u.pathname === '/novelight-ai-review-result.js')
      return route.fulfill({
        contentType: 'text/javascript; charset=utf-8',
        body: source
      });
    if (u.pathname === '/leave.html')
      return route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><title>Leave fixture</title>'
      });
    if (u.pathname === '/api/ai-text-review') {
      const body = route.request().postDataJSON();
      const r = await host.handle(body);
      if (delayed && body.action === 'execute')
        await new Promise((resolve) => {
          release = resolve;
        });
      return route.fulfill({ status: r.status, json: r.body }).catch(() => {});
    }
    throw Error('Unexpected fixture route ' + u.pathname);
  });
  await page.goto(origin + '/text-fixture.html');
  await page.evaluate(
    ({ featureKey, selection, actorId, enabled }) => {
      const ui = globalThis.NovelightAiReviewResult;
      const root = globalThis.document.querySelector('#root');
      const section = globalThis.document.createElement('section');
      root.append(section);
      const session = {
        user: { id: actorId },
        access_token: 'synthetic-user-token'
      };
      let current = true;
      const host = {
        textExecutionEnabled: enabled,
        forms: [],
        cleanups: [],
        current: () => current,
        matchesSession: (s) =>
          s?.access_token === session.access_token && s?.user?.id === actorId
      };
      const client = {
        auth: {
          getSession: async () => ({ data: { session } }),
          getUser: async () => ({ data: { user: session.user } })
        }
      };
      const form = ui.buildSelectionForm(
        section,
        featureKey,
        { novels: [{ id: '7', label: '架空の灯台' }], plan: 'standard' },
        false
      );
      const field = section.querySelector(
        '[data-ai-field="' + (selection.novelId ? 'novelId' : 'query') + '"]'
      );
      field.value = selection.novelId || selection.query;
      field.dispatchEvent(new globalThis.Event('change', { bubbles: true }));
      const flow = ui.mountTextExecution(
        root,
        client,
        host,
        section,
        featureKey,
        form
      );
      globalThis.fixture = {
        dispose() {
          current = false;
          for (const f of [...host.cleanups]) f();
        },
        flow
      };
    },
    { featureKey, selection: selections[featureKey], actorId, enabled }
  );
  return { host, release: () => release?.() };
}
for (const featureKey of Object.keys(selections))
  test(
    'text execution formal host + screen: ' + featureKey,
    async ({ page }) => {
      const f = await setup(page, featureKey);
      await page.getByRole('checkbox').check();
      await page
        .getByRole('button', { name: 'AI送信対象を確認する', exact: true })
        .click();
      await expect(
        page.getByRole('button', { name: '確認した入力でAIを1回実行する' })
      ).toBeEnabled();
      await page
        .getByRole('button', { name: '確認した入力でAIを1回実行する' })
        .click();
      await expect(
        page.getByText('AIの候補です。内容を確認してから利用してください。', {
          exact: true
        })
      ).toBeVisible();
      expect(f.host.state.posts).toBe(1);
      expect(f.host.state.settlements).toBe(1);
      const field = page.locator('[data-ai-field]').first();
      await field.dispatchEvent('change');
      await expect(
        page.getByText('AIの候補です。内容を確認してから利用してください。', {
          exact: true
        })
      ).toHaveCount(0);
      await page.evaluate(() => globalThis.fixture.dispose());
      expect(await page.locator('#root').textContent()).toBe('');
      expect(f.host.state.posts).toBe(1);
    }
  );
test('text execution drops stale HTTP200 after auth loss, with no second POST', async ({
  page
}) => {
  const f = await setup(page, 'title-synopsis-ab', { delayed: true });
  await page.getByRole('checkbox').check();
  await page
    .getByRole('button', { name: 'AI送信対象を確認する', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: '確認した入力でAIを1回実行する' })
  ).toBeEnabled();
  await page
    .getByRole('button', { name: '確認した入力でAIを1回実行する' })
    .click();
  await expect.poll(() => f.host.state.settlements).toBe(1);
  await page.evaluate(() => globalThis.fixture.dispose());
  f.release();
  await expect(page.locator('#root')).toBeEmpty();
  expect(f.host.state.posts).toBe(1);
});

test('text execution remains OFF without controls or requests', async ({
  page
}) => {
  const f = await setup(page, 'title-synopsis-ab', { enabled: false });
  await expect(
    page.getByRole('button', { name: 'AI送信対象を確認する', exact: true })
  ).toHaveCount(0);
  expect(f.host.state.posts).toBe(0);
});
test('text execution erases a validated result on actual BFCache restoration', async ({}, info) => {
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
    const f = await setup(page, 'title-synopsis-ab');
    await page.getByRole('checkbox').check();
    await page
      .getByRole('button', { name: 'AI送信対象を確認する', exact: true })
      .click();
    await expect(
      page.getByRole('button', { name: '確認した入力でAIを1回実行する' })
    ).toBeEnabled();
    await page
      .getByRole('button', { name: '確認した入力でAIを1回実行する' })
      .click();
    await expect(
      page.getByText('AIの候補です。内容を確認してから利用してください。', {
        exact: true
      })
    ).toBeVisible();
    await page.evaluate(() => {
      globalThis.restoreProof = { mark: 'text-fixture', persisted: false };
      const fields = [
        ...globalThis.document.querySelectorAll('[data-ai-field]')
      ];
      globalThis.addEventListener('pagehide', () => {
        globalThis.restoreProof.cleared = fields.every(
          (e) => e.disabled && !e.value && !e.isConnected
        );
      });
      globalThis.addEventListener('pageshow', (e) => {
        globalThis.restoreProof.persisted = e.persisted;
      });
    });
    await page.goto(origin + '/leave.html');
    await page.goBack({ waitUntil: 'commit', timeout: 5000 }).catch((error) => {
      if (error.name !== 'TimeoutError') throw error;
    });
    expect(await page.evaluate(() => globalThis.restoreProof)).toEqual({
      mark: 'text-fixture',
      persisted: true,
      cleared: true
    });
    await expect(page.locator('#root')).toBeEmpty();
    expect(f.host.state.posts).toBe(1);
  } finally {
    await browser.close();
  }
});
