import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { AI_TEXT_CONTRACTS } from '../api/_lib/ai/offline-connected-review.js';
import {
  prepareOfflineEvidencePrompt,
  reviewOfflineEvidenceResponse
} from '../api/_lib/ai/offline-evidence-review.js';
import {
  QUALITY_RUBRICS,
  QUALITY_INPUTS,
  STORY_BODY,
  storyInput,
  POSITIVE_RESPONSES,
  FALSE_POSITIVE_RESPONSES,
  assessPositiveReference
} from './fixtures/ai-quality-cases.mjs';
import {
  pinQualityPlan,
  reviewBeforeErase
} from './helpers/ai-quality-review.mjs';

const sha = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
const operationId = '11111111-1111-4111-8111-111111111111';
const features = Object.keys(POSITIVE_RESPONSES);
function prepared(featureKey, synthetic = true) {
  const input = storyInput();
  const p = prepareOfflineEvidencePrompt(featureKey, input);
  const plan = pinQualityPlan({
    featureKey,
    caseId: QUALITY_RUBRICS[featureKey].inputCase,
    inputHash: sha(input),
    sourceHash: p.requestHash,
    synthetic
  });
  return {
    input,
    plan,
    validate: (output) =>
      reviewOfflineEvidenceResponse(featureKey, input, {
        requestHash: p.requestHash,
        modelText: JSON.stringify(output)
      })
  };
}
function flow(featureKey, output = POSITIVE_RESPONSES[featureKey], extra = {}) {
  const f = prepared(featureKey),
    stages = [],
    records = [];
  return {
    stages,
    records,
    options: {
      plan: f.plan,
      operationId,
      technicalReady: true,
      validate: async () => {
        stages.push('validator');
        return f.validate(output);
      },
      display: async () => {
        stages.push('display');
        return true;
      },
      assess: async (result) => {
        stages.push('quality');
        return assessPositiveReference(featureKey, result);
      },
      record: async (metadata) => {
        stages.push(metadata.phase === 'quality' ? 'record' : 'completion');
        records.push(globalThis.structuredClone(metadata));
        return true;
      },
      erase: async () => {
        stages.push('erase');
        return true;
      },
      ...extra
    }
  };
}

test('quality requirements cover exactly 32 real output contracts; expectations are fixed before generation', () => {
  assert.deepEqual(
    Object.keys(QUALITY_RUBRICS).sort(),
    Object.keys(AI_TEXT_CONTRACTS).sort()
  );
  assert.equal(Object.keys(QUALITY_RUBRICS).length, 32);
  for (const [key, rubric] of Object.entries(QUALITY_RUBRICS)) {
    assert.equal(rubric.kind, AI_TEXT_CONTRACTS[key].kind);
    assert.ok(rubric.inputCase.length > 0);
    assert.ok(QUALITY_INPUTS[rubric.inputCase]);
    for (const k of ['expected', 'allowed', 'criticalFailure'])
      assert.ok(rubric[k].length > 5);
    assert.equal(rubric.positiveRequired, true);
    assert.equal(rubric.checks.length, 5);
  }
  assert.throws(() => pinQualityPlan({ featureKey: 'prepublish-check' }));
});

for (const featureKey of features) {
  test(
    featureKey +
      ': real prompt/validator -> positive quality -> durable metadata -> erase; no synthetic formal credit',
    async () => {
      const f = flow(featureKey);
      const r = await reviewBeforeErase(f.options);
      assert.equal(r.verdict, 'PASS');
      assert.equal(r.executionQualityPass, true);
      assert.equal(r.formalComplete, false); // Synthetic answers never count as AI completion.
      assert.deepEqual(f.stages, [
        'validator',
        'display',
        'quality',
        'record',
        'erase',
        'completion'
      ]);
      assert.ok(f.records[0].answerHash);
      assert.equal(f.records[0].erased, false);
      const saved = JSON.stringify(f.records);
      assert.ok(!saved.includes(STORY_BODY));
      assert.ok(
        !saved.includes(POSITIVE_RESPONSES[featureKey].items[0].observation)
      );
      assert.doesNotMatch(
        saved,
        /modelText|access_token|rawAnswer|replacement|\"quote\"/
      );
    }
  );
  test(
    featureKey +
      ': structurally valid false positive and empty findings fail semantic acceptance',
    async () => {
      const f = flow(featureKey, FALSE_POSITIVE_RESPONSES[featureKey]);
      const r = await reviewBeforeErase(f.options);
      assert.equal(r.verdict, 'FAIL');
      assert.equal(r.formalComplete, false);
      assert.ok(f.stages.includes('quality')); // The existing validator accepted this wrong inference.
      assert.equal(r.reason, 'FALSE_POSITIVE_OR_WRONG_FACT');
      const empty = flow(featureKey, { items: [] });
      const e = await reviewBeforeErase(empty.options);
      assert.equal(e.verdict, 'FAIL');
      assert.equal(e.reason, 'POSITIVE_MISSED');
    }
  );
}

