// Private, single-use local operator trial. No public handler.
import { isDeepStrictEqual } from 'node:util';
import { IMAGE_PREPARATION_POLICY as policy } from './offline-art-review.js';
import { createHash } from 'node:crypto';
import { createAiRouter } from './router.js';
import {
  createSupabaseAiBudget,
  createSupabaseAiAudit
} from './supabase-store.js';

const MODEL = policy.model;
const MAX_BYTES = 4 * 1024 * 1024;
const RESERVATION = 250000000;
const digest = (x) =>
  createHash('sha256').update(JSON.stringify(x)).digest('hex');
const deny = (code = 'AI_IMAGE_EXECUTION_UNAVAILABLE') => {
  throw Error(code);
};
const integer = (x, min, max) =>
  Number.isSafeInteger(x) && x >= min && x <= max;
const charge = (input, output, a, b) =>
  Number(
    (BigInt(input) * BigInt(a) + BigInt(output) * BigInt(b) + 999999n) /
      1000000n
  );

// These are local reconciliation thresholds only. The API cannot enforce
// them. Reserve the full 250 yen and retain the claim on unknown outcomes.
export function quoteImageExecution({
  microJPYPerUSD,
  expiresAt,
  now = Date.now()
}) {
  const expires = Date.parse(expiresAt);
  if (
    !integer(now, 1, Number.MAX_SAFE_INTEGER) ||
    !integer(microJPYPerUSD, 1, 10000000000) ||
    !Number.isFinite(expires) ||
    expires <= now ||
    expires - now > 86400000
  )
    deny('AI_IMAGE_PRICE_UNVERIFIED');
  const rate = (usdMicros) =>
    Number((BigInt(usdMicros) * BigInt(microJPYPerUSD) + 999999n) / 1000000n);
  const q = {
    model: MODEL,
    provider: 'openai',
    inputLimit: 8192,
    outputLimit: 4096,
    candidateCount: 1,
    deliveredImages: 1,
    aspectRatio: '1:1',
    maxPromptBytes: 1024,
    inputUSDMicrosPerMillion: 5000000,
    outputUSDMicrosPerMillion: 30000000,
    reviewThresholdUSDMicros: charge(8192, 4096, 5000000, 30000000),
    microJPYPerUSD,
    inputMicrosPerMillion: rate(5000000),
    outputMicrosPerMillion: rate(30000000),
    reservationMicros: RESERVATION,
    expiresAt,
    evidence: 'operator-single-image-no-guaranteed-ceiling'
  };
  q.reviewThresholdMicros = charge(
    q.inputLimit,
    q.outputLimit,
    q.inputMicrosPerMillion,
    q.outputMicrosPerMillion
  );
  if (q.reviewThresholdMicros > RESERVATION)
    deny('AI_IMAGE_RESERVATION_INSUFFICIENT');
  return Object.freeze(q);
}

function validQuote(q, now) {
  const expected = quoteImageExecution({
    microJPYPerUSD: q?.microJPYPerUSD,
    expiresAt: q?.expiresAt,
    now
  });
  if (!isDeepStrictEqual(q, expected)) deny('AI_IMAGE_PRICE_UNVERIFIED');
}

// Existing screen contract; never serialize Node's Buffer JSON representation.
// The server's binary candidate is discarded after producing the one response.
export function imageCandidateForScreen(candidate) {
  try {
    if (
      candidate?.kind !== 'art_generation_candidate' ||
      candidate.applied !== false ||
      candidate.requiresAuthorReview !== true ||
      candidate.width !== 1024 ||
      candidate.height !== 1024 ||
      candidate.mime !== 'image/png' ||
      !Buffer.isBuffer(candidate.png) ||
      candidate.png.length < 1 ||
      candidate.png.length > MAX_BYTES ||
      createHash('sha256').update(candidate.png).digest('hex') !==
        candidate.sha256
    )
      deny();
    return {
      kind: candidate.kind,
      purpose: candidate.purpose,
      width: 1024,
      height: 1024,
      mime: candidate.mime,
      sha256: candidate.sha256,
      pngBase64: candidate.png.toString('base64'),
      requiresAuthorReview: true,
      applied: false
    };
  } finally {
    if (Buffer.isBuffer(candidate?.png)) candidate.png.fill(0);
  }
}

async function boundedJson(response) {
  if (!response.body?.getReader) deny('AI_IMAGE_OUTCOME_UNKNOWN');
  const reader = response.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > 6 * 1024 * 1024) {
        await reader.cancel();
        deny('AI_IMAGE_OUTCOME_UNKNOWN');
      }
      chunks.push(Buffer.from(value));
    }
    const raw = Buffer.concat(chunks);
    try {
      return JSON.parse(raw.toString('utf8'));
    } finally {
      raw.fill(0);
    }
  } finally {
    for (const chunk of chunks) chunk.fill(0);
    reader.releaseLock();
  }
}

