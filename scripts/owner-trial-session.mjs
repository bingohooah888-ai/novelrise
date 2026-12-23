// Private child process. One authenticated owner, one short-lived scope.
// The desktop receives only choices, amounts and allowlisted review text.
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import {
  nextWindow,
  ownerRequest,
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

export function sessionPlan(state, grants, identity, sha, now) {
  const allowed = nextWindow(state).alternatives;
  guard(grants.length > 0 && grants.length <= 10);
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

export async function runOwnerSession({ service, scoped, lines, send, host }) {
  const sha = sessionSha(),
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
  const start = Date.now();
  let deadline = start + 600000;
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
  guard(keys.length > 0);
  await fresh();
  send({ status: 'authenticated', remaining: initial.remaining, sha });
  let key;
  try {
    const msg = await receive();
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
    deadline = Math.min(plan.expires, start + 600000);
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
        expires: deadline
      });
      send({ status: 'ready', ...gate.view() });
      const click = await receive();
      if (click.action === 'stop') return;
      const feature = gate.consume(click, Date.now());
      ownerRequest(feature);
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
