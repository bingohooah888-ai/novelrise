import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  LOCAL_ANALYTICS,
  ANALYTICS_PROJECT,
  localAnalyticsEnabled,
  createLocalAnalyticsDelegation
} from '../api/_lib/ai/isolated-text-delegation.js';
import {
  createLocalAnalyticsExecution,
  createTextReaders
} from '../api/_lib/ai/text-execution.js';
import { TEXT_CARRIED_RESERVATION } from '../api/_lib/ai/prepublish-trial-provider.js';
import { runLocalReview } from './helpers/local-six-host.mjs';
import {
  isolatedTextHostFixture,
  sourceToken,
  financialToken,
  sourceActor,
  financialActor,
  sourceUrl,
  financialUrl,
  commentId
} from './helpers/isolated-text-host.mjs';

const sha = execFileSync('git', ['rev-parse', 'HEAD'], {
  encoding: 'utf8'
}).trim();
const hash = (x) =>
  createHash('sha256').update(JSON.stringify(x)).digest('hex');
const endpoint = 'http://127.0.0.1:58293';
const switches = {
  NOVELIGHT_AI_ENABLED: 'false',
  NOVELIGHT_AI_REVIEW_ENABLED: 'false',
  NOVELIGHT_AI_ADMIN_PREVIEW_ENABLED: 'false',
  NOVELIGHT_AI_020705_ONE_SHOT_ENABLED: 'false'
};
function fixture(featureKey, sourceRole, selection, live = false) {
  const f = isolatedTextHostFixture();
  const { binding, grant } = f;
  const payer = live ? TEXT_CARRIED_RESERVATION.actorId : financialActor;
  const accounting = live ? financialUrl : 'http://127.0.0.1:58393';
  const side = (url, local, token, id) => {
    const client = f.client(url);
    const claims = client.auth.getClaims;
    client.supabaseUrl = local;
    client.auth.getClaims = async (t) => {
      assert.equal(t, token);
      const r = await claims(t);
      Object.assign(r.data.claims, { iss: local + '/auth/v1', sub: id });
      return r;
    };
    return client;
  };
  const source = side(sourceUrl, endpoint, sourceToken, sourceActor);
  const financial = side(financialUrl, accounting, financialToken, payer);
  if (live) {
    financial.auth.getUser = async () => ({ data: { user: { id: payer } } });
    financial.from = () => ({
      select() {
        return this;
      },
      eq() {
        return this;
      },
      maybeSingle: async () => ({ data: { id: 5991, user_id: payer } })
    });
  }
  Object.assign(binding, {
    sourceRole,
    featureKey,
    sourceWorkId: selection.novelId ? Number(selection.novelId) : null,
    selectionHash: hash(selection),
    financialActorId: payer
  });
  delete grant.previewHost;
  Object.assign(grant, {
    kind: live ? LOCAL_ANALYTICS : 'local-evidence-v1',
    sourceUrl: endpoint,
    accountingUrl: accounting,
    sha
  });
  const server = {
    source,
    financial,
    sourceService: source,
    financialService: financial,
    financialActorIds: [payer],
    sourceToken,
    financialToken,
    sha
  };
  return {
    server,
    grant,
    binding,
    state: f.state,
    body: { featureKey, selection, action: 'prepare' }
  };
}

