// Local server only. No key, session identifier or receipt is sent to the browser.
import { isDeepStrictEqual } from 'node:util';
import { checkContinuation } from './owner-local-budget.mjs';
import { executeOwnerText, sessionSha } from './owner-trial-text.mjs';
import { ownerReviewText, fixtureRole } from './owner-trial-hub.mjs';
import { verifyFixtureAnchor } from './owner-trial-fixtures.mjs';
import { runCover } from './owner-trial-cover.mjs';
import { STAGING } from '../api/_lib/ai/prepublish-trial.js';

function guard(ok) {
  if (!ok) throw Error('LOCAL_EXECUTION_STOP');
}

export async function executeLocal({
  host,
  service,
  access,
  ledger,
  body,
  key,
  signal
}) {
  const { featureKey: feature, sourceHash: digest } = body;
  const image = feature === 'art-generation';
  guard(
    service.supabaseUrl === STAGING &&
      host.client.supabaseUrl === STAGING &&
      typeof key === 'string' &&
      /^sk-proj-/.test(key) &&
      isDeepStrictEqual(body, {
        action: 'confirm-paid',
        featureKey: feature,
        sourceHash: digest,
        confirmed: true
      }) &&
      /^[a-f0-9]{64}$/.test(digest) &&
      host.active()
  );
  const sha = sessionSha(image);
  const first = await host.authorize();
  const { data: grant, error } = await service.rpc('novelight_ai_trial_scope');
  guard(
    !error &&
      grant?.target === 'local-owner-continuation-v1' &&
      grant.actor_id === first.user.id &&
      grant.session_id === first.sessionId &&
      grant.sha === sha &&
      grant.feature_key === feature &&
      grant.source_hash === digest
  );
  const state = await ledger(grant);
  const pending = access.prepared(first, state, feature, digest);
  const check = async () => {
    const identity = await host.authorize();
    access.verify(identity, state);
    checkContinuation(grant, identity, state, sha, feature, digest, Date.now());
    guard(host.active() && !signal.aborted);
  };
  await check();
  const continuation = {
    ...pending,
    grant,
    state,
    check,
    access,
    ledger,
    signal
  };
  const role = fixtureRole(feature);
  guard(role ? grant.fixture_role === role : !grant.fixture_role);
  let result;
  if (image) {
    result = await runCover({
      host,
      first,
      service,
      grant,
      sha,
      key,
      continuation,
      selection: Object.freeze(pending.request.selection)
    });
  } else {
    const fixtureContents = role
      ? await verifyFixtureAnchor(service, grant)
      : undefined;
    const reviewed = await executeOwnerText({
      ...host,
      service,
      continuation,
      fixtureContents,
      feature,
      sessionKey: key,
      confirmedOperation: grant.operation_id,
      signal
    });
    result = { display: ownerReviewText(feature, reviewed) };
  }
  const after = await ledger(grant);
  guard(
    after.requests.has(grant.request_hash) &&
      after.requests.size === state.requests.size + 1 &&
      after.counts.get(feature) === grant.ordinal &&
      after.remaining < state.remaining &&
      (image ? result.remaining === after.remaining : !!result.display)
  );
  await check();
  return {
    ...result,
    featureKey: feature,
    sourceHash: digest,
    remainingNanoUsd: after.remaining
  };
}
