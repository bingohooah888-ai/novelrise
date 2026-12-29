// Local server only. No key, session identifier or receipt is sent to the browser.
import { aiReviewCode } from '../api/_lib/ai/context.js';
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
    result = await localTextResult(
      feature,
      () =>
        executeOwnerText({
          ...host,
          service,
          continuation,
          fixtureContents,
          feature,
          sessionKey: key,
          confirmedOperation: grant.operation_id,
          signal
        }),
      async (result) => {
        await check();
        return localCoverPreview(host.client, result, signal);
      }
    );
  }
  return reconcileLocalResult({ result, grant, state, ledger, check });
}

// A rejected answer cannot be rendered or retried. Report a charge only
// through the same authenticated, reconciled return path as a valid result.
export async function localTextResult(feature, execute, preview) {
  let reviewed;
  try {
    reviewed = await execute();
  } catch (error) {
    const code = aiReviewCode(error);
    if (!code?.startsWith('AI_RESPONSE_')) throw error;
    return { reviewRejected: true, reviewCode: code };
  }
  const display = ownerReviewText(feature, reviewed);
  if (feature === 'thumbnail-coordinator' && preview)
    return { display, preview: await preview(reviewed.result) };
  return { display };
}
export async function reconcileLocalResult({
  result,
  grant,
  state,
  ledger,
  check
}) {
  const feature = grant.feature_key,
    digest = grant.source_hash,
    image = feature === 'art-generation';
  if (result.reviewRejected) await check();
  const after = await ledger(grant);
  guard(
    after.requests.has(grant.request_hash) &&
      after.requests.size === state.requests.size + 1 &&
      after.counts.get(feature) === grant.ordinal &&
      after.remaining < state.remaining &&
      (image
        ? result.remaining === after.remaining
        : result.reviewRejected === true || !!result.display)
  );
  await check();
  return {
    ...result,
    featureKey: feature,
    sourceHash: digest,
    remainingNanoUsd: after.remaining
  };
}

// Optional preview only. Never follow an asset URL from the database or the model.
export async function localCoverPreview(
  client,
  result,
  signal,
  request = fetch
) {
  try {
    const stop = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
    const picks = result.selections;
    guard(
      client.supabaseUrl === STAGING &&
        result.kind === 'official_material_candidates' &&
        result.templateKey === 'book-v1' &&
        picks.length >= 2 &&
        picks.length <= 5
    );
    const active = (table, fields) =>
      client
        .from(table)
        .select(fields)
        .eq('template_key', 'book-v1')
        .eq('availability_status', 'active');
    const [{ data: template, error }, { data: rows, error: failed }] =
      await Promise.all([
        active(
          'novel_thumbnail_templates',
          'template_key,canvas_width,canvas_height,cover_quad_space,base_book_source_width,base_book_source_height,cover_top_left_x,cover_top_left_y,cover_top_right_x,cover_top_right_y,cover_bottom_right_x,cover_bottom_right_y,cover_bottom_left_x,cover_bottom_left_y'
        )
          .abortSignal(stop)
          .maybeSingle(),
        active('novel_thumbnail_assets', 'id,layer_type,storage_path,label')
          .in(
            'id',
            picks.map((p) => p.assetId)
          )
          .abortSignal(stop)
      ]);
    guard(
      !error &&
        !failed &&
        template?.template_key === 'book-v1' &&
        Number(template.canvas_width) === 1086 &&
        Number(template.canvas_height) === 1448 &&
        rows?.length === picks.length
    );
    const paths = picks.map(({ layer, assetId }) => {
      const row = rows.find((r) => r.id === assetId && r.layer_type === layer);
      guard(
        /^official\/[0-9a-f-]{36}\.(png|jpe?g|webp)$/i.test(row?.storage_path)
      );
      return row.storage_path;
    });
    const assets = await Promise.all(
      paths.map(async (path, i) => {
        const response = await request(
          STAGING + '/storage/v1/object/public/novel-thumbnails/' + path,
          { signal: stop, redirect: 'error', cache: 'no-store' }
        );
        const mime = response.headers.get('content-type')?.split(';')[0];
        const size = Number(response.headers.get('content-length'));
        guard(
          response.ok &&
            ['image/png', 'image/jpeg', 'image/webp'].includes(mime) &&
            size > 0 &&
            size <= 5242880
        );
        const bytes = Buffer.from(await response.arrayBuffer());
        guard(bytes.length === size);
        const label = rows.find((row) => row.id === picks[i].assetId).label;
        return {
          id: picks[i].layer,
          label:
            typeof label === 'string' && /[ぁ-んァ-ン一-龠]/u.test(label)
              ? label.slice(0, 80)
              : '',
          image_url: 'data:' + mime + ';base64,' + bytes.toString('base64')
        };
      })
    );
    return { template, assets };
  } catch {
    return null;
  }
}
