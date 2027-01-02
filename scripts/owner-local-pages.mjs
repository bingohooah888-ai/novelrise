// Loopback only. No provider, trial grant, write proxy or general file server.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { STAGING } from '../api/_lib/ai/prepublish-trial.js';
import {
  LOCAL_DRAFT,
  TEXT_CARRIED_RESERVATION as carry
} from '../api/_lib/ai/prepublish-trial-provider.js';
import { evaluateOwnerSessionEvidence } from '../api/_lib/ai/owner-session-evidence.js';
import {
  pages,
  pageInputs,
  resolveLocalInput,
  ownerWindow,
  prepareLocalInput,
  isLocalAggregate
} from './owner-local-access.mjs';
import {
  catalog,
  reconcile,
  openOwnerInputs,
  ownerRequest
} from './owner-trial-hub.mjs';
import {
  evaluationItems,
  evaluationMode,
  evaluationRequest
} from './owner-local-evaluation.mjs';
import { continueBalance, checkCapacity } from './owner-local-budget.mjs';
import { checkCoverBalance } from './owner-trial-cover.mjs';

const ensure = (ok) => {
  if (!ok) throw Error('LOCAL_STOP');
};
const notes = pages.find((p) => p.screen === 'story-notes.html').href;
const read = (name) => readFileSync(new URL('../' + name, import.meta.url));
const keys = new Set(
  catalog()
    .filter((r) => r.screen === 'story-notes.html' && r.input)
    .map((r) => r.key)
);

// The old paid launcher deliberately stops at its pre-cover baseline.
export async function balance(service, actor, expectedScope = null) {
  const [rows, scope, settings, totals] = await Promise.all([
    service
      .from('novelight_ai_usage_requests')
      .select(
        'id,actor_id,work_id,feature_key,request_hash,status,ceiling_micros,dispatch_claimed,charged_micros,settled_at,trial_receipt',
        { count: 'exact' }
      )
      .or('actor_id.eq.' + actor + ',id.eq.' + carry.id)
      .order('created_at')
      .limit(1000),
    service.rpc('novelight_ai_trial_scope'),
    service
      .from('novelight_ai_runtime_settings')
      .select(
        'enabled,user_day_cap_micros,user_month_cap_micros,global_day_cap_micros,global_month_cap_micros'
      )
      .eq('singleton', 1)
      .single(),
    service
      .from('novelight_ai_usage_requests')
      .select('status,charged_micros,ceiling_micros', { count: 'exact' })
      .limit(1000)
  ]);
  ensure(
    [rows, scope, settings, totals].every((q) => !q.error) &&
      (expectedScope === null ||
        (expectedScope.target === 'local-owner-continuation-v1' &&
          expectedScope.actor_id === actor)) &&
      isDeepStrictEqual(scope.data, expectedScope) &&
      settings.data.enabled === false &&
      Object.keys(settings.data).length === 5 &&
      Object.entries(settings.data).every(
        ([k, v]) => k === 'enabled' || v === 0
      ) &&
      rows.count >= 34 &&
      rows.count === rows.data.length &&
      totals.count === rows.count + 70 &&
      totals.data.length === totals.count &&
      totals.data.filter((r) => r.status === 'reserved').length === 1
  );
  const all = rows.data.filter((r) => r.actor_id === actor);
  const mine = all.slice(0, 33);
  const state = reconcile(
    actor,
    rows.data.find((r) => r.id === carry.id),
    mine.filter((r) => r.feature_key !== 'art-generation')
  );
  checkCoverBalance(state);
  const image = mine.at(-1),
    r = image.trial_receipt;
  ensure(
    mine.length === 33 &&
      image.feature_key === 'art-generation' &&
      image.work_id === LOCAL_DRAFT.workId &&
      image.status === 'settled' &&
      image.settled_at &&
      image.dispatch_claimed === true &&
      image.ceiling_micros === 250000000 &&
      r.outcome === 'terminal_receipt' &&
      r.provider === 'openai' &&
      r.serviceTier === 'standard' &&
      r.model === 'gpt-image-2.5-sunburst-2026-09-08' &&
      r.inputTokens === 64 &&
      r.outputTokens === 196
  );
  const debit = r.inputTokens * 5000 + r.outputTokens * 30000;
  ensure(image.charged_micros === Math.ceil((debit * 231) / 1000));
  state.remaining -= debit;
  state.prior += debit;
  state.totalMicros += image.charged_micros;
  state.used.add('art-generation');
  const ledger = continueBalance(state, actor, mine, all.slice(33));
  ensure(
    totals.data.reduce((a, x) => {
      const cost =
        x.status === 'reserved' ? x.ceiling_micros : x.charged_micros;
      ensure(
        ['reserved', 'settled'].includes(x.status) &&
          Number.isSafeInteger(cost) &&
          cost >= 0
      );
      return a + cost;
    }, 0) === ledger.totalMicros
  );
  return ledger;
}

