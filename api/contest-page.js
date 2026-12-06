import { contestPageTemplate } from './_lib/contest-template.js';
import { interimPvSnapshot } from './_lib/contest-pv-snapshot.js';
import { renderPvRanking, canShowPvRanking, linkFirstInterimBanner } from './_lib/contest-pv-ranking.js';
import { getSupabase, methodAllowed, sendHtml } from './seo/public-page.js';

const KEY = 'novelight-november-2026';

export function isContestVisible(record) {
  return (
    record?.public_visible === true &&
    ['registration', 'active', 'review', 'finalized'].includes(record.status)
  );
}

function notFound(res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  return res.status(404).send('Not Found');
}

export function createContestPageHandler(getDatabase = getSupabase) {
  return async function handler(req, res) {
    if (!methodAllowed(req, res)) return;

    try {
      const { data, error } = await getDatabase()
        .from('novelight_contests')
        .select('public_visible,status')
        .eq('contest_key', KEY)
        .maybeSingle();

      if (error || !isContestVisible(data)) return notFound(res);
      // No timer or admin endpoint can populate this immutable release snapshot.
      // Its empty state remains fail-closed until the owner approves a new release.
      const published = canShowPvRanking(interimPvSnapshot, data.status);
      if (req.query?.ranking === 'pv') {
        if (!published) return notFound(res);
        return sendHtml(req, res, renderPvRanking(interimPvSnapshot), {
          indexable: false
        });
      }
      return sendHtml(req, res, published
        ? linkFirstInterimBanner(contestPageTemplate)
        : contestPageTemplate);
    } catch {
      return notFound(res);
    }
  };
}

export default createContestPageHandler();
