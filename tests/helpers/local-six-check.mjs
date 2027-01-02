import { randomUUID, createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runLocalReview } from './local-six-host.mjs';
import { TEXT_CARRIED_RESERVATION as carry } from '../../api/_lib/ai/prepublish-trial-provider.js';

// Only the ledger RPC effects and Provider are simulated.
function mockLedger() {
  const rows = [],
    cap = carry.runtimeCapMicros;
  const old = {
    id: carry.id,
    actor_id: carry.actorId,
    work_id: carry.workId,
    request_hash: carry.requestHash,
    feature_key: carry.featureKey,
    status: 'reserved',
    dispatch_claimed: true,
    charged_micros: 0,
    ceiling_micros: 250000000
  };
  return {
    rows,
    supabaseUrl: 'http://127.0.0.1:58393',
    rpc(name, p) {
      const r = rows.find((x) => x.id === p.p_reservation_id);
      if (name === 'novelight_ai_reserve_usage') {
        if (
          rows.some(
            (x) =>
              x.request_hash === p.p_request_hash || x.status === 'reserved'
          ) ||
          p.p_ceiling_micros !== 250000000 ||
          rows.reduce((a, x) => a + x.charged_micros, 500000000) > cap
        )
          return { data: null };
        const id = randomUUID();
        rows.push({
          id,
          actor_id: p.p_actor_id,
          work_id: p.p_work_id,
          feature_key: p.p_feature_key,
          request_hash: p.p_request_hash,
          ceiling_micros: p.p_ceiling_micros,
          status: 'reserved',
          dispatch_claimed: false,
          charged_micros: 0
        });
        return { data: id };
      }
      if (!r || r.status !== 'reserved') throw Error('NO_RESERVATION');
      if (
        name === 'novelight_ai_claim_dispatch' &&
        !r.dispatch_claimed &&
        ['actor_id', 'feature_key', 'request_hash', 'work_id'].every(
          (k) => r[k] === p['p_' + k]
        )
      ) {
        r.dispatch_claimed = true;
        return { data: true };
      }
      if (
        name === 'novelight_ai_settle_usage' &&
        r.dispatch_claimed &&
        r.trial_receipt?.outcome === 'terminal_receipt' &&
        p.p_charged_micros > 0 &&
        p.p_charged_micros <= r.ceiling_micros
      ) {
        r.status = 'settled';
        r.charged_micros = p.p_charged_micros;
        return { data: true };
      }
      throw Error('BAD_RPC');
    },
    from(table) {
      if (table === 'novelight_ai_usage_audit')
        return { insert: async () => ({ error: null }) };
      const eq = {},
        unknown = this.unknown;
      let patch;
      return {
        select() {
          return this;
        },
        eq(k, v) {
          eq[k] = v;
          return this;
        },
        abortSignal() {
          return this;
        },
        update(v) {
          patch = v;
          return this;
        },
        or() {
          return {
            limit: () => ({
              abortSignal: () => ({
                data: [old, ...rows.filter((r) => r.status === 'reserved')]
              })
            })
          };
        },
        maybeSingle() {
          if (table === 'novelight_ai_runtime_settings')
            return unknown
              ? { error: true }
              : {
                  data: {
                    enabled: true,
                    user_day_cap_micros: cap,
                    user_month_cap_micros: cap,
                    global_day_cap_micros: cap,
                    global_month_cap_micros: cap
                  }
                };
          assert.equal(table, 'novelight_ai_usage_requests');
          const matches = rows.filter((r) =>
            Object.keys(eq).every((k) => r[k] === eq[k])
          );
          return {
            data: matches.length === 1 ? Object.assign(matches[0], patch) : null
          };
        }
      };
    }
  };
}
const digest = (x) =>
  createHash('sha256').update(JSON.stringify(x)).digest('hex');
