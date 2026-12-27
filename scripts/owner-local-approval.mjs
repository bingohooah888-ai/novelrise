import { budget, catalog } from './owner-trial-hub.mjs';
const keys = new Set(catalog().map((x) => x.key));
const art = 'art-generation';
const positive = (x) => Number.isSafeInteger(x) && x > 0;
const plain = (x) => x && Object.getPrototypeOf(x) === Object.prototype;
const ensure = (ok) => {
  if (!ok) throw Error('OWNER_APPROVAL_DENIED');
};
const fields = (x, names) =>
  plain(x) &&
  Object.keys(x).sort().join('|') === names.split(' ').sort().join('|') &&
  names.split(' ').every((k) => Object.hasOwn(x, k));
export const reserveFor = (mode) =>
  mode === 'image' ? 163840000 : budget.hold;

// Input comes only from the pinned Staging service scope. No browser overrides.
export function validateApproval(a) {
  ensure(fields(a, 'mode from until seconds uses cap features base image'));
  const image = a.mode === 'image',
    b = a.base;
  ensure(
    (image || a.mode === 'text') &&
      positive(a.from) &&
      positive(a.until) &&
      a.until > a.from &&
      a.until <= 8640000000000000 &&
      positive(a.seconds) &&
      a.seconds > 90 &&
      a.seconds <= 3600 &&
      positive(a.uses) &&
      a.uses <= 2147483647
  );
  ensure(
    fields(b, 'remaining totalMicros counts digest') &&
      positive(b.remaining) &&
      b.remaining <= 824468322 &&
      positive(b.totalMicros) &&
      typeof b.digest === 'string' &&
      /^[a-f0-9]{64}$/.test(b.digest) &&
      plain(b.counts) &&
      Object.entries(b.counts).every(([k, n]) => keys.has(k) && positive(n))
  );
  ensure(
    positive(a.cap) &&
      a.cap <= b.remaining &&
      a.cap >= reserveFor(a.mode) &&
      plain(a.features) &&
      Object.entries(a.features).every(
        ([k, n]) =>
          keys.has(k) && (k === art) === image && positive(n) && n <= a.uses
      ) &&
      Object.values(a.features).reduce((n, v) => n + v, 0) >= a.uses
  );
  // The existing full-ledger read refuses a truncated result.
  ensure(
    104 + Object.values(b.counts).reduce((sum, n) => sum + n, 0) + a.uses <=
      1000
  );
  if (image) {
    ensure(
      a.uses === 1 &&
        a.seconds > 600 &&
        fields(
          a.image,
          'paidContractVerified modelEntitlementVerified retentionAccepted adultOperatorOnly currencyQuoteVerified'
        ) &&
        Object.values(a.image).every((x) => x === true)
    );
  } else ensure(a.image === null);
  return a;
}
