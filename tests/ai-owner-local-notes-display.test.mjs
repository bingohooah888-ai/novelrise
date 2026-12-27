import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { STAGING } from '../api/_lib/ai/prepublish-trial.js';

const script = readFileSync(
  new globalThis.URL('../scripts/owner-local-browser.js', import.meta.url),
  'utf8'
);

test('story notes shows the settled response even without a shared balance label', async () => {
  for (const heading of [{ textContent: 'initial' }, null]) {
    const nodes = [];
    const element = () => ({
      textContent: '',
      style: {},
      appendChild: (n) => nodes.push(n),
      prepend() {},
      setAttribute() {}
    });
    const page = {
      label: '創作ノート',
      screen: 'story-notes.html',
      href: '/story-notes.html?novel_id=7072'
    };
    const value = {
      featureKey: 'work-analysis',
      sourceHash: 'a'.repeat(64),
      mayRequest: true
    };
    let calls = 0;
    const settled = Promise.withResolvers();
    const entered = Promise.withResolvers();
    const context = {
      location: new globalThis.URL('http://127.0.0.1' + page.href),
      document: {
        body: element(),
        createElement: element,
        querySelectorAll: () => [],
        querySelector: (s) =>
          s === '[data-novelight-ai-review-host] > h2' ? heading : null,
        addEventListener: (_, mount) => mount()
      },
      addEventListener() {},
      setTimeout() {},
      confirm: () => true,
      AbortSignal: globalThis.AbortSignal,
      supabase: {
        createClient: () => ({
          auth: {
            signInWithPassword() {},
            getSession: async () => ({
              data: { session: { access_token: 'stub' } }
            })
          }
        })
      },
      XMLHttpRequest: class {
        open() {}
        send() {
          this.status = 200;
          this.responseText = JSON.stringify({
            supabaseUrl: STAGING,
            supabasePublishableKey: 'sb_publishable_' + 'a'.repeat(24),
            expiresAt: Math.floor(Date.now() / 1000) + 600,
            pages: [page],
            textWindow: true,
            continuation: true,
            started: true,
            limit: 5,
            remaining: 822300212,
            floor: 0,
            attempts: 2
          });
        }
      },
      fetch: async (url, opts) => {
        assert.equal(url, '/api/ai-input-preview');
        assert.equal(JSON.parse(opts.body).action, 'confirm-paid');
        calls++;
        entered.resolve();
        await settled.promise;
        return {
          ok: true,
          json: async () => ({
            ...value,
            attempts: 3,
            remainingNanoUsd: 821992212,
            display: 'mock analysis'
          })
        };
      }
    };
    runInNewContext(script, context);
    context.NovelightOwnerContinuation(value, value.featureKey);
    const button = nodes.find((n) =>
      n.textContent.includes('有料実行を1回確認')
    );
    const click = button.onclick({ isTrusted: true });
    await entered.promise;
    assert.ok(nodes.some((n) => n.textContent.includes('精算済み 2/5')));
    assert.ok(!nodes.some((n) => n.textContent.includes('mock analysis')));
    if (heading) assert.equal(heading.textContent, 'initial');
    await button.onclick({ isTrusted: true });
    settled.resolve();
    await click;
    assert.equal(calls, 1);
    assert.ok(nodes.some((n) => n.textContent.includes('mock analysis')));
    assert.ok(nodes.some((n) => n.textContent.includes('精算済み 3/5')));
    if (heading) assert.ok(heading.textContent.includes('0.821992212'));
    assert.equal(button.disabled, true);
  }
});
