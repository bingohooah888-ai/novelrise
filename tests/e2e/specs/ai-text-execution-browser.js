// No external network or real data. The new host and existing real Readers /
// prompt validators run with synthetic Auth/DB/Provider boundaries.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { TEXT_TIMING } from '../../../api/_lib/ai/text-execution.js';
import {
  pinQualityPlan,
  reviewBeforeErase
} from '../../helpers/ai-quality-review.mjs';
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
  {
    delayed = false,
    enabled = true,
    providerMs = 0,
    authMs = 0,
    dataMs = 0
  } = {}
) {
  const host = textFormalHostFixture({ providerMs, authMs, dataMs });
  let response = null;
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
      if (body.action === 'execute') response = r;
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
  return { host, release: () => release?.(), response: () => response };
}

test('general timing: real35s Provider + formal host + quality record before screen erasure', async ({
  page
}, testInfo) => {
  test.setTimeout(TEXT_TIMING.browserMs + 20000);
  const delays =
    testInfo.project.name === 'chromium'
      ? { authMs: 1400, dataMs: 350 }
      : { authMs: 0, dataMs: 0 };
  const f = await setup(page, 'title-synopsis-ab', {
    providerMs: 35000,
    ...delays
  });
  await page.getByRole('checkbox').check();
  await page
    .getByRole('button', { name: 'AI送信対象を確認する', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: '確認した入力でAIを1回実行する' })
  ).toBeEnabled({ timeout: TEXT_TIMING.prepareMs + TEXT_TIMING.dbMs });
  const began = Date.now();
  await page
    .getByRole('button', { name: '確認した入力でAIを1回実行する' })
    .click();
  const message = page.getByText(
    'AIの候補です。内容を確認してから利用してください。',
    { exact: true }
  );
  await expect(message).toBeVisible({ timeout: TEXT_TIMING.browserMs });
  const elapsedMs = Date.now() - began;
  expect(elapsedMs).toBeGreaterThanOrEqual(35000);
  expect(elapsedMs).toBeLessThan(TEXT_TIMING.totalMs);
  const response = f.response();
  expect(response.status).toBe(200);
  expect(f.host.state.settlements).toBe(1);
  expect(f.host.state.ledger.status).toBe('settled');
  expect(response.body.receipt.outcome).toBe('terminal_receipt');
  const digest = (value) =>
    createHash('sha256').update(JSON.stringify(value)).digest('hex');
  const plan = pinQualityPlan({
    featureKey: 'title-synopsis-ab',
    caseId: 'metadata',
    inputHash: digest(selections['title-synopsis-ab']),
    sourceHash: response.body.sourceHash,
    synthetic: true
  });
  const order = [];
  const verdict = await reviewBeforeErase({
    plan,
    operationId: response.body.operationId,
    technicalReady: true,
    validate: async () => response.body.result,
    display: () => message.isVisible(),
    isCurrent: () => message.isVisible(),
    assess: async (result) => {
      expect(result.items).toEqual([
        { title: '架空の朝', description: '架空の旅' }
      ]);
      await expect(page.locator('[data-novelight-ai-candidate]')).toContainText(
        '架空の朝'
      );
      await expect(page.locator('[data-novelight-ai-candidate]')).toContainText(
        '架空の旅'
      );
      order.push('semantic');
      return {
        method: 'synthetic-reference',
        reason: 'REFERENCE_MATCH',
        checks: Object.fromEntries(plan.checks.map((k) => [k, 'PASS']))
      };
    },
    record: async (metadata) => {
      const file = testInfo.outputPath('quality-metadata.json');
      await writeFile(file, JSON.stringify(metadata), { flush: true });
      expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(metadata);
      if (metadata.phase === 'quality') {
        await expect(message).toBeVisible();
        order.push('record');
      }
      return true;
    },
    erase: async () => {
      const recordedFirst = order.join(',') === 'semantic,record';
      await page.locator('[data-ai-field]').first().dispatchEvent('change');
      await expect(message).toHaveCount(0);
      await expect(page.locator('[data-novelight-ai-candidate]')).toHaveCount(
        0
      );
      order.push('erase');
      return recordedFirst;
    }
  });
  expect(verdict.executionQualityPass).toBe(true);
  expect(verdict.formalComplete).toBe(false); // Synthetic proof is never live completion.
  expect(order).toEqual(['semantic', 'record', 'erase']);
  expect(f.host.state.posts).toBe(1);
  await testInfo.attach('bounded-timing', {
    body: JSON.stringify({
      elapsedMs,
      ...delays,
      timings: f.host.state.diagnostics.at(-1).timings,
      marginMs: TEXT_TIMING.totalMs - elapsedMs,
      providerPosts: 1,
      externalNetwork: false,
      qualityRecordedBeforeErase: true
    }),
    contentType: 'application/json'
  });
});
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
