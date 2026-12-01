// Verification-only sequencing. Never imported by the application or Provider.
// Validated text stays in process memory; the writer receives closed metadata.
import { createHash } from 'node:crypto';
import { QUALITY_RUBRICS } from '../fixtures/ai-quality-cases.mjs';

const digest = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
const reasons = new Set([
  'REFERENCE_MATCH',
  'REVIEW_CONFIRMED',
  'POSITIVE_MISSED',
  'FALSE_POSITIVE_OR_WRONG_FACT',
  'UNSUPPORTED_CLAIM',
  'INCOMPLETE_REVIEW'
]);

export function pinQualityPlan({
  featureKey,
  caseId,
  inputHash,
  sourceHash,
  synthetic = false
}) {
  const rubric = QUALITY_RUBRICS[featureKey];
  if (
    !rubric ||
    caseId !== rubric.inputCase ||
    !/^[a-f0-9]{64}$/.test(inputHash || '') ||
    !/^[a-f0-9]{64}$/.test(sourceHash || '')
  )
    throw Error('QUALITY_PLAN_REQUIRED_BEFORE_GENERATION');
  return Object.freeze({
    featureKey,
    caseId,
    inputHash,
    sourceHash,
    synthetic,
    rubricHash: digest(rubric),
    checks: rubric.checks,
    positiveRequired: rubric.positiveRequired
  });
}

function countCandidates(result) {
  for (const name of [
    'items',
    'selections',
    'hypotheses',
    'excerpts',
    'groups',
    'counts'
  ]) {
    if (Array.isArray(result?.[name])) return result[name].length;
  }
  if (typeof result?.reply === 'string' && result.reply.trim()) return 1;
  if (
    result?.kind === 'author_period_observations' &&
    result.current &&
    result.previous
  )
    return 1;
  return 0;
}

// validate -> display -> semantic review -> allowlisted durable record -> erase
// -> completion decision. Finance remains the host's existing responsibility.
// Cancellation always erases, even if recording fails; it can never earn PASS.
export async function reviewBeforeErase({
  plan,
  operationId,
  validate,
  display,
  assess,
  record,
  erase,
  isCurrent,
  technicalReady = false,
  reviewTimeoutMs = 60000
}) {
  if (
    !Object.isFrozen(plan) ||
    plan.rubricHash !== digest(QUALITY_RUBRICS[plan.featureKey]) ||
    !/^[a-f0-9-]{36}$/.test(operationId || '') ||
    ![validate, display, assess, record, erase].every(
      (f) => typeof f === 'function'
    ) ||
    (!plan.synthetic && typeof isCurrent !== 'function') ||
    !Number.isSafeInteger(reviewTimeoutMs) ||
    reviewTimeoutMs < 1 ||
    reviewTimeoutMs > 120000
  )
    throw Error('QUALITY_REVIEW_NOT_CONFIGURED');
  let result = null,
    evidence = null,
    recorded = false,
    cleared = false,
    timer;
  const abort = new globalThis.AbortController();
  let stage = 'validator';
  try {
    result = await validate();
    if (result?.kind !== QUALITY_RUBRICS[plan.featureKey].kind)
      throw Error('VALIDATOR_RESULT_MISMATCH');
    stage = 'display';
    if ((await display(result)) !== true) throw Error('DISPLAY_NOT_CONFIRMED');
    stage = 'quality';
    const count = countCandidates(result);
    const assessment = await Promise.race([
      Promise.resolve().then(() =>
        assess(result, { plan, signal: abort.signal })
      ),
      new Promise((_, reject) => {
        timer = globalThis.setTimeout(
          () => reject(Error('QUALITY_REVIEW_TIMEOUT')),
          reviewTimeoutMs
        );
      })
    ]).finally(() => globalThis.clearTimeout(timer));
    const permittedMethod = plan.synthetic
      ? ['synthetic-reference', 'reviewer']
      : ['reviewer'];
    if (
      !assessment ||
      !permittedMethod.includes(assessment.method) ||
      !reasons.has(assessment.reason) ||
      !assessment.checks ||
      Object.keys(assessment.checks).length !== plan.checks.length ||
      !plan.checks.every((k) =>
        ['PASS', 'FAIL', 'UNPROVEN'].includes(assessment.checks[k])
      )
    )
      throw Error('QUALITY_REVIEW_INCOMPLETE');
    if (isCurrent && (await isCurrent()) !== true)
      throw Error('QUALITY_SCOPE_CHANGED');
    // Do not persist assessment notes, answer text, claims or arbitrary keys.
    const checks = Object.fromEntries(
      plan.checks.map((k) => [k, assessment.checks[k]])
    );
    const positive = !plan.positiveRequired || count > 0;
    const verdict =
      !positive || Object.values(checks).includes('FAIL')
        ? 'FAIL'
        : Object.values(checks).every((x) => x === 'PASS')
          ? 'PASS'
          : 'UNPROVEN';
    if (
      (assessment.method === 'reviewer' &&
        assessment.reason === 'REFERENCE_MATCH') ||
      (verdict === 'PASS' &&
        !['REFERENCE_MATCH', 'REVIEW_CONFIRMED'].includes(assessment.reason))
    )
      throw Error('QUALITY_VERDICT_REASON_MISMATCH');
    evidence = {
      featureKey: plan.featureKey,
      caseId: plan.caseId,
      inputHash: plan.inputHash,
      sourceHash: plan.sourceHash,
      operationId,
      rubricHash: plan.rubricHash,
      answerHash: digest(result),
      method: assessment.method,
      checks,
      candidateCount: count,
      reason: positive ? assessment.reason : 'POSITIVE_MISSED',
      verdict,
      synthetic: plan.synthetic,
      reviewedAt: new Date().toISOString()
    };
    stage = 'record';
    const ack = await record(
      Object.freeze({
        ...evidence,
        phase: 'quality',
        erased: false,
        formalComplete: false
      })
    );
    if (ack !== true) throw Error('QUALITY_RECORD_NOT_CONFIRMED');
    recorded = true;
  } catch {
    // Fixed stage names only: never propagate a raw exception/provider body.
    evidence = {
      featureKey: plan.featureKey,
      caseId: plan.caseId,
      operationId,
      sourceHash: plan.sourceHash,
      inputHash: plan.inputHash,
      rubricHash: plan.rubricHash,
      verdict: 'UNPROVEN',
      reason: 'INCOMPLETE_REVIEW',
      failedStage: stage,
      synthetic: plan.synthetic
    };
    try {
      recorded =
        (await record(
          Object.freeze({
            ...evidence,
            phase: 'quality',
            erased: false,
            formalComplete: false
          })
        )) === true;
    } catch {
      recorded = false;
    }
  } finally {
    abort.abort();
    globalThis.clearTimeout(timer);
    try {
      cleared = (await erase()) === true;
    } catch {
      cleared = false;
    }
    result = null;
  }
  const formalComplete =
    !plan.synthetic &&
    technicalReady === true &&
    recorded &&
    cleared &&
    evidence.verdict === 'PASS';
  const final = Object.freeze({
    ...evidence,
    phase: 'completion',
    erased: cleared,
    completedAt: new Date().toISOString(),
    formalComplete,
    executionQualityPass: recorded && cleared && evidence.verdict === 'PASS'
  });
  try {
    if ((await record(final)) !== true)
      return {
        verdict: 'UNPROVEN',
        formalComplete: false,
        erased: cleared,
        failedStage: 'completion-record'
      };
  } catch {
    return {
      verdict: 'UNPROVEN',
      formalComplete: false,
      erased: cleared,
      failedStage: 'completion-record'
    };
  }
  return final;
}
