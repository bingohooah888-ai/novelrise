// Verification-only page hook. Observe the existing POST; never resend it or
// copy a candidate/credential/body into evidence. Avoid CDP response-body reads
// which may fail after navigation even though the application received JSON.
export function installTrialResponseObservation() {
  const original = globalThis.fetch;
  globalThis.__trialResponseObservation = null;
  globalThis.fetch = async (...args) => {
    const response = await original(...args);
    const url = new globalThis.URL(response.url, globalThis.location.href);
    const method = args[1]?.method ?? args[0]?.method ?? 'GET';
    if (
      url.origin === globalThis.location.origin &&
      url.pathname === '/api/ai-prepublish-trial' &&
      method.toUpperCase() === 'POST'
    ) {
      const observation = { status: response.status, bodyRead: 'pending' };
      globalThis.__trialResponseObservation = observation;
      // The app consumes its original Response independently.
      let bodyCopy;
      try {
        bodyCopy = response.clone().json();
      } catch {
        observation.bodyRead = 'unavailable';
        return response;
      }
      void bodyCopy.then(
        (body) => {
          observation.bodyRead = 'complete';
          observation.fixtureOnly = body?.trial?.fixtureOnly === true;
          observation.operationId = /^[a-f0-9-]{36}$/i.test(
            body?.trial?.operationId || ''
          )
            ? body.trial.operationId
            : null;
          observation.kind =
            body?.result?.kind === 'prepublish_review_candidates'
              ? body.result.kind
              : null;
          observation.error = [
            'AI_TRIAL_UNAVAILABLE',
            'AI_ACCESS_DENIED',
            'AI_TRIAL_DISABLED',
            'AI_INVALID_INPUT'
          ].includes(body?.error)
            ? body.error
            : null;
        },
        () => {
          observation.bodyRead = 'unavailable';
        }
      );
    }
    return response;
  };
}
