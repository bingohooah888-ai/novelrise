#!/usr/bin/env bash
set -euo pipefail

: "${PGPASSWORD:=postgres}"
export PGPASSWORD

host="${PGHOST:-127.0.0.1}"
user="${PGUSER:-postgres}"
replay_db="${NOVELIGHT_REPLAY_DB:-novelight_migration_replay}"

ADMIN=(psql -h "$host" -U "$user" -d postgres -v ON_ERROR_STOP=1)
REPLAY=(psql -h "$host" -U "$user" -d "$replay_db" -v ON_ERROR_STOP=1)

echo '::group::Prepare clean migration replay database'
"${ADMIN[@]}" -c "drop database if exists ${replay_db} with (force);"
"${ADMIN[@]}" -c "create database ${replay_db};"
echo '::endgroup::'

echo '::group::Install minimal Supabase auth compatibility fixture'
"${REPLAY[@]}" <<'SQL'
create schema if not exists auth;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    create role supabase_auth_admin nologin;
  end if;
end
$$;

create table auth.users (
  id uuid primary key,
  email text,
  created_at timestamptz not null default now(),
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  raw_app_meta_data jsonb not null default '{}'::jsonb
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
SQL
echo '::endgroup::'

for migration in supabase/migrations/*.sql; do
  # The newest star-rating retirement intentionally drops legacy schema.
  # Historical rollback/replay fixtures still exercise that old schema;
  # apply this cutover in run-rls-integration.sh AFTER those fixtures.
  if [[ "$migration" == "supabase/migrations/20261027090000_remove_star_ratings_and_schedule_work_ranks.sql" ]]; then
    echo "::notice::Defer starless Rank cutover until after legacy replay/rollback verification"
    continue
  fi
  # Legacy illustration replay expects WebP-only Storage; test PNG after it completes.
  if [[ "$migration" == "supabase/migrations/20261114121000_episode_illustration_png_delivery_consistency.sql" ]]; then
    echo "::notice::Defer Safari PNG illustration migration until historical replay completes"
    continue
  fi
  if [[ "$migration" == "supabase/migrations/20260923064500_secure_beta_author_invites.sql" ]]; then
    echo "::notice::Defer $migration until historical Founding/Auth replay checks finish"
    continue
  fi
  if [[ "$migration" == "supabase/migrations/20261014052000_community_plaza_phase1.sql" ]]; then
    "${REPLAY[@]}" -f supabase/checks/20261014052000_community_plaza_phase1_precheck.sql
  fi
  if [[ "$migration" == "supabase/migrations/20261023055617_community_plaza_phase2_board.sql" ]]; then
    "${REPLAY[@]}" -f supabase/checks/20261023055617_community_plaza_phase2_precheck.sql
  fi
  echo "::group::Replay $migration"
  if [[ "${CI:-}" == "true" && "$migration" == "supabase/migrations/20261022203000_starfestival_december_schedule.sql" ]]; then
    # Only this expired historical migration gets a checked temporary copy.
    # The helper first proves the unchanged canonical file rejects after expiry.
    PGHOST="$host" PGUSER="$user" NOVELIGHT_REPLAY_DB="$replay_db" \
      node scripts/replay-starfestival-december-ci.mjs
  else
    "${REPLAY[@]}" -f "$migration"
  fi
  if [[ "$migration" == "supabase/migrations/20261014052000_community_plaza_phase1.sql" ]]; then
    "${REPLAY[@]}" -f supabase/checks/20261014052000_community_plaza_phase1_postcheck.sql
  fi
  if [[ "$migration" == "supabase/migrations/20261023055617_community_plaza_phase2_board.sql" ]]; then
    "${REPLAY[@]}" -f supabase/checks/20261023055617_community_plaza_phase2_postcheck.sql
  fi
  echo '::endgroup::'
done

echo '::group::Verify SCOUT usage controls, rollback and reapply'
"${REPLAY[@]}" -f supabase/checks/20260921025328_scout_record_usage_controls_postcheck.sql
"${REPLAY[@]}" -f supabase/rollback/20260921025328_scout_record_usage_controls_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260921025328_scout_record_usage_controls_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260921025328_scout_record_usage_controls.sql
"${REPLAY[@]}" -f supabase/checks/20260921025328_scout_record_usage_controls_postcheck.sql
echo '::endgroup::'

echo '::group::Verify SCOUT RECORD beta core with dependent controls removed'
# The canonical Badge System adds triggers on SCOUT core tables. Remove the
# dependent catalog before exercising the historical core rollback, otherwise
# PostgreSQL correctly drops those dependent triggers with the core objects.
"${REPLAY[@]}" -f supabase/rollback/20260921063000_badge_system_catalog_rollback.sql
"${REPLAY[@]}" -f supabase/rollback/20260921025328_scout_record_usage_controls_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260921025328_scout_record_usage_controls_precheck.sql
"${REPLAY[@]}" -f supabase/checks/20260920223049_scout_record_beta_core_postcheck.sql
"${REPLAY[@]}" -f supabase/rollback/20260920223049_scout_record_beta_core_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260920223049_scout_record_beta_core_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260920223049_scout_record_beta_core.sql
"${REPLAY[@]}" -f supabase/checks/20260920223049_scout_record_beta_core_postcheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260921025328_scout_record_usage_controls.sql
"${REPLAY[@]}" -f supabase/checks/20260921025328_scout_record_usage_controls_postcheck.sql
"${REPLAY[@]}" -f supabase/checks/20260921063000_badge_system_catalog_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260921063000_badge_system_catalog.sql
"${REPLAY[@]}" -f supabase/checks/20260921063000_badge_system_catalog_postcheck.sql
"${REPLAY[@]}" -f supabase/migrations/20261005153000_scout_xp_daily_40_rules.sql
"${REPLAY[@]}" -f supabase/checks/20261005153000_scout_xp_daily_40_rules_postcheck.sql
echo '::endgroup::'

echo '::group::Verify canonical Badge System catalog, rollback and reapply'
"${REPLAY[@]}" -f supabase/checks/20260921063000_badge_system_catalog_postcheck.sql
"${REPLAY[@]}" -f tests/rls/badge-system-catalog.sql
"${REPLAY[@]}" -f supabase/rollback/20260921063000_badge_system_catalog_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260921063000_badge_system_catalog_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260921063000_badge_system_catalog.sql
"${REPLAY[@]}" -f supabase/checks/20260921063000_badge_system_catalog_postcheck.sql
echo '::endgroup::'

echo '::group::Verify SCOUT badge foundation, rollback and reapply'
# The catalog depends on the foundation. Remove it first so the historical
# foundation postcheck/rollback is exercised against its own exact schema.
"${REPLAY[@]}" -f supabase/rollback/20260921063000_badge_system_catalog_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260921022608_scout_badge_foundation_postcheck.sql
"${REPLAY[@]}" -f supabase/rollback/20260921022608_scout_badge_foundation_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260921022608_scout_badge_foundation_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260921022608_scout_badge_foundation.sql
"${REPLAY[@]}" -f supabase/checks/20260921022608_scout_badge_foundation_postcheck.sql
"${REPLAY[@]}" -f supabase/checks/20260921063000_badge_system_catalog_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260921063000_badge_system_catalog.sql
"${REPLAY[@]}" -f supabase/checks/20260921063000_badge_system_catalog_postcheck.sql
echo '::endgroup::'

echo '::group::Verify work classification tags, RLS, rollback and reapply'
"${REPLAY[@]}" -f supabase/checks/20260920221000_novel_classification_tags_postcheck.sql
"${REPLAY[@]}" -f tests/rls/novel-classification-tags.sql
"${REPLAY[@]}" -f supabase/rollback/20260930210000_search_card_metadata_rollback.sql
"${REPLAY[@]}" -f supabase/rollback/20260920221000_novel_classification_tags_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260920221000_novel_classification_tags_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260920221000_novel_classification_tags.sql
"${REPLAY[@]}" -f supabase/checks/20260920221000_novel_classification_tags_postcheck.sql
echo '::endgroup::'

echo '::group::Verify search card metadata, privacy, rollback and reapply'
"${REPLAY[@]}" -f supabase/checks/20260930210000_search_card_metadata_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260930210000_search_card_metadata.sql
"${REPLAY[@]}" -f supabase/checks/20260930210000_search_card_metadata_postcheck.sql
"${REPLAY[@]}" -f tests/rls/search-card-metadata.sql
"${REPLAY[@]}" -f supabase/rollback/20260930210000_search_card_metadata_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260930210000_search_card_metadata_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260930210000_search_card_metadata.sql
"${REPLAY[@]}" -f supabase/checks/20260930210000_search_card_metadata_postcheck.sql
echo '::endgroup::'

echo '::group::Verify Founding and beta participation rollback before behavior fixtures'
"${REPLAY[@]}" -f supabase/checks/20260920122000_founding_beta_qualifications_postcheck.sql
"${REPLAY[@]}" -f tests/rls/founding-beta-qualifications.sql
"${REPLAY[@]}" -f supabase/rollback/20260920122000_founding_beta_qualifications_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260920122000_founding_beta_qualifications_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260920122000_founding_beta_qualifications.sql
"${REPLAY[@]}" -f supabase/checks/20260920122000_founding_beta_qualifications_postcheck.sql
echo '::endgroup::'

echo '::group::Verify replay reached the pre-invite schema contract'
"${REPLAY[@]}" <<'SQL'
do $$
begin
  if to_regclass('public.profiles') is null
     or to_regclass('public.novels') is null
     or to_regclass('public.episodes') is null
     or to_regclass('public.favorites') is null
     or to_regclass('public.episode_hearts') is null
     or to_regclass('public.light_seeds') is null
     or to_regclass('public.novel_exposure_events') is null
     or to_regclass('public.founding_authors') is null
     or to_regclass('public.billing_checkout_attempts') is null then
    raise exception 'Fresh migration replay is missing one or more required tables';
  end if;

  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'profiles'
       and column_name = 'stripe_subscription_id'
  ) then
    raise exception 'Fresh migration replay did not reach Stripe subscription schema';
  end if;

  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'novels'
       and column_name = 'first_published_at'
  ) then
    raise exception 'Fresh migration replay did not reach first-publication schema';
  end if;
end
$$;
SQL
echo '::endgroup::'

echo '::group::Verify atomic episode publication behavior'
"${REPLAY[@]}" -f supabase/checks/20260830163000_atomic_episode_publish_postcheck.sql
"${REPLAY[@]}" -f tests/rls/atomic-episode-publish.sql
echo '::endgroup::'

echo '::group::Verify atomic episode publication rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260830163000_atomic_episode_publish_rollback.sql
"${REPLAY[@]}" <<'SQL'
do $$
begin
  if to_regprocedure(
    'public.novelight_publish_episode_atomic(bigint,bigint,text,text)'
  ) is not null then
    raise exception 'Atomic episode publish rollback left the RPC behind';
  end if;
end
$$;
SQL
"${REPLAY[@]}" -f supabase/checks/20260830163000_atomic_episode_publish_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260830163000_atomic_episode_publish.sql
"${REPLAY[@]}" -f supabase/checks/20260830163000_atomic_episode_publish_postcheck.sql
echo '::endgroup::'

echo '::group::Verify Checkout attempt reservation behavior'
"${REPLAY[@]}" -f supabase/checks/20260830214000_checkout_attempt_reservations_postcheck.sql
echo '::endgroup::'

echo '::group::Verify Checkout attempt reservation rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260830214000_checkout_attempt_reservations_rollback.sql
"${REPLAY[@]}" -f tests/rls/checkout-attempt-reservations-rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260830214000_checkout_attempt_reservations_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260830214000_checkout_attempt_reservations.sql
"${REPLAY[@]}" -f supabase/checks/20260830214000_checkout_attempt_reservations_postcheck.sql
echo '::endgroup::'

echo '::group::Verify LIGHT SEED public feed behavior'
"${REPLAY[@]}" -f supabase/checks/20260908120000_light_seed_public_feed_postcheck.sql
"${REPLAY[@]}" -f tests/rls/light-seed-public-feed.sql
echo '::endgroup::'

echo '::group::Verify LIGHT SEED public feed rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260908120000_light_seed_public_feed_rollback.sql
"${REPLAY[@]}" <<'SQL'
do $$
begin
  if to_regprocedure('public.novelight_light_seed_feed(integer,integer)') is not null then
    raise exception 'LIGHT SEED public feed rollback left the RPC behind';
  end if;
end
$$;
SQL
"${REPLAY[@]}" -f supabase/checks/20260908120000_light_seed_public_feed_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260908120000_light_seed_public_feed.sql
"${REPLAY[@]}" -f supabase/checks/20260908120000_light_seed_public_feed_postcheck.sql
echo '::endgroup::'

echo '::group::Verify LIGHT ANALYTICS runtime repair'
"${REPLAY[@]}" -f supabase/checks/20260908153000_fix_light_analytics_runtime_ordering_postcheck.sql
"${REPLAY[@]}" -f tests/rls/light-analytics-runtime.sql
echo '::endgroup::'

echo '::group::Verify LIGHT ANALYTICS runtime repair rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260908153000_fix_light_analytics_runtime_ordering_rollback.sql
"${REPLAY[@]}" <<'SQL'
do $$
declare
  v_definition text;
begin
  select lower(pg_get_functiondef('public.novelight_author_exposure_funnel_v2(integer)'::regprocedure))
    into v_definition;

  if position('order by impressions desc nulls last, novel_id nulls last' in v_definition) = 0 then
    raise exception 'LIGHT ANALYTICS repair rollback did not restore the preceding implementation';
  end if;
end
$$;
SQL
"${REPLAY[@]}" -f supabase/checks/20260908153000_fix_light_analytics_runtime_ordering_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260908153000_fix_light_analytics_runtime_ordering.sql
"${REPLAY[@]}" -f supabase/checks/20260908153000_fix_light_analytics_runtime_ordering_postcheck.sql
"${REPLAY[@]}" -f tests/rls/light-analytics-runtime.sql
echo '::endgroup::'

echo '::group::Verify LIGHT ANALYTICS visual trend behavior'
"${REPLAY[@]}" -f supabase/checks/20260908172000_light_analytics_visual_trends_postcheck.sql
"${REPLAY[@]}" -f tests/rls/light-analytics-visual-trends.sql
echo '::endgroup::'

echo '::group::Verify LIGHT ANALYTICS visual trend rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260908172000_light_analytics_visual_trends_rollback.sql
"${REPLAY[@]}" <<'SQL'
do $$
begin
  if to_regprocedure('public.novelight_author_analytics_timeseries(integer)') is not null then
    raise exception 'LIGHT ANALYTICS visual trend rollback left the RPC behind';
  end if;
end
$$;
SQL
"${REPLAY[@]}" -f supabase/checks/20260908172000_light_analytics_visual_trends_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260908172000_light_analytics_visual_trends.sql
"${REPLAY[@]}" -f supabase/checks/20260908172000_light_analytics_visual_trends_postcheck.sql
"${REPLAY[@]}" -f tests/rls/light-analytics-visual-trends.sql
echo '::endgroup::'

echo '::group::Verify Chapter 38 comment SCOUT EXP behavior'
"${REPLAY[@]}" -f supabase/checks/20260910070000_chapter38_comment_scout_exp_foundation_postcheck.sql
"${REPLAY[@]}" -f supabase/checks/20260910143000_chapter38_exclude_self_comment_scout_exp_postcheck.sql
"${REPLAY[@]}" -f tests/rls/comment-scout-exp-foundation.sql
"${REPLAY[@]}" -f tests/rls/comment-scout-exp-self-exclusion.sql
echo '::endgroup::'

echo '::group::Verify Chapter 38 self-comment exclusion rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260910143000_chapter38_exclude_self_comment_scout_exp_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260910070000_chapter38_comment_scout_exp_foundation_postcheck.sql
"${REPLAY[@]}" -f supabase/checks/20260910143000_chapter38_exclude_self_comment_scout_exp_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260910143000_chapter38_exclude_self_comment_scout_exp.sql
"${REPLAY[@]}" -f supabase/checks/20260910143000_chapter38_exclude_self_comment_scout_exp_postcheck.sql
echo '::endgroup::'

echo '::group::Verify Chapter 38 comment SCOUT EXP rollback and replay'
"${REPLAY[@]}" -f supabase/rollback/20260910143000_chapter38_exclude_self_comment_scout_exp_rollback.sql
"${REPLAY[@]}" -f supabase/rollback/20260910070000_chapter38_comment_scout_exp_foundation_rollback.sql
"${REPLAY[@]}" <<'SQL'
do $$
begin
  if to_regclass('public.novel_comments') is null then
    raise exception 'Comment rollback must preserve stored comment evidence';
  end if;

  if to_regprocedure('public.post_novel_comment(text,text)') is not null
     or to_regprocedure('public.delete_novel_comment(uuid)') is not null
     or to_regprocedure('public.novelight_comment_feed(text,integer)') is not null then
    raise exception 'Comment rollback left client RPCs behind';
  end if;

  if exists (
    select 1
      from public.scout_xp_ledger x
     where x.xp_kind = 'comment'
       and x.rule_version = 'beta-v1'
  ) then
    raise exception 'Comment rollback left beta-v1 derived XP behind';
  end if;
end
$$;
SQL
"${REPLAY[@]}" -f supabase/checks/20260910070000_chapter38_comment_scout_exp_foundation_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260910070000_chapter38_comment_scout_exp_foundation.sql
"${REPLAY[@]}" -f supabase/checks/20260910070000_chapter38_comment_scout_exp_foundation_postcheck.sql
"${REPLAY[@]}" -f supabase/checks/20260910143000_chapter38_exclude_self_comment_scout_exp_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260910143000_chapter38_exclude_self_comment_scout_exp.sql
"${REPLAY[@]}" -f supabase/checks/20260910143000_chapter38_exclude_self_comment_scout_exp_postcheck.sql
echo '::endgroup::'

echo '::group::Restore post-Chapter-38 user safety comment runtime'
"${REPLAY[@]}" -f supabase/rollback/20260917020000_user_block_mute_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260917020000_user_block_mute_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260917020000_user_block_mute.sql
"${REPLAY[@]}" -f supabase/checks/20260917020000_user_block_mute_postcheck.sql
echo '::endgroup::'

echo '::group::Verify scheduled episode publication behavior'
"${REPLAY[@]}" -f supabase/checks/20260916100000_episode_scheduled_publication_postcheck.sql
"${REPLAY[@]}" -f tests/rls/episode-scheduled-publication.sql
echo '::endgroup::'

echo '::group::Verify scheduled episode publication rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260916100000_episode_scheduled_publication_rollback.sql
"${REPLAY[@]}" <<'SQL'
do $$
begin
  if exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'episodes'
       and column_name = 'scheduled_publish_at'
  ) then
    raise exception 'Scheduled publication rollback left the schedule column behind';
  end if;

  if to_regprocedure('public.novelight_schedule_episode_draft(bigint,timestamp with time zone)') is not null
     or to_regprocedure('public.novelight_cancel_episode_schedule(bigint)') is not null
     or to_regprocedure('public.novelight_publish_due_episode_schedules()') is not null then
    raise exception 'Scheduled publication rollback left one or more new RPCs behind';
  end if;
end
$$;
SQL
"${REPLAY[@]}" -f supabase/checks/20260916100000_episode_scheduled_publication_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260916100000_episode_scheduled_publication.sql
"${REPLAY[@]}" -f supabase/checks/20260916100000_episode_scheduled_publication_postcheck.sql
echo '::endgroup::'

echo '::group::Verify author follow notification behavior'
"${REPLAY[@]}" -f supabase/checks/20260918140022_author_follow_notifications_postcheck.sql
"${REPLAY[@]}" -f tests/rls/author-follow-notifications.sql
echo '::endgroup::'

echo '::group::Verify author follow notification rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260918140022_author_follow_notifications_rollback.sql
"${REPLAY[@]}" <<'SQL'
do $$
begin
  if to_regclass('public.author_follows') is not null
     or to_regclass('public.author_follow_events') is not null
     or to_regprocedure('public.novelight_author_follow_state(uuid)') is not null
     or to_regprocedure('public.novelight_followed_author_updates(integer)') is not null then
    raise exception 'Author follow rollback left B #9 objects behind';
  end if;
end
$$;
SQL
"${REPLAY[@]}" -f supabase/checks/20260918140022_author_follow_notifications_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260918140022_author_follow_notifications.sql
"${REPLAY[@]}" -f supabase/checks/20260918140022_author_follow_notifications_postcheck.sql
"${REPLAY[@]}" -f tests/rls/author-follow-notifications.sql
echo '::endgroup::'

echo '::group::Verify private reader bookshelf behavior'
"${REPLAY[@]}" -f supabase/checks/20260918152523_reader_bookshelf_organization_postcheck.sql
"${REPLAY[@]}" -f tests/rls/reader-bookshelf-organization.sql
echo '::endgroup::'

echo '::group::Verify private reader bookshelf rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260918152523_reader_bookshelf_organization_rollback.sql
"${REPLAY[@]}" <<'SQL'
do $$
begin
  if to_regclass('public.reader_bookshelf_entries') is not null
     or to_regprocedure('public.novelight_touch_reader_bookshelf_entry()') is not null then
    raise exception 'Reader bookshelf rollback left B #10 objects behind';
  end if;
end
$$;
SQL
"${REPLAY[@]}" -f supabase/checks/20260918152523_reader_bookshelf_organization_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260918152523_reader_bookshelf_organization.sql
"${REPLAY[@]}" -f supabase/checks/20260918152523_reader_bookshelf_organization_postcheck.sql
"${REPLAY[@]}" -f tests/rls/reader-bookshelf-organization.sql
echo '::endgroup::'

echo '::group::Verify B #11 interaction reception behavior'
"${REPLAY[@]}" -f supabase/checks/20260918164000_interaction_reception_settings_postcheck.sql
"${REPLAY[@]}" -f tests/rls/interaction-reception-settings.sql
echo '::endgroup::'

echo '::group::Verify B #11 interaction reception rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260918164000_interaction_reception_settings_rollback.sql
"${REPLAY[@]}" <<'SQL'
do $$
begin
  if to_regclass('public.author_interaction_defaults') is not null
     or to_regclass('public.novel_comment_reception_settings') is not null
     or to_regprocedure('public.novelight_author_interaction_defaults()') is not null
     or to_regprocedure('public.novelight_novel_comment_reception_state(bigint)') is not null
     or to_regprocedure('public._novelight_enforce_comment_reception()') is not null
     or exists (
       select 1
         from information_schema.columns
        where table_schema = 'public'
          and table_name = 'novel_typo_report_settings'
          and column_name = 'inherits_author_default'
     ) then
    raise exception 'B #11 rollback left interaction reception objects behind';
  end if;
end
$$;
SQL
"${REPLAY[@]}" -f supabase/checks/20260918164000_interaction_reception_settings_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260918164000_interaction_reception_settings.sql
"${REPLAY[@]}" -f supabase/checks/20260918164000_interaction_reception_settings_postcheck.sql
"${REPLAY[@]}" -f tests/rls/interaction-reception-settings.sql
echo '::endgroup::'

echo '::group::Verify B #13 episode schedule batch management'
"${REPLAY[@]}" -f supabase/checks/20260918180500_episode_schedule_batch_management_postcheck.sql
"${REPLAY[@]}" -f tests/rls/episode-schedule-batch-management.sql
echo '::endgroup::'

echo '::group::Verify B #13 schedule batch rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260918180500_episode_schedule_batch_management_rollback.sql
"${REPLAY[@]}" <<'SQL'
do $$
begin
  if to_regprocedure('public.novelight_batch_manage_episode_schedules(bigint,jsonb)') is not null then
    raise exception 'B #13 rollback left the batch schedule RPC behind';
  end if;

  if not exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'episodes'
       and column_name = 'scheduled_publish_at'
  ) then
    raise exception 'B #13 rollback disturbed the existing schedule foundation';
  end if;

  if to_regprocedure('public.novelight_publish_due_episode_schedules()') is null then
    raise exception 'B #13 rollback removed the existing due scheduler';
  end if;
end
$$;
SQL
"${REPLAY[@]}" -f supabase/checks/20260918180500_episode_schedule_batch_management_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260918180500_episode_schedule_batch_management.sql
"${REPLAY[@]}" -f supabase/checks/20260918180500_episode_schedule_batch_management_postcheck.sql
"${REPLAY[@]}" -f tests/rls/episode-schedule-batch-management.sql
echo '::endgroup::'

echo '::group::Verify B #14 author comment moderation'
# Badge comment-refresh trigger depends on B #14 author_hidden_at. Remove the
# dependent Badge catalog before replaying the historical B #14 rollback.
"${REPLAY[@]}" -f supabase/rollback/20260921063000_badge_system_catalog_rollback.sql
"${REPLAY[@]}" -f supabase/rollback/20260918192000_comment_author_moderation_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260918192000_comment_author_moderation_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260918192000_comment_author_moderation.sql
"${REPLAY[@]}" -f supabase/checks/20260918192000_comment_author_moderation_postcheck.sql
"${REPLAY[@]}" -f tests/rls/comment-author-moderation.sql
"${REPLAY[@]}" -f supabase/checks/20260921063000_badge_system_catalog_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260921063000_badge_system_catalog.sql
"${REPLAY[@]}" -f supabase/checks/20260921063000_badge_system_catalog_postcheck.sql
echo '::endgroup::'

echo '::group::Verify B #14 comment moderation rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260921063000_badge_system_catalog_rollback.sql
"${REPLAY[@]}" -f supabase/rollback/20260918192000_comment_author_moderation_rollback.sql
"${REPLAY[@]}" <<'SQL'
do $$
begin
  if to_regclass('public.novel_comment_moderation_events') is not null
     or to_regprocedure('public.novelight_set_comment_pin(uuid,boolean)') is not null
     or to_regprocedure('public.novelight_set_comment_hidden(uuid,boolean,text)') is not null
     or to_regprocedure('public.novelight_set_comment_author_reply(uuid,text)') is not null
     or exists (
       select 1
         from information_schema.columns
        where table_schema = 'public'
          and table_name = 'novel_comments'
          and column_name in (
            'author_hidden_at',
            'author_hidden_reason',
            'pinned_at',
            'author_reply_body',
            'author_reply_at',
            'author_reply_updated_at'
          )
     ) then
    raise exception 'B #14 rollback left moderation objects behind';
  end if;

  if to_regprocedure('public.novelight_comment_feed(text,integer)') is null
     or to_regprocedure('public.post_novel_comment(text,text)') is null
     or to_regprocedure('public.delete_novel_comment(uuid)') is null then
    raise exception 'B #14 rollback disturbed the existing comment foundation';
  end if;
end
$$;
SQL
"${REPLAY[@]}" -f supabase/checks/20260918192000_comment_author_moderation_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260918192000_comment_author_moderation.sql
"${REPLAY[@]}" -f supabase/checks/20260918192000_comment_author_moderation_postcheck.sql
"${REPLAY[@]}" -f supabase/checks/20260921063000_badge_system_catalog_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260921063000_badge_system_catalog.sql
"${REPLAY[@]}" -f supabase/checks/20260921063000_badge_system_catalog_postcheck.sql
echo '::endgroup::'

echo '::group::Verify character appearance behavior'
"${REPLAY[@]}" -f supabase/checks/20260918211545_character_appearance_list_postcheck.sql
"${REPLAY[@]}" -f tests/rls/character-appearance-list.sql
echo '::endgroup::'

echo '::group::Verify character appearance rollback and reapply'
# B #23 depends on the canonical character registry. Its table is still empty here,
# so remove it before exercising the older character-feature rollback, then restore it.
"${REPLAY[@]}" -f supabase/rollback/20260919122554_author_story_planning_notes_rollback.sql
"${REPLAY[@]}" -f supabase/rollback/20260918211545_character_appearance_list_rollback.sql
"${REPLAY[@]}" <<'SQL'
do $$
begin
  if to_regclass('public.novel_characters') is not null
     or to_regclass('public.novel_character_episode_states') is not null
     or to_regprocedure('public.novelight_character_feed(bigint)') is not null
     or to_regprocedure('public.novelight_upsert_character(bigint,bigint,text,text[],boolean,boolean)') is not null then
    raise exception 'Character appearance rollback left feature objects behind';
  end if;

  if to_regclass('public.episodes') is null
     or to_regclass('public.novels') is null then
    raise exception 'Character appearance rollback disturbed existing content foundations';
  end if;
end
$$;
SQL
"${REPLAY[@]}" -f supabase/checks/20260918211545_character_appearance_list_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260918211545_character_appearance_list.sql
"${REPLAY[@]}" -f supabase/checks/20260918211545_character_appearance_list_postcheck.sql
"${REPLAY[@]}" -f tests/rls/character-appearance-list.sql
"${REPLAY[@]}" -f supabase/checks/20260919122554_author_story_planning_notes_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260919122554_author_story_planning_notes.sql
"${REPLAY[@]}" -f supabase/checks/20260919122554_author_story_planning_notes_postcheck.sql
echo '::endgroup::'

echo '::group::Verify B #15 comment spoiler display'
"${REPLAY[@]}" -f supabase/rollback/20260918221621_comment_spoiler_display_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260918221621_comment_spoiler_display_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260918221621_comment_spoiler_display.sql
"${REPLAY[@]}" -f supabase/checks/20260918221621_comment_spoiler_display_postcheck.sql
"${REPLAY[@]}" -f tests/rls/comment-spoiler-display.sql
echo '::endgroup::'

echo '::group::Verify B #15 comment spoiler rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260918221621_comment_spoiler_display_rollback.sql
"${REPLAY[@]}" <<'SQL'
do $$
begin
  if exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'novel_comments'
       and column_name = 'is_spoiler'
  ) or to_regprocedure(
    'public.novelight_post_novel_comment(text,text,boolean)'
  ) is not null then
    raise exception 'B #15 rollback left spoiler objects behind';
  end if;

  if to_regprocedure('public.post_novel_comment(text,text)') is null
     or to_regprocedure('public.novelight_comment_feed(text,integer)') is null
     or to_regprocedure('public.novelight_set_comment_hidden(uuid,boolean,text)') is null then
    raise exception 'B #15 rollback disturbed the B #14 comment foundation';
  end if;
end
$$;
SQL
"${REPLAY[@]}" -f supabase/checks/20260918221621_comment_spoiler_display_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260918221621_comment_spoiler_display.sql
"${REPLAY[@]}" -f supabase/checks/20260918221621_comment_spoiler_display_postcheck.sql
echo '::endgroup::'

echo '::group::Verify B #16 limited share links'
"${REPLAY[@]}" -f supabase/rollback/20260918225815_limited_share_links_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260918225815_limited_share_links_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260918225815_limited_share_links.sql
"${REPLAY[@]}" -f supabase/checks/20260918225815_limited_share_links_postcheck.sql
"${REPLAY[@]}" -f tests/rls/limited-share-links.sql
echo '::endgroup::'

echo '::group::Verify B #16 limited share rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260918225815_limited_share_links_rollback.sql
"${REPLAY[@]}" <<'SQL'
do $$
begin
  if to_regclass('public.novel_share_links') is not null
     or to_regprocedure('public.novelight_shared_novel(text)') is not null
     or to_regprocedure('public.novelight_shared_episode(text,bigint)') is not null
     or to_regprocedure('public.novelight_rotate_share_link(bigint)') is not null then
    raise exception 'B #16 rollback left limited-share objects behind';
  end if;

  if to_regclass('public.novels') is null
     or to_regclass('public.episodes') is null
     or to_regprocedure('public.novelight_publish_episode_draft_atomic(bigint)') is null then
    raise exception 'B #16 rollback disturbed the existing content foundation';
  end if;
end
$$;
SQL
"${REPLAY[@]}" -f supabase/checks/20260918225815_limited_share_links_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260918225815_limited_share_links.sql
"${REPLAY[@]}" -f supabase/checks/20260918225815_limited_share_links_postcheck.sql
echo '::endgroup::'

echo '::group::Verify B #17 private reader history'
"${REPLAY[@]}" -f supabase/rollback/20260918235120_reader_history_stats_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260918235120_reader_history_stats_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260918235120_reader_history_stats.sql
"${REPLAY[@]}" -f supabase/checks/20260918235120_reader_history_stats_postcheck.sql
"${REPLAY[@]}" -f tests/rls/reader-history-stats.sql
echo '::endgroup::'

echo '::group::Verify B #17 reader history rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260918235120_reader_history_stats_rollback.sql
"${REPLAY[@]}" <<'SQL'
do $$
begin
  if to_regprocedure('public.novelight_reader_history_stats(integer)') is not null then
    raise exception 'B #17 rollback left history RPC behind';
  end if;

  if to_regclass('public.valid_read_events') is null
     or to_regclass('public.reader_reading_progress') is null
     or to_regclass('public.reader_bookshelf_entries') is null then
    raise exception 'B #17 rollback disturbed existing reader data foundations';
  end if;
end
$$;
SQL
"${REPLAY[@]}" -f supabase/checks/20260918235120_reader_history_stats_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260918235120_reader_history_stats.sql
"${REPLAY[@]}" -f supabase/checks/20260918235120_reader_history_stats_postcheck.sql
echo '::endgroup::'

echo '::group::Verify #19 author status notes'
"${REPLAY[@]}" -f supabase/rollback/20260919090000_author_status_notes_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260919090000_author_status_notes_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260919090000_author_status_notes.sql
"${REPLAY[@]}" -f supabase/checks/20260919090000_author_status_notes_postcheck.sql
"${REPLAY[@]}" -f tests/rls/author-status-notes.sql
echo '::endgroup::'

echo '::group::Verify #19 author status notes rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260919090000_author_status_notes_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260919090000_author_status_notes_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260919090000_author_status_notes.sql
"${REPLAY[@]}" -f supabase/checks/20260919090000_author_status_notes_postcheck.sql
echo '::endgroup::'

echo '::group::Verify permanent author status note deletion'
"${REPLAY[@]}" -f supabase/checks/20261013235500_author_status_note_delete_postcheck.sql
"${REPLAY[@]}" -f tests/rls/author-status-note-permanent-delete.sql
"${REPLAY[@]}" -f supabase/rollback/20261013235500_author_status_note_delete_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20261013235500_author_status_note_delete_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20261013235500_author_status_note_delete.sql
"${REPLAY[@]}" -f supabase/checks/20261013235500_author_status_note_delete_postcheck.sql
echo '::endgroup::'

echo '::group::Verify B #20 author reader polls'
"${REPLAY[@]}" -f supabase/rollback/20260919100000_author_reader_polls_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260919100000_author_reader_polls_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260919100000_author_reader_polls.sql
"${REPLAY[@]}" -f supabase/checks/20260919100000_author_reader_polls_postcheck.sql
"${REPLAY[@]}" -f tests/rls/author-reader-polls.sql
echo '::endgroup::'

echo '::group::Verify B #20 author reader polls rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260919100000_author_reader_polls_rollback.sql
"${REPLAY[@]}" <<'SQL'
do $$
begin
  if to_regclass('public.novel_polls') is not null
     or to_regclass('public.novel_poll_options') is not null
     or to_regclass('public.novel_poll_votes') is not null
     or to_regprocedure('public.novelight_public_novel_poll(bigint)') is not null
     or to_regprocedure('public.novelight_vote_novel_poll(bigint,bigint)') is not null then
    raise exception 'B #20 rollback left poll runtime behind';
  end if;
  if to_regclass('public.novels') is null or to_regclass('public.profiles') is null then
    raise exception 'B #20 rollback disturbed existing novel/profile foundations';
  end if;
end
$$;
SQL
"${REPLAY[@]}" -f supabase/checks/20260919100000_author_reader_polls_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260919100000_author_reader_polls.sql
"${REPLAY[@]}" -f supabase/checks/20260919100000_author_reader_polls_postcheck.sql
echo '::endgroup::'

echo '::group::Verify B #21 reader curation lists'
"${REPLAY[@]}" -f supabase/rollback/20260919102000_reader_curation_lists_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260919102000_reader_curation_lists_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260919102000_reader_curation_lists.sql
"${REPLAY[@]}" -f supabase/checks/20260919102000_reader_curation_lists_postcheck.sql
"${REPLAY[@]}" -f tests/rls/reader-curation-lists.sql
echo '::endgroup::'

echo '::group::Verify B #21 reader curation rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260919102000_reader_curation_lists_rollback.sql
"${REPLAY[@]}" <<'SQL'
do $$
begin
  if to_regclass('public.reader_curation_lists') is not null
     or to_regclass('public.reader_curation_list_items') is not null
     or to_regprocedure('public.novelight_public_reader_curation(uuid)') is not null then
    raise exception 'B #21 rollback left curation runtime behind';
  end if;
  if to_regclass('public.novels') is null or to_regclass('public.profiles') is null then
    raise exception 'B #21 rollback disturbed existing novel/profile foundations';
  end if;
end
$$;
SQL
"${REPLAY[@]}" -f supabase/checks/20260919102000_reader_curation_lists_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260919102000_reader_curation_lists.sql
"${REPLAY[@]}" -f supabase/checks/20260919102000_reader_curation_lists_postcheck.sql
echo '::endgroup::'

echo '::group::Verify B #22 collaborative writing'
"${REPLAY[@]}" -f supabase/rollback/20260919112318_novel_collaborative_writing_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260919112318_novel_collaborative_writing_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260919112318_novel_collaborative_writing.sql
"${REPLAY[@]}" -f supabase/checks/20260919112318_novel_collaborative_writing_postcheck.sql
"${REPLAY[@]}" -f tests/rls/collaborative-writing.sql
echo '::endgroup::'

echo '::group::Verify B #22 collaborative writing rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260919112318_novel_collaborative_writing_rollback.sql
"${REPLAY[@]}" <<'SQL'
do $$
begin
  if to_regclass('public.novel_collaborators') is not null
     or to_regclass('public.novel_collaboration_invites') is not null
     or to_regclass('public.novel_collaboration_events') is not null
     or to_regprocedure('public.novelight_collaboration_access(bigint)') is not null then
    raise exception 'B #22 rollback left collaboration runtime behind';
  end if;
  if to_regclass('public.novels') is null
     or to_regclass('public.episodes') is null
     or to_regclass('public.user_blocks') is null then
    raise exception 'B #22 rollback disturbed existing foundations';
  end if;
end
$$;
SQL
"${REPLAY[@]}" -f supabase/checks/20260919112318_novel_collaborative_writing_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260919112318_novel_collaborative_writing.sql
"${REPLAY[@]}" -f supabase/checks/20260919112318_novel_collaborative_writing_postcheck.sql
echo '::endgroup::'

echo '::group::Verify B #23 private author story planning notes'
"${REPLAY[@]}" -f supabase/rollback/20260919122554_author_story_planning_notes_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260919122554_author_story_planning_notes_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260919122554_author_story_planning_notes.sql
"${REPLAY[@]}" -f supabase/checks/20260919122554_author_story_planning_notes_postcheck.sql
"${REPLAY[@]}" -f tests/rls/author-story-planning-notes.sql
echo '::endgroup::'

echo '::group::Verify B #23 private author story planning rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260919122554_author_story_planning_notes_rollback.sql
"${REPLAY[@]}" <<'SQL'
do $$
begin
  if to_regclass('public.novel_private_story_notes') is not null
     or to_regprocedure('public.novelight_private_story_notes(bigint)') is not null
     or to_regprocedure('public.novelight_save_private_story_note(bigint,bigint,text,bigint,text,text)') is not null
     or to_regprocedure('public.novelight_delete_private_story_note(bigint)') is not null then
    raise exception 'B #23 rollback left private story-note runtime behind';
  end if;
  if to_regclass('public.novels') is null
     or to_regclass('public.novel_characters') is null then
    raise exception 'B #23 rollback disturbed existing novel/character foundations';
  end if;
end
$$;
SQL
"${REPLAY[@]}" -f supabase/checks/20260919122554_author_story_planning_notes_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260919122554_author_story_planning_notes.sql
"${REPLAY[@]}" -f supabase/checks/20260919122554_author_story_planning_notes_postcheck.sql
echo '::endgroup::'

echo '::group::Verify beta-author preopen Auth access'
"${REPLAY[@]}" -f supabase/checks/20260919151044_beta_author_preopen_access_postcheck.sql
"${REPLAY[@]}" -f tests/rls/beta-author-preopen-access.sql
echo '::endgroup::'

echo '::group::Verify beta-author preopen rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260919151044_beta_author_preopen_access_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260919151044_beta_author_preopen_access_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260919151044_beta_author_preopen_access.sql
"${REPLAY[@]}" -f supabase/checks/20260919151044_beta_author_preopen_access_postcheck.sql
"${REPLAY[@]}" -f tests/rls/beta-author-preopen-access.sql
echo '::endgroup::'

echo '::group::Verify beta-audit Rank fairness and rollback/reapply'
"${REPLAY[@]}" -f supabase/checks/20260919165000_beta_audit_rank_fairness_postcheck.sql
"${REPLAY[@]}" -f tests/rls/beta-audit-rank-fairness.sql
"${REPLAY[@]}" -f supabase/rollback/20260919165000_beta_audit_rank_fairness_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260919165000_beta_audit_rank_fairness_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260919165000_beta_audit_rank_fairness.sql
"${REPLAY[@]}" -f supabase/checks/20260919165000_beta_audit_rank_fairness_postcheck.sql
"${REPLAY[@]}" -f tests/rls/beta-audit-rank-fairness.sql
echo '::endgroup::'

echo '::group::Verify beta preopen launch clock and rollback/reapply'
"${REPLAY[@]}" -f supabase/checks/20260919170000_beta_preopen_launch_clock_postcheck.sql
"${REPLAY[@]}" -f tests/rls/beta-preopen-launch-clock.sql
"${REPLAY[@]}" -f supabase/rollback/20260919170000_beta_preopen_launch_clock_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260919170000_beta_preopen_launch_clock_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260919170000_beta_preopen_launch_clock.sql
"${REPLAY[@]}" -f supabase/checks/20260919170000_beta_preopen_launch_clock_postcheck.sql
"${REPLAY[@]}" -f tests/rls/beta-preopen-launch-clock.sql
echo '::endgroup::'

echo '::group::Verify spoiler-safe episode metadata and rollback/reapply'
"${REPLAY[@]}" -f supabase/migrations/20260919171500_spoiler_safe_episode_metadata.sql
"${REPLAY[@]}" -f supabase/checks/20260919171500_spoiler_safe_episode_metadata_postcheck.sql
"${REPLAY[@]}" -f tests/rls/spoiler-safe-episode-metadata.sql
"${REPLAY[@]}" -f supabase/rollback/20260919171500_spoiler_safe_episode_metadata_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260919171500_spoiler_safe_episode_metadata_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260919171500_spoiler_safe_episode_metadata.sql
"${REPLAY[@]}" -f supabase/checks/20260919171500_spoiler_safe_episode_metadata_postcheck.sql
"${REPLAY[@]}" -f tests/rls/spoiler-safe-episode-metadata.sql
echo '::endgroup::'

echo '::group::Verify final beta fairness hardening and rollback/reapply'
"${REPLAY[@]}" -f supabase/rollback/20260919195300_beta_final_fairness_hardening_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260919195300_beta_final_fairness_hardening_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260919195300_beta_final_fairness_hardening.sql
"${REPLAY[@]}" -f supabase/checks/20260919195300_beta_final_fairness_hardening_postcheck.sql
"${REPLAY[@]}" -f tests/rls/beta-final-fairness-hardening.sql
"${REPLAY[@]}" -f supabase/rollback/20260919195300_beta_final_fairness_hardening_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260919195300_beta_final_fairness_hardening_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260919195300_beta_final_fairness_hardening.sql
"${REPLAY[@]}" -f supabase/checks/20260919195300_beta_final_fairness_hardening_postcheck.sql
"${REPLAY[@]}" -f tests/rls/beta-final-fairness-hardening.sql
echo '::endgroup::'

echo '::group::Verify Founding and beta participation qualifications after regression fixtures'
"${REPLAY[@]}" -f supabase/checks/20260920122000_founding_beta_qualifications_postcheck.sql
"${REPLAY[@]}" -f tests/rls/founding-beta-qualifications.sql
echo '::endgroup::'

echo '::group::Verify episode hearts behavior'
"${REPLAY[@]}" -f supabase/checks/20260920082032_episode_hearts_postcheck.sql
"${REPLAY[@]}" -f tests/rls/episode-hearts.sql
echo '::endgroup::'

echo '::group::Verify episode hearts rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260920082032_episode_hearts_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260920082032_episode_hearts_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260920082032_episode_hearts.sql
"${REPLAY[@]}" -f supabase/checks/20260920082032_episode_hearts_postcheck.sql
"${REPLAY[@]}" -f tests/rls/episode-hearts.sql
echo '::endgroup::'

echo '::group::Verify episode inline illustrations behavior'
"${REPLAY[@]}" -f supabase/checks/20260920093847_episode_inline_illustrations_postcheck.sql
"${REPLAY[@]}" -f tests/rls/episode-inline-illustrations.sql
echo '::endgroup::'

echo '::group::Verify episode inline illustrations rollback and reapply'
# Remove the current protective guard before replaying the historical schema,
# then validate the original historical rollback on its own terms.
"${REPLAY[@]}" -f supabase/rollback/20261108154048_protect_episode_illustration_active_references_rollback.sql
"${REPLAY[@]}" -f supabase/rollback/20260920093847_episode_inline_illustrations_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260920093847_episode_inline_illustrations_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260920093847_episode_inline_illustrations.sql
"${REPLAY[@]}" -f supabase/checks/20260920093847_episode_inline_illustrations_postcheck.sql
"${REPLAY[@]}" -f tests/rls/episode-inline-illustrations.sql
echo '::endgroup::'

echo '::group::Verify beta bulk episode import behavior'
"${REPLAY[@]}" -f supabase/checks/20260921120552_bulk_episode_import_postcheck.sql
"${REPLAY[@]}" -f tests/rls/bulk-episode-import.sql
echo '::endgroup::'

echo '::group::Verify beta bulk episode import rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260924091509_harden_bulk_import_and_analytics_abuse_rollback.sql
"${REPLAY[@]}" -f supabase/rollback/20260921120552_bulk_episode_import_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260921120552_bulk_episode_import_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260921120552_bulk_episode_import.sql
"${REPLAY[@]}" -f supabase/checks/20260921120552_bulk_episode_import_postcheck.sql
echo '::endgroup::'

echo '::group::Verify AUDIT-004/005 abuse controls, rollback and reapply'
"${REPLAY[@]}" -f supabase/checks/20260924091509_harden_bulk_import_and_analytics_abuse_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260924091509_harden_bulk_import_and_analytics_abuse.sql
"${REPLAY[@]}" -f supabase/checks/20260924091509_harden_bulk_import_and_analytics_abuse_postcheck.sql
"${REPLAY[@]}" -f tests/rls/audit-004-005-abuse-controls.sql
PGDATABASE="$replay_db" bash tests/rls/bulk-import-abuse-concurrency.sh
"${REPLAY[@]}" -f supabase/rollback/20260924091509_harden_bulk_import_and_analytics_abuse_rollback.sql
"${REPLAY[@]}" -f supabase/checks/20260924091509_harden_bulk_import_and_analytics_abuse_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260924091509_harden_bulk_import_and_analytics_abuse.sql
"${REPLAY[@]}" -f supabase/checks/20260924091509_harden_bulk_import_and_analytics_abuse_postcheck.sql
echo '::endgroup::'
echo '::group::Verify secure beta-author invite identity linkage'
"${REPLAY[@]}" -f supabase/checks/20260923064500_secure_beta_author_invites_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260923064500_secure_beta_author_invites.sql
"${REPLAY[@]}" -f supabase/checks/20260923064500_secure_beta_author_invites_postcheck.sql
"${REPLAY[@]}" -f tests/rls/secure-beta-author-invites.sql
echo '::endgroup::'

echo '::group::Verify secure beta-author invite rollback and reapply'
"${REPLAY[@]}" -f supabase/rollback/20260923064500_secure_beta_author_invites_rollback.sql
"${REPLAY[@]}" <<'SQL'
do $$
declare
  v_hook text;
begin
  if to_regclass('public.beta_author_invites') is not null then
    raise exception 'Secure invite rollback left beta_author_invites behind';
  end if;

  select pg_get_functiondef(
    'public.hook_novelight_beta_signup_gate(jsonb)'::regprocedure
  ) into v_hook;

  if strpos(v_hook, '先行利用の本人確認機能を一時停止しています。') = 0 then
    raise exception 'Secure invite rollback did not remain fail-closed';
  end if;

  if strpos(
    pg_get_functiondef(
      'public.novelight_sync_user_participation_qualifications(uuid)'::regprocedure
    ),
    'p.email_normalized = v_email'
  ) > 0 then
    raise exception 'Secure invite rollback restored email-only Founding linkage';
  end if;
end
$$;
SQL
"${REPLAY[@]}" -f supabase/checks/20260923064500_secure_beta_author_invites_precheck.sql
"${REPLAY[@]}" -f supabase/migrations/20260923064500_secure_beta_author_invites.sql
"${REPLAY[@]}" -f supabase/checks/20260923064500_secure_beta_author_invites_postcheck.sql
"${REPLAY[@]}" -f tests/rls/secure-beta-author-invites.sql
echo '::endgroup::'

echo '::group::Verify restored-database structural integrity'
"${REPLAY[@]}" -f supabase/checks/restore_validation.sql
echo '::endgroup::'

echo '::group::Verify Inquiry #84 cross-visit reader retention (disposable DB only)'
# The historical regression suite above rolls back/reapplies the pre-cohort
# analytics functions. Reapply the new migration and assert its final contract.
"${REPLAY[@]}" -f supabase/migrations/20261110172000_author_reader_retention_cross_visit.sql
"${REPLAY[@]}" -f supabase/checks/20261110172000_author_reader_retention_cross_visit_postcheck.sql
"${REPLAY[@]}" -f tests/rls/light-analytics-cross-visit.sql
echo '::endgroup::'


echo '::group::Verify Safari PNG illustration contract on isolated disposable DB'
# Plain PostgreSQL replay has no Supabase Storage. Install a minimal mock ONLY
# within this throwaway replay DB, never a hosted production/staging project.
"${REPLAY[@]}" <<'SQL'
create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null,
  file_size_limit bigint,
  allowed_mime_types text[]
);
create table if not exists storage.objects (
  bucket_id text not null,
  name text not null
);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('episode-illustrations','episode-illustrations',false,10485760,array['image/webp']::text[])
on conflict(id) do nothing;
SQL
# Historical rollback leaves old WebP-only schema without logical deletion
# or reference guards. Restore current semantics before the new MIME migration.
"${REPLAY[@]}" -f supabase/migrations/20260930193000_episode_illustration_logical_delete.sql
"${REPLAY[@]}" -f supabase/migrations/20261108154048_protect_episode_illustration_active_references.sql
"${REPLAY[@]}" -f "supabase/checks/20261114121000_episode_illustration_png_delivery_consistency_precheck.sql"
"${REPLAY[@]}" -f "supabase/migrations/20261114121000_episode_illustration_png_delivery_consistency.sql"
"${REPLAY[@]}" -f "supabase/checks/20261114121000_episode_illustration_png_delivery_consistency_postcheck.sql"
"${REPLAY[@]}" -f tests/rls/episode-illustration-png-delivery.sql
# PNG fixture rows were transactional and have already rolled back.
"${REPLAY[@]}" -f "supabase/rollback/20261114121000_episode_illustration_png_delivery_consistency_rollback.sql"
"${REPLAY[@]}" -f "supabase/checks/20261114121000_episode_illustration_png_delivery_consistency_precheck.sql"
"${REPLAY[@]}" -f "supabase/migrations/20261114121000_episode_illustration_png_delivery_consistency.sql"
"${REPLAY[@]}" -f "supabase/checks/20261114121000_episode_illustration_png_delivery_consistency_postcheck.sql"
echo '::endgroup::'

echo 'Fresh NOVELIGHT migration replay passed.'