export function allowedInput(body) {
  return (
    keys.has(body?.featureKey) &&
    isDeepStrictEqual(body, ownerRequest(body.featureKey))
  );
}

// Capture eligibility before latching STOP. No output crosses a revoked session.
export function checkLocalDelivery(output, windowAccess, active, stop) {
  const allowed = active() && (stop || windowAccess.active());
  if (output.reviewRejected === true) {
    windowAccess.halt();
    console.log(
      JSON.stringify({ settled: true, reviewCode: output.reviewCode })
    );
  }
  ensure(allowed);
}
async function input(
  {
    service,
    pub,
    options,
    ownerMatches,
    windowAccess,
    textRun,
    continuationKey,
    imageOnly
  },
  actor,
  token,
  body,
  active,
  expiresAt,
  signal
) {
  const at = Date.now(),
    tick = performance.now();
  const start = isDeepStrictEqual(body, { action: 'start-text' });
  const access = isDeepStrictEqual(body, { action: 'operator-access' });
  const listing =
    body?.action === 'page-inputs' &&
    isDeepStrictEqual(body, { action: 'page-inputs', screen: body.screen });
  const stop = isDeepStrictEqual(body, { action: 'stop' });
  ensure(active());
  const paid = body?.action === 'confirm-paid';
  if (paid)
    ensure(
      !isLocalAggregate(body.featureKey) &&
        textRun &&
        continuationKey &&
        imageOnly === (body.featureKey === 'art-generation')
    );
  const request =
    start || access || listing || stop || paid
      ? null
      : evaluationMode
        ? evaluationRequest(body, pageInputs(body.screen))
        : allowedInput(body)
          ? body
          : resolveLocalInput(body);
  const client = createClient(STAGING, pub, {
    ...options,
    global: { ...options.global, headers: { Authorization: 'Bearer ' + token } }
  });
  const sessionActive = async (sid) => {
    const result = await service.rpc('novelight_ai_session_exists', {
      p_actor_id: actor,
      p_session_id: sid
    });
    return !result.error && result.data === true;
  };
  const authorize = async () => {
    ensure(active());
    const [u, c] = await Promise.all([
      client.auth.getUser(token),
      client.auth.getClaims(token)
    ]);
    const user = u.data?.user,
      claims = c.data?.claims;
    ensure(
      !u.error &&
        !c.error &&
        ownerMatches(user) &&
        user.id === actor &&
        claims.iss === STAGING + '/auth/v1' &&
        claims.sub === actor &&
        (await sessionActive(claims.session_id)) &&
        evaluateOwnerSessionEvidence({
          actorId: actor,
          claims,
          sessionRow: { id: claims.session_id, user_id: actor },
          epochSeconds: Math.floor(Date.now() / 1000)
        })?.active &&
        active()
    );
    return { user, sessionId: claims.session_id, exp: claims.exp };
  };
  if (stop) {
    windowAccess.stop(await authorize());
    return { stopped: true };
  }
  const nonce = randomUUID();
  if (paid) {
    const { executeLocal } = await import('./owner-local-execute.mjs');
    try {
      if (textRun) {
        ensure(textRun.active());
        const first = await authorize();
        const state = await balance(service, actor);
        const pending = windowAccess.prepared(
          first,
          state,
          body.featureKey,
          body.sourceHash
        );
        const operation = await textRun.operation(
          first,
          state,
          body.featureKey,
          body.sourceHash,
          pending.request.selection?.rightsConfirmed
        );
        service = operation.service;
      }
      const result = await executeLocal({
        host: {
          actor,
          client,
          nonce,
          authorize,
          active: () =>
            active() && windowAccess.active() && (!textRun || textRun.active()),
          sessionActive: async () => {
            await authorize();
            return true;
          }
        },
        service,
        access: windowAccess,
        ledger: (scope) => balance(service, actor, scope),
        body,
        key: continuationKey,
        signal
      });
      textRun.settled(result);
      return { ...result, attempts: textRun?.attempts };
    } catch (error) {
      windowAccess.halt();
      throw error;
    }
  }
  const ctx = await openOwnerInputs({
    client,
    actor,
    nonce,
    active,
    authorize,
    ledger: () => balance(service, actor),
    sessionActive: () => sessionActive(ctx.first.sessionId)
  });
  ensure(ctx.plan.enabled === false && !ctx.plan.alternatives.length);
  windowAccess.verify(ctx.first, ctx.state);

  if (start) {
    ensure(
      textRun &&
        continuationKey &&
        !textRun.end &&
        ctx.first.exp * 1000 > at + 90000
    );
    await ctx.check();
    await textRun.start(ctx.first, ctx.state, at, tick);
    await ctx.check();
    ensure(active() && windowAccess.active());
    console.log(JSON.stringify({ started: true, until: textRun.end }));
    return { aiEnabled: false, started: true };
  }
  if (listing) {
    await ctx.check();
    windowAccess.verify(ctx.first, ctx.state);
    return {
      screen: body.screen,
      inputs: (evaluationMode
        ? evaluationItems(pageInputs(body.screen))
        : pageInputs(body.screen)
      ).map((item) => ({
        ...item,
        aggregate: isLocalAggregate(item.key),
        capacity:
          isLocalAggregate(item.key) || checkCapacity(ctx.state, item.key)
      })),
      remainingNanoUsd: ctx.state.remaining,
      aiEnabled: false
    };
  }
  if (access) {
    await ctx.check();
    if (textRun)
      console.log(
        JSON.stringify({
          authenticated: true,
          ledgerBase: {
            remaining: ctx.state.remaining,
            totalMicros: ctx.state.totalMicros,
            counts: Object.fromEntries(ctx.state.counts)
          },
          sessionPin: createHash('sha256')
            .update(ctx.first.sessionId)
            .digest('hex')
        })
      );
    return {
      operatorInput: true,
      aiEnabled: false,
      expiresAt,
      remainingNanoUsd: ctx.state.remaining
    };
  }
  let aggregateDisplay, insufficient;
  const sourceHash = await windowAccess.prepare(
    ctx.first,
    ctx.state,
    request,
    async () => {
      const prepared = await prepareLocalInput(request, {
        ctx,
        nonce,
        service,
        active
      });
      aggregateDisplay = prepared.aggregateDisplay;
      insufficient = prepared.insufficient;
      return prepared;
    }
  );
  if (isLocalAggregate(request.featureKey)) {
    await ctx.check();
    windowAccess.verify(ctx.first, ctx.state);
    ensure(active() && aggregateDisplay);
    return {
      featureKey: request.featureKey,
      sourceHash,
      aiEnabled: false,
      mayRequest: false,
      aggregateDisplay
    };
  }
  if (insufficient) {
    await ctx.check();
    windowAccess.verify(ctx.first, ctx.state);
    ensure(active());
    return {
      featureKey: request.featureKey,
      sourceHash,
      aiEnabled: false,
      mayRequest: false,
      insufficient,
      ...(allowedInput(body) ? { selection: body.selection } : {})
    };
  }
  const mayRequest = Boolean(
    continuationKey &&
    textRun?.permits(ctx.state, request.featureKey) &&
    imageOnly === (request.featureKey === 'art-generation') &&
    checkCapacity(ctx.state, request.featureKey)
  );
  if (mayRequest)
    console.log(
      JSON.stringify({
        feature: request.featureKey,
        sourceHash,
        ordinal: (ctx.state.counts.get(request.featureKey) || 0) + 1
      })
    );
  return {
    mayRequest,
    featureKey: request.featureKey,
    sourceHash,
    aiEnabled: false,
    ...(allowedInput(body) ? { selection: body.selection } : {})
  };
}

