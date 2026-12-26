const excerpt = {
  reviewedBodyHash: 'a'.repeat(64),
  ranges: [{ offset: 0, length: 1 }],
  privacyReviewed: true
};
export const cases = [
  ['natural-search-ai', 'reader', { query: '冒険', genre: '', tagIds: [] }],
  ['discovery-assistant', 'reader', { query: '架空の作品' }],
  ['report-triage', 'report', {}],
  ['abuse-analysis', 'abuse', {}],
  ['classification-anomaly', 'selection', { novelId: '1' }],
  ['official-faq-assistant', 'selection', { query: '投稿' }],
  [
    'comment-moderation',
    'policy',
    { commentId: '11111111-1111-4111-8111-111111111111', ...excerpt }
  ],
  ['policy-risk-review', 'policy', { episodeId: '2', ...excerpt }],
  ['inquiry-assistant', 'selection', { inquiryId: '3', ...excerpt }],
  ['error-log-summary', 'incident', { days: 1 }],
  ['kpi-anomaly', 'kpi', { days: 7 }]
];
