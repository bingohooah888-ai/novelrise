import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TEXT_BATCH_BUDGET as batch,
  TEXT_CARRIED_RESERVATION as carry,
  isCarriedTextReservation
} from '../api/_lib/ai/prepublish-trial-provider.js';
import {
  textFormalHostFixture,
  selections
} from './helpers/text-formal-host.mjs';

const oldRow = (patch = {}) => ({
  id: carry.id,
  actor_id: carry.actorId,
  feature_key: carry.featureKey,
  work_id: carry.workId,
  request_hash: carry.requestHash,
  ceiling_micros: batch.reservationMicros,
  charged_micros: 0,
  dispatch_claimed: true,
  status: 'reserved',
  ...patch
});
const request = {
  featureKey: 'title-synopsis-ab',
  selection: selections['title-synopsis-ab'],
  consent: true
};
async function execute(options) {
  const f = textFormalHostFixture({
    runtimeCapMicros: carry.runtimeCapMicros,
    ...options
  });
  const p = await f.handle({ action: 'prepare', ...request });
  assert.equal(p.status, 200);
  const r = await f.handle({
    action: 'execute',
    ...request,
    operationId: p.body.operationId,
    sourceHash: p.body.sourceHash
  });
  return { f, r };
}

test('carry-over budget proves old maximum + new batch + existing usage below 1.50USD', () => {
  assert.equal(
    carry.runtimeCapMicros,
    batch.maxRuntimeCapMicros + batch.reservationMicros
  );
  const priorMicros = BigInt(
    batch.maxRuntimeCapMicros - batch.reservationMicros
  );
  const newBatchMicroUSD =
    priorMicros / BigInt(batch.coefficientRatio) +
    BigInt(batch.providerHoldMicroUSD);
  assert.equal(newBatchMicroUSD, 900000n);
  const observedExistingMicroUSDUpper = 5100n; // Frozen official $0.00509885, rounded UP.
  assert.equal(
    newBatchMicroUSD +
      BigInt(batch.providerHoldMicroUSD) +
      observedExistingMicroUSDUpper,
    1420311n
  );
  assert.equal(
    BigInt(carry.historicalAllowanceMicroUSD),
    BigInt(carry.totalMicroUSD) -
      newBatchMicroUSD -
      BigInt(batch.providerHoldMicroUSD)
  );
  assert.ok(
    observedExistingMicroUSDUpper <= BigInt(carry.historicalAllowanceMicroUSD)
  );
  // Never derive the USD bound from the old internal 250JPY or assumed FX.
  assert.equal(batch.reservationMicros, 250000000);
});

for (const patch of [
  {},
  { status: 'settled', charged_micros: 0 },
  { status: 'settled', charged_micros: 236153629 },
  { status: 'settled', charged_micros: 250000000 }
])
  test(`formal host admits one new request with old ${patch.status || 'reserved'}/${patch.charged_micros || 0}, preserving old row`, async () => {
    const carriedReservation = oldRow(patch);
    const before = globalThis.structuredClone(carriedReservation);
    const { f, r } = await execute({ carriedReservation });
    assert.equal(r.status, 200);
    assert.equal(f.state.posts, 1);
    assert.equal(f.state.settlements, 1);
    assert.equal(f.state.ledger.status, 'settled');
    assert.deepEqual(carriedReservation, before);
  });

test('pre-send matching rejects absent, substituted or mutated carried reservation', async () => {
  for (const patch of [
    { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
    { actor_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
    { work_id: 6041 },
    { feature_key: 'writing-assistant' },
    { request_hash: 'f'.repeat(64) },
    { ceiling_micros: 249999999 },
    { dispatch_claimed: false },
    { status: 'unknown' },
    { charged_micros: -1 },
    { charged_micros: 250000001 }
  ]) {
    assert.equal(isCarriedTextReservation(oldRow(patch)), false);
    const { f, r } = await execute({ carriedReservation: oldRow(patch) });
    assert.equal(r.status, 503);
    assert.equal(f.state.posts, 0);
    assert.equal(f.state.ledger.status, 'reserved');
    assert.equal(f.state.settlements, 0);
  }
  const { f, r } = await execute({});
  assert.equal(r.status, 503);
  assert.equal(f.state.posts, 0);
});

test('another pending row, claimed or unclaimed, refuses Provider before POST', async () => {
  for (const dispatch_claimed of [false, true]) {
    const { f, r } = await execute({
      carriedReservation: oldRow(),
      otherPending: {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        status: 'reserved',
        dispatch_claimed
      }
    });
    assert.equal(r.status, 503);
    assert.equal(f.state.posts, 0);
    assert.equal(f.state.settlements, 0);
    assert.equal(f.state.ledger.status, 'reserved');
  }
});

test('mixed or excessive carry caps and STOP still refuse before POST', async () => {
  for (const options of [
    { runtimeCapMicros: carry.runtimeCapMicros + 1 },
    { runtimeCapMicros: carry.runtimeCapMicros - 1 },
    { mode: 'excess-batch-cap' },
    { mode: 'STOP-before-send' }
  ]) {
    const { f, r } = await execute({
      carriedReservation: oldRow(),
      ...options
    });
    assert.equal(r.status, 503);
    assert.equal(f.state.posts, 0);
    assert.equal(f.state.settlements, 0);
  }
});
