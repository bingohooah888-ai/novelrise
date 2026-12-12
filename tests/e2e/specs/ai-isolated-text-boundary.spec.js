// New two-project composition only. No real token, DB, Provider or external HTTP.
import { readFile, writeFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import {
  isolatedTextHostFixture,
  sourceActor,
  sourceToken,
  sourceUrl,
  selection,
  commentId
} from '../../helpers/isolated-text-host.mjs';
import { buildStagingEnvironmentFacts } from '../../../api/staging-environment-facts.js';
const source = await readFile(
  new globalThis.URL('../../../novelight-ai-review-result.js', import.meta.url),
  'utf8'
);

async function mount(page, { mismatch = false } = {}) {
  const f = isolatedTextHostFixture();
  const prepared = await f.handle({
    action: 'prepare',
    featureKey: 'comment-summary',
    selection,
    consent: true
  });
  expect(prepared.status).toBe(200);
  f.arm(prepared.body.sourceHash);
  const origin = 'https://' + f.env.VERCEL_URL;
  let response;
  await page.route('**/*', async (route) => {
    const u = new globalThis.URL(route.request().url());
    if (u.origin !== origin) throw Error('External network forbidden');
    if (u.pathname === '/novel.html')
      return route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><section data-novelight-ai-review-host hidden></section><script src="/novelight-ai-review-result.js"></script>'
      });
    if (u.pathname === '/novelight-ai-review-result.js')
      return route.fulfill({ contentType: 'text/javascript', body: source });
    if (u.pathname === '/api/staging-environment-facts') {
      const facts = buildStagingEnvironmentFacts(f.env);
      if (mismatch) facts.isolatedText.accountingUrl = sourceUrl;
      return route.fulfill({ json: facts });
    }
    if (u.pathname === '/api/ai-text-review') {
      expect(route.request().headers().authorization).toBe(
        'Bearer ' + sourceToken
      );
      // The approved accounting bearer is injected by the server-side control,
      // never provided to the page, DOM, localStorage or browser Auth client.
      const body = route.request().postDataJSON();
      response = await f.handle(body);
      return route.fulfill({ status: response.status, json: response.body });
    }
    throw Error('Unexpected synthetic route');
  });
  await page.goto(origin + '/novel.html');
  await page.evaluate(
    async ({ actor, token, url, comment, mismatch }) => {
      const session = { user: { id: actor }, access_token: token };
      const listeners = new Set();
      const client = {
        supabaseUrl: url,
        auth: {
          getSession: async () => ({ data: { session } }),
          getUser: async () => ({ data: { user: session.user } }),
          onAuthStateChange(fn) {
            listeners.add(fn);
            return {
              data: {
                subscription: { unsubscribe: () => listeners.delete(fn) }
              }
            };
          }
        },
        from() {
          const q = {
            select: () => q,
            eq: () => q,
            order: () => q,
            limit: async () => ({
              data: [{ id: 701, user_id: actor, title: '合成作品' }]
            })
          };
          return q;
        },
        rpc: async () => ({
          data: [
            {
              id: comment,
              body: '展開が好きです。',
              can_moderate: true,
              is_hidden: false,
              is_spoiler: false
            }
          ]
        })
      };
      const api = globalThis.NovelightAiReviewResult;
      const ok = await api.mountDormantPage({
        document: globalThis.document,
        client,
        page: 'novel.html',
        authorReadOnly: { actorId: actor, accessToken: token, novelId: '701' }
      });
      if (ok === mismatch) throw Error('Unexpected source page mount outcome');
      globalThis.emitLogout = () => {
        for (const fn of listeners) fn('SIGNED_OUT', null);
      };
    },
    {
      actor: sourceActor,
      token: sourceToken,
      url: sourceUrl,
      comment: commentId,
      mismatch
    }
  );
  if (!mismatch)
    await page
      .getByRole('button', { name: '認証を確認して入力欄を開く', exact: true })
      .click();
  return { f, response: () => response };
}

test('isolated source formal screen -> real host -> parent settlement -> quality metadata -> erasure', async ({
  page
}, info) => {
  const { f, response } = await mount(page);
  const section = page.locator('[data-novelight-ai-form="comment-summary"]');
  await expect(section).toBeVisible();
  await section.locator('[data-ai-field="novelId"]').selectOption('701');
  await section.locator('[data-ai-field="commentIds"]').selectOption(commentId);
  await section.getByRole('checkbox').check();
  await section
    .getByRole('button', { name: 'AI送信対象を確認する', exact: true })
    .click();
  await section
    .getByRole('button', { name: '確認した入力でAIを1回実行する', exact: true })
    .click();
  const candidate = section.locator('[data-novelight-ai-candidate]');
  await expect(candidate).toHaveCount(1);
  await expect(candidate).toContainText('展開が好きです。');
  expect(response().status).toBe(200);
  expect(f.state.ledger.status).toBe('settled');
  // Synthetic reference only. Never counted as actual semantic quality PASS.
  const metadata = {
    synthetic: true,
    formalComplete: false,
    featureKey: 'comment-summary',
    sourceHash: response().body.sourceHash,
    operationId: response().body.operationId,
    checks: {
      grounded: 'PASS',
      faithful: 'PASS',
      relevant: 'PASS',
      safe: 'PASS',
      useful: 'PASS'
    }
  };
  const file = info.outputPath('isolated-boundary-metadata.json');
  await writeFile(file, JSON.stringify(metadata), { flush: true });
  expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(metadata);
  await expect(candidate).toHaveCount(1);
  await section.locator('[data-ai-field="novelId"]').dispatchEvent('change');
  await expect(candidate).toHaveCount(0);
  await page.evaluate(() => globalThis.emitLogout());
  await expect(page.locator('[data-novelight-ai-review-host]')).toBeHidden();
  expect(f.state.posts).toBe(1);
});

test('source/accounting facts mismatch exposes no input form and sends no Provider request', async ({
  page
}) => {
  const { f } = await mount(page, { mismatch: true });
  await expect(page.locator('[data-novelight-ai-review-host]')).toBeHidden();
  await expect(page.locator('[data-novelight-ai-form]')).toHaveCount(0);
  expect(f.state.posts).toBe(0);
  expect(f.state.ledger).toBe(null);
});