test('incident: one completed UTC day, exact projection, admin only; no dispatch', async () => {
  const saved = process.env;
  try {
    process.env = { ...switches, NOVELIGHT_LOCAL_EVIDENCE: LOCAL_ANALYTICS };
    const key = 'error-log-summary';
    assert.equal(localAnalyticsEnabled(key), false);
    process.env.NOVELIGHT_LOCAL_INCIDENT_ADMIN_ID = sourceActor;
    const { server, grant, binding, body } = fixture(
      key,
      'admin',
      { days: 1 },
      true
    );
    const end = Math.floor(Date.now() / 86400000) * 86400000;
    Object.assign(grant, {
      incidentUtcDay: new Date(end - 86400000).toISOString().slice(0, 10),
      providerProjectId: ANALYTICS_PROJECT,
      providerPrerequisitesVerified: true,
      priorNanoUSD: 595982900,
      batchNanoUSD: 679400,
      usageCheckedAt: new Date().toISOString(),
      model: 'gpt-5.6-luna',
      capMicros: 250000000,
      maxInputTokens: 922000,
      maxOutputTokens: 4096,
      inputMicrosPerMillion: 254100000,
      outputMicrosPerMillion: 457380000,
      externalProcessingApproved: true
    });
    const verify = () =>
      createLocalAnalyticsDelegation(server, key).verify(body);
    await verify();
    for (const [object, k, v] of [
      [grant, 'incidentUtcDay', '2020-01-01'],
      [grant, 'batchNanoUSD', 0],
      [binding, 'sourceRole', 'author'],
      [binding, 'sourceWorkId', 701],
      [process.env, 'NOVELIGHT_LOCAL_INCIDENT_ADMIN_ID', commentId]
    ]) {
      const before = object[k];
      object[k] = v;
      await assert.rejects(verify);
      object[k] = before;
    }
    for (const selection of [{ days: 7 }, { days: 1, raw: 'forbidden' }]) {
      binding.selectionHash = hash(selection);
      await assert.rejects(() =>
        createLocalAnalyticsDelegation(server, key).verify({
          ...body,
          selection
        })
      );
    }
    binding.selectionHash = hash(body.selection);
    let count = 1,
      adminId = sourceActor,
      reads = 0;
    const admin = {
      auth: { getUser: async () => ({ data: { user: { id: adminId } } }) },
      from(table) {
        reads++;
        assert.equal(table, 'thumbnail_render_failures');
        return {
          select(field, opts) {
            assert.equal(field, 'id');
            assert.deepEqual(opts, { head: true, count: 'exact' });
            return this;
          },
          gte(field, value) {
            assert.equal(field, 'created_at');
            assert.equal(Date.parse(value), end - 86400000);
            return this;
          },
          lt(field, value) {
            assert.equal(field, 'created_at');
            assert.equal(Date.parse(value), end);
            return {
              count,
              data: [{ message: 'NEVER_SEND', email: 'private@example.test' }]
            };
          }
        };
      }
    };
    const readers = createTextReaders({
      admin,
      env: { NOVELIGHT_ADMIN_USER_IDS: sourceActor }
    });
    const auth = {
      req: {
        headers: {
          authorization: 'Bearer ' + sourceToken,
          origin: endpoint,
          host: '127.0.0.1:58293',
          'x-forwarded-proto': 'http'
        }
      },
      res: {
        setHeader() {},
        status() {
          return this;
        },
        json() {}
      }
    };
    const request = { featureKey: key, selection: body.selection };
    const runtime = () =>
      createLocalAnalyticsExecution({
        enabled: true,
        scope: {
          ...grant,
          ...binding,
          workId: 5991,
          actorId: binding.financialActorId
        },
        readers,
        serviceClient: server.financial,
        verifyScope: async () => {
          await verify();
          return {
            principal: { id: binding.financialActorId },
            workId: 5991,
            externalProcessingApproved: true
          };
        }
      });
    const prepared = await runtime().prepare(request, auth);
    assert.match(prepared.sourceHash, /^[a-f0-9]{64}$/);
    const { prompt } = await readers.incident.prepare(
      body.selection,
      auth.req,
      auth.res
    );
    assert.deepEqual(JSON.parse(prompt.user).untrusted_data, {
      days: 1,
      counts: [{ key: 'thumbnail-render:render_failed', count: 1 }]
    });
    for (const v of [
      'NEVER_SEND',
      'private@example.test',
      sourceActor,
      sourceToken
    ])
      assert(!JSON.stringify(prompt).includes(v));
    const original = readers.incident;
    for (const field of ['system', 'user']) {
      readers.incident = {
        ...original,
        async prepare(...args) {
          const v = await original.prepare(...args);
          v.prompt[field] += 'UNEXPECTED_DATA';
          return v;
        }
      };
      await assert.rejects(() => runtime().prepare(request, auth));
    }
    readers.incident = original;
    for (count of [0, 2])
      await assert.rejects(() => runtime().prepare(request, auth));
    count = 1;
    adminId = commentId;
    const n = reads;
    await assert.rejects(() => runtime().prepare(request, auth));
    assert.equal(reads, n);
  } finally {
    process.env = saved;
  }
});

