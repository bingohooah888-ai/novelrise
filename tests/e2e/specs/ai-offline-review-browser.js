// Real browser DOM, synthetic inputs only. Never load a live application
// page, a credential, an AI provider or a database endpoint.
import { expect, test } from '../fixtures/diagnostic-fixture.js';

const cases = [
  ['work-analysis', 'work_analysis_candidates'],
  ['character-consistency', 'character_consistency_candidates'],
  ['timeline-foreshadowing', 'timeline_foreshadowing_candidates'],
  ['writing-assistant', 'proposed_edits'],
  ['prepublish-check', 'prepublish_review_candidates'],
  ['promotion-assistant', 'promotion_drafts'],
  ['analytics-copilot', 'analytics_review'],
  ['reader-dropoff-analysis', 'continuation_review_candidates'],
  ['virtual-beta-reader', 'hypothetical_ai_review'],
  ['thumbnail-coordinator', 'official_material_candidates'],
  ['title-synopsis-ab', 'metadata_drafts'],
  ['comment-summary', 'comment_review_candidates'],
  ['comment-reply-assistant', 'reply_draft'],
  ['author-growth-report', 'author_period_observations'],
  ['publishing-preparation', 'publishing_source_outline'],
  ['natural-search-ai', 'natural_search_evidence'],
  ['discovery-assistant', 'public_metadata_matches'],
  ['report-triage', 'report_review_selection'],
  ['abuse-analysis', 'abuse_signal_review'],
  ['classification-anomaly', 'classification_review_candidates'],
  ['official-faq-assistant', 'official_help_excerpts'],
  ['comment-moderation', 'comment_moderation_candidates'],
  ['policy-risk-review', 'policy_review_candidates'],
  ['inquiry-assistant', 'inquiry_review_draft'],
  ['error-log-summary', 'observed_incident_counts'],
  ['kpi-anomaly', 'kpi_change_review']
];

test('all 26 offline review forms fit and discard revoked scope', async ({
  page,
  baseURL
}) => {
  const blocked = [];
  const origin = new globalThis.URL(baseURL).origin;
  await page.route('**/*', async (route) => {
    const url = new globalThis.URL(route.request().url());
    if (url.origin === origin && url.pathname === '/ai-offline-review-test') {
      await route.fulfill({
        contentType: 'text/html',
        body: [
          '<!doctype html><html lang="ja"><meta charset="utf-8">',
          '<meta name="viewport" content="width=device-width, initial-scale=1">',
          '<link rel="icon" href="data:,"><body><main id="fixture"></main>',
          '<script src="/novelight-ai-review-result.js"></script></body></html>'
        ].join('')
      });
    } else if (
      url.origin === origin &&
      url.pathname === '/novelight-ai-review-result.js'
    ) {
      await route.continue();
    } else {
      blocked.push(url.pathname);
      await route.abort();
    }
  });
  await page.goto('/ai-offline-review-test', {
    waitUntil: 'domcontentloaded'
  });
  const results = await page.evaluate(async (pairs) => {
    const doc = globalThis.document;
    const api = globalThis.NovelightAiReviewResult;
    const fixture = doc.getElementById('fixture');
    const comment = '00000000-0000-0000-0000-000000000001';
    const output = [];
    for (const [feature, kind] of pairs) {
      const formRoot = doc.createElement('section');
      const resultRoot = doc.createElement('section');
      fixture.replaceChildren(formRoot, resultRoot);
      const target =
        feature === 'comment-moderation'
          ? comment
          : feature === 'policy-risk-review'
            ? '11'
            : '21';
      const catalog = {
        plan: 'premium',
        novels: [{ id: '1', label: '架空作品' }],
        episodes: [{ id: '11', label: '架空の話', novelId: '1' }],
        comments: [{ id: comment, label: '架空コメント', novelId: '1' }],
        inquiries: [{ id: '21', label: '架空問い合わせ' }],
        genres: [{ id: 'fantasy', label: '幻想' }],
        tags: [{ id: 'fantasy', label: '幻想' }],
        templates: [{ id: 'example', label: '架空素材' }],
        reviewedExcerpt: {
          targetId: target,
          reviewedBodyHash: 'a'.repeat(64),
          ranges: [{ offset: 0, length: 3 }]
        }
      };
      let revoke;
      let unsubscribed = false;
      const flow = await api.openOfflineScreenFlow({
        formRoot,
        resultRoot,
        feature,
        readCatalog: async () => catalog,
        isCurrent: () => true,
        subscribeScopeChange(callback) {
          revoke = callback;
          return () => {
            unsubscribed = true;
          };
        }
      });
      const controls = [...formRoot.querySelectorAll('[data-ai-field]')];
      for (const control of controls) {
        if (control.type === 'checkbox') {
          control.checked = true;
        } else if (control.tagName === 'SELECT') {
          const choice = [...control.options].find((option) => option.value);
          if (choice) choice.selected = true;
        } else {
          control.value = '架空の入力';
        }
        const event = new globalThis.Event('change', { bubbles: true });
        control.dispatchEvent(event);
      }
      const pending = flow.begin();
      const answer = {
        featureKey: feature,
        result: { kind, items: [{ quote: '架空' + 'A'.repeat(400) }] }
      };
      const presented = pending ? flow.present(pending.ticket, answer) : false;
      const visible = resultRoot.textContent.includes('架空');
      const viewport = doc.documentElement;
      const within = viewport.scrollWidth <= viewport.clientWidth + 1;
      const disabled = formRoot.lastElementChild.disabled;
      revoke();
      output.push({
        feature,
        input: Boolean(pending),
        presented,
        visible,
        within,
        disabled,
        cleared:
          formRoot.childElementCount === 0 &&
          resultRoot.childElementCount === 0 &&
          unsubscribed &&
          flow.begin() === null
      });
    }
    return output;
  }, cases);
  expect(results).toEqual(
    cases.map(([feature]) => ({
      feature,
      input: true,
      presented: true,
      visible: true,
      within: true,
      disabled: true,
      cleared: true
    }))
  );
  expect(blocked).toEqual([]);
});
