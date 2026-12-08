import assert from 'node:assert/strict';
import test from 'node:test';
import { createFormalCanonicalReader } from '../api/_lib/reader-reward/formal-canonical-reader.js';

const uid = '00000000-0000-4000-8000-000000000001';
const release = '2027-01-01T00:00:00.000Z';
const now = () => Date.parse('2027-04-01T00:00:00Z');
const verified = {
  cutoverVerifiedByTrustedServer: true,
  canonicalLedgerReconciled: true,
  formalReleaseAt: release
};
const wallet = {
  userId: uid,
  availablePoints: 52,
  exchangeEligiblePoints: 52,
  reservedPoints: 0,
  heldPoints: 0
};
function fixture({
  verification = verified,
  invalid = '0',
  negative = '0',
  anchor = release
} = {}) {
  const calls = [];
  const reader = createFormalCanonicalReader({
    stage1ReleaseAt: release,
    unitVerification: verification,
    now,
    query: async (sql, params) => {
      calls.push({ sql, params });
      assert.match(sql, /^select\s/i);
      assert.equal(params[0], uid);
      if (sql.includes('invalid_rows'))
        return { rows: [{ confirmed_points: '52', invalid_rows: invalid }] };
      if (sql.includes('scout_level_state'))
        return {
          rows: [
            {
              user_id: uid,
              current_level: '31',
              highest_level: '31',
              level_progress_xp: '20',
              review_anchor_at: anchor,
              last_review_end_at: null,
              revision: '1'
            }
          ]
        };
      if (sql.includes('scout_xp_ledger'))
        return { rows: [{ earned_xp: '100', negative_rows: negative }] };
      if (sql.includes('order by occurred_at'))
        return {
          rows: [
            {
              id: '00000000-0000-4000-8000-000000000002',
              point_kind: 'formal_read_reward',
              point_value: 2,
              status: 'confirmed',
              occurred_at: '2027-01-02T00:00:00Z'
            },
            {
              id: '00000000-0000-4000-8000-000000000003',
              point_kind: 'badge',
              point_value: 1,
              status: 'confirmed',
              occurred_at: '2026-12-01T00:00:00Z'
            }
          ]
        };
      throw new Error('Unexpected query');
    }
  });
  return { reader, calls };
}
test('Stage 1 does not accept a release timestamp as approval', async () => {
  const f = fixture({ verification: {} });
  await assert.rejects(
    f.reader.readCanonicalBalance(uid),
    /CUTOVER_UNVERIFIED/
  );
  assert.equal(f.calls.length, 0);
});
test('Stage 1 canonical balance and history are explicitly separated', async () => {
  const f = fixture();
  assert.equal(
    (await f.reader.assertWalletCoherent(uid, wallet)).confirmedPoints,
    52
  );
  assert.deepEqual(f.calls[0].params, [uid, release]);
  assert.deepEqual(
    (await f.reader.readCanonicalPointHistory(uid)).map((row) => [
      row.points,
      row.unitScope
    ]),
    [
      [2, 'formal'],
      [1, 'legacy_unverified']
    ]
  );
});
test('Stage 1 fails closed for a credit mismatch or a nonzero hold', async () => {
  await assert.rejects(
    fixture({ invalid: '1' }).reader.readCanonicalBalance(uid),
    /CREDIT_RECONCILIATION_REQUIRED/
  );
  await assert.rejects(
    fixture().reader.assertWalletCoherent(uid, { ...wallet, heldPoints: 1 }),
    /WALLET_RECONCILIATION_REQUIRED/
  );
});
test('Stage 1 defers maintenance, but still rejects negative XP and unreconciled anchors', async () => {
  const state = await fixture().reader.readFormalAccount(uid);
  assert.equal(state.level, 31);
  assert.equal(state.maintenanceDeferred, true);
  assert.equal(state.nextMaintenanceAt, null);
  await assert.rejects(
    fixture({ negative: '1' }).reader.readFormalAccount(uid),
    /ADJUSTMENT_REVIEW_PENDING/
  );
  await assert.rejects(
    fixture({ anchor: '2026-12-01T00:00:00Z' }).reader.readFormalAccount(uid),
    /ANCHOR_RECONCILIATION_REQUIRED/
  );
});
