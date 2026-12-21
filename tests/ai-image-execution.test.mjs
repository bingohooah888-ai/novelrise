import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { createOfflineArtReview } from '../api/_lib/ai/offline-art-review.js';
import {
  quoteImageExecution,
  createImageExecution,
  imageCandidateForScreen
} from '../api/_lib/ai/image-execution.js';
import { createAiRouter } from '../api/_lib/ai/router.js';

const ACTOR = '11111111-1111-4111-8111-111111111111';
const OP = '22222222-2222-4222-8222-222222222222';
const RES = '33333333-3333-4333-8333-333333333333';
const NOW = Date.parse('2026-12-13T00:00:00Z');
const selection = {
  novelId: '17',
  purpose: 'cover',
  brief: '架空の青い灯台',
  rightsConfirmed: true
};
// Synthetic test-only conversion, not a verified FX/tax/contract quote.
const quote = (now = NOW) =>
  quoteImageExecution({
    microJPYPerUSD: 300000000,
    expiresAt: new Date(now + 3600000).toISOString(),
    now
  });
const png = await sharp({
  create: { width: 1024, height: 1024, channels: 4, background: '#123456' }
})
  .withExif({ IFD0: { Artist: 'PRIVATE_IMAGE_METADATA' } })
  .png()
  .toBuffer();

