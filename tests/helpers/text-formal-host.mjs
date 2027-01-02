// Synthetic external IO only; actual formal host, audience Readers, prompts,
// normal budget Router, claim verifier, receipt recorder and validators run.
import { EventEmitter } from 'node:events';
import { createAiTextReviewHandler } from '../../api/ai-text-review.js';
import { createTextExecution } from '../../api/_lib/ai/text-execution.js';
export const actorId = '11111111-1111-4111-8111-111111111111';
export const origin = 'https://novelrise-fixture.vercel.app';
export const selections = {
  'title-synopsis-ab': { novelId: '7' },
  'discovery-assistant': { query: '架空の冒険' },
  'official-faq-assistant': { query: '予約公開' }
};
export function textFormalHostFixture({
  mode = 'success',
  authMs = 0,
  dataMs = 0,
  providerMs = 0,
  settlementMs = 0,
  scopeMs = 3590000,
  carriedReservation = null,
  runtimeCapMicros = 250000000,
  otherPending = null,
  modelText,
  sourceBody = '架空の原稿',
  revalidationMs = 0
} = {}) {
  const wait = (ms) =>
    new Promise((resolve) => globalThis.setTimeout(resolve, ms));
  const state = {
    posts: 0,
    settlements: 0,
    ledger: null,
    ledgers: [],
    calls: {},
    audit: [],
    revoked: false,
    owner: actorId,
    plan: 'free',
    enabled: true
  };
  state.diagnostics = [];
  const start = Date.now();
  const count = (name) => {
    state.calls[name] = (state.calls[name] || 0) + 1;
  };
  const policy = {
    actorIds: [actorId],
    featureKeys: [
      ...Object.keys(selections),
      'analytics-copilot',
      'writing-assistant'
    ],
    providerPrerequisitesVerified: true,
    providerProjectId: 'proj_Synthetic',
    validUntil: new Date(start + scopeMs).toISOString(),
    model: 'gpt-5.6-luna',
    capMicros: 250000000,
    maxInputTokens: 922000,
    maxOutputTokens: 4096,
    inputMicrosPerMillion: 254100000,
    outputMicrosPerMillion: 457380000
  };
  const env = {
    NOVELIGHT_AI_TEXT_EXECUTION_ENABLED: 'true',
    NOVELIGHT_AI_ENABLED: 'true',
    NOVELIGHT_AI_REVIEW_ENABLED: 'true',
    NOVELIGHT_AI_ADMIN_PREVIEW_ENABLED: 'true',
    NOVELIGHT_AI_020705_ONE_SHOT_ENABLED: 'false',
    NOVELIGHT_AI_TEXT_POLICY: JSON.stringify(policy),
    NOVELIGHT_ADMIN_USER_IDS: actorId,
    VERCEL_ENV: 'preview',
    VERCEL_URL: 'novelrise-fixture.vercel.app',
    VERCEL_GIT_COMMIT_REF: 'codex/ai-minimum-20261130',
    VERCEL_GIT_COMMIT_SHA: 'd'.repeat(40),
    SUPABASE_URL: 'https://wmlzjgvxgoyrovdhbqbg.supabase.co',
    NOVELIGHT_STAGING_SUPABASE_URL: 'https://wmlzjgvxgoyrovdhbqbg.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic',
    NOVELIGHT_STAGING_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic',
    SUPABASE_SECRET_KEY: 'sb_secret_synthetic',
    NOVELIGHT_AI_TEXT_API_KEY: 'synthetic-never-live'
  };
  let activeFeature;
  const client = () => ({
    supabaseUrl: env.SUPABASE_URL,
    auth: {
      async getUser() {
        count('auth.getUser');
        if (state.failedAudit && revalidationMs) await wait(revalidationMs);
        if (authMs) await wait(authMs);
        return state.revoked
          ? { error: true }
          : { data: { user: { id: actorId } } };
      },
      async getClaims() {
        count('auth.getClaims');
        return {
          data: {
            claims: {
              sub: actorId,
              session_id: '22222222-2222-4222-8222-222222222222',
              iss: env.SUPABASE_URL + '/auth/v1',
              aud: 'authenticated',
              role: 'authenticated',
              iat: Math.floor(start / 1000) - 1,
              exp: Math.floor(start / 1000) + 3600
            }
          }
        };
      }
    },
    from(table) {
      let patch;
      const q = {
        select: () => q,
        eq: () => q,
        in: () => q,
        or: () => q,
        order: () => q,
        abortSignal: () => q,
        limit() {
          count(table + '.select');
          if (table === 'novelight_ai_usage_requests')
            return {
              abortSignal: async () => ({
                data: [carriedReservation, state.ledger, otherPending].filter(
                  Boolean
                )
              })
            };
          if (table !== 'episodes') throw Error('Unexpected synthetic list');
          return Promise.resolve({
            data: [
              {
                id: 71,
                novel_id: 7,
                user_id: actorId,
                episode_number: 1,
                status: 'published',
                title: '架空の一話',
                content: sourceBody
              }
            ]
          });
        },
        update: (value) => {
          patch = value;
          return q;
        },
        async insert(value) {
          count(table + '.insert');
          state.audit.push(value);
          if (value.outcome === 'failed') state.failedAudit = true;
          if (
            mode === 'disconnect-after-answer-rejection' &&
            value.outcome === 'failed'
          )
            state.request.emit('aborted');
          if (mode === 'owner-lost-during-audit')
            state.owner = '22222222-2222-4222-8222-222222222222';
          if (
            mode === 'revoked-after-answer-rejection' &&
            value.outcome === 'failed'
          )
            state.revoked = true;
          return {};
        },
        async maybeSingle() {
          count(table + (patch ? '.update' : '.select'));
          if (dataMs) await wait(dataMs);
          if (table === 'profiles')
            return { data: { id: actorId, plan: state.plan } };
          if (table === 'novels')
            if (state.posts && mode === 'source-read-failed')
              throw Error('PRIVATE_SYNTHETIC_SENTINEL');
          if (table === 'novels')
            return {
              data: {
                id: 7,
                user_id: state.owner,
                title: '架空の灯台',
                description:
                  state.posts && mode === 'source-changed'
                    ? '変更された架空の冒険'
                    : '架空の冒険'
              }
            };
          if (table === 'novelight_ai_runtime_settings')
            return {
              data: {
                enabled: state.enabled && mode !== 'STOP-before-send',
                user_day_cap_micros: runtimeCapMicros,
                user_month_cap_micros: runtimeCapMicros,
                global_day_cap_micros: runtimeCapMicros,
                global_month_cap_micros:
                  mode === 'excess-batch-cap' ? 338886260 : runtimeCapMicros
              }
            };
          if (table === 'novelight_ai_usage_requests') {
            if (patch) Object.assign(state.ledger, patch);
            return { data: state.ledger };
          }
          throw Error('Unexpected synthetic table ' + table);
        }
      };
      return q;
    },
    async rpc(name, args) {
      count('rpc.' + name);
      if (dataMs) await wait(dataMs);
      if (name === 'novelight_ai_session_exists')
        return { data: !state.revoked };
      if (name === 'novelight_neutral_search_v2')
        return {
          data: [
            {
              novel_id: '7',
              title: '架空の灯台',
              description: '架空の冒険',
              genre: 'その他',
              official_tag_ids: [],
              official_tag_names: [],
              custom_tag_names: []
            }
          ]
        };
      if (name === 'novelight_search_card_metadata')
        return {
          data: [
            {
              novel_id: '7',
              content_rating: 'general',
              official_tag_names: [],
              custom_tag_names: []
            }
          ]
        };
      if (name === 'novelight_hidden_novel_ids')
        return { data: mode === 'hidden' ? ['7'] : [] };
      if (name === 'novelight_author_exposure_funnel_v2')
        return {
          data: [
            {
              novel_id: '7',
              first_episode_reads_10s: 100,
              continued_to_episode_2: 30
            }
          ]
        };
      if (name === 'novelight_ai_reserve_usage') {
        if (
          state.ledger?.status === 'reserved' ||
          mode === 'STOP' ||
          state.ledgers.some((row) => row.request_hash === args.p_request_hash)
        )
          return { data: null };
        state.ledger = {
          id:
            '33333333-3333-4333-8333-' +
            String(state.ledgers.length + 1).padStart(12, '0'),
          actor_id: args.p_actor_id,
          work_id: args.p_work_id,
          feature_key: args.p_feature_key,
          request_hash: args.p_request_hash,
          ceiling_micros: args.p_ceiling_micros,
          status: 'reserved',
          dispatch_claimed: false
        };
        state.ledgers.push(state.ledger);
        return { data: state.ledger.id };
      }
      if (name === 'novelight_ai_claim_dispatch') {
        if (state.ledger.dispatch_claimed) return { data: false };
        state.ledger.dispatch_claimed = true;
        if (mode === 'stop-after-claim') state.enabled = false;
        return { data: true };
      }
      if (name === 'novelight_ai_settle_usage') {
        state.settlements++;
        if (settlementMs) await wait(settlementMs);
        if (mode === 'settlement-refused') return { data: false };
        state.ledger.status = 'settled';
        state.ledger.charged_micros = args.p_charged_micros;
        return { data: true };
      }
      throw Error('Unexpected synthetic RPC ' + name);
    }
  });
  const handler = createAiTextReviewHandler({
    env,
    createClientImpl: client,
    logDiagnostic: (event) => state.diagnostics.push(event),
    createExecution: (options) =>
      createTextExecution({
        ...options,
        fetchImpl: async (url, options) => {
          if (url !== 'https://api.openai.com/v1/responses')
            throw Error('External request forbidden');
          state.posts++;
          state.providerStartedAt = Date.now();
          if (mode === 'provider-network-error')
            throw Error('PRIVATE_SYNTHETIC_SENTINEL');
          if (mode === 'unknown-receipt') return new Promise(() => {});
          if (providerMs) await wait(providerMs);
          if (options.signal.aborted || providerMs >= 60000)
            throw Error('Synthetic Provider deadline');
          const body = JSON.parse(options.body);
          if (
            body.store !== false ||
            body.tools.length ||
            body.service_tier !== 'default'
          )
            throw Error('Unsafe request');
          if (mode === 'revoked-after-provider') state.revoked = true;
          if (mode === 'disconnect-after-provider')
            state.request.emit('aborted');
          const output = {
            'writing-assistant': {
              items: [
                {
                  episodeId: '71',
                  offset: 0,
                  quote: sourceBody,
                  replacement: '架空の修正稿'
                }
              ]
            },
            'title-synopsis-ab': {
              items: [{ title: '架空の朝', description: '架空の旅' }]
            },
            'discovery-assistant': {
              items: [{ novelId: '7', field: 'description', quote: '冒険' }]
            },
            'official-faq-assistant': {
              items: [{ key: 'publishing', part: 'summary', index: 0 }]
            }
          }[activeFeature];
          return {
            ok: true,
            status: 200,
            headers: new Map([['x-request-id', 'req_synthetic']]),
            json: async () => ({
              id: 'resp_synthetic',
              model: policy.model,
              status: 'completed',
              service_tier: 'default',
              usage: { input_tokens: 300, output_tokens: 30 },
              output_text:
                typeof modelText === 'function'
                  ? modelText({ featureKey: activeFeature, posts: state.posts })
                  : modelText !== undefined
                    ? modelText
                    : mode === 'invalid-output' ||
                        mode === 'revoked-after-answer-rejection' ||
                        mode === 'disconnect-after-answer-rejection'
                      ? '{}'
                      : JSON.stringify(output)
            })
          };
        }
      })
  });
  return {
    state,
    env,
    policy,
    async handle(
      body,
      { token = 'synthetic-user-token', originHeader = origin } = {}
    ) {
      activeFeature = body.featureKey;
      const req = Object.assign(new EventEmitter(), {
        method: 'POST',
        body,
        headers: {
          host: 'novelrise-fixture.vercel.app',
          origin: originHeader,
          'content-type': 'application/json',
          'x-novelight-text-review': '1',
          authorization: 'Bearer ' + token
        }
      });
      state.request = req;
      let status, response;
      await handler(req, {
        setHeader() {},
        status(value) {
          status = value;
          return this;
        },
        json(value) {
          response = value;
          return value;
        }
      });
      return { status, body: response };
    }
  };
}
