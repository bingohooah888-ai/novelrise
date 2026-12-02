import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createAiRouter } from '../api/_lib/ai/router.js';
import { createOpenAiTextProvider } from '../api/_lib/ai/providers.js';
import { createSupabaseAiBudget } from '../api/_lib/ai/supabase-store.js';

const OWNER = '11111111-1111-4111-8111-111111111111';
const OP = '22222222-2222-4222-8222-222222222222';
const RESERVATION = '33333333-3333-4333-8333-333333333333';
const START = Date.parse('2026-11-30T00:00:00Z');
const request = () => ({
  featureKey: 'prepublish-check',
  principal: { id: OWNER },
  workId: 17,
  revision: 'source-sha',
  operationId: OP,
  system: 'Private instructions',
  user: 'Private manuscript'
});
const receipt = () => ({
  terminal: true,
  text: 'Reviewed result',
  usage: { inputTokens: 20, outputTokens: 10 }
});

// Contract double only. Actual PostgreSQL locks/roles are a separate gate.
function fixture(overrides = {}) {
  const ledger = new Map();
  const audit = [];
  const calls = [];
  const state = { enabled: true, clock: START, dispatches: 0 };
  const budget = {
    async reserve(value) {
      calls.push(['reserve', value]);
      if (!state.enabled || ledger.has(value.requestHash)) return null;
      ledger.set(value.requestHash, {
        ...value,
        id: `${ledger.size}`,
        status: 'reserved',
        claimed: false
      });
      return { id: `${ledger.size - 1}` };
    },
    async claim(value) {
      calls.push(['claim', value]);
      if (
        !state.enabled ||
        [...ledger.values()].some((r) => r.status === 'reserved' && r.claimed)
      )
        return false;
      const row = ledger.get(value.requestHash);
      if (!row || row.id !== value.reservationId || row.claimed) return false;
      row.claimed = true;
      return true;
    },
    async settle(value) {
      calls.push(['settle', value]);
      const row = [...ledger.values()].find(
        (r) => r.id === value.reservationId
      );
      row.status = 'settled';
      row.chargedMicros = value.chargedMicros;
    }
  };
  const routes = {
    'prepublish-check': [
      {
        provider: 'openai',
        model: 'pinned-test-model',
        inputMicrosPerMillion: 1000000,
        outputMicrosPerMillion: 2000000,
        maxOutputTokens: 100,
        timeoutMs: 1000,
        priceValidUntil: new Date(START + 60000).toISOString()
      }
    ]
  };
  const config = {
    enabled: true,
    prelimited: true,
    now: () => state.clock,
    routes,
    budget,
    authorize: async () => true,
    audit: {
      async record(value) {
        audit.push(value);
      }
    },
    cache: {
      get() {
        throw new Error('No cache reads');
      },
      set() {
        throw new Error('No cache writes');
      }
    },
    providers: {
      openai: {
        async generate(value) {
          calls.push(['provider', value]);
          state.dispatches++;
          return receipt();
        }
      }
    },
    ...overrides
  };
  return {
    state,
    ledger,
    audit,
    calls,
    config,
    router: createAiRouter(config),
    budget,
    routes
  };
}

test('minimum policy pins one request, reserves full bounds and records only metadata', async () => {
  const f = fixture();
  const result = await f.router.run(request());
  assert.equal(result.text, 'Reviewed result');
  assert.deepEqual(
    f.calls.map((c) => c[0]),
    ['reserve', 'claim', 'provider', 'settle']
  );
  const reserve = f.calls[0][1];
  assert.equal(
    reserve.ceilingMicros,
    Buffer.byteLength(request().system + request().user) + 1024 + 200
  );
  assert.equal(f.calls[2][1].terminalReceiptRequired, true);
  assert.equal(f.calls[2][1].requestId, reserve.requestHash);
  assert.equal(f.calls[3][1].chargedMicros, 40);
  assert.doesNotMatch(
    JSON.stringify([...f.ledger.values(), ...f.audit]),
    /Private|Reviewed result/
  );
});

