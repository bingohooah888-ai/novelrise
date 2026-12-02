import { AiReviewError, rethrowAiReview } from './context.js';
// Server-only, unmounted reads. Uses the existing JWT-bound history and public
// character/comment RPCs. No new permission, provider, persistence or HTTP route.
import { createHash } from 'node:crypto';
import {
  prepareOfflineEvidencePrompt,
  reviewOfflineEvidenceResponse
} from './offline-evidence-review.js';
import {
  prepareOfflineCommentPrompt,
  reviewOfflineCommentResponse
} from './offline-comment-review.js';

const TEXT = new Set([
  'who-is-this-character',
  'spoiler-safe-recap',
  'spoiler-safe-glossary'
]);
const SPOILER = 'spoiler-comment-detection';
const digest = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
function deny() {
  throw new Error('AI_OFFLINE_READER_SOURCE_UNAVAILABLE');
}
function exact(value, keys) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length !== keys.length ||
    !keys.every((key) => Object.hasOwn(value, key))
  )
    deny();
}
function id(value) {
  if (
    !['number', 'string'].includes(typeof value) ||
    !/^[1-9][0-9]*$/.test(String(value)) ||
    !Number.isSafeInteger(Number(value))
  )
    deny();
  return String(value);
}
function ids(values, maximum = 12) {
  if (!Array.isArray(values) || !values.length || values.length > maximum)
    deny();
  const result = values.map(id);
  if (new Set(result).size !== result.length) deny();
  return result;
}
function available(value, now) {
  return (
    value === null ||
    (typeof value === 'string' &&
      Number.isFinite(Date.parse(value)) &&
      Date.parse(value) <= now)
  );
}

