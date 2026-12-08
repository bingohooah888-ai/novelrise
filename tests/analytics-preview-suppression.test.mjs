import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { URL } from 'node:url';

const runtime = readFileSync(
  new URL('../novelight-client.js', import.meta.url),
  'utf8'
);

function sourceBetween(start, end) {
  const a = runtime.indexOf(start);
  const b = runtime.indexOf(end, a);
  assert.ok(a !== -1 && b > a, 'expected runtime function boundaries');
  return runtime.slice(a, b);
}

const hostSource = sourceBetween(
  '  let verifiedProductionDeploymentHost = null;',
  '  function validateStagingBrowserConfig('
);
const analyticsSource = sourceBetween(
  '  async function analyticsEvent(client, payload) {',
  '  async function recordVisit('
);
const acquisitionSource = sourceBetween(
  '  async function captureAcquisition(client) {',
  '  function storedSource() {'
);

function isPreviewFor(hostname) {
  const scope = { location: { hostname } };
  class DeploymentEnvironmentRequest {
    open() {}
    setRequestHeader() {}
    send() {
      this.status = 404;
    }
  }
  return new Function(
    'window',
    'VERCEL_INTERNAL_PRODUCTION_HOST',
    'VERCEL_PRODUCTION_ENV_PATH',
    'XMLHttpRequest',
    hostSource + '; return isVercelPreviewHost();'
  )(
    scope,
    'novelrise.vercel.app',
    '/api/public-production-environment',
    DeploymentEnvironmentRequest
  );
}

function analyticsFixture(hostname) {
  let requests = 0;
  let sessionReads = 0;
  const send = async (_url, opts) => {
    requests++;
    return { ok: true, json: async () => ({ accepted: true, options: opts }) };
  };
  const client = {
    auth: {
      async getSession() {
        sessionReads++;
        return { data: { session: null } };
      }
    }
  };
  const analytics = new Function(
    'isVercelPreviewHost',
    'fetch',
    'console',
    analyticsSource + '; return analyticsEvent;'
  )(() => isPreviewFor(hostname), send, console);
  return {
    client,
    analytics,
    get requests() {
      return requests;
    },
    get sessionReads() {
      return sessionReads;
    }
  };
}

test('a Preview never POSTs analytics or reads auth tokens for telemetry', async () => {
  const f = analyticsFixture('novelrise-pr-123-ranobe1.vercel.app');
  assert.deepEqual(await f.analytics(f.client, { action: 'visit' }), {
    accepted: false,
    recorded_count: 0,
    disabled: 'preview'
  });
  assert.equal(f.requests, 0);
  assert.equal(f.sessionReads, 0);
});
test('Production custom domain continues to POST analytics', async () => {
  const f = analyticsFixture('novelight.jp');
  assert.equal(
    (await f.analytics(f.client, { action: 'visit' })).accepted,
    true
  );
  assert.equal(f.requests, 1);
  assert.equal(f.sessionReads, 1);
});
test('Production alias is not treated as Preview', async () => {
  const f = analyticsFixture('novelrise.vercel.app');
  await f.analytics(f.client, { action: 'visit' });
  assert.equal(f.requests, 1);
});
test('local development remains unchanged', async () => {
  const f = analyticsFixture('localhost');
  await f.analytics(f.client, { action: 'visit' });
  assert.equal(f.requests, 1);
});
test('a Preview acquisition preserves auth header without writing fake attribution', async () => {
  let headerSynced = 0;
  let touches = 0;
  let storageWrites = 0;
  const acquisition = new Function(
    'isVercelPreviewHost',
    'syncAuthHeader',
    'currentTouch',
    'getStoredTouch',
    'safeStorageSet',
    'window',
    'TRAFFIC_KEY',
    'TOUCH_SESSION_KEY',
    'analyticsEvent',
    'console',
    acquisitionSource + '; return captureAcquisition;'
  )(
    () => true,
    () => {
      headerSynced++;
    },
    () => {
      touches++;
      return {};
    },
    () => null,
    () => {
      storageWrites++;
    },
    { localStorage: {}, sessionStorage: {} },
    'test-traffic',
    'test-session',
    async () => ({}),
    console
  );
  await acquisition({});
  assert.equal(headerSynced, 1);
  assert.equal(touches, 0);
  assert.equal(storageWrites, 0);
});
test('Preview suppression remains limited to the common analytics client', () => {
  assert.match(
    runtime,
    /if \(isVercelPreviewHost\(\)\) \{\s+return \{ accepted: false, recorded_count: 0, disabled: 'preview' \};/
  );
});

test('qualified reading retries one transient failure with unchanged identity and keepalive', async () => {
  const options = [];
  const analytics = new Function(
    'isVercelPreviewHost',
    'fetch',
    'console',
    'Date',
    analyticsSource + '; return analyticsEvent;'
  )(
    () => false,
    async (_url, opts) => {
      options.push(opts);
      if (options.length === 1) throw new TypeError('network');
      return { ok: true, json: async () => ({ accepted: true }) };
    },
    console,
    { now: () => Date.parse('2026-12-09T00:05:00Z') }
  );
  let sessionReads = 0;
  const client = {
    auth: {
      getSession: async () => {
        sessionReads++;
        return { data: { session: { access_token: 'test-token' } } };
      }
    }
  };
  assert.equal(
    (
      await analytics(client, {
        action: 'journey',
        event_type: 'episode_read_10s'
      })
    ).accepted,
    true
  );
  assert.equal(options.length, 2);
  assert.equal(sessionReads, 1);
  assert.deepEqual(options[0], options[1]);
  assert.equal(options[0].keepalive, true);
});

test('reading retry is bounded; duplicates, client errors, rollover and other events do not retry', async () => {
  for (const [payload, status, time, expected] of [
    [{ action: 'journey', event_type: 'episode_read_10s' }, 503, '00:05:00', 2],
    [{ action: 'journey', event_type: 'episode_read_10s' }, 400, '00:05:00', 1],
    [{ action: 'journey', event_type: 'episode_read_10s' }, 503, '00:59:55', 1],
    [{ action: 'visit' }, 503, '00:05:00', 1],
    [{ action: 'journey', event_type: 'episode_read_10s' }, 200, '00:05:00', 1]
  ]) {
    let calls = 0;
    const analytics = new Function(
      'isVercelPreviewHost',
      'fetch',
      'console',
      'Date',
      analyticsSource + '; return analyticsEvent;'
    )(
      () => false,
      async () => {
        calls++;
        return {
          ok: status === 200,
          status,
          json: async () => ({ accepted: false })
        };
      },
      console,
      { now: () => Date.parse('2026-12-09T' + time + 'Z') }
    );
    const client = {
      auth: { getSession: async () => ({ data: { session: null } }) }
    };
    if (status === 200)
      assert.equal((await analytics(client, payload)).accepted, false);
    else
      await assert.rejects(
        analytics(client, payload),
        /Analytics request failed/
      );
    assert.equal(calls, expected);
  }
});
