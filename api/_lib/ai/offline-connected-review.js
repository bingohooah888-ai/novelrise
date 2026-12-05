import { aiReviewCode, rethrowAiReview, AiReviewError } from './context.js';
// Internal handoff; the default remains offline. The explicit, server-only
// execute composition below reuses the prelimited Router and is default OFF.
// prepare is server-only; never send its prompt to the browser. The response
// argument to review MUST be the server's candidate, not a browser request.
import { requireAiFeature } from './registry.js';
import { createAiRouter } from './router.js';

const FEATURES = Object.freeze({
  'novel-bible': ['owner', 'novel_bible_candidates'],
  'target-reader-analysis': ['owner', 'observed_aggregate_only'],
  'who-is-this-character': ['readerEvidence', 'character_source_excerpts'],
  'spoiler-safe-recap': ['readerEvidence', 'source_excerpts_only'],
  'spoiler-safe-glossary': ['readerEvidence', 'source_terms_only'],
  'spoiler-comment-detection': ['readerEvidence', 'spoiler_warning_candidates'],
  'work-analysis': ['owner', 'work_analysis_candidates'],
  'character-consistency': ['owner', 'character_consistency_candidates'],
  'timeline-foreshadowing': ['owner', 'timeline_foreshadowing_candidates'],
  'writing-assistant': ['owner', 'proposed_edits'],
  'prepublish-check': ['owner', 'prepublish_review_candidates'],
  'promotion-assistant': ['owner', 'promotion_drafts'],
  'analytics-copilot': ['owner', 'analytics_review'],
  'reader-dropoff-analysis': ['owner', 'continuation_review_candidates'],
  'virtual-beta-reader': ['owner', 'hypothetical_ai_review'],
  'thumbnail-coordinator': ['owner', 'official_material_candidates'],
  'title-synopsis-ab': ['owner', 'metadata_drafts'],
  'comment-summary': ['owner', 'comment_review_candidates'],
  'comment-reply-assistant': ['owner', 'reply_draft'],
  'author-growth-report': ['owner', 'author_period_observations'],
  'publishing-preparation': ['owner', 'publishing_source_outline'],
  'natural-search-ai': ['reader', 'natural_search_evidence'],
  'discovery-assistant': ['reader', 'public_metadata_matches'],
  'report-triage': ['report', 'report_review_selection'],
  'abuse-analysis': ['abuse', 'abuse_signal_review'],
  'classification-anomaly': ['selection', 'classification_review_candidates'],
  'official-faq-assistant': ['selection', 'official_help_excerpts'],
  'comment-moderation': ['policy', 'comment_moderation_candidates'],
  'policy-risk-review': ['policy', 'policy_review_candidates'],
  'inquiry-assistant': ['selection', 'inquiry_review_draft'],
  'error-log-summary': ['incident', 'observed_incident_counts'],
  'kpi-anomaly': ['kpi', 'kpi_change_review']
});
export const AI_TEXT_CONTRACTS = Object.freeze(
  Object.fromEntries(
    Object.entries(FEATURES).map(([key, [reader, kind]]) => [
      key,
      Object.freeze({ reader, kind })
    ])
  )
);

function invalid() {
  throw new Error('AI_OFFLINE_HANDOFF_UNAVAILABLE');
}

function exact(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  if (Object.keys(value).length !== keys.length) invalid();
  if (!keys.every((key) => Object.hasOwn(value, key))) invalid();
}