test('right quotations with a wrong semantic observation cannot pass the reference oracle', async () => {
  const wrong = globalThis.structuredClone(
    POSITIVE_RESPONSES['character-consistency']
  );
  wrong.items[0].observation = '年齢は一貫しているため問題ありません。';
  const f = flow('character-consistency', wrong);
  const r = await reviewBeforeErase(f.options);
  assert.equal(r.verdict, 'FAIL');
});

test('new positive cases can use an owner-only draft without changing an existing published episode', () => {
  for (const featureKey of features) {
    const input = storyInput();
    input.episodes[0].status = 'draft';
    input.episodes[0].publiclyVisible = false;
    const p = prepareOfflineEvidencePrompt(featureKey, input);
    const result = reviewOfflineEvidenceResponse(featureKey, input, {
      requestHash: p.requestHash,
      modelText: JSON.stringify(POSITIVE_RESPONSES[featureKey])
    });
    assert.equal(
      assessPositiveReference(featureKey, result).reason,
      'REFERENCE_MATCH'
    );
  }
});

test('zero findings cannot be converted to quality PASS by a reviewer', async () => {
  const f = flow(
    'prepublish-check',
    { items: [] },
    {
      assess: async () => ({
        method: 'synthetic-reference',
        reason: 'REFERENCE_MATCH',
        checks: Object.fromEntries(
          QUALITY_RUBRICS['prepublish-check'].checks.map((k) => [k, 'PASS'])
        )
      })
    }
  );
  const r = await reviewBeforeErase(f.options);
  assert.equal(r.verdict, 'FAIL');
  assert.equal(r.reason, 'POSITIVE_MISSED');
});

test('review error/timeout/partial verdict never logs raw errors and always clears', async () => {
  for (const assess of [
    async () => {
      throw Error('secret JWT raw answer');
    },
    async () => new Promise(() => {}),
    async () => ({
      method: 'synthetic-reference',
      reason: 'REFERENCE_MATCH',
      checks: {}
    })
  ]) {
    const f = flow('prepublish-check', undefined, {
      assess,
      reviewTimeoutMs: 10
    });
    const r = await reviewBeforeErase(f.options);
    assert.equal(r.verdict, 'UNPROVEN');
    assert.equal(r.formalComplete, false);
    assert.equal(r.erased, true);
    assert.doesNotMatch(JSON.stringify(f.records), /secret|JWT|raw answer/);
  }
});

test('recording failure cannot retain text or award completion', async () => {
  let erased = 0;
  const f = flow('prepublish-check', undefined, {
    record: async () => {
      throw Error('disk failure');
    },
    erase: async () => {
      erased++;
      return true;
    }
  });
  const r = await reviewBeforeErase(f.options);
  assert.equal(erased, 1);
  assert.equal(r.formalComplete, false);
  assert.equal(r.verdict, 'UNPROVEN');
});

test('missing clear confirmation prevents completion after a complete quality review', async () => {
  const f = flow('prepublish-check', undefined, { erase: async () => false });
  const r = await reviewBeforeErase(f.options);
  assert.equal(r.executionQualityPass, false);
  assert.equal(r.formalComplete, false);
});

test('a synthetic reference judgment is rejected for live output; arbitrary assessment fields are never persisted', async () => {
  const f = flow('prepublish-check');
  f.options.plan = prepared('prepublish-check', false).plan;
  f.options.isCurrent = async () => true;
  const r = await reviewBeforeErase(f.options);
  assert.equal(r.verdict, 'UNPROVEN');
  assert.equal(r.formalComplete, false);
  const g = flow('prepublish-check', undefined, {
    assess: async (result) => ({
      ...assessPositiveReference('prepublish-check', result),
      rawAnswer: 'never persist this',
      token: 'never persist that'
    })
  });
  await reviewBeforeErase(g.options);
  assert.doesNotMatch(
    JSON.stringify(g.records),
    /never persist|rawAnswer|token/
  );
});

test('scope changes during evaluation are cleared and cannot earn quality credit', async () => {
  const f = flow('prepublish-check', undefined, {
    isCurrent: async () => false
  });
  const r = await reviewBeforeErase(f.options);
  assert.equal(r.verdict, 'UNPROVEN');
  assert.equal(r.erased, true);
  assert.equal(r.formalComplete, false);
});

test('a contradictory pass decision and failure reason cannot award completion', async () => {
  const f = flow('prepublish-check', undefined, {
    assess: async (result) => ({
      ...assessPositiveReference('prepublish-check', result),
      reason: 'POSITIVE_MISSED'
    })
  });
  const r = await reviewBeforeErase(f.options);
  assert.equal(r.verdict, 'UNPROVEN');
  assert.equal(r.formalComplete, false);
});
