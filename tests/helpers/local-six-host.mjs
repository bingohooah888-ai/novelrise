// Node process only. The browser supplies a selection, never a principal or policy.
import { createOfflineConnectedReview } from '../../api/_lib/ai/offline-connected-review.js';
import { createClient } from '@supabase/supabase-js';
import {
  isIsolatedTextFeature,
  createLocalEvidenceDelegation,
  createLocalAnalyticsDelegation,
  LOCAL_ANALYTICS,
  ANALYTICS_PROJECT,
  localAnalyticsEnabled
} from '../../api/_lib/ai/isolated-text-delegation.js';
import { TEXT_CARRIED_RESERVATION } from '../../api/_lib/ai/prepublish-trial-provider.js';
import {
  createTextReaders,
  createLocalAnalyticsExecution,
  createLocalEvidenceExecution,
  TEXT_TIMING
} from '../../api/_lib/ai/text-execution.js';
import { aiReviewCode } from '../../api/_lib/ai/context.js';
import { AiStorageError } from '../../api/_lib/ai/supabase-store.js';
import { execFileSync } from 'node:child_process';

import { createLocalImageDelegation } from '../../api/_lib/ai/isolated-text-delegation.js';
import { createExistingClaimVerifier } from '../../api/_lib/ai/prepublish-trial-provider.js';
import { createOfflineArtReview } from '../../api/_lib/ai/offline-art-review.js';
import {
  createImageExecution,
  imageCandidateForScreen
} from '../../api/_lib/ai/image-execution.js';

