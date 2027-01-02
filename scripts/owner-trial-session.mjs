// Private child process. One authenticated owner, one short-lived scope.
// The desktop receives only choices, amounts and allowlisted review text.
import { verifyFixtureAnchor } from './owner-trial-fixtures.mjs';
import { createOfflineArtReview } from '../api/_lib/ai/offline-art-review.js';
import {
  coverSelection,
  coverQuote,
  verifyCoverKey,
  checkCoverBalance,
  runCover
} from './owner-trial-cover.mjs';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import {
  nextWindow,
  openOwnerInputs,
  fixtureRole,
  ownerReviewText,
  readBudget
} from './owner-trial-hub.mjs';
import {
  checkWindow,
  executeOwnerText,
  sessionSha
} from './owner-trial-text.mjs';
import { TRIAL_TIMING } from '../api/_lib/ai/prepublish-trial.js';

const guard = (ok) => {
  if (!ok) throw Error('OWNER_SESSION_STOP');
};
const reserveTime = TRIAL_TIMING.totalMs + TRIAL_TIMING.cleanupMs;
const trialMs = 600000;

export function startGate(prepared, identity, sha, now) {
  const until = Date.parse(prepared?.start_by);
  const cover = prepared?.feature_key === 'art-generation';
  const ready = Date.parse(prepared?.prepared_at);
  guard(
    prepared?.target === 'owner-session-prepared' &&
      prepared.actor_id === identity.user.id &&
      prepared.session_id === identity.sessionId &&
      prepared.sha === sha &&
      /^[a-f0-9-]{36}$/.test(prepared.batch_id || '') &&
      until > now &&
      (cover ? ready <= now && until - ready === trialMs : until <= now + 60000)
  );
  let challenge = randomUUID();
  return {
    view: { status: 'prepared', challenge, until },
    consume(msg, at) {
      const expected = challenge;
      challenge = null;
      guard(
        expected &&
          msg.action === 'start' &&
          msg.challenge === expected &&
          at < until
      );
      return 'start-' + prepared.batch_id;
    }
  };
}

export function sessionPlan(state, grants, identity, sha, now) {
  const allowed = nextWindow(state).alternatives;
  guard(grants.length > 0 && grants.length <= allowed.length);
  const first = grants[0];
  const ids = new Set(),
    features = new Set();
  for (const g of grants) {
    checkWindow(g, g.feature_key, sha, now);
    guard(
      g.actor_id === identity.user.id &&
        g.session_id === identity.sessionId &&
        g.batch_id === first.batch_id &&
        /^[a-f0-9-]{36}$/.test(g.batch_id || '') &&
        g.issued_at === first.issued_at &&
        g.expires_at === first.expires_at &&
        g.usage_checked_at === first.usage_checked_at &&
        g.prior_nano_usd === state.prior &&
        g.remaining_nano_usd === state.remaining &&
        !ids.has(g.operation_id) &&
        !features.has(g.feature_key) &&
        allowed.includes(g.feature_key)
    );
    ids.add(g.operation_id);
    features.add(g.feature_key);
  }
  guard(Date.parse(first.expires_at) - now >= reserveTime);
  return Object.freeze({
    expires: Date.parse(first.expires_at),
    features: [...features],
    remaining: state.remaining
  });
}

// One in-flight operation. Only a fresh click against the last displayed
// balance is accepted. Any interrupted operation closes the entire session.
export function clickGate(plan) {
  let closed = false,
    challenge = randomUUID();
  return {
    view: () => ({ challenge, ...plan }),
    consume(msg, now) {
      guard(!closed);
      closed = true;
      guard(
        msg.action === 'run' &&
          msg.challenge === challenge &&
          plan.features.includes(msg.feature) &&
          now + reserveTime <= plan.expires
      );
      challenge = null;
      return msg.feature;
    }
  };
}