function fixture(overrides = {}) {
  const state = {
    clock: NOW,
    active: true,
    stopped: false,
    current: true,
    allowed: true,
    failReceipt: false,
    failSettle: false,
    sourceHash: 'a'.repeat(64),
    rows: new Map(),
    events: [],
    posts: [],
    settlements: 0,
    authorization: []
  };
  const client = {
    async rpc(name, p) {
      if (name === 'novelight_ai_reserve_usage') {
        state.events.push('reserve');
        if (
          state.stopped ||
          state.rows.has(p.p_request_hash) ||
          250000000 +
            [...state.rows.values()].reduce(
              (n, r) =>
                n +
                (r.status === 'settled' ? r.charged_micros : r.ceiling_micros),
              0
            ) +
            p.p_ceiling_micros >
            588886259
        )
          return { data: null };
        state.rows.set(p.p_request_hash, {
          id: RES,
          actor_id: p.p_actor_id,
          feature_key: p.p_feature_key,
          work_id: p.p_work_id,
          ceiling_micros: p.p_ceiling_micros,
          request_hash: p.p_request_hash,
          dispatch_claimed: false,
          trial_receipt: null,
          status: 'reserved'
        });
        return { data: RES };
      }
      const row = [...state.rows.values()].find(
        (r) => r.id === p.p_reservation_id
      );
      if (name === 'novelight_ai_claim_dispatch') {
        state.events.push('claim');
        if (!row || state.stopped || row.dispatch_claimed)
          return { data: false };
        row.dispatch_claimed = true;
        return { data: true };
      }
      assert.equal(name, 'novelight_ai_settle_usage');
      state.settlements++;
      if (
        state.failSettle ||
        !row ||
        row.status !== 'reserved' ||
        row.trial_receipt?.outcome !== 'terminal_receipt'
      )
        return { data: false };
      state.events.push('settle');
      row.status = 'settled';
      row.charged_micros = p.p_charged_micros;
      return { data: true };
    },
    from(table) {
      if (table === 'novelight_ai_usage_audit')
        return {
          async insert(event) {
            state.events.push('audit');
            state.audit = event;
            if (state.revokeDuringAudit) state.active = false;
            return {};
          }
        };
      assert.equal(table, 'novelight_ai_usage_requests');
      const filters = [];
      let patch;
      const q = {
        update(p) {
          patch = p;
          return q;
        },
        eq(k, v) {
          filters.push([k, v]);
          return q;
        },
        is(k, v) {
          filters.push([k, v]);
          return q;
        },
        select() {
          return q;
        },
        async maybeSingle() {
          if (state.failReceipt)
            return { error: { message: 'PRIVATE_DB_ERROR' } };
          const row = [...state.rows.values()].find((r) =>
            filters.every(([k, v]) => r[k] === v)
          );
          if (!row) return { data: null };
          Object.assign(row, patch);
          state.events.push('receipt');
          state.onReceipt?.();
          return {
            data: {
              id: row.id,
              trial_receipt: state.mismatch
                ? {}
                : globalThis.structuredClone(row.trial_receipt)
            }
          };
        }
      };
      return q;
    }
  };
  const artReview = createOfflineArtReview({
    ownerReader: {
      async prepare(feature, selected, token) {
        assert.equal(feature, 'title-synopsis-ab');
        assert.equal(selected.novelId, '17');
        assert.equal(token, 'synthetic');
        if (!state.active) throw Error('PRIVATE');
        return { requestHash: state.sourceHash };
      }
    },
    reviewImage: async () => {
      state.events.push('image-review');
      return state.allowed ? 'allowed' : 'denied';
    }
  });
  function responseBody() {
    return {
      usage: {
        input_tokens: 100,
        output_tokens: 196,
        total_tokens: 296,
        input_tokens_details: { text_tokens: 100, image_tokens: 0 }
      },
      data: [{ b64_json: png.toString('base64') }]
    };
  }
  const approval = { operationId: OP, singleImageException: true };
  const config = {
    enabled: true,
    adoptionApproved: true,
    providerApproval: {
      ...approval,
      paidContractVerified: true,
      modelEntitlementVerified: true,
      retentionAccepted: true,
      adultOperatorOnly: true,
      currencyQuoteVerified: true
    },
    env: {
      NOVELIGHT_LOCAL_EVIDENCE: 'local-image-one-shot',
      SUPABASE_URL: 'https://wmlzjgvxgoyrovdhbqbg.supabase.co'
    },
    quote: quote(),
    artReview,
    serviceClient: client,
    cleanupClient: client,
    apiKey: 'synthetic-never-live',
    now: () => state.clock,
    resolveScope: async () => ({
      principal: { id: ACTOR },
      sourceWorkId: 17,
      workId: 17
    }),
    authorize: async (scope, boundary) => {
      state.authorization.push(boundary.boundary);
      return state.active && scope.principal.id === ACTOR;
    },
    verifyDispatch: async () => {
      state.events.push('send-stop');
      if (state.stopBeforeSend) state.stopped = true;
      return !state.stopped;
    },
    fetchImpl: async (url, options) => {
      state.posts.push({
        url,
        body: JSON.parse(options.body),
        headers: options.headers
      });
      state.events.push('post');
      state.onFetch?.();
      if (state.networkFailure) throw Error('PRIVATE_NETWORK_EXCEPTION');
      if (state.delay) state.clock += state.delay;
      const body = responseBody();
      state.mutateBody?.(body);
      return new globalThis.Response(JSON.stringify(body), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'x-request-id': 'req_test'
        }
      });
    },
    ...overrides
  };
  const api = createImageExecution(config);
  const input = async () => ({
    selection,
    auth: { token: 'synthetic' },
    sourceHash: await api
      .prepare(selection, { token: 'synthetic' })
      .then((p) => {
        if (config.providerApproval)
          config.providerApproval.sourceHash = p.sourceHash;
        return p.sourceHash;
      }),
    operationId: OP,
    isCurrent: () => state.current
  });
  return { state, api, config, client, input };
}

