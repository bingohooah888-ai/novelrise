import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { installTrialResponseObservation } from './helpers/trial-response-observation.js';

for (const mode of ['success', '403', 'cut', 'clone-failed'])
  test(`response observation: ${mode}, one fetch and no CDP body dependency`, async () => {
    let calls = 0;
    const response = {
      url: 'https://fixture.invalid/api/ai-prepublish-trial',
      status: mode === '403' ? 403 : 200,
      clone: () => {
        if (mode === 'clone-failed') throw Error('Network.getResponseBody');
        return {
          json: async () => {
            if (mode === 'cut') throw Error('private network error');
            return mode === '403'
              ? { error: 'AI_TRIAL_UNAVAILABLE' }
              : {
                  trial: {
                    fixtureOnly: true,
                    operationId: '22222222-2222-4222-8222-222222222222'
                  },
                  result: {
                    kind: 'prepublish_review_candidates',
                    privateText: 'never retain'
                  },
                  secret: 'never retain'
                };
          }
        };
      }
    };
    const ctx = {
      URL: globalThis.URL,
      location: {
        origin: 'https://fixture.invalid',
        href: 'https://fixture.invalid/episode-edit.html'
      },
      fetch: async () => {
        calls++;
        return response;
      }
    };
    runInNewContext(`(${installTrialResponseObservation.toString()})();`, ctx);
    assert.equal(
      await ctx.fetch('/api/ai-prepublish-trial', { method: 'POST' }),
      response
    );
    await new Promise((resolve) => globalThis.setImmediate(resolve));
    assert.equal(calls, 1);
    assert.equal(ctx.__trialResponseObservation.status, response.status);
    assert.equal(
      ctx.__trialResponseObservation.bodyRead,
      ['cut', 'clone-failed'].includes(mode) ? 'unavailable' : 'complete'
    );
    assert.doesNotMatch(
      JSON.stringify(ctx.__trialResponseObservation),
      /never retain|secret|privateText|Network/
    );
  });
