import assert from 'node:assert/strict';
import test from 'node:test';
import { allowedInput } from '../scripts/owner-local-pages.mjs';
import { ownerRequest } from '../scripts/owner-trial-hub.mjs';

test('loopback input accepts only the fixed note selection with no grant or write fields', () => {
  const request = ownerRequest('work-analysis');
  assert.equal(allowedInput(request), true);
  for (const body of [
    { ...request, action: 'execute' },
    { ...request, actorId: 'owner' },
    { ...request, selection: { ...request.selection, novelId: '1' } },
    { ...request, selection: { ...request.selection, episodeIds: ['1'] } },
    { featureKey: 'art-generation' },
    ownerRequest('writing-assistant'),
    { featureKey: 'prepublish-check' },
    { featureKey: 'report-triage' },
    null
  ])
    assert.equal(allowedInput(body), false);
});
