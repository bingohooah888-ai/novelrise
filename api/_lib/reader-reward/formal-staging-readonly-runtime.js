// Staging-only, read-only mount for the existing formal reader/admin handlers.
// Never enables formal launch, reward issuance, wallet mutation or a worker.
import { createHash, X509Certificate } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { URL } from 'node:url';
import { createUnregisteredFormalApplication } from './formal-application-host.js';
import { requireAdmin } from '../admin-auth.js';

const STAGING_REF = 'wmlzjgvxgoyrovdhbqbg';
const STAGING_URL = 'https://' + STAGING_REF + '.supabase.co';
const PROOF_REFERENCE = '2026-11-10T00:00:00.000Z';
const STAGING_READ_ONLY_ROLE = 'novelight_formal_reader_ro';
const SESSION_POOLER_HOST = /^aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$/;
// Official Staging Session Pooler host verified in the authenticated Connect UI.
const STAGING_SESSION_POOLER_HOST = 'aws-0-ap-northeast-1.pooler.supabase.com';

export function verifyStagingReadOnlyDatabaseTarget(env) {
  const value = env.STAGING_FORMAL_RO_DATABASE_URL;
  if (env.PGSSLMODE !== 'require' || typeof value !== 'string' || !value)
    throw new Error('FORMAL_STAGING_READER_DB_INVALID');
  let target;
  try {
    target = new URL(value);
  } catch {
    throw new Error('FORMAL_STAGING_READER_DB_INVALID');
  }
  const credentialsOk =
    ['postgres:', 'postgresql:'].includes(target.protocol) &&
    Boolean(target.password) &&
    target.pathname === '/postgres' &&
    !target.search &&
    !target.hash;
  const direct =
    target.hostname === 'db.' + STAGING_REF + '.supabase.co' &&
    target.username === STAGING_READ_ONLY_ROLE &&
    (!target.port || target.port === '5432');
  const pooler =
    SESSION_POOLER_HOST.test(target.hostname) &&
    target.username === STAGING_READ_ONLY_ROLE + '.' + STAGING_REF &&
    target.port === '5432';
  if (!credentialsOk || !(direct || pooler))
    throw new Error('FORMAL_STAGING_READER_DB_INVALID');
  return value;
}

// Build only an in-memory Pooler URL. The protected Vercel Secret, database
// role, password and effective read-only permissions remain unchanged.
export function deriveStagingReadOnlySessionPoolerUrl(env) {
  if (!stagingReadOnlyGate(env)) {
    throw new Error('FORMAL_STAGING_ROUTE_DISABLED');
  }
  const original = new URL(verifyStagingReadOnlyDatabaseTarget(env));
  if (
    original.hostname !== 'db.' + STAGING_REF + '.supabase.co' ||
    original.username !== STAGING_READ_ONLY_ROLE
  ) {
    throw new Error('FORMAL_STAGING_READER_DB_INVALID');
  }
  original.hostname = STAGING_SESSION_POOLER_HOST;
  original.username = STAGING_READ_ONLY_ROLE + '.' + STAGING_REF;
  original.port = '5432';
  const derived = original.toString();
  verifyStagingReadOnlyDatabaseTarget({
    ...env,
    STAGING_FORMAL_RO_DATABASE_URL: derived
  });
  return derived;
}

const STAGING_PINNED_CA_PEM_SHA256 =
  '700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7';
const STAGING_PINNED_CA_DER_SHA256 =
  '807025ad50d4ed219d2c9c7d299c004f824eb00cf7f65afef607d07b72e6cafa';

export function verifyStagingFormalRootCa(pem) {
  try {
    if (
      typeof pem !== 'string' ||
      createHash('sha256').update(pem, 'utf8').digest('hex') !==
        STAGING_PINNED_CA_PEM_SHA256
    )
      throw new Error('CA_HASH_MISMATCH');
    const cert = new X509Certificate(pem);
    const now = Date.now();
    if (
      createHash('sha256').update(cert.raw).digest('hex') !==
        STAGING_PINNED_CA_DER_SHA256 ||
      !cert.ca ||
      !cert.subject.includes('CN=Supabase Root 2021 CA') ||
      cert.issuer !== cert.subject ||
      !cert.verify(cert.publicKey) ||
      Date.parse(cert.validFrom) > now ||
      Date.parse(cert.validTo) <= now
    )
      throw new Error('CA_CERTIFICATE_INVALID');
    return true;
  } catch {
    throw new Error('FORMAL_STAGING_TLS_CA_UNVERIFIED');
  }
}