// Only a rights/input preview. Never return the prompt or a reusable capability.
export async function checkCoverRights(ownerReader, token, confirmed) {
  guard(confirmed === true);
  const art = createOfflineArtReview({
    ownerReader,
    reviewImage() {
      guard(false);
    }
  });
  await art.prepare(coverSelection(confirmed), token);
}
export async function runOwnerSession({ service, scoped, lines, send, host }) {
  const cover = process.env.NOVELIGHT_LOCAL_EVIDENCE === 'local-image-one-shot';
  const sha = sessionSha(cover),
    { actor, authorize, nonce, active } = host;
  const first = await authorize(nonce);
  const fresh = async () => {
    const current = await authorize(nonce);
    guard(
      active() &&
        current.user.id === actor &&
        first.user.id === actor &&
        first.sessionId &&
        current.sessionId === first.sessionId
    );
  };
  // Preparation has its own idle cutoff. It never grants execution.
  let deadline = Date.now() + trialMs;
  const receive = async () => {
    if (!active() || Date.now() >= deadline) return { action: 'stop' };
    let timer;
    try {
      const line = await Promise.race([
        lines.next(),
        new Promise((resolve) => {
          timer = globalThis.setInterval(() => {
            if (!active() || Date.now() >= deadline) resolve({ done: true });
          }, 200);
        })
      ]);
      if (line.done || !active() || Date.now() >= deadline)
        return { action: 'stop' };
      guard(line.value.length < 2048 && active() && Date.now() < deadline);
      return JSON.parse(line.value);
    } finally {
      globalThis.clearInterval(timer);
    }
  };
  const initial = await readBudget(service, actor);
  const keys = nextWindow(initial).alternatives;
  if (cover) checkCoverBalance(initial);
  else guard(keys.length > 0);
  const fixtureContents = keys.some(fixtureRole)
    ? Object.freeze(await verifyFixtureAnchor(service))
    : undefined;
  await fresh();
  send({
    status: cover ? 'rights' : 'authenticated',
    remaining: initial.remaining,
    sha
  });
  let key, selection;
  try {
    let msg = await receive();
    if (msg.action === 'stop') return;
    if (cover) guard(msg.action === 'cover-rights' && msg.confirmed === true);
    if (msg.action === 'cover-rights') {
      await fresh();
      const ctx = await openOwnerInputs({
        ...host,
        ledger: () => readBudget(service, actor)
      });
      guard(ctx.first.sessionId === first.sessionId);
      await checkCoverRights(ctx.owner, nonce, msg.confirmed);
      if (cover) selection = coverSelection(msg.confirmed);
      await fresh();
      guard(Date.now() < deadline);
      send({
        status: 'authenticated',
        remaining: initial.remaining,
        sha,
        cover,
        coverChecked: true
      });
      msg = await receive();
    }
    if (msg.action === 'stop') return;
    guard(
      msg.action === 'key' &&
        /^sk-proj-[A-Za-z0-9_-]{20,}$/.test(msg.value || '')
    );
    key = msg.value;
    msg.value = null;
    await fresh();
    const readScope = async (client) => {
      const r = await client.rpc('novelight_ai_trial_scope');
      guard(!r.error);
      return r.data;
    };
    // Only poll for the operator's disabled preparation marker. Never retry
    // a start, reservation or provider call. STOP and the login cutoff still win.
    let prepared = await readScope(service);
    while (prepared === null && active() && Date.now() < deadline) {
      await new Promise((resolve) => globalThis.setTimeout(resolve, 3000));
      if (!active() || Date.now() >= deadline) return;
      prepared = await readScope(service);
    }
    await fresh();
    const start = startGate(prepared, first, sha, Date.now());
    guard((prepared.feature_key === 'art-generation') === cover);
    const preparedState = await readBudget(service, actor, prepared);
    guard(Date.now() < deadline);
    if (cover) checkCoverBalance(preparedState);
    deadline = cover ? start.view.until : Math.min(deadline, start.view.until);
    guard(Date.now() < deadline);
    send({ ...start.view, until: deadline });
    const choice = await receive();
    if (choice.action === 'stop') return;
    await fresh();
    guard(Date.now() < deadline);
    const selector = start.consume(choice, Date.now());
    if (cover) {
      guard(sessionSha(true) === sha && active() && Date.now() < deadline);
      await verifyCoverKey(key);
      await fresh();
      checkCoverBalance(await readBudget(service, actor, prepared));
      guard(active() && Date.now() < deadline);
    }
    const started = await readScope(scoped(selector));
    guard(
      started?.target === 'owner-session-started' &&
        started.batch_id === prepared.batch_id &&
        Date.parse(started.expires_at) - Date.parse(started.issued_at) ===
          trialMs
    );
    deadline = Date.parse(started.expires_at);
    if (cover) {
      const client = scoped('art-generation');
      const grant = await readScope(client);
      coverQuote(grant, first, sha, Date.now());
      guard(
        grant?.batch_id === started.batch_id &&
          grant.prepared_at === prepared.prepared_at &&
          grant.start_by === prepared.start_by &&
          grant.issued_at === started.issued_at &&
          grant.expires_at === started.expires_at
      );
      const gate = clickGate({
        features: ['art-generation'],
        remaining: initial.remaining,
        lastStart: deadline - 150000,
        expires: deadline
      });
      guard(Date.now() <= deadline - 150000);
      send({ status: 'ready', ...gate.view() });
      const click = await receive();
      if (click.action === 'stop') return;
      guard(gate.consume(click, Date.now()) === 'art-generation');
      await fresh();
      const result = await runCover({
        selection,
        host,
        first,
        service: client,
        grant,
        sha,
        key
      });
      await fresh();
      guard(Date.now() < deadline);
      send({ status: 'cover', ...result });
      return;
    }
    const sessions = new Map(keys.map((k) => [k, scoped(k)]));
    const grants = (
      await Promise.all(
        keys.map(async (k) => {
          const g = await readScope(sessions.get(k));
          if (g?.target === 'local-owner-text-v1') {
            guard(k === g.feature_key);
            return g;
          }
          return null;
        })
      )
    ).filter(Boolean);
    const plan = sessionPlan(initial, grants, first, sha, Date.now());
    guard(plan.expires === deadline && grants[0].batch_id === started.batch_id);
    const marker = await readScope(service);
    guard(
      marker?.target === 'owner-session-locked' &&
        marker.batch_id === grants[0].batch_id
    );
    let state = await readBudget(service, actor, marker);
    guard(
      state.remaining === initial.remaining &&
        state.used.size === initial.used.size
    );
    while (active() && Date.now() + reserveTime <= deadline) {
      const available = nextWindow(state).alternatives;
      const features = plan.features.filter((k) => available.includes(k));
      if (!features.length) break;
      const gate = clickGate({
        features,
        remaining: state.remaining,
        lastStart: deadline - reserveTime,
        expires: deadline
      });
      send({ status: 'ready', ...gate.view() });
      const click = await receive();
      if (click.action === 'stop') return;
      const feature = gate.consume(click, Date.now());
      guard(available.includes(feature));
      await fresh();
      const client = sessions.get(feature);
      const expected = {
        ...grants.find((g) => g.feature_key === feature),
        prior_nano_usd: state.prior,
        remaining_nano_usd: state.remaining
      };
      guard(isDeepStrictEqual(expected, await readScope(client)));
      const reviewed = await executeOwnerText({
        ...host,
        service: client,
        fixtureContents,
        feature,
        confirmedOperation: expected.operation_id,
        sessionKey: key,
        signal: globalThis.AbortSignal.timeout(TRIAL_TIMING.totalMs)
      });
      const after = await readBudget(service, actor, marker);
      guard(
        after.used.has(feature) &&
          after.used.size === state.used.size + 1 &&
          [...state.used].every((k) => after.used.has(k)) &&
          after.remaining <= state.remaining
      );
      await fresh();
      state = after;
      send({
        status: 'result',
        feature,
        display: ownerReviewText(feature, reviewed),
        remaining: state.remaining
      });
    }
  } finally {
    key = null;
  }
}
