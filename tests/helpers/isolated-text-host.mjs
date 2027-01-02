// Synthetic IO for the NEW two-realm boundary only. Real host/Readers/Router/
// claim/receipt/validator run. No cloud, real JWT, credentials or external HTTP.
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { createAiTextReviewHandler } from '../../api/ai-text-review.js';
import { createTextExecution } from '../../api/_lib/ai/text-execution.js';
export const sourceActor = '11111111-1111-4111-8111-111111111111';
export const financialActor = '22222222-2222-4222-8222-222222222222';
export const sourceSession = '33333333-3333-4333-8333-333333333333';
export const financialSession = '44444444-4444-4444-8444-444444444444';
export const operationId = '55555555-5555-4555-8555-555555555555';
export const commentId = '66666666-6666-4666-8666-666666666666';
export const sourceUrl = 'https://abcdefghijklmnopqrst.supabase.co';
export const financialUrl = 'https://wmlzjgvxgoyrovdhbqbg.supabase.co';
export const sourceToken = 'synthetic-source-token-never-live';
export const financialToken = 'synthetic-financial-token-never-live';
export const selection = { novelId: '701', commentIds: [commentId] };
const hash = (x) =>
  createHash('sha256').update(JSON.stringify(x)).digest('hex');

export function isolatedTextHostFixture({
  mode = 'success',
  delayMs = 0
} = {}) {
  const start = Date.now(),
    state = {
      posts: 0,
      ledger: null,
      rpc: [],
      reads: [],
      audit: [],
      diagnostics: []
    };
  const binding = {
    featureKey: 'comment-summary',
    sourceRole: 'author',
    sourceActorId: sourceActor,
    sourceSessionId: sourceSession,
    financialActorId: financialActor,
    financialSessionId: financialSession,
    sourceWorkId: 701,
    financialWorkId: 5991,
    selectionHash: hash(selection),
    operationId,
    sourceHash: null
  };
  const grant = {
    kind: 'isolated-text-delegation-v1',
    ownerApproved: true,
    phase: 'prepare',
    sourceUrl,
    accountingUrl: financialUrl,
    sha: 'd'.repeat(40),
    previewHost: 'novelrise-isolated.vercel.app',
    issuedAt: new Date(start - 1000).toISOString(),
    expiresAt: new Date(start + 3590000).toISOString(),
    bindings: [binding]
  };
  const policy = {
    actorIds: [financialActor],
    featureKeys: ['comment-summary'],
    providerPrerequisitesVerified: true,
    providerProjectId: 'proj_Synthetic',
    validUntil: new Date(start + 3590000).toISOString(),
    model: 'gpt-5.6-luna',
    capMicros: 250000000,
    maxInputTokens: 922000,
    maxOutputTokens: 4096,
    inputMicrosPerMillion: 254100000,
    outputMicrosPerMillion: 457380000
  };
  const env = {
    NOVELIGHT_AI_ISOLATED_TEXT_ENABLED: 'true',
    NOVELIGHT_AI_ISOLATED_SOURCE_REF: 'abcdefghijklmnopqrst',
    NOVELIGHT_AI_TEXT_EXECUTION_ENABLED: 'true',
    NOVELIGHT_AI_INPUT_PREVIEW_ENABLED: 'true',
    NOVELIGHT_AI_ENABLED: 'false',
    NOVELIGHT_AI_REVIEW_ENABLED: 'false',
    NOVELIGHT_AI_ADMIN_PREVIEW_ENABLED: 'false',
    NOVELIGHT_AI_020705_ONE_SHOT_ENABLED: 'false',
    VERCEL_ENV: 'preview',
    VERCEL_GIT_COMMIT_REF: 'codex/ai-minimum-20261130',
    VERCEL_GIT_COMMIT_SHA: grant.sha,
    VERCEL_URL: grant.previewHost,
    SUPABASE_URL: sourceUrl,
    NOVELIGHT_STAGING_SUPABASE_URL: sourceUrl,
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_source',
    NOVELIGHT_STAGING_SUPABASE_PUBLISHABLE_KEY:
      'sb_publishable_synthetic_source',
    SUPABASE_SECRET_KEY: 'sb_secret_synthetic_source',
    NOVELIGHT_AI_ACCOUNTING_SUPABASE_URL: financialUrl,
    NOVELIGHT_AI_ACCOUNTING_PUBLISHABLE_KEY:
      'sb_publishable_synthetic_financial',
    NOVELIGHT_AI_ACCOUNTING_SECRET_KEY: 'sb_secret_synthetic_financial',
    NOVELIGHT_AI_TEXT_API_KEY: 'synthetic-never-live',
    NOVELIGHT_AI_TEXT_POLICY: JSON.stringify(policy)
  };
  const wait = async () => {
    if (delayMs) await new Promise((r) => globalThis.setTimeout(r, delayMs));
  };
  const client = (url, _key, _options) => {
    if (![sourceUrl, financialUrl].includes(url))
      throw Error('UNEXPECTED_PROJECT');
    const fin = url === financialUrl,
      expected = fin ? financialToken : sourceToken;
    const actor = fin ? financialActor : sourceActor,
      sid = fin ? financialSession : sourceSession;
    const failSide = () =>
      mode === (fin ? 'financial-communication' : 'source-communication');
    return {
      supabaseUrl: url,
      auth: {
        async getUser(token) {
          await wait();
          if (
            failSide() ||
            token !== expected ||
            (mode === 'financial-revoked-after-provider' && fin && state.posts)
          )
            return { error: true };
          return { data: { user: { id: actor } } };
        },
        async getClaims(token) {
          await wait();
          if (failSide() || token !== expected) return { error: true };
          return {
            data: {
              claims: {
                sub: actor,
                session_id: sid,
                iss: url + '/auth/v1',
                role: 'authenticated',
                aud: 'authenticated',
                iat: Math.floor(start / 1000) - 1,
                exp:
                  Math.floor(start / 1000) +
                  (mode === 'jwt-near-expiry' ? 60 : 3600)
              }
            }
          };
        }
      },
      from(table) {
        let patch = null;
        const eq = {};
        const q = {
          select() {
            return q;
          },
          eq(k, v) {
            eq[k] = v;
            return q;
          },
          in() {
            return q;
          },
          async limit() {
            if (fin || table !== 'episodes')
              throw Error('UNEXPECTED_SOURCE_LIST');
            return {
              data: [
                {
                  id: 801,
                  novel_id: 701,
                  status: 'published',
                  title: '合成の一話',
                  content: '凛は門に立つ。',
                  episode_number: 1,
                  first_published_at: null,
                  scheduled_publish_at: null
                }
              ]
            };
          },
          abortSignal() {
            return q;
          },
          update(v) {
            patch = v;
            return q;
          },
          async insert(value) {
            state.audit.push({ url, value });
            return {};
          },
          async maybeSingle() {
            await wait();
            state.reads.push({ url, table, eq: { ...eq } });
            if (failSide()) return { error: true };
            if (table === 'novels')
              return {
                data:
                  mode === 'financial-work-denied' && fin
                    ? null
                    : {
                        id: fin ? 5991 : 701,
                        user_id: actor,
                        status: 'published',
                        content_rating: 'general',
                        first_published_at: null
                      }
              };
            if (!fin) throw Error('BUSINESS_READ_OUTSIDE_SOURCE');
            if (table === 'novelight_ai_runtime_settings')
              return {
                data: {
                  enabled: mode !== 'STOP-unknown' && mode !== 'STOP',
                  user_day_cap_micros: 250000000,
                  user_month_cap_micros: 250000000,
                  global_day_cap_micros: 250000000,
                  global_month_cap_micros: 250000000
                },
                error: mode === 'STOP-unknown'
              };
            if (table === 'novelight_ai_usage_requests') {
              if (patch) Object.assign(state.ledger, patch);
              return { data: state.ledger };
            }
            throw Error('UNEXPECTED_TABLE');
          }
        };
        return q;
      },
      async rpc(name, args) {
        await wait();
        state.rpc.push({ url, name, args });
        if (failSide()) throw Error('SYNTHETIC_COMMUNICATION_FAILURE');
        if (name === 'novelight_ai_session_exists')
          return {
            data: !(mode === 'financial-session-expired' && fin) || false
          };
        if (name === 'novelight_ai_trial_scope')
          return { data: mode === 'scope-missing' ? null : grant };
        if (name === 'novelight_reader_history_stats') {
          if (fin) throw Error('SOURCE_READ_ON_FINANCIAL');
          return {
            data: {
              semantics: { history_kind: 'first_valid_read_per_episode' },
              summary: { valid_read_episode_count: 1 },
              history: [
                {
                  novel_id: 701,
                  episode_id: 801,
                  episode_number: 1,
                  first_valid_read_at: new Date(start - 10000).toISOString()
                }
              ]
            }
          };
        }
        if (name === 'novelight_comment_feed') {
          if (fin) throw Error('SOURCE_READ_ON_FINANCIAL');
          return {
            data: [
              {
                id: commentId,
                body:
                  mode === 'source-changed' && state.posts
                    ? '別の本文'
                    : '展開が好きです。',
                can_moderate: true,
                is_hidden: false,
                is_spoiler: false
              }
            ]
          };
        }
        if (!fin) throw Error('FINANCE_WRITE_ON_SOURCE');
        if (name === 'novelight_ai_reserve_usage') {
          if (mode === 'reserve-refused' || state.ledger) return { data: null };
          if (args.p_actor_id !== financialActor || args.p_work_id !== 5991)
            throw Error('FINANCIAL_IDENTITY_MISMATCH');
          state.ledger = {
            id: '77777777-7777-4777-8777-777777777777',
            actor_id: args.p_actor_id,
            work_id: args.p_work_id,
            feature_key: args.p_feature_key,
            request_hash: args.p_request_hash,
            status: 'reserved',
            dispatch_claimed: false,
            ceiling_micros: args.p_ceiling_micros
          };
          if (mode === 'delegation-revoked-after-reserve')
            grant.ownerApproved = false;
          return { data: state.ledger.id };
        }
        if (name === 'novelight_ai_claim_dispatch') {
          if (state.ledger.dispatch_claimed) return { data: false };
          state.ledger.dispatch_claimed = true;
          return { data: true };
        }
        if (name === 'novelight_ai_settle_usage') {
          state.ledger.status = 'settled';
          state.ledger.charged_micros = args.p_charged_micros;
          return { data: true };
        }
        throw Error('UNEXPECTED_RPC');
      }
    };
  };
  const handler = createAiTextReviewHandler({
    env,
    createClientImpl: client,
    logDiagnostic: (e) => state.diagnostics.push(e),
    createExecution: (options) =>
      createTextExecution({
        ...options,
        fetchImpl: async (url, options) => {
          if (url !== 'https://api.openai.com/v1/responses')
            throw Error('EXTERNAL_IO_FORBIDDEN');
          state.posts++;
          const body = JSON.parse(options.body);
          if (
            body.store !== false ||
            body.tools.length ||
            body.service_tier !== 'default'
          )
            throw Error('UNSAFE_PROVIDER');
          return {
            ok: true,
            status: 200,
            headers: new Map([['x-request-id', 'req_synthetic']]),
            json: async () => ({
              id: 'resp_synthetic',
              model: 'gpt-5.6-luna',
              status: 'completed',
              service_tier: 'default',
              usage: { input_tokens: 300, output_tokens: 30 },
              output_text: JSON.stringify({
                items: [
                  {
                    kind: 'positive',
                    commentId,
                    offset: 0,
                    quote: '展開が好きです。'
                  }
                ]
              })
            })
          };
        }
      })
  });
  return {
    state,
    env,
    grant,
    binding,
    policy,
    client,
    arm(sourceHash) {
      grant.phase = 'execute';
      binding.sourceHash = sourceHash;
    },
    async handle(
      body,
      { sourceBearer = sourceToken, financialBearer = financialToken } = {}
    ) {
      const req = Object.assign(new EventEmitter(), {
        method: 'POST',
        body,
        headers: {
          host: env.VERCEL_URL,
          origin: 'https://' + env.VERCEL_URL,
          'content-type': 'application/json',
          'x-novelight-text-review': '1',
          authorization: 'Bearer ' + sourceBearer,
          'x-novelight-accounting-authorization': 'Bearer ' + financialBearer
        }
      });
      let status, response;
      await handler(req, {
        setHeader() {},
        status(s) {
          status = s;
          return this;
        },
        json(v) {
          response = v;
        }
      });
      return { status, body: response };
    }
  };
}
