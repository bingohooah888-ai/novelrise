import { createHash } from 'node:crypto';
import { requireAiFeature } from './registry.js';
import { aiReviewCode } from './context.js';

export class AiRouterError extends Error {
  constructor(code) {
    super(code);
    this.name = 'AiRouterError';
    this.code = code;
  }
}

const hash = (input) =>
  createHash('sha256').update(JSON.stringify(input)).digest('hex');

function validateRoute(route, providers) {
  if (
    !route ||
    !Object.hasOwn(providers, route.provider) ||
    typeof providers[route.provider]?.generate !== 'function' ||
    typeof route.model !== 'string' ||
    !/^[a-z0-9._-]{1,100}$/i.test(route.model) ||
    !Number.isSafeInteger(route.inputMicrosPerMillion) ||
    !Number.isSafeInteger(route.outputMicrosPerMillion) ||
    route.inputMicrosPerMillion < 0 ||
    route.outputMicrosPerMillion < 0 ||
    !Number.isSafeInteger(route.maxOutputTokens) ||
    route.maxOutputTokens < 1 ||
    route.maxOutputTokens > 4096
  ) {
    throw new AiRouterError('AI_INVALID_ROUTE');
  }
}

function projectedCharge(route, inputTokens, outputTokens) {
  return Math.ceil(
    (inputTokens * route.inputMicrosPerMillion +
      outputTokens * route.outputMicrosPerMillion) /
      1000000
  );
}

