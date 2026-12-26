import assert from 'node:assert/strict';

import { createHash } from 'node:crypto';
import {
  createBoundTrialProvider,
  createExistingClaimVerifier,
  operationHash
} from '../api/_lib/ai/prepublish-trial-provider.js';
import { createAiRouter } from '../api/_lib/ai/router.js';
const actorId = '77777777-7777-4777-8777-777777777776',
  operationId = '77777777-7777-4777-8777-777777777779';
const now = Date.now();
const scope = {
  actorId,
  operationId,
  sha: 'd1f21f4d67f40b4cb96b82aaa9bea34d68760c6f',
  runtimeSha: 'd1f21f4d67f40b4cb96b82aaa9bea34d68760c6f',
  previewHost: 'novelrise-offline-fixture.vercel.app',
  staging: 'wmlzjgvxgoyrovdhbqbg',
  featureKey: 'prepublish-check',
  model: 'gpt-5.6-luna',
  capMicros: 250000000,
  maxOutputTokens: 16,
  expiresAt: new Date(now + 60000).toISOString()
};
scope.workId = 5991;
scope.promptHash = createHash('sha256')
  .update(
    JSON.stringify(['Local nonsecret test', 'A fictional lamp on a desk.'])
  )
  .digest('hex');
let posted = 0,
  claims = 0,
  settled = 0;
const ledger = new Map();
const budget = {
  reserve: async (r) => {
    if (ledger.has(r.requestHash)) return null;
    ledger.set(r.requestHash, {
      ...r,
      id: '66666666-6666-4666-8666-666666666661',
      claimed: false
    });
    return { id: '66666666-6666-4666-8666-666666666661' };
  },
  claim: async (r) => {
    const row = ledger.get(r.requestHash);
    if (!row || row.claimed) return false;
    row.claimed = true;
    claims++;
    return true;
  },
  settle: async () => {
    settled++;
  }
};
const provider = {
  generate: async () => {
    posted++;
    return {
      terminal: true,
      text: 'local fixture only',
      usage: { inputTokens: 20, outputTokens: 3 }
    };
  }
};
const ledgerService = {
  rpc: async () => ({ data: true }),
  supabaseUrl: 'https://wmlzjgvxgoyrovdhbqbg.supabase.co',
  from: () => {
    const filters = {};
    const q = {
      select: () => q,
      eq: (k, v) => {
        filters[k] = v;
        return q;
      },
      abortSignal: () => q,
      maybeSingle: async () => {
        const r = ledger.get(filters.request_hash);
        return {
          error: null,
          data: r
            ? {
                id: r.id,
                actor_id: r.actorId,
                work_id: r.workId,
                feature_key: r.featureKey,
                request_hash: r.requestHash,
                status: 'reserved',
                dispatch_claimed: r.claimed,
                ceiling_micros: r.ceilingMicros
              }
            : null
        };
      }
    };
    return q;
  }
};
const configured = {
  enabled: true,
  executionApproved: true,
  scope,
  provider,
  verifyClaim: createExistingClaimVerifier({ serviceClient: ledgerService }),
  now: () => now
};
assert.throws(
  () => createBoundTrialProvider({ ...configured, enabled: false }),
  /AI_DISABLED/
);
assert.throws(
  () =>
    createBoundTrialProvider({
      ...configured,
      scope: { ...scope, runtimeSha: '0'.repeat(40) }
    }),
  /SCOPE_DENIED/
);
const bound = createBoundTrialProvider(configured);
const route = {
  provider: 'openai',
  model: scope.model,
  inputMicrosPerMillion: 110000000,
  outputMicrosPerMillion: 528000000,
  maxOutputTokens: 16,
  timeoutMs: 1000,
  priceValidUntil: scope.expiresAt
};
const router = createAiRouter({
  enabled: true,
  prelimited: true,
  authorize: async () => true,
  budget,
  audit: { record: async () => {} },
  providers: { openai: bound },
  routes: { 'prepublish-check': [route] },
  now: () => now
});
const request = {
  featureKey: scope.featureKey,
  principal: { id: actorId },
  workId: 5991,
  revision: 'synthetic-local-only',
  system: 'Local nonsecret test',
  user: 'A fictional lamp on a desk.',
  operationId
};
await router.run(request);
assert.equal(posted, 1);
assert.equal(claims, 1);
assert.equal(settled, 1);
await assert.rejects(() => router.run(request));
assert.equal(posted, 1);
const args = {
  model: scope.model,
  requestId: operationHash(actorId, operationId),
  terminalReceiptRequired: true,
  maxOutputTokens: 16,
  system: 'Local nonsecret test',
  user: 'A fictional lamp on a desk.'
};
await assert.rejects(() => bound.generate(args), /ALREADY_CONSUMED/);
const uncertain = createBoundTrialProvider({
  ...configured,
  provider: {
    generate: async () => {
      throw Error('UNKNOWN_RESULT');
    }
  },
  verifyClaim: async () => true
});
await assert.rejects(() => uncertain.generate(args), /UNKNOWN_RESULT/);
await assert.rejects(() => uncertain.generate(args), /ALREADY_CONSUMED/);
const denied = createBoundTrialProvider({
  ...configured,
  verifyClaim: async () => false
});
await assert.rejects(() => denied.generate(args), /SCOPE_DENIED/);
await assert.rejects(() => denied.generate(args), /ALREADY_CONSUMED/);
const row = ledger.get(operationHash(actorId, operationId));
row.workId = 6041;
const wrongWork = createBoundTrialProvider(configured);
await assert.rejects(() => wrongWork.generate(args), /SCOPE_DENIED/);
assert.equal(posted, 1);
row.workId = 5991;
let dbRow = {
    id: row.id,
    actor_id: actorId,
    work_id: '5991',
    feature_key: scope.featureKey,
    request_hash: args.requestId,
    status: 'reserved',
    dispatch_claimed: true,
    ceiling_micros: '250000000'
  },
  dbError = null;