// No SDK, retries, fallback, countTokens, grounding, cache, files or URLs.
// The terminal receipt is saved/settled before image parsing or moderation, so
// an unusable image can still have a known, paid financial outcome.
function createBoundedOpenAIImageProvider({
  apiKey,
  quote,
  beforeSend,
  onReceipt,
  fetchImpl,
  now = Date.now
}) {
  let attempted = false;
  if (typeof beforeSend !== 'function' || typeof onReceipt !== 'function')
    deny();
  return Object.freeze({
    async generate(args) {
      validQuote(quote, now());
      if (
        attempted ||
        args.model !== MODEL ||
        args.maxOutputTokens !== 4096 ||
        !/^[a-f0-9]{64}$/.test(args.requestId || '') ||
        typeof apiKey !== 'string' ||
        !apiKey ||
        !integer(args.timeoutMs, 1, 60000) ||
        typeof args.system !== 'string' ||
        typeof args.user !== 'string' ||
        Buffer.byteLength(args.system + '\n' + args.user) > quote.maxPromptBytes
      )
        deny();
      attempted = true;
      const signal = globalThis.AbortSignal.any([
        globalThis.AbortSignal.timeout(args.timeoutMs),
        ...(args.signal ? [args.signal] : [])
      ]);
      const deadline = now() + args.timeoutMs;
      await beforeSend({ requestHash: args.requestId, signal });
      if (
        signal.aborted ||
        now() >= deadline ||
        now() >= Date.parse(quote.expiresAt)
      )
        deny();
      let data, responseId;
      try {
        const {
          model,
          n,
          size,
          quality,
          background,
          output_format,
          moderation,
          stream
        } = policy;
        const response = await fetchImpl(
          'https://api.openai.com' + policy.endpoint,
          {
            method: 'POST',
            signal,
            redirect: 'error',
            cache: 'no-store',
            headers: {
              Authorization: 'Bearer ' + apiKey,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              model,
              n,
              size,
              quality,
              background,
              output_format,
              moderation,
              stream,
              prompt: args.system + '\n' + args.user
            })
          }
        );
        if (response.status !== 200) deny();
        responseId = response.headers.get('x-request-id');
        data = await boundedJson(response);
      } catch {
        deny('AI_IMAGE_OUTCOME_UNKNOWN');
      }
      const u = data?.usage;
      if (
        !/^[A-Za-z0-9_-]{1,160}$/.test(responseId || '') ||
        (data.model !== undefined && data.model !== MODEL) ||
        !integer(u?.input_tokens, 1, 10000000) ||
        !integer(u.output_tokens, 1, 10000000) ||
        u.total_tokens !== u.input_tokens + u.output_tokens ||
        u.input_tokens_details?.image_tokens !== 0 ||
        u.input_tokens_details.text_tokens !== u.input_tokens ||
        (u.output_tokens_details &&
          (u.output_tokens_details.image_tokens !== u.output_tokens ||
            u.output_tokens_details.text_tokens !== 0)) ||
        Object.keys(u).some(
          (k) =>
            ![
              'input_tokens',
              'output_tokens',
              'total_tokens',
              'input_tokens_details',
              'output_tokens_details'
            ].includes(k)
        ) ||
        (data.service_tier &&
          !['standard', 'default'].includes(data.service_tier)) ||
        data.svg_usage ||
        data.error
      )
        deny('AI_IMAGE_OUTCOME_UNKNOWN');
      const usage = {
        inputTokens: u.input_tokens,
        outputTokens: u.output_tokens
      };
      await onReceipt(
        Object.freeze({
          outcome: 'terminal_receipt',
          provider: 'openai',
          model: MODEL,
          responseId,
          requestHash: args.requestId,
          serviceTier: 'standard',
          ...usage
        })
      );
      if (
        !Array.isArray(data.data) ||
        data.data.length !== 1 ||
        usage.inputTokens > quote.inputLimit ||
        usage.outputTokens > quote.outputLimit ||
        now() >= deadline ||
        signal.aborted ||
        (data.size !== undefined && data.size !== policy.size) ||
        (data.quality !== undefined && data.quality !== policy.quality) ||
        (data.output_format !== undefined && data.output_format !== 'png')
      )
        deny('AI_IMAGE_CANDIDATE_REJECTED');
      const encoded = data.data[0]?.b64_json;
      if (
        typeof encoded !== 'string' ||
        encoded.length > Math.ceil(MAX_BYTES / 3) * 4 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)
      )
        deny('AI_IMAGE_CANDIDATE_REJECTED');
      const image = Buffer.from(encoded, 'base64');
      if (
        image.length > MAX_BYTES ||
        !image.length ||
        image.toString('base64') !== encoded
      ) {
        image.fill(0);
        deny('AI_IMAGE_CANDIDATE_REJECTED');
      }
      data = null;
      if (signal.aborted) {
        image.fill(0);
        deny('AI_IMAGE_DELIVERY_INTERRUPTED');
      }
      signal.addEventListener('abort', () => image.fill(0), { once: true });
      return { terminal: true, image, usage };
    }
  });
}