// Use the original page and its existing AI placement. Do not load shared
// admin readers, write handlers, redirects, analytics or third-party scripts.
export function localPage(name) {
  ensure(
    pages.some((p) => p.screen === name) &&
      (evaluationMode || name !== 'story-notes.html')
  );
  // Accept only the repository templates' literal script delimiters.
  // Reject unexpected markup. CSP independently permits only the two
  // explicitly inserted external scripts on these read-only pages.
  const [first, ...blocks] = read(name).toString('utf8').split('<script');
  const template = [
    first,
    ...blocks.map((block) => {
      const pair = block.split('</script>');
      ensure(pair.length === 2 && /^[\s>]/.test(block));
      return pair[1];
    })
  ].join(' ');
  ensure(
    !/<\/?script|<base\b|<meta[^>]*http-equiv|\snonce\s*=/i.test(template)
  );
  const html = template.replace(
    /<\/body>/i,
    '<script src="/assets/vendor/supabase-js-2.112.3.js"></script>' +
      (name === 'novel-edit.html'
        ? '<script src="/novelight-thumbnail-composer.js"></script>'
        : '') +
      '<script src="/local-owner.js"></script></body>'
  );
  ensure(
    html.includes('data-novelight-ai-review-host') &&
      html.includes('/local-owner.js')
  );
  return html;
}