test('disabled, malformed, image, ambiguous route, zero price and expired price never reserve', async () => {
  const cases = [
    { config: { enabled: false } },
    { input: { operationId: null } },
    { input: { featureKey: 'art-generation' } },
    { input: { user: 'a'.repeat(35000) } },
    { route: { inputMicrosPerMillion: 0 } },
    { route: { priceValidUntil: new Date(START).toISOString() } },
    { route: { priceValidUntil: new Date(START + 86400001).toISOString() } },
    { route: { timeoutMs: 30001 } },
    { route: { provider: 'gemini' } },
    {
      route: {
        inputMicrosPerMillion: Number.MAX_SAFE_INTEGER,
        outputMicrosPerMillion: Number.MAX_SAFE_INTEGER
      }
    }
  ];
  for (const item of cases) {
    const f = fixture(item.config);
    if (item.route) Object.assign(f.routes['prepublish-check'][0], item.route);
    await assert.rejects(f.router.run({ ...request(), ...item.input }));
    assert.equal(f.calls.length, 0);
  }
  const f = fixture();
  f.routes['prepublish-check'].push({ ...f.routes['prepublish-check'][0] });
  await assert.rejects(f.router.run(request()), /AI_ROUTE_NOT_CONFIGURED/);
});

test('real authorization changes and STOP between reservation and dispatch deny provider', async () => {
  for (const stop of [false, true]) {
    const f = fixture();
    let checks = 0;
    f.config.authorize = async () => {
      checks++;
      if (checks === 2 && stop) f.state.enabled = false;
      return checks !== 2 || stop;
    };
    const router = createAiRouter(f.config);
    await assert.rejects(
      router.run(request()),
      stop ? /AI_DISPATCH_DENIED/ : /AI_ACCESS_DENIED/
    );
    assert.equal(f.state.dispatches, 0);
    assert.equal([...f.ledger.values()][0].status, 'reserved');
  }
});

test('same operation cannot replay after reconnect, new router, changed source, model or date', async () => {
  const f = fixture();
  await f.router.run(request());
  f.state.clock += 86400000;
  f.routes['prepublish-check'][0].priceValidUntil = new Date(
    f.state.clock + 10000
  ).toISOString();
  f.routes['prepublish-check'][0].model = 'different-test-model';
  await assert.rejects(
    createAiRouter(f.config).run({
      ...request(),
      user: 'Changed source',
      revision: 'new'
    }),
    /AI_BUDGET_DENIED/
  );
  assert.equal(f.state.dispatches, 1);
});

test('concurrent requests are serialized by durable claim and no fallback occurs on unknown outcome', async () => {
  const f = fixture();
  let release;
  f.config.providers.openai.generate = async () => {
    f.state.dispatches++;
    return new Promise((resolve) => {
      release = resolve;
    });
  };
  const router = createAiRouter(f.config);
  const first = router.run(request());
  while (!release)
    await new Promise((resolve) => globalThis.setImmediate(resolve));
  await assert.rejects(
    router.run({
      ...request(),
      operationId: '44444444-4444-4444-8444-444444444444'
    }),
    /AI_DISPATCH_DENIED/
  );
  release(receipt());
  await first;
  assert.equal(f.state.dispatches, 1);
  const bad = fixture();
  bad.config.providers.openai.generate = async () => {
    bad.state.dispatches++;
    throw Object.assign(new Error('SECRET body'), { retryable: true });
  };
  const badRouter = createAiRouter(bad.config);
  await assert.rejects(
    badRouter.run(request()),
    /^AiRouterError: AI_PROVIDER_OUTCOME_UNCONFIRMED$/
  );
  await assert.rejects(
    badRouter.run({
      ...request(),
      operationId: '55555555-5555-4555-8555-555555555555'
    }),
    /AI_DISPATCH_DENIED/
  );
  assert.equal(bad.state.dispatches, 1);
  assert.equal([...bad.ledger.values()][0].claimed, true);
  assert.equal(
    bad.calls.some((c) => c[0] === 'settle'),
    false
  );
});

test('UUID casing cannot create a second dispatch for the same operation', async () => {
  const f = fixture();
  const input = {
    ...request(),
    operationId: 'abcdefab-1234-4567-89ab-abcdefabcdef'
  };
  await f.router.run(input);
  await assert.rejects(
    f.router.run({ ...input, operationId: input.operationId.toUpperCase() }),
    /AI_BUDGET_DENIED/
  );
  assert.equal(f.state.dispatches, 1);
});