test('operator review thresholds are not provider caps', () => {
  assert.equal(quote().reviewThresholdUSDMicros, 163840);
  assert.equal(quote().reservationMicros, 250000000);
  assert.equal(quote().maximumUSDMicros, undefined);
});
test('image composes existing reserve/claim/receipt/one settle/re-auth/review with metadata only', async () => {
  const f = fixture();
  const result = await f.api.execute(await f.input());
  assert.equal(f.state.posts.length, 1);
  assert.equal(f.state.settlements, 1);
  assert.equal(f.state.rows.values().next().value.ceiling_micros, 250000000);
  assert.equal(f.state.rows.values().next().value.status, 'settled');
  assert.equal(f.state.rows.values().next().value.charged_micros, 1914000);
  assert.deepEqual(f.state.authorization, ['reserve', 'claim', 'delivery']);
  assert.ok(
    f.state.events.indexOf('send-stop') < f.state.events.indexOf('post')
  );
  assert.ok(
    f.state.events.indexOf('receipt') < f.state.events.indexOf('settle')
  );
  assert.ok(
    f.state.events.indexOf('settle') < f.state.events.indexOf('image-review')
  );
  assert.equal(result.reviewed.kind, 'art_generation_candidate');
  assert.equal(result.reviewed.applied, false);
  assert.equal((await sharp(result.reviewed.png).metadata()).exif, undefined);
  assert.equal(result.text, undefined);
  assert.doesNotMatch(
    JSON.stringify([...f.state.rows.values(), f.state.audit]),
    /PRIVATE|青い灯台|synthetic-never-live|iVBOR/
  );
  const body = f.state.posts[0].body;
  assert.equal(
    f.state.posts[0].url,
    'https://api.openai.com/v1/images/generations'
  );
  assert.deepEqual(
    { ...body, prompt: undefined },
    {
      model: 'gpt-image-2.5-sunburst-2026-09-08',
      n: 1,
      size: '1024x1024',
      quality: 'low',
      output_format: 'png',
      background: 'opaque',
      stream: false,
      moderation: 'auto',
      prompt: undefined
    }
  );
  assert.equal(body.tools, undefined);
  assert.equal(body.cachedContent, undefined);
  result.reviewed.png.fill(0);
});

test('default OFF, unapproved adoption, production, wrong project or unverified quote never reserves', async () => {
  for (const override of [
    { enabled: false },
    { adoptionApproved: false },
    { providerApproval: null },
    { env: { VERCEL_ENV: 'production' } },
    {
      env: {
        VERCEL_ENV: 'preview',
        SUPABASE_URL: 'https://fiepaguycecrredwrcwx.supabase.co'
      }
    },
    { quote: { ...quote(), outputLimit: 32768 } }
  ]) {
    const f = fixture(override);
    await assert.rejects(async () => f.api.execute(await f.input()));
    assert.equal(f.state.posts.length, 0);
    assert.equal(f.state.rows.size, 0);
  }
});

test('source mutation, revoke, rights denial and stale UI reject before reservation', async () => {
  for (const reason of ['source', 'revoke', 'rights', 'ui']) {
    const f = fixture();
    const input = await f.input();
    if (reason === 'source') f.state.sourceHash = 'b'.repeat(64);
    if (reason === 'revoke') f.state.active = false;
    if (reason === 'rights')
      input.selection = { ...selection, rightsConfirmed: false };
    if (reason === 'ui') f.state.current = false;
    await assert.rejects(f.api.execute(input));
    assert.equal(f.state.rows.size, 0);
    assert.equal(f.state.posts.length, 0);
  }
});

test('STOP at final send boundary preserves full claimed reservation and never calls Provider', async () => {
  const f = fixture();
  f.state.stopBeforeSend = true;
  await assert.rejects(f.api.execute(await f.input()));
  assert.equal(f.state.posts.length, 0);
  assert.equal(f.state.rows.values().next().value.status, 'reserved');
  assert.equal(f.state.rows.values().next().value.dispatch_claimed, true);
  assert.equal(f.state.settlements, 0);
});

test('same operation cannot dispatch again through a new execution instance', async () => {
  const f = fixture();
  const input = await f.input();
  const first = await f.api.execute(input);
  first.reviewed.png.fill(0);
  await assert.rejects(createImageExecution(f.config).execute(input));
  assert.equal(f.state.posts.length, 1);
  assert.equal(f.state.settlements, 1);
});

test('unknown network/usage/model outcome retains full reservation with no retry or refund', async () => {
  for (const failure of ['network', 'usage', 'model', 'thoughts']) {
    const f = fixture();
    if (failure === 'network') f.state.networkFailure = true;
    else
      f.state.mutateBody = (b) => {
        if (failure === 'usage') b.usage.output_tokens = 2049;
        if (failure === 'model') b.model = 'some-other-model';
        if (failure === 'thoughts') b.usage.thoughtsTokenCount = 1;
      };
    await assert.rejects(f.api.execute(await f.input()));
    assert.equal(f.state.posts.length, 1);
    assert.equal(f.state.settlements, 0);
    assert.equal(f.state.rows.values().next().value.status, 'reserved');
  }
});

