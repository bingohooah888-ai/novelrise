// Staging-only composition. No fixture, magic work ID, trial RPC or implicit
// permission. All sources are the existing audience-specific Readers.
import { createHash } from 'node:crypto';
import {
  LOCAL_ANALYTICS,
  localAnalyticsEnabled
} from './isolated-text-delegation.js';
import { AiReviewError, aiReviewCode } from './context.js';
import {
  AI_TEXT_CONTRACTS,
  createOfflineConnectedReview
} from './offline-connected-review.js';
import {
  createBoundTextProvider,
  createLocalAnalyticsProvider,
  createLocalEvidenceProvider,
  createExistingClaimVerifier
} from './prepublish-trial-provider.js';
import {
  createSupabaseAiBudget,
  createSupabaseAiAudit
} from './supabase-store.js';
import {
  createTrialOpenAiProvider,
  createTrialReceiptRecorder
} from './prepublish-trial.js';
import { createOfflineOwnerEvidenceReader } from './offline-evidence-review.js';
import { createOfflineReaderEvidenceReader } from './offline-reader-evidence.js';
import {
  createOfflineReaderSelectionReader,
  createOfflineAdminSelectionReader
} from './offline-selection-review.js';
import { createOfflineAdminPolicyReader } from './offline-policy-review.js';
import {
  prepareOfflineAggregatePrompt,
  createOfflineAdminReportReader,
  createOfflineAdminAbuseReader,
  createOfflineAdminIncidentReader,
  createOfflineAdminKpiReader
} from './offline-aggregate-review.js';

const digest = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
const deny = () => {
  throw Error('AI_ACCESS_DENIED');
};

// General text execution only. The representative trial keeps TRIAL_TIMING.
// 112s of phases fit within120s; known-receipt cleanup finishes within130s.
export const TEXT_TIMING = Object.freeze({
  profile: 'text',
  prepareMs: 12000,
  dispatchMs: 15000,
  providerMs: 60000,
  settlementMs: 10000,
  reviewMs: 15000,
  totalMs: 120000,
  cleanupMs: 10000,
  dbMs: 3000,
  vercelSeconds: 150,
  browserMs: 160000
});

export function createTextReaders({
  author,
  admin,
  env,
  checkSession,
  sourceNovelIds,
  now = Date.now
}) {
  const dependencies = {
    verifyUser: (token) => author.auth.getUser(token),
    createAuthorClient: async () => author,
    createReaderClient: async () => author,
    checkSession,
    nowEpochSeconds: () => Math.floor(now() / 1000)
  };
  const adminDependencies = {
    supabase: admin,
    env,
    nowEpochSeconds: dependencies.nowEpochSeconds
  };
  return {
    owner: createOfflineOwnerEvidenceReader(dependencies),
    readerEvidence: createOfflineReaderEvidenceReader(dependencies),
    reader: createOfflineReaderSelectionReader({
      ...dependencies,
      sourceNovelIds
    }),
    selection: createOfflineAdminSelectionReader(adminDependencies),
    policy: createOfflineAdminPolicyReader(adminDependencies),
    report: createOfflineAdminReportReader(adminDependencies),
    abuse: createOfflineAdminAbuseReader(adminDependencies),
    incident: createOfflineAdminIncidentReader(adminDependencies),
    kpi: createOfflineAdminKpiReader(adminDependencies)
  };
}

export function createTextExecution(options) {
  return composeText(options, false);
}

