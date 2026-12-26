// All external boundaries are synthetic. The actual host, owner/session Reader,
// one-shot guard, Router, Provider adapter, receipt recorder and validator run.
import { EventEmitter } from 'node:events';
import { createPrepublishTrialHandler } from '../../api/ai-prepublish-trial.js';
import { STAGING } from '../../api/_lib/ai/prepublish-trial.js';

export const actorId = '11111111-1111-4111-8111-111111111111';
export const operationId = '77777777-7777-4777-8777-777777777779';
export const origin = 'https://novelrise-fixture.vercel.app';
export function formalHostFixture({
  mode = 'success',
  providerMs = 0,
  authMs = 0,
  headerMs = 0,
  receiptMs = 0,
  settlementMs = 0,
  dataMs = 0
} = {}) {
  const start = Date.now();
  const state = {
    posts: 0,
    settlements: 0,
    authChecks: 0,
    calls: {},
    audit: [],
    diagnostics: [],
    ledger: null,
    offset: 0,
    revoked: false,
    stop: mode === 'STOP'
  };
  const now = () => Date.now() + state.offset;
  const count = (name) => {
    state.calls[name] = (state.calls[name] || 0) + 1;
  };
  let activeRequest;
  const scope = {
    actorId,
    operationId,
    sha: 'd'.repeat(40),
    workId: 5991,
    episodeId: 8151,
    model: 'gpt-5.6-luna',
    capMicros: 250000000,
    maxOutputTokens: 4096,
    inputMicrosPerMillion: 254100000,
    outputMicrosPerMillion: 457380000,
    providerPrerequisitesVerified: true,
    providerProjectId: 'proj_Synthetic',
    expiresAt: new Date(
      start + (mode === 'scope-expiry' ? 1000 : 3600000)
    ).toISOString()
  };
  const env = {
    NOVELIGHT_AI_PREPUBLISH_TRIAL_APPROVED: 'true',
    NOVELIGHT_AI_PREPUBLISH_TRIAL_SCOPE: JSON.stringify(scope),
    VERCEL_ENV: 'preview',
    VERCEL_URL: 'novelrise-fixture.vercel.app',
    VERCEL_GIT_COMMIT_REF: 'codex/ai-minimum-20261130',
    VERCEL_GIT_COMMIT_SHA: scope.sha,
    SUPABASE_URL: STAGING,
    NOVELIGHT_STAGING_SUPABASE_URL: STAGING,
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
    NOVELIGHT_STAGING_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
    SUPABASE_SECRET_KEY: 'sb_secret_fixture',
    NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY: 'synthetic-never-live',
    NOVELIGHT_AI_ENABLED: 'false',
    NOVELIGHT_AI_REVIEW_ENABLED: 'false',
    NOVELIGHT_AI_ADMIN_PREVIEW_ENABLED: 'false',
    NOVELIGHT_AI_020705_ONE_SHOT_ENABLED: 'false'
  };
  const wait = (ms, signal) =>
    new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(Error('fixture aborted'));
      const abort = () => {
        globalThis.clearTimeout(timer);
        reject(Error('fixture aborted'));
      };
      const timer = globalThis.setTimeout(() => {
        signal?.removeEventListener('abort', abort);
        resolve();
      }, ms);
      signal?.addEventListener('abort', abort, { once: true });
    });
  const client = (_url, _key, options) => ({
    supabaseUrl: STAGING,
    auth: {
      getUser: async () => {
        count('auth.getUser');
        state.authChecks++;
        await wait(authMs);
        if (mode === 'db-timeout')
          await options.global.fetch(STAGING + '/auth/v1/user', {});
        return state.revoked
          ? { error: { message: 'synthetic revoked' } }
          : {
              data: {
                user: {
                  id: actorId,
                  app_metadata: { internal_e2e: !state.noLongerOperator }
                }
              }
            };
      },
      getClaims: async () => {
        count('auth.getClaims');
        await wait(authMs);
        return {
          data: {
            claims: {
              sub: actorId,
              session_id: '22222222-2222-4222-8222-222222222222',
              iss: STAGING + '/auth/v1',
              role: 'authenticated',
              aud: 'authenticated',
              iat: Math.floor(start / 1000) - 1,
              exp: Math.floor(start / 1000) + 3600
            }
          }
        };
      }
    },
    from(table) {
      let patch;
      let exactHead = false;
      const filters = {};
      const q = {
        select: (columns, options) => {
          exactHead =
            table === 'novelight_ai_usage_requests' &&
            columns === 'id' &&
            options?.head === true &&
            options.count === 'exact';
          return q;
        },
        eq: (key, value) => {
          filters[key] = value;
          return q;
        },
        get count() {
          if (!exactHead || !filters.actor_id || !filters.request_hash)
            return undefined;
          return state.ledger &&
            state.ledger.actor_id === filters.actor_id &&
            state.ledger.request_hash === filters.request_hash
            ? 1
            : 0;
        },
        in: () => q,
        order: () => q,
        abortSignal: () => q,
        update: (value) => {
          patch = value;
          return q;
        },
        insert: async (value) => {
          count(table + '.insert');
          state.audit.push(value);
          if (mode === 'revoked-during-audit') state.revoked = true;
          return { error: null };
        },
        limit: async () => {
          count(table + '.select');
          await wait(dataMs);
          return {
            data: [
              {
                id: 8151,
                novel_id: 5991,
                user_id: actorId,
                episode_number: 1,
                status: 'draft',
                title: 'Synthetic'
              }
            ]
          };
        },
        maybeSingle: async () => {
          count(table + (patch ? '.update' : '.select'));
          if (!patch) await wait(dataMs);
          if (table === 'novels')
            return {
              data: {
                id: 5991,
                user_id: state.otherOwner
                  ? '44444444-4444-4444-8444-444444444444'
                  : actorId,
                title: 'Synthetic',
                status: 'draft'
              }
            };
          if (table === 'episodes')
            return {
              data: {
                id: 8151,
                novel_id: 5991,
                user_id: actorId,
                status: 'draft'
              }
            };
          if (table !== 'novelight_ai_usage_requests')
            throw Error('Unexpected synthetic table');
          if (patch) {
            await wait(
              patch.trial_receipt.outcome === 'terminal_receipt'
                ? receiptMs
                : headerMs
            );
            if (mode === 'receipt-refused')
              return { error: { message: 'synthetic refused' } };
            Object.assign(state.ledger, patch);
          }
          return { data: state.ledger };
        }
      };
      return q;
    },
    async rpc(name, p) {
      count('rpc.' + name);
      if (name !== 'novelight_ai_settle_usage') await wait(dataMs);
      if (name === 'novelight_ai_session_exists')
        return { data: !state.revoked };
      if (name === 'novelight_ai_trial_allowed') return { data: !state.stop };
      if (name === 'novelight_ai_reserve_trial') {
        if (state.ledger || state.stop) return { data: null };
        state.ledger = {
          id: '33333333-3333-4333-8333-333333333333',
          actor_id: actorId,
          work_id: 5991,
          feature_key: 'prepublish-check',
          request_hash: p.p_request_hash,
          ceiling_micros: p.p_ceiling_micros,
          status: 'reserved',
          dispatch_claimed: false
        };
        if (mode === 'revoked-before-claim') state.revoked = true;
        if (mode === 'owner-before-claim') state.otherOwner = true;
        return { data: state.ledger.id };
      }
      if (name === 'novelight_ai_claim_trial') {
        if (state.ledger.dispatch_claimed || state.stop) return { data: false };
        state.ledger.dispatch_claimed = true;
        if (mode === 'STOP-before-send') state.stop = true;
        return { data: true };
      }
      if (name === 'novelight_ai_settle_usage') {
        state.settlements++;
        await wait(settlementMs);
        if (mode === 'settlement-refused') return { data: false };
        state.ledger.status = 'settled';
        state.ledger.charged_micros = p.p_charged_micros;
        return { data: true };
      }
      throw Error('Unexpected synthetic RPC');
    }
  });
  const handler = createPrepublishTrialHandler({
    env,
    now,
    createClientImpl: client,
    logDiagnostic: (event) => state.diagnostics.push(event),
    fetchImpl: async (url, args) => {
      if (url === STAGING + '/auth/v1/user') {
        await wait(60000, args.signal);
        throw Error('fixture hang');
      }
      if (url !== 'https://api.openai.com/v1/responses')
        throw Error('External network forbidden');
      state.posts++;
      await wait(providerMs, args.signal);
      return {
        ok: true,
        status: 200,
        headers: new Map([['x-request-id', 'req_synthetic']]),
        json: async () => {
          if (mode === 'disconnect') activeRequest.emit('aborted');
          if (mode === 'revoked') state.revoked = true;
          if (mode === 'operator-lost') state.noLongerOperator = true;
          if (mode === 'absolute-expiry') state.offset = 76000;
          if (mode === 'scope-expiry') state.offset = 2000;
          return {
            id: 'resp_synthetic',
            model: scope.model,
            status: 'completed',
            service_tier: 'default',
            usage: {
              input_tokens: 245,
              output_tokens: 501,
              input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 }
            },
            output_text: mode === 'empty' ? '' : '{"items":[]}'
          };
        }
      };
    }
  });
  return {
    state,
    env,
    scope,
    async handle(
      method = 'POST',
      body = {
        operationId,
        selection: { novelId: '5991', episodeIds: ['8151'] }
      }
    ) {
      const req = new EventEmitter();
      activeRequest = req;
      req.method = method;
      req.body = body;
      req.headers = {
        host: 'novelrise-fixture.vercel.app',
        origin,
        'content-type': 'application/json',
        authorization: 'Bearer synthetic-browser-token',
        'x-novelight-prepublish-trial': '1'
      };
      let status, bodyResult;
      const res = {
        setHeader() {},
        status(value) {
          status = value;
          return this;
        },
        json(value) {
          bodyResult = value;
          return value;
        }
      };
      await handler(req, res);
      return { status, body: bodyResult, elapsedMs: Date.now() - start };
    }
  };
}