const queryLog = [];
const serviceClient = {
  rpc: async () => ({ data: true }),
  supabaseUrl: ledgerService.supabaseUrl,
  from: (table) => {
    assert.equal(table, 'novelight_ai_usage_requests');
    const q = {
      select: (cols) => {
        assert.equal(cols.includes('*'), false);
        return q;
      },
      eq: (k, v) => {
        queryLog.push([k, v]);
        return q;
      },
      abortSignal: (s) => {
        assert.equal(s.aborted, false);
        return q;
      },
      maybeSingle: async () => ({ data: dbRow, error: dbError })
    };
    return q;
  }
};
assert.throws(
  () =>
    createExistingClaimVerifier({
      serviceClient: { ...serviceClient, supabaseUrl: 'https://wrong.invalid' }
    }),
  /SCOPE_DENIED/
);
const check = createExistingClaimVerifier({ serviceClient });
const boundScope = { ...scope, requestHash: args.requestId };
assert.equal(await check(boundScope), true);
assert.equal(
  await createExistingClaimVerifier({
    serviceClient: { ...serviceClient, rpc: async () => ({ data: false }) }
  })(boundScope),
  false
);
assert.equal(
  await createExistingClaimVerifier({
    serviceClient: {
      ...serviceClient,
      rpc: async () => ({ error: { message: 'Synthetic stop lookup failure' } })
    }
  })(boundScope),
  false
);
assert.deepEqual(queryLog.slice(0, 2), [
  ['actor_id', actorId],
  ['request_hash', args.requestId]
]);
for (const [key, value] of Object.entries({
  work_id: '6041',
  actor_id: operationId,
  feature_key: 'art-generation',
  request_hash: '0'.repeat(64),
  status: 'settled',
  dispatch_claimed: false,
  ceiling_micros: '250000001'
})) {
  const original = dbRow[key];
  dbRow[key] = value;
  assert.equal(await check(boundScope), false);
  dbRow[key] = original;
}
dbError = { message: 'Synthetic unavailable' };
assert.equal(await check(boundScope), false);
dbError = null;
dbRow = null;
assert.equal(await check(boundScope), false);
let later = now;
const expiresDuringCheck = createBoundTrialProvider({
  ...configured,
  now: () => later,
  verifyClaim: async () => {
    later = Date.parse(scope.expiresAt);
    return true;
  }
});
await assert.rejects(() => expiresDuringCheck.generate(args), /SCOPE_DENIED/);
assert.equal(posted, 1);
console.log(
  JSON.stringify({
    newMinimumOneShotRouterComposition: 'PASS',
    existingClaimAdapter: 'PASS local only',
    wrongDbOriginDenied: true,
    expiredDuringVerificationDenied: true,
    syntheticPositiveCalls: 1,
    duplicatePosts: 0,
    unknownOutcomeRetryDenied: true,
    scopeMismatchDenied: true,
    defaultOff: true,
    actualProviderCalls: 0,
    externalChanges: 0
  })
);
