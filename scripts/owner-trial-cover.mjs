// Private owner session only. No image route, uploader, text fallback or retry.
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import {
  createImageExecution,
  quoteImageExecution,
  imageCandidateForScreen
} from '../api/_lib/ai/image-execution.js';
import {
  createOfflineArtReview,
  IMAGE_PREPARATION_POLICY as policy
} from '../api/_lib/ai/offline-art-review.js';
import {
  LOCAL_DRAFT,
  operationHash,
  createExistingClaimVerifier,
  TEXT_CARRIED_RESERVATION as carry
} from '../api/_lib/ai/prepublish-trial-provider.js';
import { STAGING, TRIAL_CAP_MICROS } from '../api/_lib/ai/prepublish-trial.js';
import { ANALYTICS_PROJECT } from '../api/_lib/ai/isolated-text-delegation.js';
import { openOwnerInputs, readBudget, catalog } from './owner-trial-hub.mjs';
import { sessionSha } from './owner-trial-text.mjs';

const feature = 'art-generation';
const balance = 830668322;
const hash = (s) => createHash('sha256').update(s).digest('hex');
const guard = (ok) => {
  if (!ok) throw Error('COVER_STOP');
};
const uuid =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export function coverSelection(confirmed) {
  guard(confirmed === true);
  return Object.freeze({
    novelId: String(LOCAL_DRAFT.workId),
    purpose: 'cover',
    brief: '青い花と灯台。架空の風景。',
    rightsConfirmed: true
  });
}
export function checkCoverBalance(state) {
  guard(
    state.used.size === 32 &&
      catalog().every((r) => state.used.has(r.key) === (r.key !== feature)) &&
      state.prior === 665314578 &&
      state.remaining === balance &&
      state.totalMicros === 300214373 &&
      state.totalMicros + TRIAL_CAP_MICROS <= carry.runtimeCapMicros
  );
}
// Metadata only. Never probe a generation endpoint or accept a denied key.
export async function verifyCoverKey(key, request = globalThis.fetch) {
  guard(/^sk-proj-[A-Za-z0-9_-]{20,}$/.test(key || ''));
  const response = await request(
    'https://api.openai.com/v1/models/' + policy.model,
    {
      method: 'GET',
      cache: 'no-store',
      redirect: 'error',
      signal: globalThis.AbortSignal.timeout(5000),
      headers: {
        Authorization: 'Bearer ' + key,
        'OpenAI-Project': ANALYTICS_PROJECT
      }
    }
  );
  guard(response.status === 200);
  const data = await response.json();
  guard(data?.object === 'model' && data.id === policy.model && !data.error);
}
export function coverQuote(g, first, sha, now, continuationState = null) {
  const until = Date.parse(g.expires_at),
    ready = Date.parse(g.prepared_at),
    startBy = Date.parse(g.start_by),
    providerChecked = Date.parse(g.provider_checked_at),
    issued = Date.parse(g.issued_at),
    checked = Date.parse(g.usage_checked_at);
  guard(
    g.target ===
      (continuationState
        ? 'local-owner-continuation-v1'
        : 'local-owner-cover-v1') &&
      g.actor_id === first.user.id &&
      g.session_id === first.sessionId &&
      g.feature_key === feature &&
      g.sha === sha &&
      /^[a-f0-9]{40}$/.test(sha) &&
      uuid.test(g.batch_id) &&
      uuid.test(g.operation_id) &&
      g.request_hash === operationHash(g.actor_id, g.operation_id) &&
      g.work_id === LOCAL_DRAFT.workId &&
      g.episode_id === LOCAL_DRAFT.episodeId &&
      g.model === policy.model &&
      g.provider_project_id === ANALYTICS_PROJECT &&
      g.cap_micros === TRIAL_CAP_MICROS &&
      g.remaining_nano_usd === (continuationState?.remaining ?? balance) &&
      g.prior_nano_usd === (continuationState?.prior ?? 665314578) &&
      g.provider_prerequisites_verified === true &&
      g.single_image_exception === true &&
      g.moderation_approved === true &&
      g.rights_confirmed === true &&
      isDeepStrictEqual(g.approvals, {
        paidContractVerified: true,
        modelEntitlementVerified: true,
        retentionAccepted: true,
        adultOperatorOnly: true,
        currencyQuoteVerified: true
      }) &&
      g.micro_jpy_per_usd === 231000000 &&
      providerChecked <= ready &&
      ready - providerChecked <= 60000 &&
      startBy - ready === 600000 &&
      ready <= issued &&
      issued < startBy &&
      checked === issued &&
      now - checked < 600000 &&
      issued <= now &&
      until - issued === 600000 &&
      until - now >= 150000
  );
  const quote = quoteImageExecution({
    microJPYPerUSD: g.micro_jpy_per_usd,
    expiresAt: g.expires_at,
    now
  });
  guard(
    quote.reviewThresholdUSDMicros * 1000 <= g.remaining_nano_usd &&
      quote.reservationMicros === TRIAL_CAP_MICROS
  );
  return quote;
}

