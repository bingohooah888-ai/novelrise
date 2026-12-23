import test from 'node:test';
import { URL } from 'node:url';
import { ownerReviewText } from '../scripts/owner-trial-hub.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { catalog, ownerRequest } from '../scripts/owner-trial-hub.mjs';
import { checkWindow, executeOwnerText } from '../scripts/owner-trial-text.mjs';
import { ANALYTICS_PROJECT } from '../api/_lib/ai/isolated-text-delegation.js';
import {
  operationHash,
  LOCAL_DRAFT
} from '../api/_lib/ai/prepublish-trial-provider.js';

test('desktop choices agree with existing page contracts and SQL allowlist', () => {
  const rows = catalog();
  const sql = readFileSync(
    new URL(
      '../reports/sql/novelight_ai_owner_hub_STAGING_PROPOSAL.sql',
      import.meta.url
    ),
    'utf8'
  );
  const list = sql
    .match(/if p_feature_key not in \(([^)]+)\)/)[1]
    .match(/[a-z-]+/g);
  assert.deepEqual(
    list.sort(),
    rows
      .filter((r) => r.input)
      .map((r) => r.key)
      .sort()
  );
  assert.equal(new Set(rows.map((r) => r.screen)).size, 11);
  for (const row of rows) {
    assert.match(
      readFileSync(new URL('../' + row.screen, import.meta.url), 'utf8'),
      /novelight-ai-review-result\.js/
    );
    if (row.input)
      assert.equal(
        ownerRequest(row.key).selection.novelId,
        String(LOCAL_DRAFT.workId)
      );
    else assert.throws(() => ownerRequest(row.key));
  }
  assert.equal(globalThis.NovelightAiReviewResult.screenFor('arbitrary'), null);
});
test('time, feature, operation, work and candidate are fixed independently of UI', () => {
  const actor = 'aaaaaaaa-aaaa-4111-8111-aaaaaaaaaaaa',
    op = 'bbbbbbbb-bbbb-4222-8222-bbbbbbbbbbbb',
    sha = 'a'.repeat(40),
    now = Date.now();
  const grant = {
    target: 'local-owner-text-v1',
    feature_key: 'work-analysis',
    actor_id: actor,
    sha,
    operation_id: op,
    request_hash: operationHash(actor, op),
    work_id: LOCAL_DRAFT.workId,
    episode_id: LOCAL_DRAFT.episodeId,
    cap_micros: 250000000,
    provider_project_id: ANALYTICS_PROJECT,
    provider_prerequisites_verified: true,
    model: 'gpt-5.6-luna',
    usage_checked_at: new Date(now).toISOString(),
    issued_at: new Date(now).toISOString(),
    expires_at: new Date(now + 600000).toISOString()
  };
  const run = (g, t = now) => checkWindow(g, 'work-analysis', sha, t);
  assert.equal(run(grant).featureKey, 'work-analysis');
  for (const delta of [
    { target: 'local-prepublish-v1' },
    { sha: 'b'.repeat(40) },
    { feature_key: 'novel-bible' },
    { work_id: 0 },
    { request_hash: 'c'.repeat(64) },
    { provider_prerequisites_verified: false },
    { expires_at: new Date(now + 600001).toISOString() }
  ])
    assert.throws(() => run({ ...grant, ...delta }));
  assert.throws(() => run(grant, now + 600000));
  assert.throws(() => run(grant, now - 1));
});
test('desktop renders the same approved candidate fields and notices as NOVELIGHT', () => {
  const feature = 'title-synopsis-ab';
  const envelope = {
    featureKey: feature,
    result: {
      kind: 'metadata_drafts',
      items: [
        { title: '架空作品', description: 'あらすじ', prompt: 'never print' }
      ]
    }
  };
  const display = ownerReviewText(feature, envelope);
  assert.match(display, /架空作品/);
  assert.match(display, /実際のA\/Bテストは開始しません/);
  assert.doesNotMatch(display, /never print/);
  assert.throws(() => ownerReviewText('novel-bible', envelope));
});
test('default OFF denies before storage, login or provider access', async () => {
  let accessed = false;
  const service = {
    get supabaseUrl() {
      accessed = true;
      throw Error('unexpected');
    }
  };
  await assert.rejects(executeOwnerText({ service }), /OWNER_TEXT_STOP/);
  assert.equal(accessed, false);
});