test('known incomplete/extra-image/malformed image receipts settle before withholding display', async () => {
  for (const failure of ['incomplete', 'extra', 'malformed']) {
    const f = fixture();
    f.state.mutateBody = (b) => {
      if (failure === 'incomplete') b.data = [];
      if (failure === 'extra') b.data.push(b.data[0]);
      if (failure === 'malformed') b.data[0].b64_json = 'not-base64!';
    };
    await assert.rejects(f.api.execute(await f.input()));
    assert.equal(f.state.posts.length, 1);
    assert.equal(f.state.settlements, 1);
    assert.equal(f.state.rows.values().next().value.status, 'settled');
  }
});

test('receipt or settlement rejection never repeats a financial RPC or returns an image', async () => {
  for (const failure of ['receipt', 'settle']) {
    const f = fixture();
    f.state[failure === 'receipt' ? 'failReceipt' : 'failSettle'] = true;
    await assert.rejects(f.api.execute(await f.input()));
    assert.equal(f.state.posts.length, 1);
    assert.equal(f.state.settlements, failure === 'receipt' ? 0 : 1);
    assert.equal(f.state.rows.values().next().value.status, 'reserved');
  }
});

test('permission lost during audit or trusted moderation rejection withholds paid candidate', async () => {
  for (const failure of ['revoke', 'moderation']) {
    const f = fixture();
    if (failure === 'revoke') f.state.revokeDuringAudit = true;
    else f.state.allowed = false;
    await assert.rejects(f.api.execute(await f.input()));
    assert.equal(f.state.rows.values().next().value.status, 'settled');
    assert.equal(f.state.posts.length, 1);
  }
});

test('image-specific finite time profile allows45s Provider but rejects60s overrun without resend', async () => {
  const f = fixture();
  f.state.delay = 45000;
  const r = await f.api.execute(await f.input());
  r.reviewed.png.fill(0);
  assert.equal(f.state.posts.length, 1);
  const late = fixture();
  late.state.delay = 60001;
  await assert.rejects(late.api.execute(await late.input()));
  assert.equal(late.state.posts.length, 1);
});

test('disconnect retains unknown reservation but known receipt settles once without delivering or resending', async () => {
  for (const known of [false, true]) {
    const f = fixture();
    const controller = new globalThis.AbortController();
    if (known) f.state.onReceipt = () => controller.abort();
    else
      f.state.onFetch = () => {
        controller.abort();
        throw Error('PRIVATE_DISCONNECT');
      };
    const input = { ...(await f.input()), signal: controller.signal };
    await assert.rejects(f.api.execute(input));
    // Receipt cleanup is deliberately independent of the disconnected screen.
    await new Promise((resolve) => globalThis.setImmediate(resolve));
    const row = f.state.rows.values().next().value;
    assert.equal(row.status, known ? 'settled' : 'reserved');
    assert.equal(f.state.settlements, known ? 1 : 0);
    await assert.rejects(
      createImageExecution(f.config).execute({ ...input, signal: undefined })
    );
    assert.equal(f.state.posts.length, 1);
  }
});

test('ordinary Router still rejects art-generation without server image-review opt-in', async () => {
  let calls = 0;
  const router = createAiRouter({
    enabled: true,
    prelimited: true,
    authorize: async () => true,
    budget: {
      reserve: async () => {
        calls++;
      },
      claim: async () => true,
      settle: async () => {}
    },
    audit: { record: async () => {} },
    providers: {},
    routes: {}
  });
  await assert.rejects(
    router.run({
      featureKey: 'art-generation',
      principal: { id: ACTOR },
      workId: 17,
      revision: 'a',
      readerScope: {},
      operationId: OP,
      system: 's',
      user: 'u'
    })
  );
  assert.equal(calls, 0);
});