// Direct Node invocation only. No listening socket or credential in the page.
export async function runApprovedAnalytics(
  {
    sourceToken,
    financialToken,
    sourceKey,
    sourceServiceKey,
    accountingKey,
    accountingServiceKey,
    apiKey,
    onStage,
    signal
  },
  body
) {
  if (
    !localAnalyticsEnabled(body?.featureKey) ||
    !signal ||
    signal.aborted ||
    ![sourceKey, sourceServiceKey, accountingKey, accountingServiceKey].every(
      (x) => typeof x === 'string' && x.length >= 20
    ) ||
    new Set([sourceKey, sourceServiceKey, accountingKey, accountingServiceKey])
      .size !== 4 ||
    !accountingKey.startsWith('sb_publishable_') ||
    !accountingServiceKey.startsWith('sb_secret_') ||
    (body.action === 'execute' &&
      !(typeof apiKey === 'string' && apiKey.startsWith('sk-proj-')))
  )
    throw Error('AI_ACCESS_DENIED');
  const { client, local, accounting, financialService } = localClients({
    accountingServiceKey
  });
  // Only fixed labels may cross the process diagnostic boundary.
  const stages = new Set([
    'authorization',
    'reservation',
    'claim',
    'provider',
    'provider_validation',
    'receipt',
    'settlement',
    'finalization',
    'audit',
    'validator',
    'revalidation'
  ]);
  let stage = 'authorization',
    rejected = false;
  const record = (name, error, elapsed) => {
    if (typeof onStage !== 'function' || rejected) return;
    if (stages.has(name)) stage = name;
    const reason = error
      ? aiReviewCode(error) ||
        (error instanceof AiStorageError
          ? 'AI_STORAGE_UNAVAILABLE'
          : error.code === 'AI_BUDGET_DENIED'
            ? 'AI_BUDGET_DENIED'
            : 'AI_EXECUTION_REJECTED')
      : undefined;
    rejected = Boolean(error);
    try {
      onStage(
        stage,
        reason,
        Number.isSafeInteger(elapsed) && elapsed >= 0 ? elapsed : undefined
      );
    } catch {
      /* Diagnostics never control execution. */
    }
  };
  return review(
    {
      onStage: record,
      sourceToken,
      financialToken,
      apiKey,
      signal,
      source: client(local, sourceKey, sourceToken),
      sourceService: client(local, sourceServiceKey),
      financial: client(accounting, accountingKey, financialToken),
      financialService,
      financialActorIds: [TEXT_CARRIED_RESERVATION.actorId]
    },
    body,
    undefined,
    true
  ).catch((error) => {
    record(null, error);
    throw error;
  });
}
export function runLocalReview(server, body, answer) {
  return review(server, body, answer, false);
}
async function review(server, body, answer, live) {
  const start = Date.now();
  if (
    live &&
    (body.consent !== true ||
      Buffer.byteLength(JSON.stringify(body)) > 8192 ||
      Object.keys(body).length !== (body.action === 'prepare' ? 4 : 6) ||
      !Object.hasOwn(body, 'selection'))
  )
    throw Error('INVALID_REQUEST');
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8'
  }).trim();
  const { featureKey, selection, action, operationId, sourceHash } =
    globalThis.structuredClone(body);
  if (
    !['execute', 'prepare'].includes(action) ||
    Object.keys(body).some(
      (k) =>
        ![
          'featureKey',
          'selection',
          'action',
          ...(live ? ['consent'] : []),
          'operationId',
          'sourceHash'
        ].includes(k)
    )
  )
    throw Error('INVALID_REQUEST');
  const request = { featureKey, selection };
  if (
    live &&
    execFileSync(
      'git',
      [
        'status',
        '--porcelain',
        '--',
        'api',
        'tests/helpers/local-six-host.mjs',
        'novelight-ai-review-result.js',
        'package.json',
        'package-lock.json'
      ],
      { encoding: 'utf8' }
    ).trim()
  )
    throw Error('UNPINNED_HOST');
  const d = live
    ? createLocalAnalyticsDelegation({ ...server, sha }, featureKey)
    : createLocalEvidenceDelegation({ ...server, sha });
  const verifyScope = async () => {
    const b = await d.verify({ ...request, action, operationId, sourceHash });
    if (b.phase !== action) throw Error('INVALID_PHASE');
    return {
      principal: { id: b.financialActorId },
      workId: b.financialWorkId,
      externalProcessingApproved: true,
      readerScope: { delegationHash: b.bindingHash }
    };
  };
  await verifyScope();
  const b = d.binding;
  const admin = b.sourceRole === 'admin';
  const readers = createTextReaders({
    author: d.source,
    admin: d.sourceService,
    checkSession: d.checkSourceSession,
    env: { NOVELIGHT_ADMIN_USER_IDS: admin ? b.sourceActorId : '' }
  });
  const scope = {
    kind: live ? LOCAL_ANALYTICS : 'local-evidence-v1',
    ...(live ? { providerProjectId: ANALYTICS_PROJECT } : {}),
    accountingUrl: server.financial.supabaseUrl,
    sha,
    runtimeSha: sha,
    featureKey,
    actorId: b.financialActorId,
    workId: b.financialWorkId,
    operationId: b.operationId,
    selectionHash: b.selectionHash,
    expiresAt: b.expiresAt,
    externalProcessingApproved: true,
    model: 'gpt-5.6-luna',
    maxInputTokens: 922000,
    maxOutputTokens: 4096,
    capMicros: 250000000,
    inputMicrosPerMillion: 254100000,
    outputMicrosPerMillion: 457380000,
    absoluteDeadlineMs: start + TEXT_TIMING.totalMs,
    prepareDeadlineMs: start + TEXT_TIMING.prepareMs
  };
  const options = {
    enabled: true,
    scope,
    readers,
    verifyScope,
    serviceClient: live ? d.financialService : server.ledger,
    onStage: server.onStage
  };
  const auth = admin
    ? {
        req: {
          headers: {
            authorization: 'Bearer ' + server.sourceToken,
            origin: server.source.supabaseUrl,
            host: new globalThis.URL(server.source.supabaseUrl).host,
            'x-forwarded-proto': 'http'
          }
        },
        res: {
          setHeader() {},
          status() {
            return this;
          },
          json() {}
        }
      }
    : { token: server.sourceToken };
  if (!live && isIsolatedTextFeature(featureKey)) {
    if (action !== 'prepare' || server.apiKey || b.sourceHash !== null)
      throw Error('AI_ACCESS_DENIED');
    const remaining = scope.prepareDeadlineMs - Date.now();
    if (remaining <= 0) throw Error('AI_EXECUTION_INTERRUPTED');
    let timer;
    try {
      return await Promise.race([
        (async () => {
          const { requestHash } = await createOfflineConnectedReview(
            readers
          ).prepare(request, auth);
          await verifyScope();
          return {
            featureKey,
            operationId: b.operationId,
            sourceHash: requestHash
          };
        })(),
        new Promise((_, reject) => {
          timer = globalThis.setTimeout(
            () => reject(Error('AI_EXECUTION_INTERRUPTED')),
            remaining
          );
        })
      ]);
    } finally {
      globalThis.clearTimeout(timer);
    }
  }
  const runtime = live
    ? createLocalAnalyticsExecution({ ...options, apiKey: server.apiKey })
    : createLocalEvidenceExecution(options, JSON.stringify(answer));
  if (action === 'prepare') {
    const prepared = await runtime.prepare(request, auth);
    if (b.sourceHash !== null && b.sourceHash !== prepared.sourceHash)
      throw Error('AI_REVIEW_REQUEST_HASH');
    return prepared;
  }
  return runtime.execute(request, auth, {
    sourceHash,
    operationId,
    isCurrent: () => !server.signal?.aborted,
    signal: server.signal
  });
}

function localClients({ accountingServiceKey }) {
  const local = 'http://127.0.0.1:58293',
    accounting = 'https://wmlzjgvxgoyrovdhbqbg.supabase.co';
  const client = (base, key, token) =>
    createClient(base, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
      },
      global: {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
        fetch: (url, options) => {
          const dst = new globalThis.URL(url);
          if (dst.origin !== base) throw Error('AI_ACCESS_DENIED');
          if (base === local) {
            // Dedicated GoTrue and PostgREST ports on loopback, without a public proxy.
            if (dst.pathname.startsWith('/rest/v1/')) dst.port = '58294';
            else if (!dst.pathname.startsWith('/auth/v1/'))
              throw Error('AI_ACCESS_DENIED');
            dst.pathname = dst.pathname.replace(/^\/(auth|rest)\/v1/, '');
          }
          return globalThis.fetch(dst, {
            ...options,
            redirect: 'error',
            signal: globalThis.AbortSignal.timeout(TEXT_TIMING.dbMs)
          });
        }
      }
    });
  const financialService = client(accounting, accountingServiceKey);

  return { client, local, accounting, financialService };
}

