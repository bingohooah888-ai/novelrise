// No credentials or grants in the browser. The page chooses a key, never a reader or target.
import { isDeepStrictEqual } from 'node:util';
import { createHash, randomUUID } from 'node:crypto';
import { catalog, ownerRequest } from './owner-trial-hub.mjs';
import {
  fixtureRequest,
  fixtureSource,
  verifyFixtureAnchor
} from './owner-trial-fixtures.mjs';
import { coverSelection } from './owner-trial-cover.mjs';
import { createOfflineConnectedReview } from '../api/_lib/ai/offline-connected-review.js';
import { createOfflineArtReview } from '../api/_lib/ai/offline-art-review.js';
import { LOCAL_DRAFT } from '../api/_lib/ai/prepublish-trial-provider.js';

import { checkContinuation } from './owner-local-budget.mjs';

const guard = (value) => {
  if (!value) throw Error('LOCAL_ACCESS_DENIED');
};
const notes = 'story-notes.html';
const image = 'art-generation';
const labels = {
  'story-notes.html': '創作ノート',
  'episode-edit.html': '話の編集',
  'novel-edit.html': '作品編集',
  'analytics.html': 'アクセス分析',
  'novel.html': '作品コメント',
  'episode.html': '読書',
  'search.html': '作品検索',
  'admin-reports.html': '通報管理',
  'admin-inquiries.html': 'お問い合わせ',
  'admin-analytics.html': '詳細分析',
  'admin-trust-safety.html': 'Trust & Safety'
};
const rows = catalog();
const screens = new Map(rows.map((r) => [r.key, r]));
export const pages = Object.entries(labels).map(([screen, label]) => ({
  screen,
  label,
  href:
    '/' + screen + (screen === notes ? '?novel_id=' + LOCAL_DRAFT.workId : '')
}));
guard(
  screens.size === 33 && rows.every((r) => Object.hasOwn(labels, r.screen))
);
export function pageInputs(screen) {
  guard(Object.hasOwn(labels, screen));
  return rows
    .filter((r) => r.screen === screen)
    .map(({ key, label, fixture }) => ({
      key,
      label,
      fixture,
      rights: key === image,
      source: fixture
        ? '隔離された合成データのみ'
        : key === image
          ? '青い花と灯台。架空の風景。'
          : key === 'thumbnail-coordinator'
            ? '灯台のある村・book-v1（幻想）'
            : key === 'title-synopsis-ab'
              ? '灯台のある村・作品情報'
              : '灯台のある村・第1話'
    }));
}
export function resolveLocalInput(body) {
  const row = screens.get(body?.featureKey);
  guard(row && row.screen !== notes);
  const { key, screen, fixture } = row;
  const expected = { action: 'prepare-input', screen, featureKey: key };
  if (key === image) expected.rightsConfirmed = true;
  guard(isDeepStrictEqual(body, expected));
  if (fixture) return fixtureRequest(key);
  if (key === image)
    return { featureKey: key, selection: coverSelection(body.rightsConfirmed) };
  if (key === 'prepublish-check')
    return {
      featureKey: key,
      selection: ownerRequest('writing-assistant').selection
    };
  return ownerRequest(key);
}

// One local process binds to exactly one verified Auth session. A new launch
// starts a new read-only window; previous one-shot receipts never grant access.
export function ownerWindow(actor, expiresAt, now = Date.now) {
  const until = () =>
    typeof expiresAt === 'function' ? expiresAt() : expiresAt;
  const consumed = new Set();
  let session,
    pending,
    stopped = false,
    busy = false;
  const id = randomUUID();
  const verify = (identity, state) => {
    guard(
      !stopped &&
        now() < until() * 1000 &&
        identity.user.id === actor &&
        identity.sessionId &&
        (!session || session === identity.sessionId) &&
        Number.isSafeInteger(state.remaining) &&
        state.remaining >= 0 &&
        state.remaining <= 824468322 &&
        Number.isSafeInteger(state.prior) &&
        state.prior + state.remaining === 1495982900 &&
        state.used.size === 33 &&
        rows.every((r) => state.used.has(r.key))
    );
    session = identity.sessionId;
  };
  return {
    verify,
    halt() {
      stopped = true;
      pending = undefined;
    },
    active: () => !stopped && now() < until() * 1000,
    prepared(identity, state, key, digest) {
      verify(identity, state);
      guard(
        !busy && pending && pending.key === key && pending.digest === digest
      );
      return structuredClone(pending);
    },
    stop(identity) {
      guard(
        identity.user.id === actor &&
          !!session &&
          identity.sessionId === session
      );
      stopped = true;
      pending = undefined;
    },
    // Server only. A durable reservation and dispatch claim are still required.
    admit(identity, state, sha, grant) {
      verify(identity, state);
      guard(!busy && pending);
      const { key, digest } = pending;
      pending = undefined;
      const hash = checkContinuation(
        grant,
        identity,
        state,
        sha,
        key,
        digest,
        now()
      );
      const slot = key + '/' + grant.ordinal;
      guard(!consumed.has(hash) && !consumed.has(slot));
      consumed.add(hash);
      consumed.add(slot);
      return hash;
    },
    async prepare(identity, state, request, read) {
      verify(identity, state);
      guard(!busy && screens.has(request.featureKey));
      busy = true;
      pending = undefined;
      try {
        const result = await read();
        verify(identity, state);
        guard(/^[a-f0-9]{64}$/.test(result.requestHash));
        // A fresh handle pins this input. It grants no permission on its own.
        const digest = createHash('sha256')
          .update(
            JSON.stringify([
              id,
              session,
              request.featureKey,
              randomUUID(),
              result.requestHash
            ])
          )
          .digest('hex');
        pending = {
          key: request.featureKey,
          digest,
          request: structuredClone(request),
          inputHash: result.requestHash,
          synthetic: result.synthetic
        };
        return digest;
      } finally {
        busy = false;
      }
    }
  };
}

export async function prepareLocalInput(
  request,
  { ctx, nonce, service, active }
) {
  const key = request.featureKey;
  const row = screens.get(key);
  guard(active() && row);
  const check = () => guard(active());
  let result;
  const synthetic = row.fixture
    ? { actor: randomUUID(), binding: randomUUID(), nonce: randomUUID() }
    : undefined;
  if (key === image) {
    const art = createOfflineArtReview({
      ownerReader: ctx.owner,
      reviewImage: () => guard(false)
    });
    result = await art.prepare(request.selection, nonce);
  } else {
    const { readers, auth } = row.fixture
      ? fixtureSource(key, await verifyFixtureAnchor(service), check, synthetic)
      : { readers: { owner: ctx.owner }, auth: { token: nonce } };
    check();
    const flow = createOfflineConnectedReview(readers).openSession(
      request,
      auth,
      active
    );
    try {
      result = await flow.prepare();
    } finally {
      flow.close();
    }
  }
  check();
  await ctx.check();
  await ctx.fixture();
  check();
  return { requestHash: result.requestHash, synthetic };
}