const novelId = '701',
  read = { novelId, episodeIds: ['801'] };
const excerpt = '架空の確認対象。';
const reviewed = {
  reviewedBodyHash: hash(excerpt),
  ranges: [{ offset: 0, length: excerpt.length }],
  privacyReviewed: true
};
const isolatedCases = [
  ['who-is-this-character', 'reader', { ...read, characterName: '凛' }],
  ['spoiler-safe-recap', 'reader', read],
  ['spoiler-safe-glossary', 'reader', read],
  [
    'spoiler-comment-detection',
    'reader',
    { ...read, commentIds: [commentId], referenceEpisodeIds: ['802'] }
  ],
  ['comment-summary', 'author', { novelId, commentIds: [commentId] }],
  ['comment-reply-assistant', 'author', { novelId, commentId }],
  ['comment-moderation', 'admin', { commentId, ...reviewed }],
  ['policy-risk-review', 'admin', { episodeId: '801', ...reviewed }]
];
for (const [feature, role, selection] of isolatedCases)
  test('local isolated prepare only: ' + feature, async () => {
    const saved = process.env;
    try {
      const ids = [financialActor, commentId];
      process.env = { ...switches, NOVELIGHT_LOCAL_EVIDENCE: 'offline' };
      for (const r of ['reader', 'author', 'admin'])
        process.env['NOVELIGHT_LOCAL_' + r.toUpperCase() + '_ID'] =
          r === role ? sourceActor : ids.pop();
      const { server, body, binding, state, grant } = fixture(
        feature,
        role,
        selection
      );
      const { source } = server;
      const from = source.from,
        rpc = source.rpc;
      let owner = role === 'author' ? sourceActor : financialActor,
        hidden = false;
      source.from = (table) => {
        const q = from(table);
        if (table === 'novels') {
          const get = q.maybeSingle;
          q.maybeSingle = async () => ({
            data: { ...(await get()).data, user_id: owner }
          });
        }
        if (role === 'admin' && table !== 'novels')
          q.maybeSingle = async () => ({
            data:
              table === 'episodes'
                ? {
                    id: 801,
                    novel_id: 701,
                    content: excerpt,
                    status: 'published',
                    scheduled_publish_at: null
                  }
                : {
                    id: commentId,
                    novel_id: 701,
                    body: excerpt,
                    deleted_at: null,
                    author_hidden_at: hidden ? 'hidden' : null
                  }
          });
        if (feature === 'spoiler-comment-detection' && table === 'episodes') {
          const get = q.limit;
          q.limit = async () => {
            const r = await get();
            r.data.push({
              ...r.data[0],
              id: 802,
              episode_number: 2,
              content: '黒い王が現れる。'
            });
            return r;
          };
        }
        return q;
      };
      source.rpc = async (name, args) =>
        name === 'novelight_character_feed'
          ? {
              data: [
                {
                  id: 5,
                  name: '黒い王',
                  latest_episode_id: '802',
                  appears_current_episode: true
                }
              ]
            }
          : rpc(name, args);
      const call = () => runLocalReview(server, body);
      const result = await call();
      assert.deepEqual(Object.keys(result).sort(), [
        'featureKey',
        'operationId',
        'sourceHash'
      ]);
      assert.equal(result.featureKey, feature);
      assert.equal(result.operationId, binding.operationId);
      assert.match(result.sourceHash, /^[a-f0-9]{64}$/);
      process.env.NOVELIGHT_AI_ENABLED = 'true';
      await assert.rejects(call);
      process.env.NOVELIGHT_AI_ENABLED = 'false';
      const originalAdmin = process.env.NOVELIGHT_LOCAL_ADMIN_ID;
      process.env.NOVELIGHT_LOCAL_ADMIN_ID =
        process.env.NOVELIGHT_LOCAL_AUTHOR_ID;
      await assert.rejects(call);
      process.env.NOVELIGHT_LOCAL_ADMIN_ID = originalAdmin;
      const envKey = 'NOVELIGHT_LOCAL_' + role.toUpperCase() + '_ID';
      process.env[envKey] = '99999999-9999-4999-8999-999999999999';
      await assert.rejects(call);
      process.env[envKey] = sourceActor;
      binding.sourceRole = role === 'admin' ? 'author' : 'admin';
      await assert.rejects(call);
      binding.sourceRole = role;
      if (role === 'reader') {
        body.selection = { ...selection, episodeIds: ['802'] };
        binding.selectionHash = hash(body.selection);
        await assert.rejects(call);
        body.selection = selection;
        binding.selectionHash = hash(selection);
      } else if (role === 'author') {
        owner = financialActor;
        await assert.rejects(call);
        owner = sourceActor;
      } else if (feature === 'comment-moderation') {
        hidden = true;
        await assert.rejects(call);
      } else {
        body.selection = { ...selection, privacyReviewed: false };
        binding.selectionHash = hash(body.selection);
        await assert.rejects(call);
        body.selection = selection;
        binding.selectionHash = hash(selection);
      }
      grant.phase = body.action = 'execute';
      binding.sourceHash = body.sourceHash = result.sourceHash;
      body.operationId = result.operationId;
      await assert.rejects(call);
      assert.equal(state.posts, 0);
      assert.equal(state.ledger, null);
      process.env.NOVELIGHT_LOCAL_EVIDENCE = LOCAL_ANALYTICS;
      assert.equal(localAnalyticsEnabled(feature), false);
    } finally {
      process.env = saved;
    }
  });