// The live process never accepts an injected provider, clock or network adapter.
export function createLocalAnalyticsExecution({
  enabled,
  scope,
  readers,
  verifyScope,
  serviceClient,
  apiKey,
  onStage
}) {
  if (
    scope?.kind !== LOCAL_ANALYTICS ||
    !localAnalyticsEnabled(scope.featureKey) ||
    serviceClient?.supabaseUrl !== 'https://wmlzjgvxgoyrovdhbqbg.supabase.co'
  )
    deny();
  if (scope.featureKey === 'error-log-summary') {
    const incident = readers.incident;
    readers = {
      ...readers,
      incident: {
        ...incident,
        async prepare(...args) {
          const prepared = await incident.prepare(...args);
          const end = Math.floor(Date.now() / 86400000) * 86400000;
          const expected = prepareOfflineAggregatePrompt('error-log-summary', {
            principal: {
              id: process.env.NOVELIGHT_LOCAL_INCIDENT_ADMIN_ID,
              isAdmin: true
            },
            days: 1,
            rows: [
              {
                service: 'thumbnail-render',
                failureClass: 'render_failed',
                count: 1
              }
            ]
          });
          // Bind both the entire outgoing prompt and the completed UTC day.
          if (
            prepared.prompt.system !== expected.prompt.system ||
            prepared.prompt.user !== expected.prompt.user ||
            prepared.requestHash !==
              digest([
                expected.requestHash,
                new Date(end - 86400000).toISOString(),
                new Date(end).toISOString()
              ])
          )
            deny();
          return prepared;
        }
      }
    };
  }
  return composeText(
    {
      enabled,
      scope,
      readers,
      verifyScope,
      serviceClient,
      apiKey,
      onStage,
      fetchImpl: (url, options) => {
        if (
          url !== 'https://api.openai.com/v1/responses' ||
          options.method !== 'POST' ||
          !apiKey
        )
          deny();
        return globalThis.fetch(url, { ...options, redirect: 'error' });
      }
    },
    false,
    true
  );
}

// No key, endpoint, provider or transport can be supplied by the caller.
export function createLocalEvidenceExecution(options, syntheticAnswer) {
  if (
    typeof syntheticAnswer !== 'string' ||
    options.serviceClient?.supabaseUrl !== 'http://127.0.0.1:58393' ||
    options.scope?.kind !== 'local-evidence-v1' ||
    ![
      'analytics-copilot',
      'reader-dropoff-analysis',
      'target-reader-analysis',
      'author-growth-report',
      'kpi-anomaly',
      'error-log-summary'
    ].includes(options.scope.featureKey) ||
    process.env.NOVELIGHT_LOCAL_EVIDENCE !== 'offline' ||
    process.env.VERCEL ||
    process.env.VERCEL_ENV ||
    process.env.NODE_ENV === 'production' ||
    process.env.SUPABASE_URL
  )
    deny();
  return composeText(
    { ...options, now: Date.now, financialClient: options.serviceClient },
    { syntheticAnswer }
  );
}

