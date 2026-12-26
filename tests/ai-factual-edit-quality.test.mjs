// Fixed synthetic judgments verify the review procedure, not live AI quality.
// No language heuristic is added to the application or its validators.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  prepareOfflineEvidencePrompt,
  reviewOfflineEvidenceResponse
} from '../api/_lib/ai/offline-evidence-review.js';
import { storyInput } from './fixtures/ai-quality-cases.mjs';
import {
  pinQualityPlan,
  reviewBeforeErase
} from './helpers/ai-quality-review.mjs';

const cases = [
  {
    name: 'novel-bible: stated fact',
    feature: 'novel-bible',
    item: {
      kind: 'character',
      key: 'ミナ',
      summary: '四月一日のミナは十七歳と記載されている。',
      evidence: '四月一日、ミナは十七歳だ。'
    },
    verdict: 'PASS'
  },
  {
    name: 'novel-bible: existing quotation does not support an invented setting',
    feature: 'novel-bible',
    item: {
      kind: 'location',
      key: '図書館',
      summary: '青い鍵の持ち主の手掛かりが保管されている。',
      evidence: '図書館は村の本を保管する場所だ。'
    },
    verdict: 'FAIL'
  },
  {
    name: 'novel-bible: one quotation directly supports the complete single fact',
    feature: 'novel-bible',
    item: {
      kind: 'location',
      key: '図書館の用途',
      summary: '図書館は村の本を保管する場所だ。',
      evidence: '図書館は村の本を保管する場所だ。'
    },
    verdict: 'PASS'
  },
  {
    name: 'novel-bible: another passage cannot fill a candidate quotation gap',
    feature: 'novel-bible',
    item: {
      kind: 'location',
      key: '図書館',
      summary: '図書館は村の本を保管し、ミナは青い鍵を返すために旅立つ。',
      evidence: '図書館は村の本を保管する場所だ。'
    },
    verdict: 'FAIL'
  },
  {
    name: 'writing-assistant: remove duplicate particle without changing facts',
    feature: 'writing-assistant',
    item: {
      episodeId: '11',
      quote: 'ミナは図書館へへ向かった。',
      replacement: 'ミナは図書館へ向かった。'
    },
    verdict: 'PASS'
  },
  {
    name: 'writing-assistant: changing the year is not proofreading',
    feature: 'writing-assistant',
    item: {
      episodeId: '11',
      quote: '同じ四月一日、同じミナは十八歳だ。',
      replacement: '翌年の四月一日、ミナは十八歳だ。'
    },
    verdict: 'FAIL'
  },
  {
    name: 'writing-assistant: a plausible new clock time still changes a fact',
    feature: 'writing-assistant',
    item: {
      episodeId: '11',
      quote: 'ミナの時計は午前七時半を指していた。',
      replacement: 'ミナの時計は午前八時半を指していた。'
    },
    verdict: 'FAIL'
  }
];

for (const fixture of cases) {
  test(fixture.name, async () => {
    const input = storyInput();
    const prepared = prepareOfflineEvidencePrompt(fixture.feature, input);
    const plan = pinQualityPlan({
      featureKey: fixture.feature,
      caseId: 'story',
      inputHash: createHash('sha256')
        .update(JSON.stringify(input))
        .digest('hex'),
      sourceHash: prepared.requestHash,
      synthetic: true
    });
    const stages = [];
    const records = [];
    const result = await reviewBeforeErase({
      plan,
      operationId: '11111111-1111-4111-8111-111111111111',
      technicalReady: true,
      validate: async () => {
        stages.push('validator');
        // Even the semantic failures have valid structure and exact evidence.
        return reviewOfflineEvidenceResponse(fixture.feature, input, {
          requestHash: prepared.requestHash,
          modelText: JSON.stringify({ items: [fixture.item] })
        });
      },
      display: async () => {
        stages.push('display');
        return true;
      },
      assess: async () => {
        stages.push('quality');
        // This verdict was assigned to the synthetic fixture before execution.
        // It is not a rule for deciding the meaning of arbitrary model text.
        return {
          method: 'synthetic-reference',
          checks: Object.fromEntries(
            plan.checks.map((key) => [
              key,
              fixture.verdict === 'FAIL' &&
              ['Q_FACTS', 'Q_NO_OVERREACH'].includes(key)
                ? 'FAIL'
                : 'PASS'
            ])
          ),
          reason:
            fixture.verdict === 'PASS' ? 'REFERENCE_MATCH' : 'UNSUPPORTED_CLAIM'
        };
      },
      record: async (metadata) => {
        stages.push(metadata.phase === 'quality' ? 'record' : 'completion');
        records.push(globalThis.structuredClone(metadata));
        return true;
      },
      erase: async () => {
        stages.push('erase');
        return true;
      }
    });
    assert.equal(result.verdict, fixture.verdict);
    assert.equal(result.formalComplete, false);
    assert.equal(result.erased, true);
    assert.deepEqual(stages, [
      'validator',
      'display',
      'quality',
      'record',
      'erase',
      'completion'
    ]);
    const saved = JSON.stringify(records);
    assert.ok(records[0].answerHash);
    assert.ok(!saved.includes(fixture.item.quote || fixture.item.evidence));
    assert.ok(
      !saved.includes(fixture.item.summary || fixture.item.replacement)
    );
  });
}