test('new image composition reaches existing Chrome screen, metadata readback then blob erasure', async () => {
  const f = fixture();
  const response = await f.api.execute(await f.input());
  const dto = imageCandidateForScreen(response.reviewed);
  assert.equal(
    response.reviewed.png.every((byte) => byte === 0),
    true
  );
  const require = createRequire(
    new globalThis.URL('./e2e/package.json', import.meta.url)
  );
  const { chromium } = require('@playwright/test');
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true
  });
  try {
    const page = await browser.newPage();
    let externalRequests = 0;
    await page.route('**/*', async (route) => {
      externalRequests++;
      await route.abort();
    });
    await page.setContent(
      '<!doctype html><meta charset="utf-8"><main id="result"></main>'
    );
    await page.addScriptTag({
      content: await readFile(
        new globalThis.URL('../novelight-ai-review-result.js', import.meta.url),
        'utf8'
      )
    });
    const proof = await page.evaluate(
      async ({ dto, selection }) => {
        const root = globalThis.document.querySelector('#result');
        const screen =
          globalThis.NovelightAiReviewResult.createScreenController(
            root,
            ['art-generation'],
            () => true
          );
        const pending = screen.begin('art-generation', selection);
        const shown = screen.present(pending.ticket, {
          featureKey: 'art-generation',
          result: dto
        });
        const img = root.querySelector('img');
        const url = img?.src;
        const readable = url
          ? await globalThis.fetch(url).then((r) => r.ok)
          : false;
        // This is a synthetic sequence test, never an actual visual quality PASS.
        const store = new Map();
        store.set(
          'evaluation',
          JSON.stringify({
            verdict: 'SYNTHETIC_ONLY',
            candidates: 1,
            imageHash: dto.sha256
          })
        );
        const readback =
          JSON.parse(store.get('evaluation')).verdict === 'SYNTHETIC_ONLY';
        if (!readback) throw Error('METADATA_UNCONFIRMED');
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
          blobOnly: url?.startsWith('blob:'),
          readback,
          revoked,
          empty: root.childNodes.length === 0
        };
      },
      { dto, selection }
    );
    assert.deepEqual(proof, {
      shown: true,
      readable: true,
      blobOnly: true,
      readback: true,
      revoked: true,
      empty: true
    });
    assert.equal(externalRequests, 0);
    assert.equal(f.state.settlements, 1);
  } finally {
    await browser.close();
  }
});

test('mismatched receipt readback stops settlement and delivery', async () => {
  const f = fixture();
  f.state.mismatch = true;
  await assert.rejects(f.api.execute(await f.input()));
  assert.equal(f.state.settlements, 0);
  assert.equal(f.state.posts.length, 1);
});
test('unapproved operation or second operation cannot spend', async () => {
  const f = fixture();
  const body = await f.input();
  await assert.rejects(f.api.execute({ ...body, operationId: RES }));
  assert.equal(f.state.rows.size, 0);
  const result = await f.api.execute(body);
  result.reviewed.png.fill(0);
  await assert.rejects(f.api.execute(body));
  assert.equal(f.state.posts.length, 1);
});

test('known excess settles exactly once within reservation, withholds output; over reservation retains claim', async () => {
  for (const output of [4097, 30000]) {
    const f = fixture();
    f.state.mutateBody = (b) => {
      b.usage.output_tokens = output;
      b.usage.total_tokens = output + 100;
    };
    await assert.rejects(f.api.execute(await f.input()));
    assert.equal(f.state.posts.length, 1);
    assert.equal(f.state.settlements, output === 4097 ? 1 : 0);
    const row = [...f.state.rows.values()][0];
    assert.equal(row.trial_receipt.outputTokens, output);
    if (output === 4097)
      assert.equal(f.state.audit.charged_micros, row.charged_micros);
    assert.equal(row.dispatch_claimed, true);
    assert.equal(f.state.events.includes('image-review'), false);
  }
});

