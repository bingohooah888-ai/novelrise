// Staging-only composition. No fixture, magic work ID, trial RPC or implicit
// permission. All sources are the existing audience-specific Readers.
import { createHash } from 'node:crypto';
import {
  AI_TEXT_CONTRACTS,
  createOfflineConnectedReview
} from './offline-connected-review.js';
import {
  createBoundTextProvider,
  createExistingClaimVerifier
} from './prepublish-trial-provider.js';
import {
  createSupabaseAiBudget,
  createSupabaseAiAudit
} from './supabase-store.js';
import {
  createTrialOpenAiProvider,
  createTrialReceiptRecorder,
  TRIAL_TIMING
} from './prepublish-trial.js';
import { createOfflineOwnerEvidenceReader } from './offline-evidence-review.js';
import { createOfflineReaderEvidenceReader } from './offline-reader-evidence.js';
import {
  createOfflineReaderSelectionReader,
  createOfflineAdminSelectionReader
} from './offline-selection-review.js';
import { createOfflineAdminPolicyReader } from './offline-policy-review.js';
import {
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

export function createTextExecution({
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
} = {}) {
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
  const terminal =
    provider ||
    createTrialOpenAiProvider({
      apiKey,
      projectId: scope.providerProjectId,
      fetchImpl,
      onReceipt: (raw) => {
        pendingReceipt = (pendingReceipt || Promise.resolve()).then(() =>
          recorder.record(raw)
        );
        void pendingReceipt.catch((error) => onStage(null, error));
        return pendingReceipt;
      }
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
    const observed = await verifyScope(request, auth);
    if (
      observed?.principal?.id !== scope.actorId ||
      observed.workId !== scope.workId ||
      observed.externalProcessingApproved !== true
    )
      deny();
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
      TRIAL_TIMING.prepareMs,
      (scope.prepareDeadlineMs ?? now() + TRIAL_TIMING.prepareMs) - now(),
      Date.parse(scope.expiresAt) - now(),
      (scope.absoluteDeadlineMs ?? now() + TRIAL_TIMING.totalMs) - now()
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
        !/^[a-f0-9]{64}$/.test(sourceHash || '')
      )
        deny();
      const absoluteDeadlineMs = Math.min(
        scope.absoluteDeadlineMs ?? now() + TRIAL_TIMING.totalMs,
        Date.parse(scope.expiresAt)
      );
      // The already-authorized Router supplies the first prepared prompt. Do
      // not add another preflight source/Auth read before its bounded stages.
      let bound = null;
      const guarded = {
        async prepareDispatch(args) {
          if (bound) deny();
          bound = createBoundTextProvider({
            enabled: true,
            executionApproved: true,
            scope: { ...scope, promptHash: digest([args.system, args.user]) },
            provider: terminal,
            verifyClaim: createExistingClaimVerifier({
              serviceClient,
              trial: false
            }),
            now
          });
          await bound.prepareDispatch(args);
        },
        generate(args) {
          if (!bound) deny();
          return bound.generate(args);
        }
      };
      const budget = createSupabaseAiBudget({ serviceClient });
      const execution = createOfflineConnectedReview(readers, {
        enabled: true,
        externalProcessingApproved: true,
        resolveScope,
        now,
        onStage,
        expectedSourceHash: sourceHash,
        reviewReauthorizesSource: true,
        timing: {
          ...TRIAL_TIMING,
          absoluteDeadlineMs,
          prepareDeadlineMs: scope.prepareDeadlineMs
        },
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
              timeoutMs: TRIAL_TIMING.providerMs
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
      } finally {
        if (pendingReceipt) {
          let timer;
          try {
            await Promise.race([
              pendingReceipt,
              new Promise((_, reject) => {
                timer = globalThis.setTimeout(
                  () => reject(Error('AI_RECEIPT_UNAVAILABLE')),
                  TRIAL_TIMING.cleanupMs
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