export function createOfflineReaderEvidenceReader({
  createReaderClient,
  checkSession,
  nowEpochSeconds
} = {}) {
  async function load(feature, selection, token) {
    const spoiler = feature === SPOILER;
    if (!spoiler && !TEXT.has(feature)) deny();
    const fields = ['novelId', 'episodeIds'];
    if (feature === 'who-is-this-character') fields.push('characterName');
    if (spoiler) fields.push('commentIds', 'referenceEpisodeIds');
    exact(selection, fields);
    const novelId = id(selection.novelId);
    const selected = ids(selection.episodeIds);
    const referenceIds = spoiler ? ids(selection.referenceEpisodeIds) : [];
    if (referenceIds.some((value) => selected.includes(value))) deny();
    if (
      typeof token !== 'string' ||
      !/^\S{16,4096}$/.test(token) ||
      typeof createReaderClient !== 'function' ||
      typeof checkSession !== 'function' ||
      typeof nowEpochSeconds !== 'function'
    )
      deny();
    const now = nowEpochSeconds();
    if (!Number.isSafeInteger(now) || now <= 0) deny();
    const client = await createReaderClient({ token });
    const identity = await client?.auth?.getUser(token);
    const actorId = identity?.data?.user?.id;
    if (
      identity?.error ||
      typeof actorId !== 'string' ||
      !actorId ||
      identity.data.user.is_anonymous === true
    )
      throw new AiReviewError('AI_REVIEW_AUTHORIZATION');
    const scope = { bearerToken: token, actorId, novelId };
    const session = await checkSession(scope);
    if (
      session?.active !== true ||
      typeof session.binding !== 'string' ||
      !session.binding
    )
      throw new AiReviewError('AI_REVIEW_AUTHORIZATION');
    async function readNovel() {
      const r = await client
        .from('novels')
        .select('id,user_id,status,content_rating,first_published_at')
        .eq('id', novelId)
        .maybeSingle();
      const n = r?.data;
      if (
        r?.error ||
        !n ||
        id(n.id) !== novelId ||
        n.status !== 'published' ||
        n.content_rating !== 'general' ||
        !available(n.first_published_at, now * 1000)
      )
        deny();
      return {
        id: novelId,
        user_id: n.user_id,
        status: n.status,
        content_rating: n.content_rating,
        first_published_at: n.first_published_at,
        publiclyVisible: true
      };
    }
    async function history() {
      const r = await client.rpc('novelight_reader_history_stats', {
        p_limit: 100
      });
      if (
        r?.error ||
        !Array.isArray(r?.data?.history) ||
        r.data.history.length > 100 ||
        r.data.semantics?.history_kind !== 'first_valid_read_per_episode'
      )
        deny();
      const seen = new Set();
      const rows = r.data.history
        .filter((row) => String(row.novel_id) === novelId)
        .map((row) => {
          const episodeId = id(row.episode_id);
          if (
            seen.has(episodeId) ||
            !available(row.first_valid_read_at, now * 1000) ||
            row.first_valid_read_at === null
          )
            deny();
          seen.add(episodeId);
          const number = Number(id(row.episode_number));
          return { id: episodeId, number, at: row.first_valid_read_at };
        })
        .sort((a, b) => Number(a.id) - Number(b.id));
      if (!selected.every((value) => seen.has(value))) deny();
      if (spoiler) {
        // The bounded history is not proof of the highest-ever read if older
        // records were truncated or unpublished. Refuse rather than infer.
        if (
          r.data.summary?.valid_read_episode_count !== r.data.history.length ||
          referenceIds.some((value) => seen.has(value))
        )
          deny();
        const highest = Math.max(...rows.map((row) => row.number));
        if (
          !rows.some(
            (row) => row.number === highest && selected.includes(row.id)
          )
        )
          deny();
        return rows;
      }
      return rows.filter((row) => selected.includes(row.id));
    }
    const novel = await readNovel();
    const progress = await history();
    const allIds = [...selected, ...referenceIds];
    async function readEpisodes() {
      const r = await client
        .from('episodes')
        .select(
          'id,novel_id,status,title,content,episode_number,first_published_at,scheduled_publish_at'
        )
        .eq('novel_id', novelId)
        .eq('status', 'published')
        .in('id', allIds)
        .limit(allIds.length);
      if (
        r?.error ||
        !Array.isArray(r?.data) ||
        r.data.length !== allIds.length
      )
        deny();
      const found = new Map();
      for (const row of r.data) {
        const episodeId = id(row.id);
        if (
          !allIds.includes(episodeId) ||
          found.has(episodeId) ||
          id(row.novel_id) !== novelId ||
          row.status !== 'published' ||
          !available(row.first_published_at, now * 1000) ||
          !available(row.scheduled_publish_at, now * 1000) ||
          typeof row.title !== 'string' ||
          typeof row.content !== 'string' ||
          Buffer.byteLength(row.content) > 1000000
        )
          deny();
        found.set(episodeId, {
          id: episodeId,
          novel_id: novelId,
          title: row.title,
          content: row.content,
          order_index: Number(id(row.episode_number)),
          status: 'published',
          publiclyVisible: true,
          published_at: row.first_published_at,
          scheduled_publish_at: row.scheduled_publish_at
        });
      }
      return allIds.map((value) => found.get(value));
    }
    const episodes = await readEpisodes();
    const found = new Map(episodes.map((row) => [row.id, row]));
    const input = {
      principal: { id: actorId },
      novel,
      episodes,
      episodeIds: selected,
      progress: { completedEpisodeIds: progress.map((row) => row.id) },
      now: new Date(now * 1000)
    };
    if (feature === 'who-is-this-character')
      input.characterName = selection.characterName;
    if (spoiler) {
      if (
        !Array.isArray(selection.commentIds) ||
        !selection.commentIds.length ||
        selection.commentIds.length > 12 ||
        new Set(selection.commentIds).size !== selection.commentIds.length ||
        selection.commentIds.some(
          (value) =>
            typeof value !== 'string' ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(
              value
            )
        )
      )
        deny();
      const feed = await client.rpc('novelight_comment_feed', {
        p_novel_id: novelId,
        p_limit: 50
      });
      if (feed?.error || !Array.isArray(feed?.data) || feed.data.length > 50)
        deny();
      input.comments = selection.commentIds.map((commentId) => {
        const matches = feed.data.filter(
          (row) =>
            row.id === commentId &&
            row.is_hidden === false &&
            row.is_spoiler === false
        );
        if (
          matches.length !== 1 ||
          typeof matches[0].body !== 'string' ||
          matches[0].body.length > 4000
        )
          deny();
        return { id: commentId, novelId, body: matches[0].body, visible: true };
      });
      input.references = [];
      for (const episodeId of referenceIds) {
        const characters = await client.rpc('novelight_character_feed', {
          p_episode_id: episodeId
        });
        if (
          characters?.error ||
          !Array.isArray(characters?.data) ||
          characters.data.length > 100
        )
          deny();
        for (const row of [...characters.data].sort((a, b) =>
          String(a.id).localeCompare(String(b.id))
        )) {
          if (
            String(row.latest_episode_id) !== episodeId ||
            row.appears_current_episode !== true
          )
            continue;
          if (
            typeof row.name !== 'string' ||
            !row.name.trim() ||
            row.name.length > 80 ||
            !found.get(episodeId).content.includes(row.name)
          )
            deny();
          input.references.push({
            id: String(input.references.length + 1),
            episodeId,
            term: row.name
          });
          if (input.references.length > 100) deny();
        }
      }
    }
    if (
      digest(await readEpisodes()) !== digest(episodes) ||
      digest(await readNovel()) !== digest(novel) ||
      digest(await history()) !== digest(progress)
    )
      deny();
    const afterIdentity = await client.auth.getUser(token);
    const after = await checkSession(scope);
    if (
      afterIdentity?.error ||
      afterIdentity?.data?.user?.id !== actorId ||
      afterIdentity.data.user.is_anonymous === true ||
      after?.active !== true ||
      after.binding !== session.binding
    )
      throw new AiReviewError('AI_REVIEW_AUTHORIZATION');
    const prepared = spoiler
      ? prepareOfflineCommentPrompt(feature, input)
      : prepareOfflineEvidencePrompt(feature, input);
    const binding = digest([
      prepared.requestHash,
      session.binding,
      progress,
      input.episodes.map((row) => [
        row.id,
        row.status,
        row.published_at,
        row.scheduled_publish_at
      ])
    ]);
    return { input, prepared, binding, spoiler };
  }
  return Object.freeze({
    async prepare(feature, selection, token) {
      try {
        const value = await load(
          feature,
          globalThis.structuredClone(selection),
          token
        );
        return { requestHash: value.binding, prompt: value.prepared.prompt };
      } catch (error) {
        rethrowAiReview(error, 'AI_REVIEW_SOURCE');
      }
    },
    async review(feature, selection, token, candidate) {
      let failure = 'AI_REVIEW_SOURCE';
      try {
        exact(candidate, ['requestHash', 'modelText']);
        const pinned = { ...candidate };
        const value = await load(
          feature,
          globalThis.structuredClone(selection),
          token
        );
        if (
          pinned.requestHash !== value.binding ||
          typeof pinned.modelText !== 'string'
        )
          throw new AiReviewError('AI_REVIEW_REQUEST_HASH');
        failure = 'AI_REVIEW_BOUNDARY';
        const response = {
          requestHash: value.prepared.requestHash,
          modelText: pinned.modelText
        };
        return value.spoiler
          ? reviewOfflineCommentResponse(feature, value.input, response)
          : reviewOfflineEvidenceResponse(feature, value.input, response);
      } catch (error) {
        rethrowAiReview(error, failure);
      }
    }
  });
}