// Adapters must be trusted existing authorization-bound readers, instantiated
// by an approved host. No dependency is synthesized or granted here.
export function createOfflineConnectedReview(readers = {}, execution = {}) {
  function resolve(request, auth) {
    exact(request, ['featureKey', 'selection']);
    const { featureKey, selection } = request;
    if (typeof featureKey !== 'string') invalid();
    if (!Object.hasOwn(FEATURES, featureKey)) invalid();
    const feature = requireAiFeature(featureKey);
    const [name, kind] = FEATURES[featureKey];
    if (!Object.hasOwn(readers, name)) invalid();
    const reader = readers[name];
    if (
      typeof reader?.prepare !== 'function' ||
      typeof reader?.review !== 'function'
    ) {
      invalid();
    }
    let args;
    if (feature.audience === 'author' || feature.audience === 'reader') {
      exact(auth, ['token']);
      if (typeof auth.token !== 'string') invalid();
      args = [featureKey, selection, auth.token];
    } else {
      exact(auth, ['req', 'res']);
      if (!auth.req || !auth.res) invalid();
      if (name === 'report' || name === 'abuse') {
        exact(selection, []);
        args = [auth.req, auth.res];
      } else if (name === 'incident' || name === 'kpi') {
        args = [selection, auth.req, auth.res];
      } else {
        args = [featureKey, selection, auth.req, auth.res];
      }
    }
    return { reader, args, kind, featureKey };
  }

  const connected = Object.freeze({
    async prepare(request, auth) {
      try {
        const { reader, args } = resolve(request, auth);
        const prepared = await reader.prepare(...args);
        if (!/^[a-f0-9]{64}$/u.test(prepared?.requestHash)) invalid();
        if (typeof prepared?.prompt?.system !== 'string') invalid();
        if (typeof prepared?.prompt?.user !== 'string') invalid();
        return {
          requestHash: prepared.requestHash,
          prompt: {
            system: prepared.prompt.system,
            user: prepared.prompt.user
          }
        };
      } catch (error) {
        rethrowAiReview(error, 'AI_REVIEW_SOURCE');
      }
    },
    async review(request, auth, candidate) {
      try {
        exact(candidate, ['requestHash', 'modelText']);
        if (!/^[a-f0-9]{64}$/u.test(candidate.requestHash)) invalid();
        if (typeof candidate.modelText !== 'string') invalid();
        const { reader, args, kind, featureKey } = resolve(request, auth);
        const result = await reader.review(...args, candidate);
        if (result?.kind !== kind) invalid();
        // Only the validated candidate result, never raw model text or prompt.
        // The host remains responsible for delivery to the same actor.
        return { featureKey, result };
      } catch (error) {
        rethrowAiReview(error);
      }
    }
  });

  return Object.freeze({
    ...connected,
    // Server-only formal host handoff. The defaults never create a Router or
    // Provider. Scope resolution and consent are trusted server capabilities,
    // not request fields. Reuse the same source/review path at every boundary.
    async execute(
      request,
      auth,
      { operationId, signal = null, isCurrent } = {}
    ) {
      if (
        execution.enabled !== true ||
        execution.externalProcessingApproved !== true ||
        typeof execution.resolveScope !== 'function' ||
        typeof isCurrent !== 'function'
      ) {
        throw new Error('AI_DISABLED');
      }
      let prepared;
      const stage = (name) => execution.onStage?.(name);
      const now = execution.now || Date.now;
      const timing = execution.timing;
      const absolute = timing?.absoluteDeadlineMs ?? now() + 30000;
      let deadline = timing
        ? Math.min(
            absolute,
            timing.prepareDeadlineMs ?? now() + timing.prepareMs
          )
        : absolute;
      const bounded = async (
        action,
        whole = false,
        measuredStage = 'authorization'
      ) => {
        const began = now();
        const limit = whole ? absolute : deadline;
        if (now() >= limit || signal?.aborted || isCurrent() !== true)
          invalid();
        let timer;
        try {
          return await Promise.race([
            Promise.resolve().then(action),
            new Promise((_, reject) => {
              timer = globalThis.setTimeout(
                () => reject(new Error('AI_OFFLINE_HANDOFF_UNAVAILABLE')),
                Math.max(1, limit - now())
              );
            })
          ]);
        } finally {
          globalThis.clearTimeout(timer);
          if (!whole) execution.onStage?.(measuredStage, null, now() - began);
        }
      };
      try {
        stage('authorization');
        const pinned = globalThis.structuredClone(request);
        auth = { ...auth };
        const scope = await bounded(() => execution.resolveScope(pinned, auth));
        if (!scope?.principal?.id || !scope.revision || isCurrent() !== true)
          invalid();
        const sourceScope = JSON.stringify(scope);
        prepared = await bounded(() => connected.prepare(pinned, auth));
        if (
          execution.expectedSourceHash !== undefined &&
          prepared.requestHash !== execution.expectedSourceHash
        )
          throw new AiReviewError('AI_REVIEW_REQUEST_HASH');
        const authorize = async (_scope, { boundary } = {}) => {
          if (
            isCurrent() !== true ||
            execution.enabled !== true ||
            execution.externalProcessingApproved !== true
          )
            return false;
          const fresh = await bounded(
            () => execution.resolveScope(pinned, auth),
            true
          );
          if (JSON.stringify(fresh) !== sourceScope) return false;
          // These real Readers reload authorization, plan and canonical input
          // inside review and compare requestHash. Do not load the same source
          // twice within delivery. No result from reserve/claim is reused.
          if (
            boundary === 'delivery' &&
            execution.reviewReauthorizesSource === true
          )
            return isCurrent() === true;
          const read = await bounded(
            () => connected.prepare(pinned, auth),
            true
          );
          return (
            isCurrent() === true && read.requestHash === prepared.requestHash
          );
        };
        const router = createAiRouter({
          enabled: true,
          prelimited: true,
          authorize,
          budget: execution.budget,
          audit: execution.audit,
          providers: execution.providers,
          routes: execution.routes,
          review: (modelText) =>
            connected.review(pinned, auth, {
              requestHash: prepared.requestHash,
              modelText
            }),
          onStage: execution.onStage,
          timing,
          ...(execution.now ? { now: execution.now } : {})
        });
        const response = await bounded(
          () =>
            router.run({
              ...scope,
              featureKey: pinned.featureKey,
              revision: prepared.requestHash,
              system: prepared.prompt.system,
              user: prepared.prompt.user,
              operationId,
              signal
            }),
          true
        );
        if (
          signal?.aborted ||
          isCurrent() !== true ||
          now() >= (timing?.reviewDeadlineMs ?? absolute) ||
          now() >= absolute
        )
          invalid();
        return response.reviewed;
      } catch (error) {
        execution.onStage?.(null, error);
        if (aiReviewCode(error)) throw error;
        invalid();
      } finally {
        prepared = null;
      }
    },
    // Catalogs reuse the same authorization-bound source adapters.
    // This is not a route and does not grant permission to mount hidden UI.
    async catalog(request, auth, isCurrent) {
      try {
        if (typeof isCurrent !== 'function' || isCurrent() !== true) {
          invalid();
        }
        const pinned = globalThis.structuredClone(request);
        const { reader, args } = resolve(pinned, { ...auth });
        if (typeof reader.catalog !== 'function') invalid();
        const catalog = await reader.catalog(...args);
        if (isCurrent() !== true) invalid();
        if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog)) {
          invalid();
        }
        return catalog;
      } catch {
        invalid();
      }
    },
    // Internal host only. The prompt and candidate never cross the UI boundary.
    // The host must provide a current-scope check independent of the selection.
    openSession(request, auth, isCurrent) {
      if (typeof isCurrent !== 'function') invalid();
      resolve(request, auth);
      let pinned;
      try {
        pinned = globalThis.structuredClone(request);
        auth = { ...auth };
      } catch {
        invalid();
      }
      let phase = 'new';
      let hash = null;
      const close = () => {
        phase = 'closed';
        hash = null;
        pinned = null;
        auth = null;
      };
      function check(expected) {
        if (phase !== expected || isCurrent() !== true) invalid();
      }
      return Object.freeze({
        close,
        async prepare() {
          try {
            check('new');
            phase = 'preparing';
            const prepared = await connected.prepare(pinned, auth);
            check('preparing');
            hash = prepared.requestHash;
            phase = 'prepared';
            return prepared;
          } catch {
            close();
            invalid();
          }
        },
        async review(candidate) {
          try {
            check('prepared');
            exact(candidate, ['requestHash', 'modelText']);
            if (candidate.requestHash !== hash) invalid();
            phase = 'reviewing';
            const result = await connected.review(pinned, auth, candidate);
            check('reviewing');
            return result;
          } catch {
            invalid();
          } finally {
            close();
          }
        }
      });
    }
  });
}