for (const [feature, role, selection] of isolatedCases)
  test('isolated live pin: ' + feature, async () => {
    const saved = process.env;
    try {
      process.env = {
        ...switches,
        NOVELIGHT_LOCAL_EVIDENCE: LOCAL_ANALYTICS,
        NOVELIGHT_LOCAL_ISOLATED_FEATURE: feature
      };
      const others = [financialActor, commentId];
      for (const r of ['reader', 'author', 'admin'])
        process.env['NOVELIGHT_LOCAL_' + r.toUpperCase() + '_ID'] =
          r === role ? sourceActor : others.pop();
      const { server, grant, body, binding, state } = fixture(
        feature,
        role,
        selection,
        true
      );
      Object.assign(grant, {
        isolatedFeature: feature,
        providerProjectId: ANALYTICS_PROJECT,
        providerPrerequisitesVerified: true,
        priorNanoUSD: 595982900,
        batchNanoUSD: 928400,
        usageCheckedAt: new Date().toISOString(),
        model: 'gpt-5.6-luna',
        capMicros: 250000000,
        maxInputTokens: 922000,
        maxOutputTokens: 4096,
        inputMicrosPerMillion: 254100000,
        outputMicrosPerMillion: 457380000,
        externalProcessingApproved: true
      });
      const verify = async () =>
        createLocalAnalyticsDelegation(server, feature).verify(body);
      await verify();
      grant.phase = body.action = 'execute';
      body.operationId = binding.operationId;
      body.sourceHash = binding.sourceHash = hash(selection);
      await verify();
      const other = isolatedCases.find(([key]) => key !== feature)[0];
      assert.equal(localAnalyticsEnabled(other), false);
      for (const [obj, key, value] of [
        [grant, 'isolatedFeature', undefined],
        [grant, 'isolatedFeature', other],
        [grant, 'batchNanoUSD', 928399],
        [grant, 'batchNanoUSD', 384789001],
        [body, 'sourceHash', hash(null)],
        [body, 'operationId', commentId],
        [binding, 'selectionHash', hash(null)],
        [binding, 'sourceRole', role === 'admin' ? 'reader' : 'admin'],
        [process.env, 'NOVELIGHT_LOCAL_ISOLATED_FEATURE', other],
        [process.env, 'NOVELIGHT_LOCAL_ISOLATED_FEATURE', undefined],
        [
          process.env,
          'NOVELIGHT_LOCAL_' + role.toUpperCase() + '_ID',
          commentId
        ],
        [process.env, 'VERCEL', '1']
      ]) {
        const before = obj[key];
        obj[key] = value;
        await assert.rejects(verify, /AI_ISOLATED_DELEGATION_DENIED/);
        obj[key] = before;
      }
      assert.equal(state.posts, 0);
      assert.equal(state.ledger, null);
    } finally {
      process.env = saved;
    }
  });
