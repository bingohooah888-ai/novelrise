import {
  AI_TEXT_CONTRACTS,
  createOfflineConnectedReview
} from './offline-connected-review.js';
import { requireAiFeature } from './registry.js';

// Input confirmation only. Only trusted server readers may resolve sources. The host must
// recheck operator, session, role, deployment, expiry and STOP on each call.
const allowed = new Set([
  'natural-search-ai',
  'discovery-assistant',
  'report-triage',
  'abuse-analysis',
  'classification-anomaly',
  'official-faq-assistant',
  'comment-moderation',
  'policy-risk-review',
  'inquiry-assistant',
  'error-log-summary',
  'kpi-anomaly'
]);

export const isSecondaryInput = (key) => allowed.has(key);

export function createOfflineSecondaryInput({ readers, verifyScope } = {}) {
  const review = createOfflineConnectedReview(readers);
  return async function prepare(request, auth, signal) {
    const deny = () => {
      throw new Error('AI_INPUT_PREVIEW_UNAVAILABLE');
    };
    try {
      const pinned = globalThis.structuredClone(request);
      const key = pinned.featureKey;
      if (!allowed.has(key) || typeof verifyScope !== 'function') deny();
      const role = requireAiFeature(key).audience;
      if (
        role !==
        (AI_TEXT_CONTRACTS[key].reader === 'reader' ? 'reader' : 'admin')
      )
        deny();
      const check = async () => {
        if (signal?.aborted) deny();
        const binding = await verifyScope(key, role, auth);
        if (signal?.aborted || typeof binding !== 'string' || !binding.trim())
          deny();
        return binding;
      };
      const before = await check();
      const prepared = await review.prepare(pinned, auth);
      if ((await check()) !== before) deny();
      // No selection, source text, prompt, token or session leaves the server.
      return {
        featureKey: key,
        sourceHash: prepared.requestHash,
        aiEnabled: false
      };
    } catch {
      deny();
    }
  };
}
