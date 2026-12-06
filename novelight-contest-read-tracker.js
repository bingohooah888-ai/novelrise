(function attachContestReaderTracker(global) {
  'use strict';

  if (global.NOVELIGHT_CONTEST_READER_CLIENT_ENABLED !== true) return;
  const doc = global.document;
  if (!doc) return;
  const endpoint = '/api/november-contest-read';
  const intervalMs = 12000;
  const inputs = ['scroll', 'wheel', 'touchmove', 'keydown'];
  const retryDelays = [2000, 5000];
  const recoverableReasons = new Set(['invalid_interval', 'invalid_sequence', 'session_expired']);
  let initialized = false;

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
      const result = await response.json().catch(() => ({}));
      if (response.ok) return result;
      return {
        ok: false,
        transient: [408, 502, 503, 504].includes(response.status) &&
          !['CONTEST_READING_DISABLED', 'GUEST_ISSUANCE_UNAVAILABLE'].includes(result.error)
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

    let mode = '';
    let sessionId = null;
    let sequence = 0;
    let progress = 0;
    let interaction = Boolean(context.initialInteraction);
    let engaged = interaction;
    let eligibleInterval = false;
    let idleBeats = 0;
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
      idleBeats = 0;
      activeRequest = false;
      if (timer !== null) global.clearInterval(timer);
      if (retryTimer !== null) global.clearTimeout(retryTimer);
      timer = retryTimer = null;
    }

    function stop() {
      disabled = true;
      reset();
    }

    function recover() {
      if (ttsEnded) { reset(); speaking = false; return; }
      reset();
      if (disabled || suspended || doc.visibilityState !== 'visible' ||
          global.navigator?.onLine === false) return;
      if (retries >= retryDelays.length) return stop();
      retryTimer = global.setTimeout(() => {
        retryTimer = null;
        void begin(speaking ? 'tts' : 'scroll');
      }, retryDelays[retries++]);
    }

    async function beat() {
      if (disabled || suspended || !sessionId || activeRequest || doc.visibilityState !== 'visible' ||
          (mode === 'tts' && !speaking) || (mode === 'scroll' && speaking)) return;
      // Opening a page starts the session, but never earns time before actual
      // reader engagement. Stop idle sessions after two intervals.
      if (!engaged && mode === 'scroll' && ++idleBeats >= 2) {
        reset();
        return;
      }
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
          else stop();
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
      if (disabled || suspended || activeRequest || sessionId || retryTimer !== null ||
          doc.visibilityState !== 'visible' || global.navigator?.onLine === false) return;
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
            else stop();
            return;
          }
          linkChecked = true;
        }
        const engagementAtStart = mode === 'tts' ? speaking : engaged;
        const result = await send(context, { action: 'start', episode_id: episodeId, mode: nextMode });
        if (current !== generation) return;
        if (!result?.ok || !result.session_id) {
          if (result?.transient) recover();
          else stop();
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
        void begin(speaking ? 'tts' : 'scroll');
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
    // No elapsed time is backdated; the server creates a new bounded session.
    void begin(speaking ? 'tts' : 'scroll');
  }

  doc.addEventListener('novelight:episode-rendered', event => mount(event.detail));
})(window);