test('unconfirmed, missing or excessive usage always holds full reservation', async () => {
  for (const result of [
    null,
    { ...receipt(), terminal: false },
    { ...receipt(), usage: {} },
    { ...receipt(), usage: { inputTokens: 99999, outputTokens: 1 } },
    { ...receipt(), usage: { inputTokens: 1, outputTokens: 101 } },
    { ...receipt(), text: 'x'.repeat(16001) }
  ]) {
    const f = fixture();
    f.config.providers.openai.generate = async () => result;
    await assert.rejects(
      createAiRouter(f.config).run(request()),
      /AI_PROVIDER_OUTCOME_UNCONFIRMED/
    );
    assert.equal(
      f.calls.some((c) => c[0] === 'settle'),
      false
    );
    assert.equal([...f.ledger.values()][0].status, 'reserved');
  }
});

test('deadline covers authorization and network hangs; disconnect prevents output and retry', async () => {
  const before = fixture({ authorize: () => new Promise(() => {}) });
  await assert.rejects(
    before.router.run(request()),
    /AI_EXECUTION_INTERRUPTED/
  );
  assert.equal(before.calls.length, 0);
  const after = fixture();
  after.config.providers.openai.generate = () => new Promise(() => {});
  await assert.rejects(
    createAiRouter(after.config).run(request()),
    /AI_EXECUTION_INTERRUPTED/
  );
  assert.equal(
    after.calls.some((c) => c[0] === 'settle'),
    false
  );
  const aborted = fixture();
  const controller = new globalThis.AbortController();
  controller.abort();
  await assert.rejects(
    aborted.router.run({ ...request(), signal: controller.signal }),
    /AI_EXECUTION_INTERRUPTED/
  );
  assert.equal(aborted.calls.length, 0);
  const disconnected = fixture();
  const signal = new globalThis.AbortController();
  disconnected.config.providers.openai.generate = async () => {
    signal.abort();
    return receipt();
  };
  await assert.rejects(
    createAiRouter(disconnected.config).run({
      ...request(),
      signal: signal.signal
    }),
    /AI_EXECUTION_INTERRUPTED/
  );
  assert.equal(
    disconnected.calls.some((c) => c[0] === 'settle'),
    false
  );
});

test('late authorization revocation or storage/audit failure never delivers model output', async () => {
  const revoked = fixture();
  let count = 0;
  revoked.config.authorize = async () => ++count < 3;
  await assert.rejects(
    createAiRouter(revoked.config).run(request()),
    /AI_ACCESS_DENIED/
  );
  assert.equal(
    revoked.calls.some((c) => c[0] === 'settle'),
    true
  );
  for (const target of ['settle', 'audit']) {
    const f = fixture();
    if (target === 'settle')
      f.budget.settle = async () => {
        throw new Error('SECRET database');
      };
    else
      f.config.audit.record = async () => {
        throw new Error('SECRET audit');
      };
    await assert.rejects(
      createAiRouter(f.config).run(request()),
      /^AiRouterError: AI_PROVIDER_OUTCOME_UNCONFIRMED$/
    );
  }
});

test('asynchronously mutated request and route cannot alter pinned provider call', async () => {
  const f = fixture();
  const input = request();
  f.config.authorize = async (scope) => {
    input.principal.id = 'intruder';
    f.routes['prepublish-check'][0].model = 'changed';
    scope.principal.id = 'other';
    return true;
  };
  await createAiRouter(f.config).run(input);
  assert.equal(f.calls[0][1].actorId, OWNER);
  assert.equal(
    f.calls.find((c) => c[0] === 'provider')[1].model,
    'pinned-test-model'
  );
});

