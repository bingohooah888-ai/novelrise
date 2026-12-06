-- Production read-only. Execute once at the approved collection instant.
-- Never commit result rows before explicit publication authorization.
WITH c AS (
  SELECT id, starts_at, ends_at, minimum_published_episodes
  FROM public.novelight_contests
  WHERE contest_key='novelight-november-2026' AND status='active' AND public_visible
), cutoff AS (SELECT statement_timestamp() AS as_of),
eligible AS (
  SELECT n.id, n.title, n.description, n.thumbnail_url, n.user_id, n.content_rating
  FROM c JOIN public.novelight_contest_entries en ON en.contest_id=c.id
  JOIN public.novels n ON n.id=en.novel_id
  WHERE en.status='entered' AND n.status='published'
    AND n.content_rating IN ('general','sensitive_15')
    AND n.ai_usage IN ('human','ai_assisted')
    AND (SELECT count(*) FROM public.episodes ep WHERE ep.novel_id=n.id AND ep.status='published')>=c.minimum_published_episodes
), pv AS (
  SELECT e.id,count(v.id)::integer AS pv FROM eligible e CROSS JOIN c CROSS JOIN cutoff x
  LEFT JOIN public.episode_pv_events v ON v.novel_id_snapshot=e.id::text
    AND v.counted_at>=c.starts_at AND v.counted_at<least(x.as_of,c.ends_at)
  GROUP BY e.id
), ranked AS (
  SELECT e.*,pv.pv,rank() OVER (ORDER BY pv.pv DESC) AS rank
  FROM eligible e JOIN pv USING(id)
), top_rows AS (
  SELECT r.rank,r.id,r.title,coalesce(p.display_name,'') AS author,
    left(coalesce(r.description,''),700) AS description,
    CASE WHEN o.id IS NOT NULL AND b.public IS TRUE
      THEN 'https://fiepaguycecrredwrcwx.supabase.co/storage/v1/object/public/novel-custom-covers/' || cc.storage_path
      ELSE r.thumbnail_url END AS thumbnail_url,
    CASE WHEN o.id IS NOT NULL AND b.public IS TRUE THEN 'author_custom' ELSE 'official' END AS cover_source,
    r.content_rating,r.pv
  FROM ranked r LEFT JOIN public.profiles p ON p.id=r.user_id
  LEFT JOIN public.novel_custom_covers cc ON cc.novel_id=r.id
    AND cc.storage_path ~* ('^[0-9a-f-]{36}/' || r.id::text || '/[0-9a-f-]{36}[.](webp|png|jpg)$')
  LEFT JOIN storage.buckets b ON b.id='novel-custom-covers'
  LEFT JOIN storage.objects o ON o.bucket_id=b.id AND o.name=cc.storage_path
    AND o.metadata->>'mimetype' IN ('image/webp','image/png','image/jpeg')
  WHERE r.rank<=10 ORDER BY r.rank,r.id
)
SELECT x.as_of, (SELECT count(*) FROM ranked) AS entries,
  (SELECT coalesce(sum(pv),0) FROM ranked) AS total_pv,
  (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.rank,t.id),'[]'::jsonb) FROM top_rows t) AS rows
FROM cutoff x WHERE EXISTS(SELECT 1 FROM c);
