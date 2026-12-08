import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';

const source = readFileSync(
  new URL('../docs/drafts/SCOUT_FORMAL_XP_CUTOVER_DRAFT.sql', import.meta.url),
  'utf8'
);

test('formal cutover is dormant and cannot auto-run as Supabase migration', () => {
  assert.match(source, /DRAFT, DO NOT APPLY to Staging beta or Production/);
  assert.match(source, /outside supabase\/migrations/);
  assert.match(source, /separately approved formal release cutover/);
  assert.match(source, /outside supabase\/migrations/);
});

test('future formal capture reuses existing XP ledger and level state', () => {
  assert.match(
    source,
    /create or replace function public\.novelight_cap_scout_xp_beta\(\)/i
  );
  assert.match(
    source,
    /create or replace function novelight_formal_private\.on_scout_xp_insert\(\)/i
  );
  assert.match(source, /after insert on public\.scout_xp_ledger/i);
  assert.match(source, /novelight_formal_private\.apply_scout_xp\(new\.id\)/i);
  assert.match(source, /scout_formal_xp_after_insert/i);
  assert.doesNotMatch(source, /create\s+table/i);
  assert.doesNotMatch(source, /update\s+public\.scout_xp_ledger/i);
  assert.doesNotMatch(source, /delete\s+from\s+public\.scout_xp_ledger/i);
  assert.match(source, /insert\s+into\s+public\.scout_point_ledger/i);
});

test('future uninitialized accounts and pending outcomes are not silently advanced', () => {
  assert.match(source, /not exists \([\s\S]*scout_level_state/i);
  assert.match(source, /review_due_first/);
  assert.match(source, /closed_or_pre_release_window/);
  assert.match(source, /level_100_progress_invalid/);
  assert.match(source, /adjustment_policy_pending/);
  assert.match(source, /drop trigger if exists scout_xp_level_up_points/i);
  assert.match(
    source,
    /create or replace function novelight_formal_private\.initialize_new_reader/i
  );
  assert.match(
    source,
    /create or replace function novelight_formal_private\.resume_pending_scout_xp/i
  );
  assert.match(source, /on conflict\(event_key\) do nothing/i);
  assert.match(source, /point_value,status,event_key/i);
});

test('the future Point writer is inside the same XP transaction and never reissues first-level rewards', () => {
  assert.match(
    source,
    /for v_promoted in \(v_state.current_level\+1\)\.\.v_level loop/i
  );
  assert.match(
    source,
    /'level_up:'\|\|v_xp.user_id::text\|\|':'\|\|v_promoted::text/i
  );
  assert.match(source, /'level_up',50,'confirmed'/i);
  assert.match(source, /on conflict\(event_key\) do nothing/i);
  assert.match(source, /drop trigger if exists scout_xp_level_up_points/i);
});
test('Stage 1 pending XP replay is bounded and chronological without maintenance', () => {
  const replay = source.match(
    /as \$resume_formal\$([\s\S]*?)\$resume_formal\$;/i
  )?.[1];
  assert.ok(replay);
  assert.match(source, /resume_pending_scout_xp\(/i);
  assert.match(replay, /order by x.occurred_at,x.id limit p_limit/i);
  assert.match(replay, /apply_scout_xp\(v_xp.id\)/i);
  assert.match(replay, /p_limit > 100/i);
  assert.match(replay, /'status','more_pending'/i);
  assert.match(replay, /'reviews',0/i);
  assert.doesNotMatch(replay, /review_scout_30_days\s*\(/i);
  const review = source.match(
    /as \$maintenance_deferred\$([\s\S]*?)\$maintenance_deferred\$;/i
  )?.[1];
  assert.ok(review);
  assert.equal(
    review
      .replace(/--[^\n]*/g, '')
      .replace(/\s+/g, ' ')
      .trim(),
    "begin return jsonb_build_object('status','maintenance_deferred'); end"
  );
  assert.doesNotMatch(source, /create\s+extension\s+pg_cron/i);
});

test('both dormant SQL drafts retain Lv.100 XP claims and count full ledger XP for maintenance', () => {
  const baseline = readFileSync(
    new URL(
      '../docs/drafts/SCOUT_FORMAL_LEVEL_STATE_DRAFT.sql',
      import.meta.url
    ),
    'utf8'
  );
  for (const draft of [baseline, source]) {
    assert.match(draft, /if v_level=100 then v_progress:=0; end if;/i);
    assert.match(
      draft,
      /insert\s+into\s+novelight_formal_private\.scout_xp_claim/i
    );
    assert.match(draft, /scout_xp_ledger/i);
    assert.match(draft, /review_scout_30_days\(/i);
    assert.doesNotMatch(draft, /level_100_surplus_policy_pending/i);
    assert.match(draft, /level_100_progress_invalid/i);
  }
  assert.match(
    source,
    /for v_promoted in \(v_state\.current_level\+1\)\.\.v_level loop/i
  );
  assert.match(source, /on conflict\(event_key\) do nothing/i);
  assert.match(source, /OWNER-approved cap: a Lv\.100 XP ledger event/i);
  assert.match(baseline, /FULL XP for 30-day maintenance/i);
  assert.match(source, /'level_100_progress_invalid'/i);
  assert.doesNotMatch(source, /'level_100_surplus_policy_pending'/i);
});
