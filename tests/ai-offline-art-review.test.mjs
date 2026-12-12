import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { createOfflineArtReview } from '../api/_lib/ai/offline-art-review.js';

const selection = {
  novelId: 1,
  purpose: 'cover',
  brief: '架空の門と青い光',
  rightsConfirmed: true
};
function fixture() {
  const state = {
    scope: 'a'.repeat(64),
    active: true,
    allowed: true,
    revoke: false
  };
  const api = createOfflineArtReview({
    ownerReader: {
      async prepare(feature, value, token) {
        assert.equal(feature, 'title-synopsis-ab');
        assert.deepEqual(value, { novelId: 1 });
        assert.equal(token, 'synthetic');
        if (!state.active) throw Error('PRIVATE');
        return { requestHash: state.scope };
      }
    },
    async reviewImage() {
      if (state.revoke) state.active = false;
      return state.allowed ? 'allowed' : 'denied';
    }
  });
  return { state, api };
}
const png = await sharp({
  create: { width: 2, height: 2, channels: 4, background: '#123456' }
})
  .withExif({ IFD0: { Artist: 'PRIVATE_METADATA' } })
  .png()
  .toBuffer();
test('image preparation reuses owner authorization without leaking metadata prompts', async () => {
  const { api } = fixture();
  const prepared = await api.prepare(selection, 'synthetic');
  assert.ok(!prepared.prompt.user.includes('PRIVATE'));
  const result = await api.review(selection, 'synthetic', {
    requestHash: prepared.requestHash,
    png
  });
  assert.equal(result.kind, 'art_generation_candidate');
  assert.equal(result.applied, false);
  assert.equal(result.requiresAuthorReview, true);
  assert.equal(result.width, 2);
  assert.equal((await sharp(result.png).metadata()).exif, undefined);
});
test('unsupported input, forged approval, malformed and oversized images fail closed', async () => {
  const { api } = fixture();
  const prepared = await api.prepare(selection, 'synthetic');
  await assert.rejects(
    api.prepare({ ...selection, approved: true }, 'synthetic')
  );
  await assert.rejects(
    api.prepare({ ...selection, purpose: 'publish' }, 'synthetic')
  );
  await assert.rejects(
    api.prepare({ ...selection, rightsConfirmed: false }, 'synthetic')
  );
  for (const data of [
    Buffer.from('not an image'),
    Buffer.alloc(4 * 1024 * 1024 + 1)
  ]) {
    await assert.rejects(
      api.review(selection, 'synthetic', {
        requestHash: prepared.requestHash,
        png: data
      }),
      /AI_ART_REVIEW_UNAVAILABLE/
    );
  }
});
test('moderation denial, revocation or changed owner source discards the candidate', async () => {
  for (const change of [
    (s) => {
      s.scope = 'b'.repeat(64);
    },
    (s) => {
      s.allowed = false;
    },
    (s) => {
      s.revoke = true;
    }
  ]) {
    const { state, api } = fixture();
    const prepared = await api.prepare(selection, 'synthetic');
    change(state);
    await assert.rejects(
      api.review(selection, 'synthetic', {
        requestHash: prepared.requestHash,
        png
      })
    );
  }
  assert.throws(() => createOfflineArtReview({ ownerReader: {} }));
});

test('image request preparation is fixed, unbillable and cannot claim a verified reservation ceiling', async () => {
  const { api } = fixture();
  const prepared = await api.prepare(selection, 'synthetic');
  assert.equal(prepared.policy.executionEnabled, false);
  assert.equal(prepared.policy.maximumReservationMicros, null);
  assert.equal(
    prepared.providerRequest.model,
    'gpt-image-2.5-sunburst-2026-09-08'
  );
  assert.deepEqual(
    [
      prepared.providerRequest.n,
      prepared.providerRequest.size,
      prepared.providerRequest.quality,
      prepared.providerRequest.moderation,
      prepared.providerRequest.stream
    ],
    [1, '1024x1024', 'low', 'auto', false]
  );
  const response = {
    data: [{ b64_json: png.toString('base64') }],
    usage: { input_tokens: 10, output_tokens: 20 }
  };
  assert.equal(
    (
      await api.reviewProviderResponse(selection, 'synthetic', {
        requestHash: prepared.requestHash,
        response
      })
    ).applied,
    false
  );
  for (const broken of [
    {
      data: [{ url: 'https://foreign.invalid/image.png' }],
      usage: response.usage
    },
    { data: [{ b64_json: 'not-base64!' }], usage: response.usage },
    { ...response, usage: {} }
  ]) {
    await assert.rejects(
      api.reviewProviderResponse(selection, 'synthetic', {
        requestHash: prepared.requestHash,
        response: broken
      })
    );
  }
});