// Uses the same JSON receipt column and exact existing settle RPC. No new
// ledger or schema. Rejected/unknown writes are cached; never retry them.
function createImageReceiptRecorder({ serviceClient, budget, scope, quote }) {
  let task = null;
  let signature = null;
  let known = null;
  let settled = null;
  let confirmedCharge = null;
  const requestHash = digest({
    actorId: scope.actorId.toLowerCase(),
    operationId: scope.operationId.toLowerCase()
  });
  function settle({ reservationId, chargedMicros }) {
    if (!known || reservationId !== known.id || chargedMicros !== known.charge)
      deny('AI_IMAGE_SETTLEMENT_SCOPE');
    settled ??= Promise.resolve().then(() =>
      budget.settle({ reservationId, chargedMicros })
    );
    return settled;
  }
  return Object.freeze({
    settle,
    get confirmedCharge() {
      return confirmedCharge;
    },
    record(receipt) {
      if (
        receipt.outcome !== 'terminal_receipt' ||
        receipt.provider !== 'openai' ||
        receipt.model !== MODEL ||
        receipt.requestHash !== requestHash ||
        !integer(receipt.inputTokens, 1, 10000000) ||
        !integer(receipt.outputTokens, 1, 10000000) ||
        !/^[A-Za-z0-9_-]{1,160}$/.test(receipt.responseId || '')
      )
        deny();
      const clean = {
        outcome: 'terminal_receipt',
        provider: 'openai',
        model: MODEL,
        responseId: receipt.responseId,
        serviceTier: receipt.serviceTier,
        inputTokens: receipt.inputTokens,
        outputTokens: receipt.outputTokens,
        sourceHash: scope.sourceHash,
        quoteHash: digest(quote)
      };
      const key = digest(clean);
      if (signature !== null && signature !== key)
        deny('AI_IMAGE_CONFLICTING_RECEIPT');
      signature = key;
      task ??= Promise.resolve().then(async () => {
        const saved = await serviceClient
          .from('novelight_ai_usage_requests')
          .update({ trial_receipt: clean })
          .eq('actor_id', scope.actorId)
          .eq('work_id', scope.workId)
          .eq('feature_key', 'art-generation')
          .eq('request_hash', requestHash)
          .eq('dispatch_claimed', true)
          .eq('status', 'reserved')
          .is('trial_receipt', null)
          .select('id,trial_receipt')
          .maybeSingle();
        if (
          saved.error ||
          !saved.data?.id ||
          !isDeepStrictEqual(saved.data.trial_receipt, clean)
        )
          deny('AI_IMAGE_RECEIPT_UNCONFIRMED');
        known = {
          id: saved.data.id,
          charge: charge(
            clean.inputTokens,
            clean.outputTokens,
            quote.inputMicrosPerMillion,
            quote.outputMicrosPerMillion
          )
        };
        if (known.charge > RESERVATION) deny('AI_IMAGE_SETTLEMENT_SCOPE');
        await settle({ reservationId: known.id, chargedMicros: known.charge });
        confirmedCharge = known.charge;
      });
      return task;
    }
  });
}