function assets() {
  const files = new Map();
  for (const name of ['login.html', ...pages.map((p) => p.screen)]) {
    const local =
      name !== 'login.html' && (evaluationMode || name !== 'story-notes.html');
    const html = local
      ? localPage(name)
      : read(name)
          .toString('utf8')
          .replace(
            '<script src="novelight-client.js"></script>',
            '<script src="/local-owner.js"></script><script src="novelight-client.js"></script>'
          )
          .replace(
            'window.location.href=redirectTarget;',
            'window.location.replace(' + JSON.stringify(notes) + ');'
          )
          .replaceAll('https://fiepaguycecrredwrcwx.supabase.co', STAGING);
    ensure(
      html.includes('src="/local-owner.js"') &&
        !html.includes('window.location.href=redirectTarget;')
    );
    files.set('/' + name, html);
    for (const [, path] of html.matchAll(
      /(?:src|href)="\/?([\w/.-]+\.(?:js|css|webp|ico))(?:\?[^"]*)?"/g
    )) {
      ensure(!path.includes('..'));
      if (
        path !== 'local-owner.js' &&
        (!local ||
          path.endsWith('.css') ||
          path === 'novelight-thumbnail-composer.js' ||
          path === 'assets/vendor/supabase-js-2.112.3.js')
      )
        files.set('/' + path, read(path));
    }
  }
  for (const path of [
    'assets/author-backgrounds/author-bg-03.webp',
    'assets/novelight-header-logo-approved-20260928.webp',
    ...['gold', 'silver', 'bronze'].map(
      (t) => 'assets/scout-record/light-seed/light_seed_' + t + '.png'
    ),
    'assets/author-room/author-room-sidebar-background.webp',
    'assets/author-room/novelight-author-room-logo.webp',
    'novelight-scout-title-toast.js',
    'novelight-episode-number-entry-visibility.js'
  ]) {
    files.set('/' + path, read(path));
  }
  files.set('/local-owner.js', read('scripts/owner-local-browser.js'));
  return files;
}

