(function attachContestReaderTracker(global) {
  'use strict';

  const doc = global.document;
  if (!doc) return;
  const endpoint = '/api/november-contest-read';
  // Server accepts 8–45s intervals, capped at 15 credited seconds.
  const intervalMs = 11000;
  const inputs = ['scroll', 'wheel', 'touchmove', 'keydown'];
  const retryDelays = [2000, 5000];
  const recoverableReasons = new Set(['invalid_interval', 'invalid_sequence', 'session_expired']);
  let initialized = false;

  function report(stage, reason) {
    // Only bounded, fixed diagnostic codes; never log identity, cookies or tokens.
    global.console?.warn?.('NOVELIGHT contest reader:', stage, reason);
  }

  async function probeReady(episodeId) {
    const controller = new AbortController();
    const timeout = global.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await global.fetch('/api/november-contest-reader-ready?episode_id=' + encodeURIComponent(String(episodeId)), {
        method: 'GET', credentials: 'same-origin', cache: 'no-store', signal: controller.signal
      });
      if ([408, 502, 503, 504].includes(response.status)) throw new Error('temporary');
      if (!response.ok) { report('readiness', 'http_rejected'); return false; }
      const result = await response.json();
      return result?.enabled === true;
    } finally { global.clearTimeout(timeout); }
  }

  function visibleRatio(content) {
    const shared = global.NovelightReadingSettings?.contentProgress;
    if (typeof shared === 'function') return shared(content);
    const bounds = content.getBoundingClientRect();
    const height = Math.max(content.scrollHeight, bounds.height, 1);
    return Math.min(1, Math.max(0, (global.innerHeight - bounds.top) / height));
  }

  async function send(context, body) {
    const headers = { 'Content-Type': 'application/json' };
    if (context.session?.access_token) {
      headers.Authorization = 'Bearer ' + context.session.access_token;
    }
    const controller = new AbortController();
    const timeout = global.setTimeout(() => controller.abort(), 10000);
    try {
      const response = await global.fetch(endpoint, {
        method: 'POST', headers, body: JSON.stringify(body),
        credentials: 'same-origin', cache: 'no-store', signal: controller.signal
      });
      const result = await response.json().catch(() => null);
      if (response.ok && result && typeof result.ok === 'boolean') return result;
      if (response.ok) return { ok: false, transient: true };
      return {
        ok: false,
        transient: [408, 502, 503, 504].includes(response.status) &&
          !['CONTEST_READING_DISABLED', 'GUEST_ISSUANCE_UNAVAILABLE'].includes(result?.error)
      };
    } finally {
      global.clearTimeout(timeout);
    }
  }

  function mount(context) {
    if (initialized || !context?.unlocked || context.isAuthor || !context.content) return;
    const episodeId = Number(context.episode?.id);
    if (!Number.isSafeInteger(episodeId) || episodeId <= 0) return;
    initialized = true;
    if (context.authReady === false) { report('auth', 'session_unavailable'); return; }
    let ready = context.readinessChecked === true;
    let readinessRunning = false;
    let readinessAttempts = 0;
    let mode = '';
    let sessionId = null;
    let sequence = 0;
    let progress = 0;
    let interaction = Boolean(context.initialInteraction);
    let engaged = interaction;
    let eligibleInterval = false;
    let speaking = Boolean(context.initialSpeaking);
    let ttsEnded = false;
    let disabled = false;
    let suspended = false;
    let linkChecked = !context.session?.access_token;
    let activeRequest = false;
    let generation = 0;
    let timer = null;
    let retryTimer = null;
    let retries = 0;

    function reset() {
      generation += 1;
      ttsEnded = false;
      sessionId = null;
      sequence = 0;
      progress = 0;
      eligibleInterval = false;
      activeRequest = false;
      if (timer !== null) global.clearInterval(timer);
      if (retryTimer !== null) global.clearTimeout(retryTimer);
      timer = retryTimer = null;
    }

    function stop() {
      disabled = true;
      reset();
    }

    async function checkReadiness() {
      if (ready || readinessRunning || disabled || suspended || global.navigator?.onLine === false) return;
      readinessRunning = true;
      try {
        while (!disabled && !suspended && readinessAttempts < 3) {
          readinessAttempts += 1;
          try {
            ready = await probeReady(episodeId);
            if (!ready) { stop(); return; } // Ineligible pages remain silent.
            if (!disabled && !suspended) void begin(speaking ? 'tts' : 'scroll');
            return;
          } catch {
            if (readinessAttempts >= 3) { report('readiness', 'retry_exhausted'); stop(); return; }
            await new Promise(resolve => global.setTimeout(resolve, readinessAttempts === 1 ? 1000 : 3000));
          }
        }
      } finally { readinessRunning = false; }
    }

    function recover() {
      if (ttsEnded) { reset(); speaking = false; return; }
      reset();
      if (disabled || suspended || doc.visibilityState !== 'visible' ||
          global.navigator?.onLine === false) return;
      if (retries >= retryDelays.length) { report('session', 'retry_exhausted'); return stop(); }
      retryTimer = global.setTimeout(() => {
        retryTimer = null;
        void begin(speaking ? 'tts' : 'scroll');
      }, retryDelays[retries++]);
    }

    async function beat() {
      if (disabled || suspended || !sessionId || activeRequest || doc.visibilityState !== 'visible' ||
          (mode === 'tts' && !speaking) || (mode === 'scroll' && speaking)) return;
      // A session now starts only after engagement, so the first full interval
      // is eligible without counting any pre-engagement time.
      const current = generation;
      activeRequest = true;
      const next = sequence + 1;
      const engagementAtBeat = mode === 'tts' ? speaking : engaged;
      const foreground = eligibleInterval && engagementAtBeat;
      const interacted = interaction;
      interaction = false;
      try {
        const result = await send(context, {
          action: 'heartbeat', session_id: sessionId, sequence: next,
          progress_ratio: Math.min(1, Math.max(progress,
            mode === 'scroll' ? visibleRatio(context.content) : 0)),
          foreground, interacted: foreground && interacted
        });
        if (current !== generation) return;
        if (result?.qualified === true && result?.ok === true && result?.recorded === true) {
          stop();
          return;
        }
        if (result?.qualified === true && result?.recorded !== true) {
          // An explicit denial is not evidence of recorded credit.
          stop();
          return;
        }
        if (!result?.ok) {
          if (result?.transient || recoverableReasons.has(result?.reason)) recover();
          else { report('heartbeat', 'rejected'); stop(); }
          return;
        }
        if (ttsEnded) { reset(); speaking = false; return; }
        sequence = next;
        // Only the next complete server-observed interval can be credited.
        eligibleInterval = engagementAtBeat;
      } catch {
        // The server may already have advanced the sequence. Never guess it.
        if (current === generation) recover();
      } finally {
        if (current === generation) activeRequest = false;
      }
    }

    async function begin(nextMode) {
      if (disabled || suspended || !ready || activeRequest || sessionId || retryTimer !== null ||
          doc.visibilityState !== 'visible' || global.navigator?.onLine === false ||
          (nextMode === 'scroll' ? !engaged || speaking : !speaking)) return;
      reset();
      mode = nextMode;
      const current = generation;
      activeRequest = true;
      try {
        if (!linkChecked) {
          const linked = await send(context, { action: 'link' });
          if (current !== generation) return;
          if (linked?.ok !== true) {
            if (linked?.transient) recover();
            else { report('link', 'rejected'); stop(); }
            return;
          }
          linkChecked = true;
        }
        const engagementAtStart = mode === 'tts' ? speaking : engaged;
        const result = await send(context, { action: 'start', episode_id: episodeId, mode: nextMode });
        if (current !== generation) return;
        if (!result?.ok || !result.session_id) {
          if (result?.transient) recover();
          else { report('start', 'rejected'); stop(); }
          return;
        }
        sessionId = result.session_id;
        eligibleInterval = engagementAtStart;
        if (mode === 'scroll') progress = Math.max(progress, visibleRatio(context.content));
        timer = global.setInterval(() => void beat(), intervalMs);
      } catch {
        if (current === generation) recover();
      } finally {
        if (current === generation) activeRequest = false;
      }
    }

    function onScroll(event) {
      if (event?.type === 'keydown' &&
          !['ArrowDown', 'ArrowLeft', 'PageDown', 'End', ' '].includes(event.key)) return;
      const tag = String(event?.target?.tagName || '').toUpperCase();
      if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(tag)) return;
      if (disabled || speaking || doc.visibilityState !== 'visible') return;
      if (sessionId && mode !== 'scroll') reset();
      progress = Math.max(progress, visibleRatio(context.content));
      interaction = engaged = true;
      if (!sessionId) void begin('scroll');
    }

    function onTtsState(event) {
      const state = event.detail?.state;
      if (state === 'playing') {
        if (doc.visibilityState !== 'visible') return;
        speaking = true;
        ttsEnded = false;
        if (mode !== 'tts') reset();
        if (!sessionId) void begin('tts');
      } else if (state === 'paused' || state === 'stopped') {
        speaking = false;
        ttsEnded = false;
        if (mode === 'tts') reset();
      } else if (state === 'ended' && mode === 'tts') {
        ttsEnded = true;
        if (!activeRequest) void beat();
      }
    }

    function onTtsProgress(event) {
      if (!speaking || doc.visibilityState !== 'visible') return;
      const amount = Number(event.detail?.ratio);
      if (Number.isFinite(amount)) {
        progress = Math.max(progress, Math.min(1, Math.max(0, amount)));
        interaction = true;
      }
      if (event.detail?.completed) {
        ttsEnded = true;
        if (!activeRequest) void beat();
      }
    }

    function onVisibility() {
      if (doc.visibilityState !== 'visible') {
        reset();
        engaged = interaction = false;
      } else if (!disabled && !suspended) {
        if (!ready) void checkReadiness();
        else void begin(speaking ? 'tts' : 'scroll');
      }
    }
    function onOffline() { reset(); }

    inputs.forEach(event => global.addEventListener(event, onScroll, { passive: true }));
    context.content.addEventListener?.('scroll', onScroll, { passive: true });
    doc.addEventListener('novelight:tts-state', onTtsState);
    doc.addEventListener('novelight:tts-progress', onTtsProgress);
    doc.addEventListener('visibilitychange', onVisibility);
    global.addEventListener('offline', onOffline);
    global.addEventListener('online', onVisibility);
    global.addEventListener('pagehide', event => {
      if (!event.persisted) { stop(); return; }
      suspended = true;
      reset();
      engaged = interaction = speaking = false;
    });
    global.addEventListener('pageshow', event => {
      if (!event.persisted || !suspended || disabled) return;
      suspended = false;
      onVisibility();
    });
    // Readiness starts at the actual render hook. Genuine input can arrive
    // while the request is pending, but no time is credited before start.
    if (ready) void begin(speaking ? 'tts' : 'scroll');
    else void checkReadiness();
  }

  global.NovelightContestReader = Object.freeze({ start: mount });
  // Compatibility for already-cached pages using the previous gated loader.
  doc.addEventListener('novelight:episode-rendered', event => {
    if (global.NOVELIGHT_CONTEST_READER_CLIENT_ENABLED === true) {
      mount({ ...event.detail, readinessChecked: true });
    }
  });
})(window);
