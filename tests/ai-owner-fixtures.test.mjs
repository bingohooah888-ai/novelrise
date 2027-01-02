import assert from 'node:assert/strict';
import test from 'node:test';
import {
  prepareFixtures,
  verifyFixtureAnchor
} from '../scripts/owner-trial-fixtures.mjs';
import { STAGING } from '../api/_lib/ai/prepublish-trial.js';

test('no reads on STOP, session loss or a different target', async () => {
  let reads = 0;
  const s = {
    supabaseUrl: STAGING,
    from() {
      reads++;
      throw Error('unreachable');
    }
  };
  await assert.rejects(
    prepareFixtures(s, () => false),
    /FIXTURE_UNAVAILABLE/
  );
  await assert.rejects(
    prepareFixtures(
      s,
      () => true,
      undefined,
      async () => false
    ),
    /FIXTURE_UNAVAILABLE/
  );
  await assert.rejects(
    verifyFixtureAnchor({ ...s, supabaseUrl: 'https://example.invalid' }),
    /FIXTURE_UNAVAILABLE/
  );
  assert.equal(reads, 0);
});
test('active trial and foreign draft cannot reach privileged identity lookup', async () => {
  for (const scope of [null, {}]) {
    let reads = 0;
    const service = {
      supabaseUrl: STAGING,
      rpc: () => ({ data: scope }),
      auth: {
        admin: {
          getUserById() {
            reads++;
            throw Error('unexpected');
          }
        }
      },
      from(table) {
        const q = {
          select() {
            return q;
          },
          eq() {
            return q;
          },
          is() {
            return q;
          },
          in() {
            return q;
          },
          order() {
            return { data: [] };
          },
          single() {
            return {
              data:
                table === 'novels'
                  ? { id: 7074, user_id: 'other' }
                  : { enabled: false, a: 0, b: 0, c: 0, d: 0 }
            };
          }
        };
        return q;
      }
    };
    await assert.rejects(verifyFixtureAnchor(service), /FIXTURE_UNAVAILABLE/);
    assert.equal(reads, 0);
  }
});
