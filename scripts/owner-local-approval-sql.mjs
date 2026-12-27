// Offline only. No database client, credentials, browser input or network.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { validateApproval, reserveFor } from './owner-local-approval.mjs';
const digest = (s) => createHash('sha256').update(s).digest('hex');
const ensure = (b) => {
  if (!b) throw Error('OWNER_SQL_STOP');
};
const table = 'public.novelight_ai_usage_requests';
const prefix = 'public.novelight_ai_trial_';
const filter =
  "pronamespace='public'::regnamespace and proname in ('novelight_ai_trial_scope','novelight_ai_trial_allowed')";
const begin =
  "begin; set local lock_timeout='2s'; set local statement_timeout='15s'; set local timezone='UTC'; select pg_advisory_xact_lock(471927,20261027);";
export function render({ sha, runPin, sessionPin, approval }, action = 'dry') {
  ensure(
    ['dry', 'apply', 'backup'].includes(action) &&
      typeof sha === 'string' &&
      /^[a-f0-9]{40}$/.test(sha) &&
      [runPin, sessionPin].every(
        (p) => typeof p === 'string' && /^[a-f0-9]{64}$/.test(p)
      )
  );
  const a = validateApproval(approval);
  const src = readFileSync(
    new URL(
      '../supabase/checks/novelight_ai_owner_continuation_rollback.sql',
      import.meta.url
    ),
    'utf8'
  ).replaceAll('\r', '');
  ensure(
    digest(src) ===
      'eda5ccb0ff00cf0b99c4081064e74e046e8f90ffa04f57b165af06e3f1c415a7'
  );
  const split = src.indexOf(
    'CREATE OR REPLACE FUNCTION public.novelight_ai_trial_allowed'
  );
  const pre = src
    .slice(0, split)
    .replace(
      '66eddeb44e64e4ca62aaaecef80ce9557733c0701b03f71ea4f28df1471b2b5e',
      a.base.digest
    );
  const slot = Object.values(a.base.counts).reduce((s, v) => s + v, 0);
  ensure(Number.isSafeInteger(slot) && slot < 1000);
  const image = a.mode === 'image';
  const start = Math.ceil(a.from) / 1000,
    stop = a.until / 1000;
  const json = Buffer.from(JSON.stringify(a)).toString('hex');
  const scope =
    src
      .slice(
        src.indexOf('create or replace function pg_temp.sim_scope'),
        src.indexOf(" if g->>'target'='owner-text-ready'")
      )
      .replace('pg_temp.sim_scope', prefix + 'scope')
      .replace('pg_temp.sim_session', 'public.novelight_ai_session_exists')
      .replace("repeat('b',40)", "'" + sha + "'")
      .replace(
        "encode(sha256(convert_to('mock-run','UTF8')),'hex')",
        "'" + runPin + "'"
      )
      .replace(
        "encode(sha256(convert_to('44444444-4444-4444-8444-444444444444','UTF8')),'hex')",
        "'" + sessionPin + "'"
      )
      .replace(
        'stamp timestamptz;',
        `stamp timestamptz; k text; a constant jsonb:=convert_from(decode('${json}','hex'),'UTF8')::jsonb;`
      ) +
    `
 if clock_timestamp()<to_timestamp(${start}) or clock_timestamp()>=to_timestamp(${stop}) then return null; end if;
 if g->>'target'='owner-window-ready-v2' then return g || jsonb_build_object('approval',a); end if;
 stamp:=(g->>'started_at')::timestamptz;
 k:=g->>'feature_key';
 if g->>'target'='local-owner-continuation-v1' and (a->'features') ? k
 and stamp>=to_timestamp(${start}) and stamp<=clock_timestamp()
 and (g->>'expires_at')::timestamptz<=least(to_timestamp(${stop}),stamp+make_interval(secs=>${a.seconds}))
 and (g->>'expires_at')::timestamptz>clock_timestamp()
 and (g->>'slot')::int between ${slot + 1} and ${slot + a.uses}
 and (g->>'ordinal')::bigint between coalesce((a->'base'->'counts'->>k)::bigint,0)+1
 and coalesce((a->'base'->'counts'->>k)::bigint,0)+(a->'features'->>k)::bigint
 and (g->>'remaining_nano_usd')::bigint between ${a.base.remaining - a.cap + reserveFor(a.mode)} and ${a.base.remaining}
 and ${image ? "k='art-generation' and g->'approvals'=a->'image' and (g->>'issued_at')::timestamptz<stamp+interval '10 minutes' and (g->>'expires_at')::timestamptz=(g->>'issued_at')::timestamptz+interval '10 minutes'" : "k<>'art-generation'"}
 then return g; end if;
 return null;
exception when others then return null;
end $scope$;
`;
  const policy = src
    .slice(split, src.indexOf('-- Exercise copies'))
    .replace(
      "and p_feature_key<>'art-generation'",
      image
        ? "and p_feature_key='art-generation'"
        : "and p_feature_key<>'art-generation'"
    )
    .replace('between 1 and 3', `between ${slot + 1} and ${slot + a.uses}`);
  ensure(
    scope.includes(sessionPin) &&
      scope.includes(runPin) &&
      !scope.includes('pg_temp') &&
      pre.includes(a.base.digest)
  );
  const checks = [
    ['scope', scope, '$scope$'],
    ['allowed', policy, '$function$']
  ]
    .map(([name, sql, tag]) => {
      const parts = sql.split(tag);
      ensure(parts.length === 3);
      return (
        "(proname='novelight_ai_trial_" +
        name +
        "' and encode(sha256(convert_to(prosrc,'UTF8')),'hex')='" +
        digest(parts[1]) +
        "')"
      );
    })
    .join(' or ');
  const guard = `do $check$ begin if (select count(*) from pg_proc where ${filter} and (${checks}) and proacl::text='{postgres=X/postgres,service_role=X/postgres}')<>2 or public.novelight_ai_trial_scope() is not null then raise exception 'window mismatch'; end if; end $check$;`;
  const verify = `do $verify$ begin if (select count(*) from pg_proc where ${filter} and md5(pg_get_functiondef(oid)) in ('7ee493fa03ce7f2c70e4b9c3a2a7aabf','4bdaf0e6e4bfa50ac0a68dd0c2c2d453') and proacl::text='{postgres=X/postgres,service_role=X/postgres}')<>2 or public.novelight_ai_trial_scope() is not null then raise exception 'restore mismatch';end if;end $verify$;`;
  if (action === 'backup')
    return (
      pre +
      `select $head$${begin} ${guard} $head$ || string_agg(pg_get_functiondef(oid),E';\\n') || $tail$; ${verify} commit;$tail$ as restore_sql from pg_proc where ${filter}; rollback;`
    );
  return (
    pre +
    `do $bounds$ begin if clock_timestamp()>=to_timestamp(${stop}) or (select count(*) from ${table})<>${104 + slot} or (select count(*) from ${table} where status='reserved')<>1 or (select sum(case when status='reserved' then ceiling_micros else charged_micros end) from ${table}) is distinct from ${a.base.totalMicros} then raise exception 'window baseline mismatch';end if;end $bounds$;\n` +
    scope +
    policy +
    guard +
    (action === 'apply' ? 'commit;' : 'rollback;')
  );
}
if (import.meta.main) {
  try {
    process.stdout.write(
      render(JSON.parse(readFileSync(0, 'utf8')), process.argv[2]) + '\n'
    );
  } catch {
    process.stderr.write('OWNER_SQL_STOP\n');
    process.exitCode = 1;
  }
}
