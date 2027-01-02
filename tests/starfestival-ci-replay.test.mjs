import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { buildCiReplay } from '../scripts/replay-starfestival-december-ci.mjs';

const sql = readFileSync(
  new URL(
    '../supabase/migrations/20261022203000_starfestival_december_schedule.sql',
    import.meta.url
  ),
  'utf8'
).replaceAll('\r\n', '\n');
const env = {
  CI: 'true',
  PGHOST: '127.0.0.1',
  PGUSER: 'postgres',
  NOVELIGHT_REPLAY_DB: 'novelight_migration_replay'
};

test('historical substitution refuses non-CI, hosted, different DB and redirected connections', () => {
  for (const changes of [
    { CI: undefined },
    { CI: 'false' },
    { PGHOST: 'db.example.invalid' },
    { PGHOSTADDR: '192.0.2.1' },
    { PGPORT: '6543' },
    { PGUSER: 'service_role' },
    { NOVELIGHT_REPLAY_DB: 'postgres' },
    { NOVELIGHT_REPLAY_DB: 'staging' }
  ])
    assert.throws(
      () => buildCiReplay(sql, { ...env, ...changes }),
      /DISPOSABLE_CI_TARGET_REQUIRED/
    );
});

test('only the pinned migration and single deadline comparison can change in memory', () => {
  const result = buildCiReplay(sql, env);
  const historical =
    "'2026-11-29 00:00:00+00'::timestamptz >= '2026-11-30 14:59:59.999999+00'::timestamptz";
  assert.equal(result.split(historical).length, 2);
  assert.equal(
    result.replace(
      historical,
      "pg_catalog.clock_timestamp() >= '2026-11-30 14:59:59.999999+00'::timestamptz"
    ),
    sql
  );
  for (const drift of [
    sql + '\n',
    sql.replace('2026-12-31', '2027-01-01'),
    sql.replace('pg_catalog.clock_timestamp()', 'now()')
  ])
    assert.throws(
      () => buildCiReplay(drift, env),
      /CANONICAL_STARFESTIVAL_SQL_DRIFT/
    );
});
