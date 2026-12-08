import { verifyStagingReadOnlyDatabaseTarget } from '../api/_lib/reader-reward/formal-staging-readonly-runtime.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import {
  createFormalStagingReadOnlyHandler,
  createStagingRlsProofHttp,
  createStagingReadOnlyFormalApplication,
  createStagingFormalTlsOptions,
  deriveStagingReadOnlySessionPoolerUrl,
  verifyStagingFormalRootCa,
  withStagingVerifiedReaderQuery,
  stagingReadOnlyGate
} from '../api/_lib/reader-reward/formal-staging-readonly-runtime.js';
import { createUnregisteredFormalApplication } from '../api/_lib/reader-reward/formal-application-host.js';
import {
  classifyStagingReaderConnectionFailure,
  classifyStagingReaderDatabaseRoute,
  classifyStagingReaderReadFailure,
  createFormalUsageHttpHandlers
} from '../api/_lib/reader-reward/formal-usage-http.js';
import readerEntry from '../api/scout-formal-reader.js';
import adminEntry from '../api/scout-formal-admin.js';

const STAGING_REF = 'wmlzjgvxgoyrovdhbqbg';
const USER = '11111111-1111-4111-8111-111111111111';
const READ = '22222222-2222-4222-8222-222222222222';
const COMMENT = '33333333-3333-4333-8333-333333333333';
const ACTIVE = {
  VERCEL_ENV: 'preview',
  NOVELIGHT_SCOUT_FORMAL_STAGING_PROBE: 'read-only',
  STAGING_PROJECT_REF: STAGING_REF,
  STAGING_SUPABASE_URL: 'https://' + STAGING_REF + '.supabase.co',
  NOVELIGHT_ADMIN_USER_IDS: USER
};
function response() {
  return {
    headers: {},
    setHeader(key, value) {
      this.headers[key] = value;
      return this;
    },
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}
const headers = {
  authorization: 'Bearer verified-staging-token',
  origin: 'https://staging.example',
  host: 'staging.example',
  'x-forwarded-proto': 'https',
  'sec-fetch-site': 'same-origin'
};
function request(view, method = 'GET', extra = {}) {
  return {
    method,
    headers,
    query: { view, ...extra },
    url: '/api/scout-formal-reader',
    body: { action: 'initialize_new_formal_reader' }
  };
}

test('new staging route exports are callable but default-disabled', async () => {
  assert.equal(typeof readerEntry, 'function');
  assert.equal(typeof adminEntry, 'function');
  const prod = { ...ACTIVE, VERCEL_ENV: 'production' };
  assert.equal(stagingReadOnlyGate(prod), false);
  assert.equal(stagingReadOnlyGate(ACTIVE), true);
  let created = 0;
  const handler = createFormalStagingReadOnlyHandler({
    role: 'reader',
    env: prod,
    build: () => {
      created++;
      throw Error('SHOULD_NOT_BE_CALLED');
    }
  });
  const res = response();
  await handler(request('new_reader'), res);
  assert.equal(res.code, 404);
  assert.equal(created, 0);
  assert.throws(
    () => createFormalStagingReadOnlyHandler({ role: 'worker' }),
    TypeError
  );
});

test('existing Staging-only Preview aliases are accepted without weakening project pin', () => {
  const alias = {
    ...ACTIVE,
    STAGING_SUPABASE_URL: undefined,
    NOVELIGHT_STAGING_SUPABASE_URL: ACTIVE.STAGING_SUPABASE_URL,
    NOVELIGHT_STAGING_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    PGSSLMODE: 'require',
    STAGING_FORMAL_RO_DATABASE_URL:
      'postgresql://novelight_formal_reader_ro:nonsecret@db.wmlzjgvxgoyrovdhbqbg.supabase.co:5432/postgres'
  };
  assert.equal(stagingReadOnlyGate(alias), true);
  const app = createStagingReadOnlyFormalApplication(alias);
  assert.equal(typeof app.readerHttp, 'function');
  assert.equal(typeof app.adminHttp, 'function');
  assert.equal(
    stagingReadOnlyGate({
      ...alias,
      NOVELIGHT_STAGING_SUPABASE_URL: 'https://fiepaguycecrredwrcwx.supabase.co'
    }),
    false
  );
  assert.equal(
    stagingReadOnlyGate({
      ...alias,
      STAGING_SUPABASE_URL: 'https://fiepaguycecrredwrcwx.supabase.co'
    }),
    false
  );
  assert.equal(
    stagingReadOnlyGate({
      ...alias,
      NOVELIGHT_SCOUT_FORMAL_STAGING_PROBE: undefined
    }),
    false
  );
  assert.equal(
    stagingReadOnlyGate({ ...alias, VERCEL_ENV: 'production' }),
    false
  );
  assert.throws(
    () =>
      createStagingReadOnlyFormalApplication({
        ...alias,
        STAGING_SUPABASE_PUBLISHABLE_KEY: 'wrong-key'
      }),
    /FORMAL_STAGING_AUTH_NOT_CONFIGURED/
  );
});
test('read-only gate rejects every write and unrelated reward view before DB access', async () => {
  let created = 0;
  const handler = createFormalStagingReadOnlyHandler({
    role: 'reader',
    env: ACTIVE,
    build: () => {
      created++;
      throw Error('SHOULD_NOT_BE_CALLED');
    }
  });
  const post = response();
  await handler(request('new_reader', 'POST'), post);
  assert.equal(post.code, 405);
  const exchange = response();
  await handler(request('exchange'), exchange);
  assert.equal(exchange.code, 404);
  assert.equal(created, 0);
  const admin = createFormalStagingReadOnlyHandler({
    role: 'admin',
    env: ACTIVE,
    build: () => {
      created++;
      throw Error('SHOULD_NOT_BE_CALLED');
    }
  });
  const reviewPost = response();
  await admin(request('earning_source', 'POST'), reviewPost);
  assert.equal(reviewPost.code, 405);
  assert.equal(created, 0);
});

test('Staging Session Pooler TLS verifies the pinned Supabase CA and host', () => {
  const original =
    'postgresql://novelight_formal_reader_ro:unit-test-only@db.wmlzjgvxgoyrovdhbqbg.supabase.co:5432/postgres';
  const env = {
    ...ACTIVE,
    PGSSLMODE: 'require',
    STAGING_FORMAL_RO_DATABASE_URL: original
  };
  const tls = createStagingFormalTlsOptions(env);
  assert.equal(tls.servername, 'aws-0-ap-northeast-1.pooler.supabase.com');
  assert.equal(tls.rejectUnauthorized, true);
  assert.equal(verifyStagingFormalRootCa(tls.ca), true);
  assert.equal(env.STAGING_FORMAL_RO_DATABASE_URL, original);
  assert.throws(
    () => verifyStagingFormalRootCa(tls.ca + 'TAMPER'),
    /FORMAL_STAGING_TLS_CA_UNVERIFIED/
  );
  assert.throws(
    () => createStagingFormalTlsOptions({ ...env, VERCEL_ENV: 'production' }),
    /FORMAL_STAGING_ROUTE_DISABLED/
  );
});

test('Vercel includes the pinned CA only in both Staging formal API functions', () => {
  const root = JSON.parse(
    readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')
  );
  assert.equal(
    root.functions['api/scout-formal-reader.js'].includeFiles,
    'certificates/supabase-root-2021.crt'
  );
  assert.equal(
    root.functions['api/scout-formal-admin.js'].includeFiles,
    'certificates/supabase-root-2021.crt'
  );
});

test('Staging read-only DIRECT route becomes official Session Pooler only in memory', () => {
  const original =
    'postgresql://novelight_formal_reader_ro:temporary-unit-password@db.wmlzjgvxgoyrovdhbqbg.supabase.co:5432/postgres';
  const env = {
    ...ACTIVE,
    PGSSLMODE: 'require',
    STAGING_FORMAL_RO_DATABASE_URL: original
  };
  const derived = deriveStagingReadOnlySessionPoolerUrl(env);
  const source = new URL(original);
  const target = new URL(derived);
  assert.equal(target.hostname, 'aws-0-ap-northeast-1.pooler.supabase.com');
  assert.equal(
    target.username,
    'novelight_formal_reader_ro.wmlzjgvxgoyrovdhbqbg'
  );
  assert.equal(target.password, source.password);
  assert.equal(target.port, '5432');
  assert.equal(target.pathname, source.pathname);
  assert.equal(target.protocol, source.protocol);
  assert.equal(target.search, '');
  assert.equal(target.hash, '');
  assert.equal(env.STAGING_FORMAL_RO_DATABASE_URL, original);
  assert.equal(
    verifyStagingReadOnlyDatabaseTarget({
      ...env,
      STAGING_FORMAL_RO_DATABASE_URL: derived
    }),
    derived
  );
  assert.equal(classifyStagingReaderDatabaseRoute(derived), 'POOLER');
  assert.equal(classifyStagingReaderDatabaseRoute(original), 'DIRECT');
});

test('Staging Session Pooler derivation fails closed for unexpected routes', () => {
  const valid =
    'postgresql://novelight_formal_reader_ro:temporary-unit-password@db.wmlzjgvxgoyrovdhbqbg.supabase.co:5432/postgres';
  const env = {
    ...ACTIVE,
    PGSSLMODE: 'require',
    STAGING_FORMAL_RO_DATABASE_URL: valid
  };
  const invalid = [
    { VERCEL_ENV: 'production' },
    { STAGING_PROJECT_REF: 'fiepaguycecrredwrcwx' },
    { PGSSLMODE: 'disable' },
    { STAGING_FORMAL_RO_DATABASE_URL: valid.replace(':5432/', ':6543/') },
    {
      STAGING_FORMAL_RO_DATABASE_URL: valid.replace(
        'novelight_formal_reader_ro:',
        'postgres:'
      )
    },
    {
      STAGING_FORMAL_RO_DATABASE_URL: valid.replace(
        'db.wmlzjgvxgoyrovdhbqbg.supabase.co',
        'db.fiepaguycecrredwrcwx.supabase.co'
      )
    },
    {
      STAGING_FORMAL_RO_DATABASE_URL: valid.replace(
        'db.wmlzjgvxgoyrovdhbqbg.supabase.co',
        'aws-0-ap-northeast-1.pooler.supabase.com'
      )
    },
    {
      STAGING_FORMAL_RO_DATABASE_URL: valid.replace(
        'temporary-unit-password',
        ''
      )
    }
  ];
  for (const override of invalid) {
    assert.throws(
      () => deriveStagingReadOnlySessionPoolerUrl({ ...env, ...override }),
      /FORMAL_STAGING_(?:ROUTE_DISABLED|READER_DB_INVALID)/
    );
  }
  assert.equal(env.STAGING_FORMAL_RO_DATABASE_URL, valid);
});

test('Staging database connection refuses a Production Postgres target before open', () => {
  const bad = {
    ...ACTIVE,
    STAGING_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    PGSSLMODE: 'require',
    STAGING_FORMAL_RO_DATABASE_URL:
      'postgresql://novelight_formal_reader_ro:nonsecret@db.fiepaguycecrredwrcwx.supabase.co:5432/postgres'
  };
  assert.throws(
    () => createStagingReadOnlyFormalApplication(bad),
    /FORMAL_STAGING_READER_DB_INVALID/
  );
});

test('verified Auth reader inspects only their canonical Point/XP and Level/Wallet, never auth.users', async () => {
  const queries = [];
  const pool = {
    async query() {
      throw Error('UNSCOPED_READER_QUERY');
    },
    async withVerifiedReaderQuery(userId, run) {
      assert.equal(userId, USER);
      return run(async (sql, args) => {
        queries.push({ sql, args });
        if (sql.includes(' as point_rows')) {
          return {
            rows: [
              {
                point_rows: '0',
                xp_rows: '0',
                level_rows: '0',
                wallet_rows: '0'
              }
            ]
          };
        }
        throw Error('UNEXPECTED_QUERY');
      });
    },
    async connect() {
      throw Error('WRITE_PATH_CALLED');
    }
  };
  const application = createUnregisteredFormalApplication({
    pool,
    supabase: {
      auth: {
        getUser: async () => ({
          data: {
            user: { id: USER, created_at: '2026-11-11T00:00:00.000Z' }
          }
        })
      }
    },
    now: () => Date.parse('2026-11-12T00:00:00.000Z'),
    stagingTestReferenceAt: '2026-11-10T00:00:00.000Z',
    stagingRef: STAGING_REF,
    releaseConfiguration: {},
    trustedServerAuthorization: {},
    env: ACTIVE
  });
  const handler = createFormalStagingReadOnlyHandler({
    role: 'reader',
    env: ACTIVE,
    build: () => application
  });
  const res = response();
  await handler(request('new_reader'), res);
  assert.equal(res.code, 200);
  assert.equal(res.body.status, 'new_reader_ready_for_initialization');
  assert.equal(res.body.initialLevel, 1);
  assert.equal(res.body.initialAvailablePoints, 0);
  assert.equal(queries.length, 1);
  assert.deepEqual(
    queries.map((q) => q.args),
    [[USER]]
  );
  assert.equal(
    queries.some((q) => q.sql.includes('auth.users')),
    false
  );
  assert.equal(typeof application.getNewReaderSummary, 'function');
  const earnings = await application.drainDueEarnings();
  assert.equal(earnings.status, 'formal_worker_disabled');
  const write = response();
  await handler(request('new_reader', 'POST'), write);
  assert.equal(write.code, 405);
  assert.equal(queries.length, 1);

  const admin = createFormalStagingReadOnlyHandler({
    role: 'admin',
    env: ACTIVE,
    build: () => application
  });
  const summary = response();
  await admin(request('new_readers'), summary);
  assert.equal(summary.code, 200);
  assert.equal(summary.body.status, 'staging_verified_admin_reader_only');
  assert.equal(summary.body.scope, 'verified_admin_self_only');
  assert.equal(
    summary.body.readerStatus,
    'new_reader_ready_for_initialization'
  );
  assert.deepEqual(summary.body.counts, {
    pointRows: 0,
    xpRows: 0,
    levelRows: 0,
    walletRows: 0
  });
  assert.equal(summary.body.totalRegistered, null);
  assert.equal(summary.body.initialized, null);
  assert.equal(summary.body.partial, null);
  assert.equal(summary.body.readyForPublicRelease, false);
  assert.equal(queries.length, 2);
  assert.deepEqual(
    queries.map((q) => q.args),
    [[USER], [USER]]
  );
  assert.equal(
    queries.some((q) => q.sql.includes('auth.users')),
    false
  );
});

test('missing Auth created_at fails closed without any DB read', async () => {
  let queried = 0;
  const app = createUnregisteredFormalApplication({
    pool: {
      query() {
        queried++;
        throw Error('UNSCOPED_READ');
      },
      withVerifiedReaderQuery() {
        queried++;
        throw Error('SHOULD_NOT_RUN');
      },
      connect() {
        throw Error('UNAPPROVED_WRITE');
      }
    },
    supabase: {
      auth: { getUser: async () => ({ data: { user: { id: USER } } }) }
    },
    stagingTestReferenceAt: '2026-11-10T00:00:00.000Z',
    stagingRef: STAGING_REF,
    releaseConfiguration: {},
    trustedServerAuthorization: {},
    env: ACTIVE
  });
  const route = createFormalStagingReadOnlyHandler({
    role: 'reader',
    env: ACTIVE,
    build: () => app
  });
  const res = response();
  await route(request('new_reader'), res);
  assert.equal(res.code, 503);
  assert.equal(res.body.error, 'FORMAL_NEW_READER_UNAVAILABLE');
  assert.equal(queried, 0);
});

test('scoped SQL uses transaction-local verified ID and clears it on commit or rollback', async () => {
  const calls = [];
  let released = 0;
  const connection = {
    async query(sql, args) {
      calls.push({ sql, args });
      if (sql.includes(' from public.scout_point_ledger')) {
        return { rows: [{ point_rows: '0' }] };
      }
      return { rows: [] };
    },
    release() {
      released++;
    }
  };
  const pool = { connect: async () => connection };
  const result = await withStagingVerifiedReaderQuery(pool, USER, (query) =>
    query(
      'select count(*) from public.scout_point_ledger where user_id=$1::uuid',
      [USER]
    )
  );
  assert.equal(result.rows[0].point_rows, '0');
  assert.equal(calls[0].sql, 'BEGIN READ ONLY');
  assert.match(
    calls[1].sql,
    /set_config\('novelight.formal_reader_id', \$1, true\)/
  );
  assert.deepEqual(calls[1].args, [USER]);
  assert.equal(calls.at(-1).sql, 'COMMIT');
  assert.equal(released, 1);
  calls.length = 0;
  await assert.rejects(
    withStagingVerifiedReaderQuery(pool, USER, (query) =>
      query('update public.scout_point_ledger set point_value=1', [])
    ),
    /READ_ONLY_QUERY_REQUIRED/
  );
  assert.equal(calls.at(-1).sql, 'ROLLBACK');
  assert.equal(released, 2);
  await assert.rejects(
    withStagingVerifiedReaderQuery(pool, 'not-a-user', () => {}),
    /Verified reader/
  );
  assert.equal(released, 2);
});
test('admin read-only proof verifies read/comment source without exposing content', async () => {
  const queries = [];
  const pool = {
    async query(sql, args) {
      queries.push({ sql, args });
      if (sql.includes('from public.valid_read_events')) {
        return {
          rows: [
            {
              id: READ,
              reader_id: USER,
              episode_id_snapshot: 7,
              qualified_at: '2026-11-12T00:00:00.000Z'
            }
          ]
        };
      }
      if (
        sql.includes('from public.novel_comments') &&
        sql.includes('where id=')
      ) {
        return {
          rows: [
            {
              id: COMMENT,
              user_id: USER,
              episode_id: 7,
              body: 'DO-NOT-EXPOSE-COMMENT',
              created_at: '2026-11-12T00:00:00.000Z'
            }
          ]
        };
      }
      if (sql.includes('from public.novel_comments')) return { rows: [] };
      throw Error('UNEXPECTED_QUERY');
    },
    async connect() {
      throw Error('WRITE_PATH_CALLED');
    }
  };
  const application = createUnregisteredFormalApplication({
    pool,
    supabase: {
      auth: { getUser: async () => ({ data: { user: { id: USER } } }) }
    },
    stagingTestReferenceAt: '2026-11-10T00:00:00.000Z',
    stagingRef: STAGING_REF,
    releaseConfiguration: {},
    trustedServerAuthorization: {},
    env: ACTIVE
  });
  const handler = createFormalStagingReadOnlyHandler({
    role: 'admin',
    env: ACTIVE,
    build: () => application
  });
  for (const [eventType, eventId] of [
    ['valid_read_qualified', READ],
    ['novel_episode_comment_reviewed', COMMENT]
  ]) {
    const res = response();
    await handler(
      request('earning_source', 'GET', { eventType, eventId }),
      res
    );
    assert.equal(res.code, 200);
    assert.equal(res.body.status, 'canonical_source_verified');
    assert.equal(res.body.mayIssuePoints, false);
    assert.equal(JSON.stringify(res.body).includes('DO-NOT-EXPOSE'), false);
  }
  assert.equal(queries.length, 3);
  const unsupported = response();
  await handler(
    request('earning_source', 'GET', { eventType: 'award', eventId: READ }),
    unsupported
  );
  assert.equal(unsupported.code, 400);
  const forbidden = response();
  const crossOrigin = request('earning_source', 'GET', {
    eventType: 'valid_read_qualified',
    eventId: READ
  });
  crossOrigin.headers = { ...headers, origin: 'https://evil.example' };
  await handler(crossOrigin, forbidden);
  assert.equal(forbidden.code, 403);
  assert.equal(queries.length, 3);
});
test('read-only connection requires dedicated Staging role (never postgres)', () => {
  const good = {
    ...ACTIVE,
    PGSSLMODE: 'require',
    STAGING_FORMAL_RO_DATABASE_URL:
      'postgresql://novelight_formal_reader_ro:nonsecret@db.wmlzjgvxgoyrovdhbqbg.supabase.co:5432/postgres'
  };
  assert.equal(
    verifyStagingReadOnlyDatabaseTarget(good),
    good.STAGING_FORMAL_RO_DATABASE_URL
  );
  assert.throws(
    () =>
      verifyStagingReadOnlyDatabaseTarget({
        ...good,
        STAGING_FORMAL_RO_DATABASE_URL:
          good.STAGING_FORMAL_RO_DATABASE_URL.replace(
            'novelight_formal_reader_ro:',
            'postgres:'
          )
      }),
    /FORMAL_STAGING_READER_DB_INVALID/
  );
  assert.throws(
    () =>
      verifyStagingReadOnlyDatabaseTarget({
        ...good,
        PGSSLMODE: 'disable'
      }),
    /FORMAL_STAGING_READER_DB_INVALID/
  );
});
const stagingRoleReviewSql = readFileSync(
  new URL(
    '../docs/plans/SCOUT-FORMAL-STAGING-READONLY-ROLE-REVIEW-20261112.sql',
    import.meta.url
  ),
  'utf8'
);
const activeRoleReviewSql = stagingRoleReviewSql.replace(/^--.*$/gm, '');

test('Staging role draft grants only the 6 required table column sets, without auth.users', () => {
  assert.match(stagingRoleReviewSql, /NOT A MIGRATION/);
  assert.match(stagingRoleReviewSql, /wmlzjgvxgoyrovdhbqbg/);
  assert.match(stagingRoleReviewSql, /server-side[\s\S]*getUser/);
  assert.match(
    activeRoleReviewSql,
    /CREATE ROLE novelight_formal_reader_ro WITH[\s\S]*?NOLOGIN/
  );
  assert.match(activeRoleReviewSql, /\bNOBYPASSRLS\b/);
  assert.match(activeRoleReviewSql, /default_transaction_read_only = on/);
  assert.equal(
    (activeRoleReviewSql.match(/\bGRANT SELECT \(/g) || []).length,
    6
  );
  assert.equal(
    (activeRoleReviewSql.match(/\bCREATE POLICY novelight_formal_ro_/g) || [])
      .length,
    6
  );
  assert.doesNotMatch(activeRoleReviewSql, /\bauth\.users\b/i);
  assert.doesNotMatch(activeRoleReviewSql, /\bON SCHEMA auth\b/i);
  assert.doesNotMatch(
    activeRoleReviewSql,
    /\bGRANT\s+(?:ALL|INSERT|UPDATE|DELETE|TRUNCATE|EXECUTE)\b/i
  );
  assert.doesNotMatch(activeRoleReviewSql, /\bGRANT\s+SELECT\s+ON\b/i);
  assert.doesNotMatch(
    activeRoleReviewSql,
    /\b(?:INSERT INTO|UPDATE|DELETE FROM|DROP TABLE|ALTER TABLE|CREATE TRIGGER|CREATE FUNCTION)\b/i
  );
  assert.doesNotMatch(activeRoleReviewSql, /\b(?:PASSWORD|LOGIN)\s+'[^']+'/i);
});

test('Staging RLS read scope uses transaction-local verified reader and post-reference events', () => {
  assert.equal(
    (
      activeRoleReviewSql.match(
        /current_setting\('novelight.formal_reader_id', true\)/g
      ) || []
    ).length,
    4
  );
  assert.equal((activeRoleReviewSql.match(/\bnullif\(/g) || []).length, 4);
  assert.match(
    activeRoleReviewSql,
    /qualified_at >= timestamptz '2026-11-10T00:00:00Z'/
  );
  assert.match(
    activeRoleReviewSql,
    /created_at >= timestamptz '2026-11-10T00:00:00Z'/
  );
  assert.doesNotMatch(
    activeRoleReviewSql,
    /\bFOR (?:INSERT|UPDATE|DELETE|ALL)\b/i
  );
  assert.match(
    stagingRoleReviewSql,
    /admin GET \?view=new_readers: VERIFIED ADMIN SELF ONLY/
  );
  assert.match(stagingRoleReviewSql, /Custom GUC values are/);
});

test('Staging reader GET diagnostic maps safe fixed categories only', () => {
  const cases = [
    [{ code: 'CERT_HAS_EXPIRED' }, 'P1_TLS'],
    [{ code: 'ERR_TLS_CERT_ALTNAME_INVALID' }, 'P1_TLS'],
    [{ code: 'ETIMEDOUT' }, 'P1_TIMEOUT'],
    [{ message: 'connection timeout' }, 'P1_TIMEOUT'],
    [{ code: 'ECONNREFUSED' }, 'P1_CONNECT'],
    [{ code: '28P01' }, 'P1_CONNECT'],
    [{ code: '08006' }, 'P1_CONNECT'],
    [{ code: '42501' }, 'P1_SQL'],
    [{ code: '42P01' }, 'P1_SQL'],
    [{ message: 'opaque exception with a secret' }, 'P1_OTHER']
  ];
  for (const [error, expected] of cases) {
    assert.equal(classifyStagingReaderReadFailure(error), expected);
  }
});

test('Staging DB route diagnostic reveals only a fixed connection type', () => {
  const direct =
    'postgresql://novelight_formal_reader_ro:dummy@db.wmlzjgvxgoyrovdhbqbg.supabase.co:5432/postgres';
  const pooler =
    'postgresql://novelight_formal_reader_ro.wmlzjgvxgoyrovdhbqbg:dummy@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres';
  assert.equal(classifyStagingReaderDatabaseRoute(direct), 'DIRECT');
  assert.equal(classifyStagingReaderDatabaseRoute(pooler), 'POOLER');
  assert.equal(classifyStagingReaderDatabaseRoute('REDACTED'), 'UNKNOWN');
  assert.equal(classifyStagingReaderDatabaseRoute(undefined), 'UNKNOWN');
  assert.equal(
    classifyStagingReaderDatabaseRoute(
      direct.replace('wmlzjgvxgoyrovdhbqbg', 'productionotherref')
    ),
    'UNKNOWN'
  );
  assert.equal(
    classifyStagingReaderDatabaseRoute(direct.replace(':dummy@', ':@')),
    'UNKNOWN'
  );
});

test('Staging DB connection diagnostics expose fixed subcodes only', () => {
  const cases = [
    [{ code: '28P01' }, 'P1_CONNECT_AUTH'],
    [{ code: 'ENOTFOUND' }, 'P1_CONNECT_DNS'],
    [{ code: 'EAI_AGAIN' }, 'P1_CONNECT_DNS'],
    [{ code: 'ENETUNREACH' }, 'P1_CONNECT_NETWORK'],
    [{ code: 'EHOSTUNREACH' }, 'P1_CONNECT_NETWORK'],
    [{ code: 'ECONNREFUSED' }, 'P1_CONNECT_REFUSED'],
    [{ code: 'ECONNRESET' }, 'P1_CONNECT_DROPPED'],
    [{ code: '08006' }, 'P1_CONNECT_DROPPED'],
    [{ code: '53300' }, 'P1_CONNECT_SERVER'],
    [{ message: 'hidden private connection credential' }, 'P1_CONNECT_OTHER']
  ];
  for (const [error, expected] of cases) {
    assert.equal(classifyStagingReaderConnectionFailure(error), expected);
  }
});

test('only scoped Staging reader GET adds fixed failure header', async () => {
  const failure = Object.assign(
    new Error('private URL, password and bearer must not be returned'),
    { code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' }
  );
  const service = Object.fromEntries(
    [
      'getReaderSnapshot',
      'requestExchange',
      'requestAiUse',
      'listPendingExchanges',
      'listRefundCandidates',
      'resolveExchange',
      'refundCommitted'
    ].map((name) => [name, () => null])
  );
  const supabase = {
    auth: { getUser: async () => ({ data: { user: { id: USER } } }) }
  };
  const args = {
    supabase,
    service,
    inspectNewReader: async () => {
      throw failure;
    }
  };
  const staging = createFormalUsageHttpHandlers({
    ...args,
    env: {
      ...ACTIVE,
      STAGING_FORMAL_RO_DATABASE_URL:
        'postgresql://novelight_formal_reader_ro:dummy@db.wmlzjgvxgoyrovdhbqbg.supabase.co:5432/postgres'
    }
  });
  const stagingResult = response();
  await staging.reader(request('new_reader'), stagingResult);
  assert.equal(stagingResult.code, 503);
  assert.deepEqual(stagingResult.body, {
    ok: false,
    error: 'FORMAL_REWARD_UNAVAILABLE'
  });
  assert.equal(stagingResult.headers['X-NOVELIGHT-P1-Read-Failure'], 'P1_TLS');
  assert.equal(stagingResult.headers['X-NOVELIGHT-P1-DB-Route'], 'DIRECT');
  assert.equal(
    stagingResult.headers['X-NOVELIGHT-P1-Connect-Detail'],
    undefined
  );
  assert.doesNotMatch(
    JSON.stringify(stagingResult),
    /private URL|password|bearer/
  );

  const production = createFormalUsageHttpHandlers({
    ...args,
    env: { ...ACTIVE, VERCEL_ENV: 'production' }
  });
  const productionResult = response();
  await production.reader(request('new_reader'), productionResult);
  assert.equal(productionResult.code, 503);
  assert.equal(
    productionResult.headers['X-NOVELIGHT-P1-Read-Failure'],
    undefined
  );
  assert.equal(productionResult.headers['X-NOVELIGHT-P1-DB-Route'], undefined);
  assert.equal(
    productionResult.headers['X-NOVELIGHT-P1-Connect-Detail'],
    undefined
  );

  const unauthorized = request('new_reader');
  unauthorized.headers = { ...headers, authorization: '' };
  const denied = response();
  await staging.reader(unauthorized, denied);
  assert.equal(denied.code, 401);
  assert.equal(denied.headers['X-NOVELIGHT-P1-Read-Failure'], undefined);
  assert.equal(denied.headers['X-NOVELIGHT-P1-DB-Route'], undefined);
  assert.equal(denied.headers['X-NOVELIGHT-P1-Connect-Detail'], undefined);

  const connectionFailure = Object.assign(
    new Error('cannot reach private address'),
    { code: 'ENETUNREACH' }
  );
  const scopedPooler = createFormalUsageHttpHandlers({
    ...args,
    inspectNewReader: async () => {
      throw connectionFailure;
    },
    env: {
      ...ACTIVE,
      STAGING_FORMAL_RO_DATABASE_URL:
        'postgresql://novelight_formal_reader_ro.wmlzjgvxgoyrovdhbqbg:dummy@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres'
    }
  });
  const connectResult = response();
  await scopedPooler.reader(request('new_reader'), connectResult);
  assert.equal(connectResult.code, 503);
  assert.equal(
    connectResult.headers['X-NOVELIGHT-P1-Read-Failure'],
    'P1_CONNECT'
  );
  assert.equal(connectResult.headers['X-NOVELIGHT-P1-DB-Route'], 'POOLER');
  assert.equal(
    connectResult.headers['X-NOVELIGHT-P1-Connect-Detail'],
    'P1_CONNECT_NETWORK'
  );
  assert.deepEqual(connectResult.body, {
    ok: false,
    error: 'FORMAL_REWARD_UNAVAILABLE'
  });
});

const P2_ADMIN = '2e8848b5-c92a-4d67-9f9f-fbfc76854f5e';
const P2_FIXTURE = '35a08993-05ff-4626-b88e-dd23ac4322ad';
const P2_OTHER = '8b5d06e7-24f1-4f47-ba57-d90722da7e94';
const P2_ENV = {
  ...ACTIVE,
  NOVELIGHT_ADMIN_USER_IDS: P2_ADMIN,
  VERCEL_GIT_COMMIT_REF:
    'feature/scout-formal-qualified-earnings-offline-20261116'
};
const P2_VIEW = 'point_xp_rls_proof';

function p2Fixture({
  env = P2_ENV,
  user = P2_ADMIN,
  mutate = (row) => row
} = {}) {
  const calls = [];
  const pool = {
    async withVerifiedReaderQuery(scope, run) {
      return run(async (sql, args) => {
        calls.push({ scope, sql, args });
        const own = scope === P2_FIXTURE;
        return {
          rows: [
            mutate(
              {
                role_ok: true,
                read_only: true,
                reader_scope: scope,
                point_rls: true,
                xp_rls: true,
                point_rows: own ? '3' : '0',
                xp_rows: own ? '2' : '0'
              },
              scope
            )
          ]
        };
      });
    }
  };
  const supabase = {
    auth: {
      getUser: async () => ({ data: { user: { id: user } } })
    }
  };
  const rlsProofHttp = createStagingRlsProofHttp({ pool, supabase, env });
  const handler = createFormalStagingReadOnlyHandler({
    role: 'admin',
    env,
    build: () => ({ rlsProofHttp })
  });
  return { handler, calls };
}

test('P2 fixed RLS proof compares the same fixture and SQL under isolated scopes', async () => {
  const { handler, calls } = p2Fixture();
  const res = response();
  await handler(request(P2_VIEW), res);
  assert.equal(res.code, 200);
  assert.equal(res.body.status, 'p2_point_xp_rls_isolation_verified');
  assert.deepEqual(res.body.positiveControl, { point: 3, xp: 2 });
  assert.deepEqual(res.body.negativeControl, { point: 0, xp: 0 });
  assert.equal(res.body.pointXpDataIsolationProven, true);
  assert.equal(res.body.readyForPublicRelease, false);
  assert.deepEqual(
    calls.map((call) => call.scope),
    [P2_FIXTURE, P2_OTHER, P2_FIXTURE]
  );
  assert.equal(new Set(calls.map((call) => call.sql)).size, 1);
  for (const call of calls) {
    assert.deepEqual(call.args, [P2_FIXTURE]);
    assert.match(call.sql, /^\s*select\s/i);
  }
  assert.equal(JSON.stringify(res.body).includes(P2_FIXTURE), false);
});

test('P2 proof refuses unauthorized identity, arbitrary input, writes and environment drift', async () => {
  const cases = [
    { options: { user: P2_OTHER }, req: request(P2_VIEW), code: 403 },
    {
      options: {
        user: P2_OTHER,
        env: { ...P2_ENV, NOVELIGHT_ADMIN_USER_IDS: P2_OTHER }
      },
      req: request(P2_VIEW),
      code: 403
    },
    { req: { ...request(P2_VIEW), headers: {} }, code: 401 },
    {
      req: {
        ...request(P2_VIEW),
        headers: { ...headers, origin: 'https://evil.example' }
      },
      code: 403
    },
    { req: request(P2_VIEW, 'POST'), code: 405 },
    { req: request('rls_isolation_proof'), code: 404 },
    { req: request(P2_VIEW, 'GET', { userId: P2_OTHER }), code: 404 },
    { req: request(P2_VIEW, 'GET', { sql: 'select 1' }), code: 404 },
    {
      options: { env: { ...P2_ENV, VERCEL_ENV: 'production' } },
      req: request(P2_VIEW),
      code: 404
    },
    {
      options: { env: { ...P2_ENV, VERCEL_GIT_COMMIT_REF: 'other' } },
      req: request(P2_VIEW),
      code: 404
    },
    {
      options: { env: { ...P2_ENV, STAGING_PROJECT_REF: 'other' } },
      req: request(P2_VIEW),
      code: 404
    }
  ];
  for (const item of cases) {
    const { handler, calls } = p2Fixture(item.options);
    const res = response();
    await handler(item.req, res);
    assert.equal(res.code, item.code);
    assert.equal(calls.length, 0);
  }
  const reader = createFormalStagingReadOnlyHandler({
    role: 'reader',
    env: P2_ENV,
    build: () => {
      throw new Error('MUST_NOT_BUILD');
    }
  });
  const res = response();
  await reader(request(P2_VIEW), res);
  assert.equal(res.code, 404);
});

test('P2 proof holds on role, transaction, scope, RLS, missing fixture or leakage', async () => {
  const failures = [
    (row) => ({ ...row, role_ok: false }),
    (row) => ({ ...row, read_only: false }),
    (row) => ({ ...row, reader_scope: P2_OTHER }),
    ...['point_rls', 'xp_rls'].map((key) => (row) => ({
      ...row,
      [key]: false
    })),
    (row) => ({ ...row, point_rows: '0' }),
    (row) => ({ ...row, xp_rows: '0' }),
    (row, scope) => (scope === P2_OTHER ? { ...row, point_rows: '1' } : row),
    (row, scope) => (scope === P2_OTHER ? { ...row, xp_rows: '1' } : row)
  ];
  for (const mutate of failures) {
    const { handler } = p2Fixture({ mutate });
    const res = response();
    await handler(request(P2_VIEW), res);
    assert.equal(res.code, 503);
    assert.deepEqual(res.body, { ok: false, error: 'P2_RLS_PROOF_HOLD' });
  }
});