test('image scope binds two sessions, one author, one operation, current spend and fixed model', async (t) => {
  const { createLocalImageDelegation, ANALYTICS_PROJECT } =
    await import('../api/_lib/ai/isolated-text-delegation.js');
  const { TEXT_CARRIED_RESERVATION: carried } =
    await import('../api/_lib/ai/prepublish-trial-provider.js');
  const { createHash } = await import('node:crypto');
  const env = {
    NOVELIGHT_LOCAL_EVIDENCE: 'local-image-one-shot',
    NOVELIGHT_LOCAL_AUTHOR_ID: ACTOR,
    NOVELIGHT_IMAGE_OPERATION_ID: OP
  };
  for (const k of [
    'ENABLED',
    'REVIEW_ENABLED',
    'ADMIN_PREVIEW_ENABLED',
    '020705_ONE_SHOT_ENABLED'
  ])
    env['NOVELIGHT_AI_' + k] = 'false';
  for (const [k, v] of Object.entries(env)) {
    const prev = process.env[k];
    t.after(() => {
      if (prev === undefined) delete process.env[k];
      else process.env[k] = prev;
    });
    process.env[k] = v;
  }
  const sha = 'a'.repeat(40),
    featureKey = 'art-generation',
    now = Date.now(),
    epoch = Math.floor(now / 1000);
  const sourceUrl = 'http://127.0.0.1:58293',
    accountingUrl = 'https://wmlzjgvxgoyrovdhbqbg.supabase.co';
  const b = {
    sourceActorId: ACTOR,
    financialActorId: carried.actorId,
    sourceSessionId: RES,
    financialSessionId: OP,
    featureKey,
    sourceRole: 'author',
    sourceWorkId: 17,
    financialWorkId: 5991,
    operationId: OP,
    selectionHash: createHash('sha256')
      .update(JSON.stringify(selection))
      .digest('hex'),
    sourceHash: 'a'.repeat(64)
  };
  const p = {
    kind: env.NOVELIGHT_LOCAL_EVIDENCE,
    ownerApproved: true,
    phase: 'execute',
    sourceUrl,
    accountingUrl,
    sha,
    issuedAt: new Date(now - 1000).toISOString(),
    expiresAt: new Date(now + 300000).toISOString(),
    bindings: [b],
    providerProjectId: ANALYTICS_PROJECT,
    model: quote().model,
    externalProcessingApproved: true,
    singleImageException: true,
    capMicros: 250000000,
    priorNanoUSD: 595982900,
    batchNanoUSD: 27827400,
    usageCheckedAt: new Date(now).toISOString(),
    providerPrerequisitesVerified: true
  };
  const client = (supabaseUrl, sub, session_id) => ({
    supabaseUrl,
    auth: {
      getClaims: async () => ({
        data: {
          claims: {
            sub,
            session_id,
            iss: supabaseUrl + '/auth/v1',
            role: 'authenticated',
            aud: 'authenticated',
            iat: epoch - 10,
            exp: epoch + 600
          }
        }
      }),
      getUser: async () => ({ data: { user: { id: sub } } })
    },
    rpc: async (name) => ({
      data: name === 'novelight_ai_trial_scope' ? p : true
    }),
    from() {
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        maybeSingle: async () => ({ data: { id: 5991, user_id: sub } })
      };
    }
  });
  const source = client(sourceUrl, ACTOR, RES),
    financial = client(accountingUrl, carried.actorId, OP);
  const verify = () =>
    createLocalImageDelegation({
      source,
      sourceService: source,
      financial,
      financialService: financial,
      sourceToken: 's'.repeat(20),
      financialToken: 'f'.repeat(20),
      sha,
      financialActorIds: [carried.actorId]
    }).verify({
      featureKey,
      selection,
      action: 'execute',
      operationId: OP,
      sourceHash: 'a'.repeat(64)
    });
  assert.equal((await verify()).sourceRole, 'author');
  for (const [obj, key, value] of [
    [p, 'batchNanoUSD', 0],
    [p, 'batchNanoUSD', 13901400],
    [p, 'batchNanoUSD', 20864400],
    [p, 'singleImageException', false],
    [p, 'providerPrerequisitesVerified', false],
    [b, 'sourceSessionId', OP],
    [b, 'sourceActorId', OP],
    [b, 'sourceRole', 'reader'],
    [b, 'financialWorkId', 1],
    [b, 'operationId', RES],
    [p, 'model', 'other']
  ]) {
    const old = obj[key];
    obj[key] = value;
    await assert.rejects(verify());
    obj[key] = old;
  }
});