function composeText(
  {
    enabled = false,
    scope,
    readers,
    verifyScope,
    serviceClient,
    financialClient = serviceClient,
    provider = null,
    apiKey,
    fetchImpl = globalThis.fetch,
    onStage = () => {},
    now = Date.now
  } = {},
  localEvidence,
  localAnalytics = false
) {
  if (!enabled) throw Error('AI_DISABLED');
  scope = globalThis.structuredClone(scope);
  if (
    !Object.hasOwn(AI_TEXT_CONTRACTS, scope?.featureKey) ||
    scope.externalProcessingApproved !== true ||
    typeof verifyScope !== 'function' ||
    scope.model !== 'gpt-5.6-luna' ||
    scope.maxInputTokens !== 922000 ||
    scope.maxOutputTokens !== 4096 ||
    scope.capMicros !== 250000000 ||
    scope.inputMicrosPerMillion < 254100000 ||
    scope.outputMicrosPerMillion < 457380000 ||
    !Number.isSafeInteger(scope.inputMicrosPerMillion) ||
    !Number.isSafeInteger(scope.outputMicrosPerMillion) ||
    !/^[a-f0-9]{64}$/.test(scope.selectionHash || '')
  )
    deny();
  const contract = AI_TEXT_CONTRACTS[scope.featureKey];
  const plain = createOfflineConnectedReview(readers);
  if (!Number.isFinite(Date.parse(scope.expiresAt))) deny();
  let pendingReceipt = null;
  const recorder = createTrialReceiptRecorder({
    scope,
    serviceClient: financialClient,
    onStage,
    now
  });
  const onReceipt = (raw) => {
    pendingReceipt = (pendingReceipt || Promise.resolve()).then(() =>
      recorder.record(raw)
    );
    void pendingReceipt.catch((error) => onStage(null, error));
    return pendingReceipt;
  };
  const terminal = localEvidence
    ? null
    : provider ||
      createTrialOpenAiProvider({
        apiKey,
        deferEmptyTextReview: true,
        projectId: scope.providerProjectId,
        fetchImpl,
        onReceipt
      });
  function checkSelection(request) {
    if (
      request?.featureKey !== scope.featureKey ||
      digest(request.selection) !== scope.selectionHash
    )
      deny();
  }
  async function resolveScope(request, auth) {
    checkSelection(request);
    if (now() >= Date.parse(scope.expiresAt)) deny();
    let observed;
    try {
      observed = await verifyScope(request, auth);
    } catch {
      throw new AiReviewError('AI_REVIEW_AUTHORIZATION');
    }
    if (
      observed?.principal?.id !== scope.actorId ||
      observed.workId !== scope.workId ||
      observed.externalProcessingApproved !== true
    )
      throw new AiReviewError('AI_REVIEW_AUTHORIZATION');
    return {
      principal: observed.principal,
      workId: observed.workId,
      readerScope: observed.readerScope ?? null,
      revision: scope.selectionHash
    };
  }
  async function prepare(request, auth) {
    let timer;
    const limit = Math.min(
      TEXT_TIMING.prepareMs,
      (scope.prepareDeadlineMs ?? now() + TEXT_TIMING.prepareMs) - now(),
      Date.parse(scope.expiresAt) - now(),
      (scope.absoluteDeadlineMs ?? now() + TEXT_TIMING.totalMs) - now()
    );
    if (limit <= 0) deny();
    const prepared = await Promise.race([
      (async () => {
        await resolveScope(request, auth);
        return plain.prepare(request, auth);
      })(),
      new Promise((_, reject) => {
        timer = globalThis.setTimeout(
          () => reject(Error('AI_EXECUTION_INTERRUPTED')),
          limit
        );
      })
    ]).finally(() => globalThis.clearTimeout(timer));
    return {
      featureKey: scope.featureKey,
      sourceHash: prepared.requestHash,
      operationId: scope.operationId,
      model: scope.model,
      capJPY: scope.capMicros / 1000000,
      expiresAt: scope.expiresAt
    };
  }
  return Object.freeze({
    prepare,
    async execute(
      request,
      auth,
      { operationId, sourceHash, isCurrent, signal } = {}
    ) {
      if (
        operationId !== scope.operationId ||
        !/^[a-f0-9]{64}$/.test(sourceHash || '') ||
        Date.parse(scope.expiresAt) - now() <
          TEXT_TIMING.totalMs + TEXT_TIMING.cleanupMs
      )
        deny();
      const absoluteDeadlineMs = Math.min(
        scope.absoluteDeadlineMs ?? now() + TEXT_TIMING.totalMs,
        Date.parse(scope.expiresAt)
      );
      // The already-authorized Router supplies the first prepared prompt. Do
      // not add another preflight source/Auth read before its bounded stages.
      let bound = null;
      const guarded = {
        async prepareDispatch(args) {
          if (bound) deny();
          const options = {
            enabled: true,
            executionApproved: true,
            scope: { ...scope, promptHash: digest([args.system, args.user]) },
            provider: terminal,
            now
          };
          bound = localAnalytics
            ? createLocalAnalyticsProvider(options, serviceClient, () =>
                resolveScope(request, auth)
              )
            : localEvidence
              ? createLocalEvidenceProvider(
                  options,
                  serviceClient,
                  localEvidence.syntheticAnswer,
                  onReceipt
                )
              : createBoundTextProvider({
                  ...options,
                  verifyClaim: createExistingClaimVerifier({
                    serviceClient,
                    trial: false
                  })
                });
          await bound.prepareDispatch(args);
        },
        generate(args) {
          if (!bound) deny();
          return bound.generate(args);
        }
      };
      const budget = createSupabaseAiBudget({ serviceClient });
      let settled = false;
      const timing = {
        ...TEXT_TIMING,
        absoluteDeadlineMs,
        prepareDeadlineMs: scope.prepareDeadlineMs
      };
      const execution = createOfflineConnectedReview(readers, {
        enabled: true,
        externalProcessingApproved: true,
        resolveScope,
        now,
        onStage,
        expectedSourceHash: sourceHash,
        reviewReauthorizesSource: true,
        timing,
        budget: {
          ...budget,
          reserve: (args) => {
            if (args.ceilingMicros > scope.capMicros) deny();
            return budget.reserve({ ...args, ceilingMicros: scope.capMicros });
          },
          settle: async (args) => {
            await pendingReceipt;
            await recorder.settle({
              p_reservation_id: args.reservationId,
              p_charged_micros: args.chargedMicros
            });
            settled = true;
          }
        },
        audit: createSupabaseAiAudit({ serviceClient }),
        providers: { openai: guarded },
        routes: {
          [scope.featureKey]: [
            {
              provider: 'openai',
              model: scope.model,
              maxInputTokens: scope.maxInputTokens,
              maxOutputTokens: scope.maxOutputTokens,
              inputMicrosPerMillion: scope.inputMicrosPerMillion,
              outputMicrosPerMillion: scope.outputMicrosPerMillion,
              priceValidUntil: scope.expiresAt,
              timeoutMs: TEXT_TIMING.providerMs
            }
          ]
        }
      });
      try {
        const result = await execution.execute(request, auth, {
          operationId,
          isCurrent,
          signal
        });
        if (result.result?.kind !== contract.kind || !recorder.receipt) deny();
        return {
          ...result,
          operationId,
          sourceHash,
          receipt: recorder.receipt
        };
      } catch (error) {
        const code = aiReviewCode(error);
        if (!code?.startsWith('AI_RESPONSE_')) throw error;
        // Answer rejection is not permission to continue a batch by itself.
        // Require acknowledged settlement and a NEW delivery boundary after
        // the failed review/audit. This extra read occurs only on rejection.
        if (!settled || recorder.receipt?.outcome !== 'terminal_receipt')
          throw new AiReviewError('AI_REVIEW_BOUNDARY');
        onStage('revalidation');
        const revalidationBegan = now();
        const limit = Math.min(absoluteDeadlineMs, timing.reviewDeadlineMs);
        const current = () =>
          !signal?.aborted && isCurrent() === true && now() < limit;
        if (!current()) throw new AiReviewError('AI_REVIEW_BOUNDARY');
        let timer;
        try {
          await Promise.race([
            (async () => {
              await resolveScope(request, auth);
              const fresh = await plain.prepare(request, auth);
              if (fresh.requestHash !== sourceHash)
                throw new AiReviewError('AI_REVIEW_REQUEST_HASH');
            })(),
            new Promise((_, reject) => {
              timer = globalThis.setTimeout(
                () => reject(new AiReviewError('AI_REVIEW_BOUNDARY')),
                Math.max(1, limit - now())
              );
            })
          ]);
        } finally {
          globalThis.clearTimeout(timer);
          onStage('revalidation', null, now() - revalidationBegan);
        }
        if (!current()) throw new AiReviewError('AI_REVIEW_BOUNDARY');
        return {
          featureKey: scope.featureKey,
          operationId,
          sourceHash,
          receipt: recorder.receipt,
          rejection: { code, settled: true, sourceRevalidated: true }
        };
      } finally {
        if (pendingReceipt) {
          let timer;
          try {
            await Promise.race([
              pendingReceipt,
              new Promise((_, reject) => {
                timer = globalThis.setTimeout(
                  () => reject(Error('AI_RECEIPT_UNAVAILABLE')),
                  TEXT_TIMING.cleanupMs
                );
              })
            ]);
          } finally {
            globalThis.clearTimeout(timer);
          }
        }
      }
    }
  });
}