// Server process only. No HTTP handler and no caller-supplied prompt.
export async function runOperatorImage(server, action) {
  const {
    sourceToken,
    financialToken,
    sourceKey,
    sourceServiceKey,
    accountingKey,
    accountingServiceKey,
    quote,
    providerApproval,
    reviewImage,
    signal,
    novelId,
    operationId,
    sourceHash,
    apiKey
  } = server;
  const keys = [
    sourceKey,
    sourceServiceKey,
    accountingKey,
    accountingServiceKey
  ];
  if (
    !['prepare', 'execute'].includes(action) ||
    !signal ||
    signal.aborted ||
    typeof reviewImage !== 'function' ||
    !keys.every((k) => typeof k === 'string' && k.length >= 20) ||
    new Set(keys).size !== 4 ||
    !accountingKey.startsWith('sb_publishable_') ||
    !accountingServiceKey.startsWith('sb_secret_') ||
    (action === 'execute' && !apiKey?.startsWith('sk-proj-'))
  )
    throw Error('AI_ACCESS_DENIED');
  const { client, local, accounting, financialService } = localClients({
    accountingServiceKey
  });
  const git = (...args) =>
    execFileSync('git', args, { encoding: 'utf8' }).trim();
  const sha = git('rev-parse', 'HEAD');
  const current = () =>
    !signal.aborted &&
    sha === git('rev-parse', 'HEAD') &&
    !git(
      'status',
      '--porcelain',
      '--',
      'api',
      'tests/helpers/local-six-host.mjs',
      'novelight-ai-review-result.js',
      'package.json',
      'package-lock.json'
    );
  if (!current()) throw Error('UNPINNED_HOST');
  const selection = {
    novelId,
    purpose: 'illustration',
    brief:
      'Original fictional illustration. One adult lighthouse keeper aged 35 in a yellow coat holding a lantern on the left, blue lighthouse on the right, dusk sea, watercolor, no text or logos.',
    rightsConfirmed: true
  };
  const featureKey = 'art-generation';
  const d = createLocalImageDelegation({
    sha,
    sourceToken,
    financialToken,
    financialService,
    source: client(local, sourceKey, sourceToken),
    sourceService: client(local, sourceServiceKey),
    financial: client(accounting, accountingKey, financialToken),
    financialActorIds: [TEXT_CARRIED_RESERVATION.actorId]
  });
  const resolveScope = async () => {
    const b = await d.verify({
      featureKey,
      selection,
      action,
      operationId,
      sourceHash
    });
    if (
      b.operationId !== operationId ||
      !current() ||
      Date.parse(b.expiresAt) - Date.now() < 15000
    )
      throw Error('AI_ACCESS_DENIED');
    return {
      principal: { id: b.financialActorId },
      workId: b.financialWorkId,
      sourceWorkId: b.sourceWorkId
    };
  };
  const ownerReader = createTextReaders({
    author: d.source,
    admin: d.sourceService,
    checkSession: d.checkSourceSession,
    env: {}
  }).owner;
  const artReview = createOfflineArtReview({ ownerReader, reviewImage });
  const verify = createExistingClaimVerifier({
    serviceClient: financialService,
    trial: false
  });
  await resolveScope();
  if (
    action === 'execute' &&
    Date.parse(d.binding.expiresAt) - Date.now() < 180000
  )
    throw Error('AI_ACCESS_DENIED');
  const api = createImageExecution({
    fetchImpl: globalThis.fetch,
    enabled: action === 'execute',
    adoptionApproved: action === 'execute',
    env: { ...process.env, SUPABASE_URL: accounting },
    quote,
    providerApproval,
    artReview,
    resolveScope,
    authorize: async () => {
      await resolveScope();
      return true;
    },
    verifyDispatch: async ({ principal, workId, requestHash }) => {
      await resolveScope();
      if (Date.parse(d.binding.expiresAt) - Date.now() < 120000) return false;
      return verify({
        kind: LOCAL_ANALYTICS,
        actorId: principal.id,
        workId,
        requestHash,
        featureKey,
        capMicros: 250000000
      });
    },
    serviceClient: financialService,
    apiKey
  });
  const auth = { token: sourceToken };
  if (action === 'prepare') return api.prepare(selection, auth);
  const result = await api.execute({
    selection,
    auth,
    operationId,
    sourceHash,
    isCurrent: current,
    signal
  });
  return imageCandidateForScreen(result.reviewed);
}
