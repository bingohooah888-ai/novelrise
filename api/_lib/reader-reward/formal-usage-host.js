// Formal rewards host composition. This module is NOT an API route.
// It does not create DB connections, activate flags or load secrets.
// Application release wiring must remain absent until a dedicated approval.
import { createFormalRewardUsageService } from './formal-usage-service.js';
import { createFormalUsageHttpHandlers } from './formal-usage-http.js';
import { createFormalUsagePostgresRepository } from './formal-usage-postgres-repository.js';
import { createFormalCanonicalReader } from './formal-canonical-reader.js';
import { createFormalScoutOverviewReader } from './formal-scout-overview-reader.js';
import { createFormalAuthorGrowthReader } from './formal-author-growth-reader.js';
import { createFormalReaderSeedEvidenceReader } from './formal-reader-seed-evidence.js';

export function createUnregisteredFormalRewardHost({
  repository,
  supabase,
  releaseConfiguration,
  trustedServerAuthorization,
  catalog,
  policy,
  aiExecutor,
  verifyGiftReceipt,
  verifyGiftNonFulfillment,
  verifyGiftRefund,
  verifyAiRefund,
  getScoutOverview,
  getAuthorGrowth,
  getReaderSeedEvidence,
  env,
  initializeNewReader,
  inspectNewReader,
  inspectEarningSource,
  getNewReaderSummary,
  getAdminRewardOverview,
  getAdminBadgeCatalog,
  getAdminBadgeHistory,
  getAdminWalletCohort,
  getAdminSettlementRecovery,
  getAdminMaintenanceReadiness
} = {}) {
  const service = createFormalRewardUsageService({
    repository,
    releaseConfiguration,
    trustedServerAuthorization,
    catalog,
    policy,
    aiExecutor,
    verifyGiftReceipt,
    verifyGiftNonFulfillment,
    verifyGiftRefund,
    verifyAiRefund,
    getScoutOverview,
    getAuthorGrowth,
    getReaderSeedEvidence
  });
  const handlers = createFormalUsageHttpHandlers({
    service,
    supabase,
    env,
    initializeNewReader,
    inspectNewReader,
    inspectEarningSource,
    getNewReaderSummary,
    getAdminRewardOverview,
    getAdminBadgeCatalog,
    getAdminBadgeHistory,
    getAdminWalletCohort,
    getAdminSettlementRecovery,
    getAdminMaintenanceReadiness
  });
  return Object.freeze({ service, handlers });
}

export function createUnregisteredFormalPostgresRewardHost({
  pool,
  readFormalAccount,
  readCanonicalPointHistory,
  unitVerification,
  stage1ReleaseAt,
  now,
  ...host
} = {}) {
  if (typeof pool?.query !== 'function')
    throw new TypeError('Trusted PostgreSQL query executor required');
  const stage1 = host.releaseConfiguration?.formalStage1SplitAssets === true;
  if (stage1 !== (stage1ReleaseAt !== undefined))
    throw new Error('FORMAL_STAGE1_RELEASE_TIMESTAMP_REQUIRED');
  // The Stage 1 service contract is not yet connected. Prepare only the
  // dormant reader composition; do not activate the legacy usage service.
  if (
    stage1 &&
    (host.releaseConfiguration?.formalRewardsEnabled === true ||
      host.releaseConfiguration?.formalEarningsEnabled === true ||
      host.releaseConfiguration?.productionCutoverApproved === true)
  )
    throw new Error('FORMAL_STAGE1_SERVICE_NOT_CONNECTED');
  if (stage1)
    host.releaseConfiguration = Object.freeze({
      ...host.releaseConfiguration,
      formalRewardsEnabled: false,
      formalEarningsEnabled: false,
      productionCutoverApproved: false
    });
  const canonicalReader = createFormalCanonicalReader({
    query: pool.query.bind(pool),
    unitVerification,
    stage1ReleaseAt,
    now
  });
  const repository = createFormalUsagePostgresRepository({
    pool,
    canonicalReader,
    readFormalAccount: readFormalAccount || canonicalReader.readFormalAccount,
    readCanonicalPointHistory:
      readCanonicalPointHistory || canonicalReader.readCanonicalPointHistory
  });
  const scoutReader = createFormalScoutOverviewReader({
    query: pool.query.bind(pool)
  });
  const authorReader = createFormalAuthorGrowthReader({
    query: pool.query.bind(pool)
  });
  const readerSeedEvidence = createFormalReaderSeedEvidenceReader({
    query: pool.query.bind(pool)
  });
  return createUnregisteredFormalRewardHost({
    ...host,
    getScoutOverview: scoutReader.read,
    getAuthorGrowth: authorReader.read,
    getReaderSeedEvidence: readerSeedEvidence.read,
    repository,
    getAdminRewardOverview: repository.getAdminRewardOverview
  });
}