test('terminal OpenAI adapter disables tools/storage/background and rejects incomplete receipts', async () => {
  let sent;
  const requestId = 'a'.repeat(64);
  const payload = {
    id: 'resp_fixture',
    model: 'test-model',
    status: 'completed',
    output_text: 'ok',
    usage: { input_tokens: 1, output_tokens: 1 }
  };
  const provider = createOpenAiTextProvider({
    apiKey: 'fixture-key',
    fetchImpl: async (_url, options) => {
      sent = options;
      return { ok: true, json: async () => payload };
    }
  });
  const args = {
    model: 'test-model',
    system: 'instruction',
    user: 'text',
    maxOutputTokens: 100,
    timeoutMs: 1000,
    terminalReceiptRequired: true,
    requestId
  };
  assert.equal((await provider.generate(args)).terminal, true);
  const body = JSON.parse(sent.body);
  assert.deepEqual(
    [body.store, body.background, body.stream, body.tool_choice, body.tools],
    [false, false, false, 'none', []]
  );
  assert.equal(sent.headers['X-Client-Request-Id'], requestId);
  assert.equal(body.service_tier, 'default');
  payload.status = 'incomplete';
  await assert.rejects(
    provider.generate(args),
    /AI_PROVIDER_OUTCOME_UNCONFIRMED/
  );
  payload.status = 'completed';
  payload.model = 'different-model';
  await assert.rejects(
    provider.generate(args),
    /AI_PROVIDER_OUTCOME_UNCONFIRMED/
  );
  payload.model = 'test-model';
  delete payload.id;
  await assert.rejects(
    provider.generate(args),
    /AI_PROVIDER_OUTCOME_UNCONFIRMED/
  );
  await assert.rejects(
    provider.generate({ ...args, requestId: 'invalid' }),
    /AI_INVALID_REQUEST_ID/
  );
});

test('claim adapter uses scoped service RPC and sanitizes errors', async () => {
  let sent;
  let fail = false;
  const adapter = createSupabaseAiBudget({
    serviceClient: {
      from() {},
      async rpc(name, args) {
        sent = { name, args };
        return { data: true, error: fail ? { message: 'SECRET' } : null };
      }
    }
  });
  const value = {
    actorId: OWNER,
    workId: 17,
    featureKey: 'prepublish-check',
    reservationId: RESERVATION,
    requestHash: 'a'.repeat(64)
  };
  assert.equal(await adapter.claim(value), true);
  assert.equal(sent.name, 'novelight_ai_claim_dispatch');
  assert.deepEqual(sent.args, {
    p_actor_id: OWNER,
    p_work_id: 17,
    p_feature_key: value.featureKey,
    p_reservation_id: RESERVATION,
    p_request_hash: value.requestHash
  });
  fail = true;
  await assert.rejects(
    adapter.claim(value),
    /^AiStorageError: AI_STORAGE_UNAVAILABLE$/
  );
});

test('unapplied SQL contracts retain STOP, global uniqueness, unknown reservations, service-only claim and guarded rollback', () => {
  const sql = readFileSync(
    new globalThis.URL(
      '../reports/sql/novelight_ai_prelimited_runtime_PROPOSAL.sql',
      import.meta.url
    ),
    'utf8'
  );
  const rollback = readFileSync(
    new globalThis.URL(
      '../reports/sql/novelight_ai_prelimited_runtime_ROLLBACK_PROPOSAL.sql',
      import.meta.url
    ),
    'utf8'
  );
  assert.match(sql, /unique index[\s\S]*\(actor_id,request_hash\)/);
  assert.match(
    sql,
    /where status='reserved' and \(dispatch_claimed or v_carried\)/
  );
  assert.match(
    sql,
    /and not\(v_carried and id='e7a12451-34a6-427d-bfb2-89fcffd8dd5d'\)/
  );
  assert.equal(
    (sql.match(/pg_advisory_xact_lock\(471927,20261027\)/g) || []).length,
    2
  );
  assert.match(sql, /or status='reserved'/);
  assert.match(sql, /timezone\('Asia\/Tokyo',settled_at\)/);
  assert.match(sql, /from public,anon,authenticated/);
  assert.match(sql, /grant execute[\s\S]*to service_role/);
  assert.doesNotMatch(
    sql,
    /update public\.novelight_ai_runtime_settings|disable trigger|bypassrls/i
  );
  assert.match(
    rollback,
    /exists\(select 1 from public.novelight_ai_usage_requests\)/
  );
  assert.doesNotMatch(rollback, /delete from|truncate|cascade/i);
});