export function createAiRouter({
  authorize,
  budget,
  audit,
  providers,
  routes,
  cache = null,
  enabled = false,
  prelimited = false,
  now = Date.now,
  onStage = () => {},
  timing = null,
  review = null,
  imageReview = null
}) {
  if (
    typeof authorize !== 'function' ||
    !budget ||
    typeof budget.reserve !== 'function' ||
    typeof budget.settle !== 'function' ||
    !audit ||
    typeof audit.record !== 'function' ||
    !providers ||
    !routes ||
    (review !== null && typeof review !== 'function') ||
    (imageReview !== null && typeof imageReview !== 'function') ||
    (prelimited &&
      (prelimited !== true ||
        typeof budget.claim !== 'function' ||
        typeof now !== 'function'))
  ) {
    throw new AiRouterError('AI_SECURITY_BACKEND_REQUIRED');
  }

  // Opt-in minimum execution policy. Existing frozen compositions are not
  // enabled or replaced. A durable claim is the start/STOP linearization point;
  // STOP cannot undo a request already dispatched to an external provider.
  async function runPrelimited({
    feature,
    principal,
    workId,
    revision,
    readerScope,
    system,
    user,
    signal,
    operationId
  }) {
    principal = globalThis.structuredClone(principal);
    readerScope = globalThis.structuredClone(readerScope);
    // Only the unmounted, server-composed image candidate can opt in. Text
    // hosts retain their existing image denial and never receive image bytes.
    const imageExecution =
      feature.key === 'art-generation' &&
      timing?.profile === 'image' &&
      imageReview !== null;
    if (
      typeof principal.id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        principal.id
      ) ||
      typeof revision !== 'string' ||
      revision.length > 256 ||
      typeof operationId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        operationId
      ) ||
      Buffer.byteLength(JSON.stringify(readerScope)) > 4096 ||
      (feature.key === 'art-generation' && !imageExecution) ||
      (signal && !(signal instanceof globalThis.AbortSignal))
    ) {
      throw new AiRouterError('AI_INVALID_INPUT');
    }
    const configured = routes[feature.key] || routes[feature.costTier];
    if (!Array.isArray(configured) || configured.length !== 1)
      throw new AiRouterError('AI_ROUTE_NOT_CONFIGURED');
    const route = { ...configured[0] };
    validateRoute(route, providers);
    const generate = providers[route.provider].generate.bind(
      providers[route.provider]
    );
    const prepareDispatch = providers[route.provider].prepareDispatch?.bind(
      providers[route.provider]
    );
    const expires = Date.parse(route.priceValidUntil);
    const started = now();
    // Only dedicated text and image hosts opt into these finite limits.
    // Other routes retain their 30s/75s ceilings.
    const generalTextTiming = timing?.profile === 'text' || imageExecution;
    if (
      !Number.isSafeInteger(started) ||
      !Number.isFinite(expires) ||
      expires <= started ||
      expires - started > 86400000 ||
      (imageExecution
        ? route.provider !== 'openai' ||
          route.model !== 'gpt-image-2.5-sunburst-2026-09-08' ||
          route.maxInputTokens !== 8192 ||
          route.maxOutputTokens !== 4096 ||
          route.reservationMicros !== 250000000
        : route.provider !== 'openai') ||
      route.inputMicrosPerMillion < 1 ||
      route.outputMicrosPerMillion < 1 ||
      route.maxOutputTokens < 16 ||
      !Number.isSafeInteger(route.timeoutMs) ||
      route.timeoutMs < 1000 ||
      route.timeoutMs > (generalTextTiming ? 60000 : 30000)
    ) {
      throw new AiRouterError('AI_PRICE_NOT_CONFIGURED');
    }
    // Keep the small-request byte envelope; formal quotes use the separately
    // verified Provider input ceiling, including protocol overhead.
    const inputBytes = Buffer.byteLength(system + user, 'utf8') + 1024;
    if (inputBytes > 36000) throw new AiRouterError('AI_INVALID_INPUT');
    // A formal host reserves against a verified Provider input ceiling, not
    // a guessed token count. The existing small-request byte bound remains.
    const tokenCeiling = route.maxInputTokens ?? inputBytes;
    if (
      !Number.isSafeInteger(tokenCeiling) ||
      tokenCeiling < inputBytes ||
      tokenCeiling > 1050000
    )
      throw new AiRouterError('AI_PRICE_NOT_CONFIGURED');
    const price = (input, output) => {
      const value =
        (BigInt(input) * BigInt(route.inputMicrosPerMillion) +
          BigInt(output) * BigInt(route.outputMicrosPerMillion) +
          999999n) /
        1000000n;
      if (value > BigInt(Number.MAX_SAFE_INTEGER))
        throw new AiRouterError('AI_PRICE_NOT_CONFIGURED');
      return Number(value);
    };
    // Image thresholds bound local acceptance only. Reserve the full operator allowance.
    const calculatedCeiling = price(tokenCeiling, route.maxOutputTokens);
    const ceilingMicros = imageExecution
      ? route.reservationMicros
      : calculatedCeiling;
    if (ceilingMicros < 1 || ceilingMicros > 10000000000)
      throw new AiRouterError('AI_PRICE_NOT_CONFIGURED');
    if (calculatedCeiling > ceilingMicros)
      throw new AiRouterError('AI_PRICE_NOT_CONFIGURED');
    const scope = { feature, principal, workId, revision, readerScope };
    // One explicit server operation, stable across reconnects, price refreshes,
    // model/config changes and day boundaries. Different payloads cannot reuse
    // the same operation to obtain a second dispatch. No prompt is persisted.
    const requestHash = hash({
      actorId: principal.id.toLowerCase(),
      operationId: operationId.toLowerCase()
    });
    if (
      timing &&
      (!Number.isSafeInteger(timing.absoluteDeadlineMs) ||
        timing.absoluteDeadlineMs <= started ||
        timing.absoluteDeadlineMs - started >
          (generalTextTiming ? 120000 : 75000) ||
        !['dispatchMs', 'settlementMs', 'reviewMs'].every(
          (k) =>
            Number.isSafeInteger(timing[k]) &&
            timing[k] > 0 &&
            timing[k] <= 15000
        ))
    )
      throw new AiRouterError('AI_PRICE_NOT_CONFIGURED');
    let deadline = timing
      ? Math.min(started + timing.dispatchMs, timing.absoluteDeadlineMs)
      : started + route.timeoutMs;
    let activeStage = 'authorization';
    const stage = (name) => {
      activeStage = name;
      onStage(name);
    };
    const phase = (ms) => {
      if (timing) deadline = Math.min(now() + ms, timing.absoluteDeadlineMs);
    };
    const bounded = async (operation) => {
      const current = now();
      if (
        !Number.isSafeInteger(current) ||
        current < started ||
        current >= deadline ||
        signal?.aborted
      ) {
        throw new AiRouterError('AI_EXECUTION_INTERRUPTED');
      }
      let timer;
      let cancel;
      const measuredStage = activeStage;
      try {
        const value = await Promise.race([
          Promise.resolve().then(operation),
          new Promise((_, reject) => {
            cancel = () =>
              reject(new AiRouterError('AI_EXECUTION_INTERRUPTED'));
            timer = globalThis.setTimeout(cancel, deadline - current);
            signal?.addEventListener('abort', cancel, { once: true });
          })
        ]);
        if (signal?.aborted || now() < current || now() >= deadline)
          throw new AiRouterError('AI_EXECUTION_INTERRUPTED');
        return value;
      } finally {
        globalThis.clearTimeout(timer);
        if (cancel) signal?.removeEventListener('abort', cancel);
        onStage(measuredStage, null, now() - current);
      }
    };
    stage('authorization');
    if (
      (await bounded(() =>
        authorize(globalThis.structuredClone(scope), { boundary: 'reserve' })
      )) !== true
    )
      throw new AiRouterError('AI_ACCESS_DENIED');
    stage('reservation');
    const reservation = await bounded(() =>
      budget.reserve({
        actorId: principal.id,
        featureKey: feature.key,
        workId,
        ceilingMicros,
        requestHash
      })
    );
    if (!reservation?.id) throw new AiRouterError('AI_BUDGET_DENIED');
    let chargedMicros = 0;
    let providerImage = null;
    try {
      stage('authorization');
      if (
        (await bounded(() =>
          authorize(globalThis.structuredClone(scope), { boundary: 'claim' })
        )) !== true
      )
        throw new AiRouterError('AI_ACCESS_DENIED');
      stage('claim');
      if (
        now() >= expires ||
        (await bounded(() =>
          budget.claim({
            reservationId: reservation.id,
            actorId: principal.id,
            featureKey: feature.key,
            workId,
            requestHash
          })
        )) !== true
      ) {
        throw new AiRouterError('AI_DISPATCH_DENIED');
      }
      chargedMicros = ceilingMicros;
      const args = {
        model: route.model,
        system,
        user,
        maxOutputTokens: route.maxOutputTokens,
        timeoutMs: route.timeoutMs,
        dispatchDeadlineMs: deadline,
        signal,
        terminalReceiptRequired: true,
        requestId: requestHash
      };
      if (timing && prepareDispatch) await bounded(() => prepareDispatch(args));
      phase(route.timeoutMs);
      stage('provider');
      const result = await bounded(() => {
        if (now() < started || now() >= expires || signal?.aborted)
          throw new AiRouterError('AI_DISPATCH_DENIED');
        return generate({
          ...args,
          // Trial phases start the communication budget after STOP verification.
          // Legacy compositions retain their original shared remaining budget.
          timeoutMs: Math.max(1, deadline - now()),
          dispatchDeadlineMs: deadline,
          signal,
          terminalReceiptRequired: true,
          requestId: requestHash
        });
      });
      if (imageExecution) providerImage = result?.image;
      stage('provider_validation');
      const input = result?.usage?.inputTokens;
      const output = result?.usage?.outputTokens;
      const textReview = timing?.profile === 'text' && review !== null;
      if (
        result?.terminal !== true ||
        (imageExecution
          ? !Buffer.isBuffer(providerImage) ||
            !providerImage.length ||
            providerImage.length > 4 * 1024 * 1024
          : typeof result?.text !== 'string') ||
        (!imageExecution &&
          !textReview &&
          (!result.text.trim() || Buffer.byteLength(result.text) > 16000)) ||
        !Number.isSafeInteger(input) ||
        input < 0 ||
        input > tokenCeiling ||
        !Number.isSafeInteger(output) ||
        output < 0 ||
        output > route.maxOutputTokens
      ) {
        throw new AiRouterError('AI_PROVIDER_OUTCOME_UNCONFIRMED');
      }
      chargedMicros = price(input, output);
      phase(timing?.settlementMs);
      stage(timing ? 'finalization' : 'settlement');
      await bounded(() =>
        budget.settle({ reservationId: reservation.id, chargedMicros })
      );
      phase(timing?.reviewMs);
      if (timing) timing.reviewDeadlineMs = deadline;
      stage('audit');
      await bounded(() =>
        audit.record({
          featureKey: feature.key,
          actorId: principal.id,
          workId,
          provider: route.provider,
          model: route.model,
          chargedMicros,
          cacheHit: false,
          outcome: 'success'
        })
      );
      // Audit records the settled execution, not successful delivery. Observe
      // permission AFTER this last asynchronous write so a revoke during audit
      // cannot release a result based on its earlier authorization.
      stage('authorization');
      if (
        (await bounded(() =>
          authorize(globalThis.structuredClone(scope), { boundary: 'delivery' })
        )) !== true
      )
        throw new AiRouterError('AI_ACCESS_DENIED');
      // The connected host validates in this SAME freshly authorized delivery
      // boundary and deadline. No reusable authorization result leaves Router.
      let reviewed;
      if (review) {
        stage('validator');
        reviewed = await bounded(() => review(result.text));
      }
      if (imageExecution) {
        stage('validator');
        reviewed = await bounded(() => imageReview(providerImage));
      }
      // No provider output, manuscript, JWT or prompt is persisted/cached here.
      if (signal?.aborted || now() < started || now() >= deadline)
        throw new AiRouterError('AI_EXECUTION_INTERRUPTED');
      return {
        ...(imageExecution ? {} : { text: result.text }),
        provider: route.provider,
        model: route.model,
        cached: false,
        ...(review || imageExecution ? { reviewed } : {})
      };
    } catch (error) {
      onStage(null, error);
      // Deliberately no settlement/refund on an ambiguous outcome. The full
      // reservation and consumed claim survive disconnects and process death.
      // In-flight work may continue at the provider; never start a fallback.
      try {
        if (timing) {
          phase(3000);
          stage('audit');
        }
        await bounded(() =>
          audit.record({
            featureKey: feature.key,
            actorId: principal.id,
            workId,
            provider: route.provider,
            model: route.model,
            chargedMicros,
            cacheHit: false,
            outcome: 'failed'
          })
        );
      } catch {
        /* fail closed */
      }
      if (aiReviewCode(error)) throw error;
      throw new AiRouterError(
        error instanceof AiRouterError
          ? error.code
          : 'AI_PROVIDER_OUTCOME_UNCONFIRMED'
      );
    } finally {
      if (Buffer.isBuffer(providerImage)) providerImage.fill(0);
    }
  }

  return {
    async run({
      featureKey,
      principal,
      workId,
      revision,
      readerScope = null,
      system,
      user,
      signal = null,
      operationId = null
    }) {
      if (!enabled) throw new AiRouterError('AI_DISABLED');
      const feature = requireAiFeature(featureKey);
      if (
        !principal?.id ||
        !revision ||
        (!workId && (!prelimited || feature.audience === 'author'))
      ) {
        throw new AiRouterError('AI_ACCESS_DENIED');
      }
      if (
        typeof system !== 'string' ||
        typeof user !== 'string' ||
        !system ||
        !user ||
        Buffer.byteLength(system + user, 'utf8') > 36000
      ) {
        throw new AiRouterError('AI_INVALID_INPUT');
      }
      if (prelimited)
        return runPrelimited({
          feature,
          principal,
          workId,
          revision,
          readerScope,
          system,
          user,
          signal,
          operationId
        });

      // Server-side authorizer must verify ownership, reader progress, or admin
      // allowlist against trusted DB state on EVERY request (including cache hits).
      const allowed = await authorize({
        feature,
        principal,
        workId,
        readerScope
      });
      if (allowed !== true) throw new AiRouterError('AI_ACCESS_DENIED');

      const candidates = routes[featureKey] || routes[feature.costTier];
      if (
        !Array.isArray(candidates) ||
        !candidates.length ||
        candidates.length > 2
      ) {
        throw new AiRouterError('AI_ROUTE_NOT_CONFIGURED');
      }
      candidates.forEach((route) => validateRoute(route, providers));

      const fingerprint = hash({
        actor: principal.id,
        workId,
        revision,
        readerScope,
        featureKey,
        messages: [system, user],
        routes: candidates.map((route) => [route.provider, route.model])
      });
      const cached = cache ? await cache.get(fingerprint) : null;
      if (cached && typeof cached.text === 'string') {
        await audit.record({
          featureKey,
          actorId: principal.id,
          workId,
          cacheHit: true,
          chargedMicros: 0
        });
        return { ...cached, cached: true };
      }

      // Pessimistic UTF-8 byte count avoids under-reserving Japanese content.
      // Fallback attempts may BOTH be billed, so reserve their combined ceiling.
      const tokenCeiling = Buffer.byteLength(system + user, 'utf8');
      const ceilingMicros = candidates.reduce(
        (sum, route) =>
          sum + projectedCharge(route, tokenCeiling, route.maxOutputTokens),
        0
      );
      if (!Number.isSafeInteger(ceilingMicros) || ceilingMicros < 1) {
        throw new AiRouterError('AI_PRICE_NOT_CONFIGURED');
      }

      // Must be one ATOMIC, durable reservation respecting per-user/day/month
      // and global budgets. No in-process counters or silent free fallback.
      const reservation = await budget.reserve({
        actorId: principal.id,
        featureKey,
        workId,
        ceilingMicros,
        requestHash: fingerprint
      });
      if (!reservation?.id) throw new AiRouterError('AI_BUDGET_DENIED');

      let chargedMicros = 0;
      let lastError = null;
      let response = null;
      let selectedRoute = null;
      try {
        for (const route of candidates) {
          selectedRoute = route;
          try {
            const result = await providers[route.provider].generate({
              model: route.model,
              system,
              user,
              maxOutputTokens: route.maxOutputTokens,
              timeoutMs: Math.min(
                Math.max(route.timeoutMs || 15000, 1000),
                30000
              )
            });
            if (
              !result ||
              typeof result.text !== 'string' ||
              !result.text.trim()
            ) {
              throw new AiRouterError('AI_EMPTY_RESPONSE');
            }
            const inputTokens = Number(result.usage?.inputTokens);
            const outputTokens = Number(result.usage?.outputTokens);
            // Missing/invalid usage is conservatively charged at route ceiling.
            const validUsage =
              Number.isSafeInteger(inputTokens) &&
              inputTokens >= 0 &&
              inputTokens <= tokenCeiling &&
              Number.isSafeInteger(outputTokens) &&
              outputTokens >= 0 &&
              outputTokens <= route.maxOutputTokens;
            chargedMicros += validUsage
              ? projectedCharge(route, inputTokens, outputTokens)
              : projectedCharge(route, tokenCeiling, route.maxOutputTokens);
            response = {
              text: result.text.slice(0, 16000),
              provider: route.provider,
              model: route.model,
              cached: false
            };
            break;
          } catch (error) {
            chargedMicros += projectedCharge(
              route,
              tokenCeiling,
              route.maxOutputTokens
            );
            lastError = error;
            // Never fall back for access, validation, blocked content,
            // wrong credentials, or uncertain domain failures.
            if (error?.retryable !== true) break;
          }
        }
      } finally {
        // On network failure a provider might still bill. Charge the upper
        // bound for uncertain attempts rather than refunding them blindly.
        await budget.settle({
          reservationId: reservation.id,
          chargedMicros: Math.min(ceilingMicros, chargedMicros)
        });
        await audit.record({
          featureKey,
          actorId: principal.id,
          workId,
          provider: selectedRoute?.provider || null,
          model: selectedRoute?.model || null,
          chargedMicros: Math.min(ceilingMicros, chargedMicros),
          cacheHit: false,
          outcome: response ? 'success' : 'failed'
        });
      }

      if (!response) {
        throw new AiRouterError(lastError?.code || 'AI_PROVIDER_UNAVAILABLE');
      }
      if (cache) {
        // Cache failures must not create an extra billable retry.
        try {
          await cache.set(fingerprint, response);
        } catch {
          // Observability is handled separately; the generated result is valid.
        }
      }
      return response;
    }
  };
}
