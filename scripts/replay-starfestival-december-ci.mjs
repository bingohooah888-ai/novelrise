// One historical clock substitution, only on the existing disposable CI DB.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const canonical =
  'supabase/migrations/20261022203000_starfestival_december_schedule.sql';
const digest =
  '08f54bd73cb6383c76ce1421d4b7a767ea2dcbedc4cce341c3455dea07bb9561';
const guard =
  "pg_catalog.clock_timestamp() >= '2026-11-30 14:59:59.999999+00'::timestamptz";
const historicalGuard = guard.replace(
  'pg_catalog.clock_timestamp()',
  "'2026-11-29 00:00:00+00'::timestamptz"
);
const normalize = (sql) => sql.replaceAll('\r\n', '\n');
const hash = (sql) => createHash('sha256').update(normalize(sql)).digest('hex');

export function buildCiReplay(sql, env) {
  const local = ['127.0.0.1', 'localhost', '::1'];
  if (
    env.CI !== 'true' ||
    !local.includes(env.PGHOST) ||
    (env.PGHOSTADDR && !local.includes(env.PGHOSTADDR)) ||
    (env.PGPORT && env.PGPORT !== '5432') ||
    env.PGUSER !== 'postgres' ||
    env.NOVELIGHT_REPLAY_DB !== 'novelight_migration_replay'
  )
    throw Error('DISPOSABLE_CI_TARGET_REQUIRED');
  if (hash(sql) !== digest || normalize(sql).split(guard).length !== 2)
    throw Error('CANONICAL_STARFESTIVAL_SQL_DRIFT');
  return normalize(sql).replace(guard, historicalGuard);
}

async function main() {
  const env = process.env;
  const original = readFileSync(canonical, 'utf8');
  const replay = buildCiReplay(original, env);
  const args = [
    '-X',
    '-h',
    env.PGHOST,
    '-p',
    '5432',
    '-U',
    env.PGUSER,
    '-d',
    env.NOVELIGHT_REPLAY_DB,
    '-v',
    'ON_ERROR_STOP=1'
  ];
  const targetCheck = `set lock_timeout='2s'; set statement_timeout='15s';
do $ci_target$ begin
 if current_database()<>'novelight_migration_replay'
 or current_user<>'postgres'
 or inet_server_addr() is null
 or inet_server_port()<>5432
 or pg_catalog.clock_timestamp() < '2026-11-30 14:59:59.999999+00'::timestamptz
 then raise exception 'DISPOSABLE_CI_EXPIRED_REPLAY_REQUIRED'; end if;
end $ci_target$;`;
  const run = (extra) =>
    spawnSync('psql', [...args, '-c', targetCheck, ...extra], {
      env,
      encoding: 'utf8',
      timeout: 30000,
      maxBuffer: 1024 * 1024
    });
  const fingerprint = () => {
    const result = run([
      '-At',
      '-c',
      `select md5(row_to_json(c)::text ||
      coalesce((select jsonb_agg(a order by a.id)::text
        from public.novelight_contest_review_audit a where a.contest_id=c.id),''))
      from public.novelight_contests c where c.contest_key='novelight-november-2026';`
    ]);
    const value = result.stdout?.trim().split('\n').at(-1);
    if (result.status !== 0 || !/^[a-f0-9]{32}$/.test(value || ''))
      throw Error('CI_REPLAY_TARGET_OR_FINGERPRINT_FAILED');
    return value;
  };
  const before = fingerprint();
  // Execute the actual repository file, without changing its clock or SQL.
  const rejected = run(['-f', canonical]);
  if (
    rejected.status !== 3 ||
    !rejected.stderr?.includes(
      'STARFESTIVAL_RESCHEDULE_BLOCKED: unexpected original contest state'
    ) ||
    fingerprint() !== before
  )
    throw Error('CANONICAL_POST_DEADLINE_REJECTION_FAILED');
  console.log(
    'PASS: unchanged canonical migration rejected after deadline; state unchanged'
  );
  const directory = mkdtempSync(join(tmpdir(), 'novelight-starfestival-ci-'));
  try {
    const copy = join(
      directory,
      '20261022203000_starfestival_december_schedule.sql'
    );
    writeFileSync(copy, replay, { mode: 0o600 });
    const result = run(['-f', copy]);
    if (result.status !== 0) {
      process.stderr.write(
        (result.stderr || 'CI replay subprocess failed').slice(-4000)
      );
      throw Error('CI_HISTORICAL_REPLAY_FAILED');
    }
    console.log(
      'PASS: exact historical clock substitution replayed on disposable CI DB'
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
    if (hash(readFileSync(canonical, 'utf8')) !== digest)
      throw Error('CANONICAL_STARFESTIVAL_SQL_CHANGED');
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