export function createStagingFormalTlsOptions(env) {
  // Never read or trust a runtime-generated certificate or a client secret.
  const target = new URL(deriveStagingReadOnlySessionPoolerUrl(env));
  try {
    const path = join(process.cwd(), 'certificates', 'supabase-root-2021.crt');
    const info = lstatSync(path);
    if (!info.isFile() || info.isSymbolicLink()) {
      throw new Error('CA_FILE_INVALID');
    }
    const ca = readFileSync(path, 'utf8');
    verifyStagingFormalRootCa(ca);
    return { ca, rejectUnauthorized: true, servername: target.hostname };
  } catch {
    throw new Error('FORMAL_STAGING_TLS_CA_UNVERIFIED');
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SELECT_ONLY = /^\s*select\s/i;

// Each verified reader is scoped to ONE PostgreSQL transaction. SET LOCAL
// cannot persist across requests or leak when the pool reuses a connection.
// This guards accidental cross-reader access; DB-role secret compromise must
// still be treated as critical, because custom GUCs are not tamper-proof.
export async function withStagingVerifiedReaderQuery(pgPool, userId, run) {
  if (!UUID.test(userId || '') || typeof run !== 'function')
    throw new TypeError('Verified reader and scoped query callback required');
  const connection = await pgPool.connect();
  let started = false;
  try {
    await connection.query('BEGIN READ ONLY');
    started = true;
    await connection.query(
      "select set_config('novelight.formal_reader_id', $1, true)",
      [userId]
    );
    const query = (sql, params) => {
      if (typeof sql !== 'string' || !SELECT_ONLY.test(sql))
        throw new Error('FORMAL_STAGING_READ_ONLY_QUERY_REQUIRED');
      return connection.query(sql, params);
    };
    const result = await run(query);
    await connection.query('COMMIT');
    started = false;
    return result;
  } catch (error) {
    if (started) {
      try {
        await connection.query('ROLLBACK');
      } catch {
        // Original exception takes precedence; never echo DB secrets.
      }
    }
    throw error;
  } finally {
    connection.release();
  }
}

export function stagingReadOnlyGate(env = process.env) {
  // Reuse the existing Staging-only Preview alias when the dedicated
  // formal-proof name is unset. Never fall back to generic SUPABASE_URL,
  // which may point at Production.
  const stagedUrl =
    env.STAGING_SUPABASE_URL ?? env.NOVELIGHT_STAGING_SUPABASE_URL;
  return (
    env.VERCEL_ENV === 'preview' &&
    env.NOVELIGHT_SCOUT_FORMAL_STAGING_PROBE === 'read-only' &&
    stagedUrl === STAGING_URL &&
    env.STAGING_PROJECT_REF === STAGING_REF
  );
}

// Temporary P1 diagnostic: fixed internal E2E fixtures only, never a general
// reader impersonation or SQL endpoint. Remove before formal release.
const P1_BRANCH = 'feature/scout-formal-qualified-earnings-offline-20261116';
const P1_ADMIN = '2e8848b5-c92a-4d67-9f9f-fbfc76854f5e';
const P1_FIXTURE = '8b5d06e7-24f1-4f47-ba57-d90722da7e94';
const P1_OTHER = '12db7796-1c3b-46db-8964-500dd4d84d44';
const P1_VIEW = 'rls_isolation_proof';
const P1_SQL = `
  select
    (current_user = 'novelight_formal_reader_ro'
      and session_user = 'novelight_formal_reader_ro') as role_ok,
    (current_setting('transaction_read_only') = 'on') as read_only,
    current_setting('novelight.formal_reader_id', true) as reader_scope,
    row_security_active('public.scout_point_ledger'::regclass) as point_rls,
    row_security_active('public.scout_xp_ledger'::regclass) as xp_rls,
    row_security_active('novelight_formal_private.scout_level_state'::regclass) as level_rls,
    row_security_active('novelight_formal_private.scout_point_usage_wallets'::regclass) as wallet_rls,
    (select count(user_id)::text
      from novelight_formal_private.scout_level_state
      where user_id = $1::uuid) as level_rows,
    (select count(user_id)::text
      from novelight_formal_private.scout_point_usage_wallets
      where user_id = $1::uuid) as wallet_rows
`;

function p1ProofGate(env) {
  return stagingReadOnlyGate(env) && env.VERCEL_GIT_COMMIT_REF === P1_BRANCH;
}

export function createStagingRlsProofHttp({ pool, supabase, env }) {
  return async function rlsProofHttp(req, res) {
    if (
      !p1ProofGate(env) ||
      req?.query?.view !== P1_VIEW ||
      Object.keys(req.query).length !== 1
    ) {
      return res.status(404).json({ ok: false, error: 'NOT_FOUND' });
    }
    if (req.method !== 'GET') {
      return res.status(405).json({ ok: false, error: 'METHOD_NOT_ALLOWED' });
    }
    try {
      const admin = await requireAdmin({ req, res, supabase, env });
      if (!admin) return;
      if (admin.id !== P1_ADMIN) {
        return res.status(403).json({ ok: false, error: 'FORBIDDEN' });
      }
      // Use the same fixed SELECT and target in every transaction. Only the
      // transaction-local RLS scope changes. A second positive control guards
      // against a fixture disappearing during the negative control.
      const observe = async (scope) => {
        const result = await pool.withVerifiedReaderQuery(scope, (query) =>
          query(P1_SQL, [P1_FIXTURE])
        );
        if (result.rows?.length !== 1) throw new Error('P1_PROOF_HOLD');
        const row = result.rows[0];
        if (
          row.role_ok !== true ||
          row.read_only !== true ||
          row.reader_scope !== scope ||
          row.point_rls !== true ||
          row.xp_rls !== true ||
          row.level_rls !== true ||
          row.wallet_rls !== true
        ) {
          throw new Error('P1_PROOF_HOLD');
        }
        return {
          level: row.level_rows,
          wallet: row.wallet_rows
        };
      };
      const own = await observe(P1_FIXTURE);
      if (own.level !== '1' || own.wallet !== '1') {
        throw new Error('P1_PROOF_HOLD');
      }
      const other = await observe(P1_OTHER);
      if (other.level !== '0' || other.wallet !== '0') {
        throw new Error('P1_PROOF_HOLD');
      }
      const ownAgain = await observe(P1_FIXTURE);
      if (ownAgain.level !== '1' || ownAgain.wallet !== '1') {
        throw new Error('P1_PROOF_HOLD');
      }
      return res.status(200).json({
        ok: true,
        status: 'p1_rls_isolation_verified',
        dedicatedRoleVerified: true,
        readOnlyVerified: true,
        rlsActive: { point: true, xp: true, level: true, wallet: true },
        positiveControl: { level: 1, wallet: 1 },
        negativeControl: { level: 0, wallet: 0 },
        positiveControlRecheck: true,
        pointXpDataIsolationProven: false,
        readyForPublicRelease: false
      });
    } catch {
      // Do not expose query output, connection strings, user IDs or errors.
      return res.status(503).json({ ok: false, error: 'P1_RLS_PROOF_HOLD' });
    }
  };
}

export function createStagingReadOnlyFormalApplication(env = process.env) {
  if (!stagingReadOnlyGate(env)) {
    throw new Error('FORMAL_STAGING_ROUTE_DISABLED');
  }
  // Never reuse migration sync's privileged postgres credentials in an HTTP route.
  const readOnlyDatabaseUrl = deriveStagingReadOnlySessionPoolerUrl(env);
  const publishableKey =
    env.STAGING_SUPABASE_PUBLISHABLE_KEY ??
    env.NOVELIGHT_STAGING_SUPABASE_PUBLISHABLE_KEY;
  if (
    typeof publishableKey !== 'string' ||
    !publishableKey.startsWith('sb_publishable_')
  ) {
    throw new Error('FORMAL_STAGING_AUTH_NOT_CONFIGURED');
  }
  const client = new pg.Pool({
    connectionString: readOnlyDatabaseUrl,
    ssl: createStagingFormalTlsOptions(env),
    // Defense in depth: each PostgreSQL session is transaction-read-only.
    options: '-c default_transaction_read_only=on',
    max: 1,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 5000,
    allowExitOnIdle: true
  });
  const pool = Object.freeze({
    // The request paths below use SELECT-only queries. Do not expose a
    // write-capable pg client or a transaction/connection handle.
    query(sql, params) {
      if (typeof sql !== 'string' || !SELECT_ONLY.test(sql)) {
        throw new Error('FORMAL_STAGING_READ_ONLY_QUERY_REQUIRED');
      }
      return client.query(sql, params);
    },
    withVerifiedReaderQuery(userId, run) {
      return withStagingVerifiedReaderQuery(client, userId, run);
    },
    connect() {
      throw new Error('FORMAL_STAGING_TRANSACTIONS_DISABLED');
    }
  });
  const supabase = createClient(STAGING_URL, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const application = createUnregisteredFormalApplication({
    pool,
    supabase,
    stagingRef: STAGING_REF,
    stagingTestReferenceAt: PROOF_REFERENCE,
    // Snapshot/cutover validation must remain off until separately approved.
    unitVerification: {},
    releaseConfiguration: {
      formalRewardsEnabled: false,
      formalEarningsEnabled: false,
      formalWorkerEnabled: false,
      formalNewReaderOnboardingEnabled: false,
      productionCutoverApproved: false
    },
    trustedServerAuthorization: {
      approved: false,
      serviceRoleVerified: false,
      verifiedByTrustedServer: false,
      trustedServerVerified: false
    },
    // Existing fixed staging diagnostics must report the effective route.
    // This copy never mutates process.env or the stored Vercel Secret.
    env: { ...env, STAGING_FORMAL_RO_DATABASE_URL: readOnlyDatabaseUrl }
  });
  return Object.freeze({
    ...application,
    rlsProofHttp: createStagingRlsProofHttp({ pool, supabase, env })
  });
}

export function createFormalStagingReadOnlyHandler({
  role,
  env = process.env,
  build = createStagingReadOnlyFormalApplication
} = {}) {
  if (!['reader', 'admin'].includes(role)) {
    throw new TypeError('A fixed formal route role is required');
  }
  let application;
  return async function stagingFormalRoute(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!stagingReadOnlyGate(env)) {
      return res.status(404).json({ ok: false, error: 'NOT_FOUND' });
    }
    if (req?.method !== 'GET') {
      return res.status(405).json({ ok: false, error: 'METHOD_NOT_ALLOWED' });
    }
    // Do not expose exchange, AI use, initialization, payment or worker actions.
    if (
      (role === 'reader' && req.query?.view !== 'new_reader') ||
      (role === 'admin' &&
        !['new_readers', 'earning_source', P1_VIEW].includes(req.query?.view))
    ) {
      return res.status(404).json({ ok: false, error: 'NOT_FOUND' });
    }
    if (
      req.query?.view === P1_VIEW &&
      (!p1ProofGate(env) || Object.keys(req.query).length !== 1)
    ) {
      return res.status(404).json({ ok: false, error: 'NOT_FOUND' });
    }
    try {
      if (!application) application = await build(env);
      if (role === 'admin' && req.query?.view === P1_VIEW) {
        return application.rlsProofHttp(req, res);
      }
      return role === 'reader'
        ? application.readerHttp(req, res)
        : application.adminHttp(req, res);
    } catch {
      return res.status(503).json({
        ok: false,
        error: 'FORMAL_STAGING_READ_ONLY_UNAVAILABLE'
      });
    }
  };
}