// No API route imports this candidate. Approval/paid-contract/retention/FX
// verification must come from a trusted server, never selection/request JSON.
export function createImageExecution({
  enabled = false,
  adoptionApproved = false,
  providerApproval = null,
  env = process.env,
  quote,
  artReview,
  resolveScope,
  authorize,
  verifyDispatch,
  serviceClient,
  cleanupClient = serviceClient,
  apiKey,
  fetchImpl,
  now = Date.now
}) {
  let consumed = false;
  async function prepare(selection, auth) {
    validQuote(quote, now());
    const scope = await resolveScope(selection, auth);
    const source = await artReview.prepare(selection, auth.token);
    if (
      !scope?.principal?.id ||
      String(scope.sourceWorkId) !== String(selection.novelId) ||
      Buffer.byteLength(source.prompt.system + '\n' + source.prompt.user) >
        quote.maxPromptBytes
    )
      deny();
    const sourceHash = digest([source.requestHash, quote]);
    return { scope, source, sourceHash };
  }
  return Object.freeze({
    async prepare(selection, auth) {
      const p = await prepare(selection, auth);
      return {
        sourceHash: p.sourceHash,
        model: MODEL,
        reviewThresholdUSDMicros: quote.reviewThresholdUSDMicros,
        reservationMicros: RESERVATION,
        executionEnabled: false
      };
    },
    async execute({
      selection,
      auth,
      sourceHash,
      operationId,
      isCurrent,
      signal
    }) {
      if (
        typeof fetchImpl !== 'function' ||
        consumed ||
        enabled !== true ||
        adoptionApproved !== true ||
        ![
          'paidContractVerified',
          'modelEntitlementVerified',
          'retentionAccepted',
          'adultOperatorOnly',
          'currencyQuoteVerified'
        ].every((key) => providerApproval?.[key] === true) ||
        env.VERCEL_ENV ||
        env.VERCEL ||
        env.NODE_ENV === 'production' ||
        env.NOVELIGHT_LOCAL_EVIDENCE !== 'local-image-one-shot' ||
        providerApproval.operationId !== operationId ||
        providerApproval.sourceHash !== sourceHash ||
        providerApproval.singleImageException !== true ||
        env.SUPABASE_URL !== 'https://wmlzjgvxgoyrovdhbqbg.supabase.co' ||
        typeof isCurrent !== 'function' ||
        !isCurrent() ||
        typeof authorize !== 'function' ||
        typeof verifyDispatch !== 'function'
      )
        deny();
      consumed = true;
      const pinned = globalThis.structuredClone(selection);
      const p = await prepare(pinned, auth);
      if (p.sourceHash !== sourceHash) deny('AI_IMAGE_SOURCE_CHANGED');
      if (!isCurrent() || signal?.aborted) deny();
      const rawBudget = createSupabaseAiBudget({ serviceClient });
      const recorder = createImageReceiptRecorder({
        serviceClient: cleanupClient,
        budget: rawBudget,
        scope: {
          actorId: p.scope.principal.id,
          workId: p.scope.workId,
          operationId,
          sourceHash
        },
        quote
      });
      const provider = createBoundedOpenAIImageProvider({
        apiKey,
        quote,
        fetchImpl,
        now,
        beforeSend: async ({ requestHash, signal }) => {
          if (
            !isCurrent() ||
            signal.aborted ||
            (await prepare(pinned, auth)).sourceHash !== sourceHash ||
            (await verifyDispatch({
              ...p.scope,
              operationId,
              sourceHash,
              requestHash
            })) !== true ||
            !isCurrent() ||
            signal.aborted
          )
            deny();
        },
        onReceipt: recorder.record
      });
      const start = now();
      const router = createAiRouter({
        enabled: true,
        prelimited: true,
        now,
        timing: {
          profile: 'image',
          absoluteDeadlineMs: start + 120000,
          dispatchMs: 15000,
          settlementMs: 10000,
          reviewMs: 15000
        },
        budget: { ...rawBudget, settle: recorder.settle },
        audit: {
          record: (event) =>
            createSupabaseAiAudit({ serviceClient }).record({
              ...event,
              chargedMicros: recorder.confirmedCharge ?? event.chargedMicros
            })
        },
        providers: { openai: provider },
        routes: {
          'art-generation': [
            {
              provider: 'openai',
              model: MODEL,
              maxInputTokens: 8192,
              maxOutputTokens: 4096,
              timeoutMs: 60000,
              reservationMicros: RESERVATION,
              inputMicrosPerMillion: quote.inputMicrosPerMillion,
              outputMicrosPerMillion: quote.outputMicrosPerMillion,
              priceValidUntil: quote.expiresAt
            }
          ]
        },
        authorize: async (scope, boundary) => {
          if (!isCurrent() || (await authorize(scope, boundary, auth)) !== true)
            return false;
          return (await prepare(pinned, auth)).sourceHash === sourceHash;
        },
        imageReview: async (png) => {
          const reviewed = await artReview.review(pinned, auth.token, {
            requestHash: p.source.requestHash,
            png
          });
          if (
            reviewed.width !== 1024 ||
            reviewed.height !== 1024 ||
            !isCurrent()
          ) {
            reviewed.png?.fill(0);
            deny('AI_IMAGE_CANDIDATE_REJECTED');
          }
          return reviewed;
        }
      });
      return router.run({
        featureKey: 'art-generation',
        principal: p.scope.principal,
        workId: p.scope.workId,
        revision: sourceHash,
        readerScope: { sourceHash, quoteHash: digest(quote) },
        operationId,
        system: p.source.prompt.system,
        user: p.source.prompt.user,
        signal
      });
    }
  });
}