const episode = {
  items: [
    {
      kind: 'strength',
      episodeId: '701',
      quote: 'Light',
      observation: 'The opening may anchor the scene.'
    }
  ]
};
const answers = {
  'analytics-copilot': episode,
  'reader-dropoff-analysis': episode,
  'target-reader-analysis': { groups: ['new_to_work', 'returning_to_work'] },
  'author-growth-report': { metric: 'first_to_second_continuation' },
  'kpi-anomaly': { metrics: ['episodePageviews'] }
};
async function display(page, featureKey, selection, result, file) {
  await page.setContent('<main id="out"></main>');
  await page.addScriptTag({
    content: fs.readFileSync('novelight-ai-review-result.js', 'utf8')
  });
  try {
    const marks = await page.evaluate(
      ({ featureKey, selection, result: r }) => {
        const root = globalThis.document.querySelector('#out');
        const screen = (globalThis.window.review =
          globalThis.window.NovelightAiReviewResult.createScreenController(
            root,
            [featureKey],
            () => true
          ));
        const item = screen.begin(featureKey, selection);
        if (!item || !screen.present(item.ticket, { featureKey, result: r }))
          throw Error('DISPLAY');
        const t = root.innerText;
        const cohort = (c) =>
          c?.started === 50 && c.continued === 25 && c.rate === 50;
        if (r.hypotheses)
          return [
            cohort(r.observed.cohort),
            r.hypotheses.length === 1 && t.includes('Light'),
            String(r.hypotheses[0].episodeId) === '701' &&
              r.hypotheses[0].offset === 0,
            t.includes('The opening may anchor the scene.'),
            r.causalRelationshipVerified === false &&
              r.dropoffLocationVerified === false &&
              r.requiresAuthorReview
          ];
        if (r.groups)
          return [
            r.groups.length === 2 && t.includes('new_to_work'),
            t.includes('returning_to_work'),
            r.groups.every(cohort),
            r.differencePoints === 0,
            r.interpretation === 'observed_difference_not_causal'
          ];
        if (r.current)
          return [
            cohort(r.current),
            cohort(r.previous),
            r.differencePoints === 0,
            r.unequalFollowup && !r.improvementVerified,
            t.includes('改善を証明する比較ではありません')
          ];
        const m = r.items[0],
          cards = root.querySelectorAll('[data-novelight-ai-candidate]');
        return [
          r.items.length === 1 &&
            m.metric === 'episodePageviews' &&
            cards.length === 1 &&
            cards[0].innerText.includes('episodePageviews'),
          m.current === 60 && m.previous === 50,
          m.difference === 10,
          r.statisticalAnomalyVerified === false,
          r.rootCauseVerified === false &&
            !cards[0].innerText.includes('registrations')
        ];
      },
      { featureKey, selection, result }
    );
    const line = JSON.stringify({ featureKey, synthetic: true, marks });
    const fd = fs.openSync(file, 'a', 0o600);
    try {
      fs.writeFileSync(fd, line + '\n');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    assert.equal(fs.readFileSync(file, 'utf8').trim().split('\n').at(-1), line);
    console.log(featureKey, 'display-checks', marks);
    assert.deepEqual(marks, [true, true, true, true, true]);
  } finally {
    assert.equal(
      await page.evaluate(() => {
        globalThis.window.review?.clear();
        delete globalThis.window.review;
        return globalThis.document.querySelector('#out').childNodes.length;
      }),
      0
    );
  }
}
export async function run(
  { src, pay },
  page,
  sha,
  keys = Object.keys(answers)
) {
  const file = 'artifacts/local-review-' + randomUUID() + '.jsonl';
  const ledger = mockLedger();
  const [author, admin, payer, other] = await Promise.all([
    src.login(1),
    src.login(2),
    pay.login(1),
    pay.login(2)
  ]);
  const session = async (c, t) =>
    (await c.auth.getClaims(t)).data.claims.session_id;
  for (const featureKey of keys) {
    let stage = 'setup';
    try {
      const emptyIncident = featureKey === 'error-log-summary';
      const isAdmin = featureKey === 'kpi-anomaly' || emptyIncident;
      const selected = isAdmin ? admin : author;
      const sourceToken = selected.access_token,
        financialToken = payer.access_token;
      const source = src.client(sourceToken),
        financial = pay.client(financialToken);
      const selection = isAdmin
        ? { days: emptyIncident ? 1 : 7 }
        : {
            novelId: '876123456789002',
            days: 30,
            ...(answers[featureKey] === episode ? { episodeIds: ['701'] } : {})
          };
      const binding = {
        sourceActorId: selected.user.id,
        sourceSessionId: await session(source, sourceToken),
        financialActorId: payer.user.id,
        financialSessionId: await session(financial, financialToken),
        financialWorkId: 5991,
        sourceWorkId: isAdmin ? null : Number(selection.novelId),
        sourceRole: isAdmin ? 'admin' : 'author',
        featureKey,
        operationId: randomUUID(),
        selectionHash: digest(selection),
        sourceHash: null
      };
      const policy = {
        kind: 'local-evidence-v1',
        ownerApproved: true,
        phase: 'prepare',
        sourceUrl: source.supabaseUrl,
        accountingUrl: financial.supabaseUrl,
        sha,
        issuedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 900000).toISOString(),
        bindings: [binding]
      };
      const server = {
        source,
        financial,
        sourceToken,
        financialToken,
        financialActorIds: [payer.user.id],
        sourceService: src.admin,
        financialService: {
          supabaseUrl: financial.supabaseUrl,
          rpc: (name, args) =>
            name === 'novelight_ai_trial_scope'
              ? { data: globalThis.structuredClone(policy) }
              : pay.admin.rpc(name, args)
        },
        ledger,
        onStage: (s) => {
          if (s) stage = s;
        }
      };
      const base = { featureKey, selection, action: 'prepare' };
      const call = (body, s = server) =>
        runLocalReview(
          s,
          body,
          emptyIncident
            ? { keys: ['thumbnail-render:render_failed'] }
            : answers[featureKey]
        );
      stage = 'prepare';
      const { sourceHash, operationId } = await call(base);
      assert.equal(operationId, binding.operationId);
      binding.sourceHash = sourceHash;
      policy.phase = 'execute';
      const exec = { ...base, action: 'execute', sourceHash, operationId };
      if (featureKey === 'analytics-copilot') {
        const denied = async (b, s = server) =>
          assert.rejects(
            () => call(b, s),
            /AI_ISOLATED_DELEGATION_DENIED|INVALID_REQUEST/
          );
        await denied({ ...exec, actorId: payer.user.id });
        await denied({ ...exec, operationId: randomUUID() });
        await denied({ ...exec, selection: { ...selection, days: 7 } });
        await denied({ ...exec, sourceHash: 'a'.repeat(64) });
        await denied(exec, {
          ...server,
          source: src.client(admin.access_token),
          sourceToken: admin.access_token
        });
        await denied(exec, {
          ...server,
          financial: pay.client(other.access_token),
          financialToken: other.access_token
        });
        await denied(exec, { ...server, financialToken: sourceToken });
        for (const [obj, key, value] of [
          [policy, 'expiresAt', new Date(Date.now() - 10).toISOString()],
          [binding, 'sourceSessionId', randomUUID()],
          [binding, 'financialSessionId', randomUUID()],
          [binding, 'financialWorkId', 5992]
        ]) {
          const prev = obj[key];
          try {
            obj[key] = value;
            await denied(exec);
          } finally {
            obj[key] = prev;
          }
        }
        for (const [k, v] of [
          ['NODE_ENV', 'production'],
          ['VERCEL_ENV', 'preview'],
          ['SUPABASE_URL', 'https://staging.invalid'],
          ['NOVELIGHT_LOCAL_EVIDENCE', 'off']
        ]) {
          const old = process.env[k];
          try {
            process.env[k] = v;
            await denied(exec);
          } finally {
            if (old === undefined) delete process.env[k];
            else process.env[k] = old;
          }
        }
        for (const key of ['sourceService', 'financialService']) {
          await assert.rejects(
            () =>
              call(exec, {
                ...server,
                [key]: {
                  supabaseUrl: server[key].supabaseUrl,
                  rpc: async () => {
                    throw Error('OFFLINE');
                  }
                }
              }),
            /OFFLINE/
          );
        }
        // Even a matching request/policy pair must be checked against a fresh Reader.
        binding.sourceHash = 'a'.repeat(64);
        try {
          await assert.rejects(() =>
            call({ ...exec, sourceHash: binding.sourceHash })
          );
        } finally {
          binding.sourceHash = sourceHash;
        }
        assert.equal(ledger.rows.length, 0);
        console.log('boundary-denials OK');
      }
      stage = 'execute';
      const result = await call(exec);
      assert.equal(result.receipt?.outcome, 'terminal_receipt');
      assert.equal(ledger.rows.at(-1).status, 'settled');
      if (emptyIncident) {
        assert.ok(
          result.rejection?.sourceRevalidated &&
            result.rejection.settled &&
            !result.result
        );
        console.log(
          'no incident: invalid response rejected',
          result.rejection.code
        );
        continue;
      }
      if (result.rejection) throw Error(result.rejection.code);
      stage = 'display';
      await display(page, featureKey, selection, result.result, file);
      console.log(featureKey, 'settled-readback-cleared');
      if (featureKey === 'analytics-copilot') {
        const count = ledger.rows.length;
        await assert.rejects(() => call(exec));
        assert.equal(ledger.rows.length, count);
        console.log('duplicate denied');
      }
      if (featureKey === keys.at(-1)) {
        ledger.unknown = true;
        binding.operationId = randomUUID();
        await assert.rejects(() =>
          call({ ...exec, operationId: binding.operationId })
        );
        const last = ledger.rows.at(-1);
        assert.ok(
          last.dispatch_claimed &&
            !last.trial_receipt &&
            last.status === 'reserved'
        );
        console.log(
          'STOP unknown: claimed, no receipt, reservation held in mock'
        );
      }
    } catch (e) {
      console.log(featureKey, stage, 'FAILED');
      throw e;
    }
  }
}