export async function serveOwnerPages(config) {
  const { service, ownerIdMatches, pub } = config;
  if (evaluationMode)
    ensure(!config.imageOnly && (!config.continuationKey || config.textRun));
  const draft = await service
    .from('novels')
    .select('user_id')
    .eq('id', LOCAL_DRAFT.workId)
    .eq('status', 'draft')
    .single();
  ensure(!draft.error && ownerIdMatches(draft.data.user_id) && keys.size === 7);
  const actor = draft.data.user_id;
  await balance(service, actor);
  const files = assets();
  const preparation = Math.floor(Date.now() / 1000) + 1800;
  const { textRun } = config;
  const until = () =>
    textRun?.end ? Math.floor(textRun.end / 1000) : preparation;
  const windowAccess = ownerWindow(actor, until);
  let timer;
  const armTimer = () => {
    clearTimeout(timer);
    timer = setTimeout(
      () => {
        windowAccess.halt();
        server.close();
      },
      Math.max(0, until() * 1000 - Date.now())
    );
  };
  let origin,
    busy = false;
  const server = createServer(
    { maxHeaderSize: 16384, requestTimeout: 10000 },
    async (req, res) => {
      const send = (code, data = {}) => {
        res.writeHead(code, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(data));
      };
      const expiresAt = until();
      const nonce = randomUUID();
      const isolated = pages.some(
        (p) => p.href === req.url && (evaluationMode || p.href !== notes)
      );
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; script-src " +
          (isolated ? '' : "'self' ") +
          "'nonce-" +
          nonce +
          "'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' " +
          STAGING +
          "; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
      );
      try {
        ensure(
          req.headers.host === origin.slice(7) &&
            req.url.startsWith('/') &&
            !req.url.startsWith('//') &&
            (!req.headers.origin || req.headers.origin === origin) &&
            ((req.method === 'GET' &&
              req.url === '/login.html' &&
              req.headers['sec-fetch-mode'] === 'navigate' &&
              req.headers['sec-fetch-dest'] === 'document') ||
              [undefined, 'same-origin', 'none'].includes(
                req.headers['sec-fetch-site']
              )) &&
            Date.now() < expiresAt * 1000
        );
        const url = new URL(req.url, origin);
        ensure(url.origin === origin);
        if (req.method === 'GET') {
          if (req.url === '/api/staging-environment-facts')
            return send(200, {
              runtime: 'owner-loopback',
              operatorInput: true,
              aiTextExecutionEnabled: false,
              supabase: { url: STAGING }
            });
          if (req.url === '/api/staging-browser-config')
            return send(200, {
              supabaseUrl: STAGING,
              supabasePublishableKey: pub,
              pages,
              continuation: !!config.continuationKey || !!textRun,
              evaluationMode,
              storageId: preparation,
              textWindow: !!textRun,
              started: !!textRun?.end,
              attempts: textRun?.attempts,
              limit: textRun?.limit,
              remaining: textRun?.remaining,
              floor: textRun?.floor,
              imageOnly: !!config.imageOnly,
              expiresAt
            });
          if (!files.has(url.pathname)) return send(404);
          if (url.pathname.endsWith('.html') && url.pathname !== '/login.html')
            ensure(pages.some((p) => p.href === req.url));
          if (url.pathname === '/login.html')
            ensure(
              req.url === '/login.html' ||
                req.url ===
                  '/login.html?redirect=' + encodeURIComponent(notes.slice(1))
            );
          const type = {
            js: 'text/javascript',
            css: 'text/css',
            html: 'text/html',
            png: 'image/png',
            webp: 'image/webp',
            ico: 'image/x-icon'
          }[url.pathname.split('.').pop()];
          res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
          const content = files.get(url.pathname);
          return res.end(
            type === 'text/html'
              ? isolated
                ? content.replaceAll(
                    '<script src="',
                    '<script nonce="' + nonce + '" src="'
                  )
                : content.replaceAll(
                    '<script>',
                    '<script nonce="' + nonce + '">'
                  )
              : content
          );
        }
        if (req.method !== 'POST' || req.url !== '/api/ai-input-preview')
          return send(404);
        ensure(
          req.headers.origin === origin &&
            req.headers['x-novelight-input-preview'] === '1' &&
            req.headers['content-type'] === 'application/json' &&
            Number(req.headers['content-length']) <= 2048
        );
        const token = /^Bearer ([\w.-]{16,4096})$/.exec(
          req.headers.authorization || ''
        )?.[1];
        if (!token) return send(401);
        let raw = '';
        for await (const chunk of req) {
          raw += chunk;
          ensure(raw.length <= 2048);
        }
        const body = JSON.parse(raw);
        const stop = isDeepStrictEqual(body, { action: 'stop' });
        ensure(stop || !busy);
        if (!stop) busy = true;
        try {
          const paid = body?.action === 'confirm-paid';
          const deadline = Math.min(
            expiresAt * 1000,
            Date.now() + (paid ? 165000 : 15000)
          );
          const disconnect = new AbortController();
          res.once('close', () => disconnect.abort());
          const active = () =>
            !res.destroyed && !req.aborted && Date.now() < deadline;
          const output = await input(
            { ...config, windowAccess },
            actor,
            token,
            body,
            active,
            expiresAt,
            AbortSignal.any([
              disconnect.signal,
              AbortSignal.timeout(Math.max(1, deadline - Date.now()))
            ])
          );
          checkLocalDelivery(output, windowAccess, active, stop);
          if (output.started) armTimer();
          send(200, output);
          if (stop || !windowAccess.active()) server.close();
        } finally {
          if (!stop) busy = false;
        }
      } catch {
        if (!res.headersSent && !res.destroyed) send(403);
        if (!windowAccess.active() && server.listening) server.close();
      }
    }
  );
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      origin = 'http://127.0.0.1:' + server.address().port;
      resolve();
    });
  });
  console.log(
    JSON.stringify({
      origin,
      expiresAt: preparation,
      runPin: textRun?.pin,
      mode:
        config.continuationKey || textRun
          ? 'separate-approval-required'
          : 'input-only'
    })
  );
  await new Promise((resolve) => {
    armTimer();
    server.once('close', () => {
      clearTimeout(timer);
      resolve();
    });
  });
  return { status: 'closed' };
}