// Restrict the existing image recorder to the one reservation it just obtained.
export function coverStore(service, g, current) {
  let id,
    attempt = false,
    claimed = false;
  return {
    from: service.from.bind(service),
    async rpc(name, args) {
      if (name === 'novelight_ai_settle_usage') {
        guard(
          id &&
            args.p_reservation_id === id &&
            Number.isSafeInteger(args.p_charged_micros) &&
            args.p_charged_micros >= 0 &&
            args.p_charged_micros <= TRIAL_CAP_MICROS
        );
        return service.rpc(name, args);
      }
      guard(
        current() &&
          args.p_actor_id === g.actor_id &&
          args.p_work_id === g.work_id &&
          args.p_feature_key === feature &&
          args.p_request_hash === g.request_hash
      );
      if (name === 'novelight_ai_reserve_usage') {
        guard(!attempt && args.p_ceiling_micros === TRIAL_CAP_MICROS);
        attempt = true;
        const r = await service.rpc('novelight_ai_reserve_trial', args);
        guard(!r.error && uuid.test(r.data));
        id = r.data;
        return r;
      }
      guard(
        name === 'novelight_ai_claim_dispatch' &&
          id &&
          args.p_reservation_id === id &&
          !claimed
      );
      claimed = true;
      return service.rpc('novelight_ai_claim_trial', args);
    }
  };
}
export function safeReview(data) {
  const result = data?.results?.[0],
    categories = result?.categories;
  return (
    !data?.error &&
    Array.isArray(data?.results) &&
    data.results.length === 1 &&
    result?.flagged === false &&
    categories?.violence === false &&
    categories?.sexual === false &&
    categories?.['self-harm'] === false &&
    Object.values(categories).every((v) => v === false)
  );
}
export function coverDebit(row, g, sourceHash, quote) {
  const r = row?.trial_receipt;
  guard(
    row?.status === 'settled' &&
      row.dispatch_claimed === true &&
      row.settled_at &&
      row.ceiling_micros === TRIAL_CAP_MICROS &&
      row.request_hash === g.request_hash &&
      r?.outcome === 'terminal_receipt' &&
      r.provider === 'openai' &&
      r.model === policy.model &&
      r.serviceTier === 'standard' &&
      r.sourceHash === sourceHash &&
      r.quoteHash === hash(JSON.stringify(quote)) &&
      /^[A-Za-z0-9_-]{1,160}$/.test(r.responseId || '') &&
      Number.isSafeInteger(r.inputTokens) &&
      r.inputTokens > 0 &&
      r.inputTokens <= quote.inputLimit &&
      Number.isSafeInteger(r.outputTokens) &&
      r.outputTokens > 0 &&
      r.outputTokens <= quote.outputLimit
  );
  const nano = r.inputTokens * 5000 + r.outputTokens * 30000;
  guard(
    nano <= balance && row.charged_micros === Math.ceil((nano * 231) / 1000)
  );
  return nano;
}
export async function runCover({
  host,
  first,
  service,
  grant: g,
  continuation,
  sha,
  key,
  selection
}) {
  guard(
    Object.isFrozen(selection) &&
      isDeepStrictEqual(selection, coverSelection(selection?.rightsConfirmed))
  );
  const actor = host.actor,
    operationId = g.operation_id;
  guard(
    host.client.supabaseUrl === STAGING &&
      service.supabaseUrl === STAGING &&
      actor === g.actor_id &&
      hash(actor) ===
        'd67f8174e98f0df7e13e2341d3a40e24bd782f65acff77ae25f73686f960dccd' &&
      sessionSha(true) === sha &&
      /^sk-proj-/.test(key)
  );
  if (continuation) await continuation.check();
  const quote = coverQuote(g, first, sha, Date.now(), continuation?.state);
  const timeout = globalThis.AbortSignal.timeout(135000);
  const signal = continuation
    ? globalThis.AbortSignal.any([timeout, continuation.signal])
    : timeout;
  const current = () =>
    host.active() === true &&
    !signal.aborted &&
    Date.now() < Date.parse(g.expires_at);
  const ctx = await openOwnerInputs({
    ...host,
    active: current,
    ledger: () =>
      continuation ? continuation.ledger(g) : readBudget(service, actor, g)
  });
  guard(ctx.first.sessionId === first.sessionId);
  if (continuation) {
    const prepared = await createOfflineArtReview({
      ownerReader: ctx.owner,
      reviewImage: () => guard(false)
    }).prepare(selection, host.nonce);
    guard(prepared.requestHash === continuation.inputHash);
    continuation.access.admit(ctx.first, ctx.state, sha, g);
  } else checkCoverBalance(ctx.state);
  const fresh = async () => {
    guard(current());
    if (continuation) await continuation.check();
    await ctx.check();
    await ctx.fixture();
    const r = await service.rpc('novelight_ai_trial_scope');
    guard(!r.error && isDeepStrictEqual(r.data, g) && current());
  };
  const auth = { token: host.nonce };
  const resolveScope = async (s, a) => {
    guard(isDeepStrictEqual(selection, s) && a.token === host.nonce);
    await fresh();
    return {
      principal: { id: actor },
      workId: g.work_id,
      sourceWorkId: g.work_id
    };
  };
  const headers = { 'OpenAI-Project': ANALYTICS_PROJECT };
  let sent = false,
    reviewed = false;
  const artReview = createOfflineArtReview({
    ownerReader: ctx.owner,
    async reviewImage({ png, purpose }) {
      try {
        guard(sent && !reviewed && purpose === 'cover' && current());
        reviewed = true;
        await fresh();
        const response = await fetch('https://api.openai.com/v1/moderations', {
          method: 'POST',
          redirect: 'error',
          cache: 'no-store',
          headers: {
            ...headers,
            Authorization: 'Bearer ' + key,
            'Content-Type': 'application/json'
          },
          signal: globalThis.AbortSignal.any([
            signal,
            globalThis.AbortSignal.timeout(7500)
          ]),
          body: JSON.stringify({
            model: 'omni-moderation-latest',
            input: [
              {
                type: 'image_url',
                image_url: {
                  url: 'data:image/png;base64,' + png.toString('base64')
                }
              }
            ]
          })
        });
        guard(
          response.status === 200 &&
            safeReview(await response.json()) &&
            current()
        );
        return 'allowed';
      } finally {
        png.fill(0);
      }
    }
  });
  const base = { quote, artReview, resolveScope };
  const { sourceHash } = await createImageExecution(base).prepare(
    selection,
    auth
  );
  const claim = createExistingClaimVerifier({ serviceClient: service });
  const api = createImageExecution({
    ...base,
    env: { ...process.env, SUPABASE_URL: STAGING },
    enabled: true,
    adoptionApproved: true,
    apiKey: key,
    serviceClient: coverStore(service, g, current),
    cleanupClient: service,
    providerApproval: {
      operationId,
      sourceHash,
      singleImageException: g.single_image_exception,
      ...g.approvals
    },
    authorize: async () => {
      await fresh();
      return true;
    },
    verifyDispatch: async (s) => {
      guard(
        s.requestHash === g.request_hash &&
          s.sourceHash === sourceHash &&
          sessionSha(true) === sha
      );
      return claim({
        actorId: actor,
        workId: g.work_id,
        requestHash: g.request_hash,
        featureKey: feature,
        capMicros: g.cap_micros
      });
    },
    fetchImpl(url, options) {
      guard(
        !sent &&
          current() &&
          Date.now() - Date.parse(g.usage_checked_at) < 600000 &&
          url === 'https://api.openai.com/v1/images/generations' &&
          options.method === 'POST'
      );
      sent = true;
      return fetch(url, {
        ...options,
        headers: { ...options.headers, ...headers }
      });
    }
  });
  const result = await api.execute({
    selection,
    auth,
    sourceHash,
    operationId,
    isCurrent: current,
    signal
  });
  try {
    guard(sent && reviewed);
    const r = await service
      .from('novelight_ai_usage_requests')
      .select(
        'status,settled_at,ceiling_micros,charged_micros,request_hash,dispatch_claimed,trial_receipt'
      )
      .eq('actor_id', actor)
      .eq('work_id', g.work_id)
      .eq('feature_key', feature)
      .eq('request_hash', g.request_hash)
      .single();
    guard(!r.error);
    const debit = coverDebit(r.data, g, sourceHash, quote);
    await fresh();
    return {
      remaining: g.remaining_nano_usd - debit,
      png: imageCandidateForScreen(result.reviewed).pngBase64
    };
  } finally {
    result.reviewed?.png?.fill(0);
  }
}
