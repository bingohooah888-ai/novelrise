// Only called from the SHA/host/time/STOP-gated, non-executing Preview.
// No mutation, paid entitlement, shared admin configuration or reusable hash.
const synthetic = new Set([
  'target-reader-analysis',
  'author-growth-report',
  'analytics-copilot',
  'reader-dropoff-analysis',
  'comment-summary',
  'comment-reply-assistant',
  'who-is-this-character',
  'spoiler-safe-recap',
  'spoiler-safe-glossary',
  'spoiler-comment-detection',
  'comment-moderation',
  'policy-risk-review'
]);
const adminTables = {
  'report-triage': ['content_reports'],
  'abuse-analysis': ['trust_risk_signals'],
  'classification-anomaly': ['novels'],
  'official-faq-assistant': [],
  'comment-moderation': ['novel_comments', 'novels'],
  'policy-risk-review': ['episodes', 'novels'],
  'inquiry-assistant': ['contact_inquiries'],
  'error-log-summary': ['thumbnail_render_failures'],
  'kpi-anomaly': ['user_lifecycle', 'episode_pv_events']
};

function deny() {
  throw Error('AI_INPUT_PREVIEW_UNAVAILABLE');
}

export function verificationScope(env, operator, request, isolated) {
  const raw = env.NOVELIGHT_AI_INPUT_VERIFICATION;
  if (raw === undefined) return null;
  if (isolated || env.VERCEL_ENV !== 'preview' || !operator) deny();
  const config = JSON.parse(raw);
  const { featureKey, selection } = request;
  const admin = Object.hasOwn(adminTables, featureKey);
  if (
    config.uid !== operator ||
    !/^[1-9]\d*$/.test(config.draftId) ||
    !/^[a-f0-9]{32}$/.test(config.marker) ||
    (admin && config.adminUid !== operator)
  )
    deny();
  if (featureKey === 'classification-anomaly') {
    const allowed = JSON.parse(env.NOVELIGHT_AI_INPUT_SOURCE_NOVEL_IDS);
    if (!Array.isArray(allowed) || !allowed.includes(selection.novelId)) deny();
  } else if (featureKey === 'inquiry-assistant') {
    if (!config.inquiryId || selection.inquiryId !== config.inquiryId) deny();
  } else if (!admin && selection.novelId !== config.draftId) deny();
  return {
    admin,
    simulated: synthetic.has(featureKey),
    adminEnv: admin ? { NOVELIGHT_ADMIN_USER_IDS: operator } : null,
    readOnly(source, auth) {
      if (!admin) deny();
      return {
        auth: { getUser: (token) => auth.getUser(token) },
        from(table) {
          if (!adminTables[featureKey].includes(table)) deny();
          return {
            select(...args) {
              const query = source.from(table).select(...args);
              return table === 'contact_inquiries'
                ? query.eq('user_id', operator).eq('visitor_key', config.marker)
                : query;
            }
          };
        }
      };
    },
    verify(user) {
      if (
        user?.id !== operator ||
        user.app_metadata?.internal_e2e !== true ||
        user.email !== 'nl-input-' + operator + '@example.invalid'
      )
        deny();
    },
    async snapshots(client) {
      // RLS-bound anchor, destroyed after the run. No published rows or
      // analytics events are created to exercise publication-dependent readers.
      const anchor = await client
        .from('novels')
        .select('id,title')
        .eq('id', config.draftId)
        .eq('user_id', operator)
        .eq('status', 'draft')
        .maybeSingle();
      if (
        anchor.error ||
        String(anchor.data?.id) !== config.draftId ||
        anchor.data.title !== 'input-check-' + config.marker
      )
        deny();
      return snapshotReader(config, operator);
    }
  };
}

// Fixed deployment-only synthetic snapshots. Never supplied by HTTP, never
// mixed with real private rows or accepted by any execution endpoint.
function snapshotReader({ tables, rpc }, actor) {
  return {
    from(table) {
      if (!Object.hasOwn(tables, table)) deny();
      let rows = tables[table].map((row) => ({
        ...row,
        user_id: actor,
        ...(table === 'profiles' ? { id: actor } : {})
      }));
      return {
        select() {
          return this;
        },
        eq(key, value) {
          return this.in(key, [value]);
        },
        in(key, values) {
          rows = rows.filter((row) =>
            values.some((v) => String(row[key]) === String(v))
          );
          return this;
        },
        limit(n) {
          return { data: rows.slice(0, n) };
        },
        maybeSingle() {
          return { data: rows.length === 1 ? rows[0] : null };
        }
      };
    },
    rpc(name) {
      if (!Object.hasOwn(rpc, name)) deny();
      return { data: rpc[name] };
    }
  };
}
