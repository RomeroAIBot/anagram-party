-- Anagram Party expansion: token economy, progression, new modes.
-- Same security model as before: RLS on, no policies; only the server (service role) reads and writes,
-- and every token change goes through these functions and writes a token_transactions row.

-- ============ Columns on existing tables ============
alter table public.profiles
  add column if not exists lifetime_points int not null default 0,
  add column if not exists streak_freezes int not null default 0 check (streak_freezes between 0 and 2),
  add column if not exists prev_streak int not null default 0,
  add column if not exists streak_broken_on date,
  add column if not exists equipped_theme text,
  add column if not exists equipped_flair text,
  add column if not exists practice_used int not null default 0,
  add column if not exists practice_date date;

alter table public.plays
  add column if not exists listen_only boolean not null default true,
  add column if not exists paid_hints int not null default 0,
  add column if not exists revealed text[] not null default '{}';

alter table public.puzzles add column if not exists theme text;

update public.plays set listen_only = false;
update public.profiles pr set lifetime_points = coalesce((select sum(points) from public.plays p where p.user_id = pr.id), 0);

-- ============ New tables ============
create table if not exists public.word_book (
  user_id uuid not null references public.profiles (id) on delete cascade,
  word text not null,
  first_found_at timestamptz not null default now(),
  primary key (user_id, word)
);
insert into public.word_book (user_id, word)
  select distinct p.user_id, unnest(p.found) from public.plays p on conflict do nothing;
insert into public.word_book (user_id, word)
  select distinct r.user_id, unnest(r.found) from public.room_plays r on conflict do nothing;

create table if not exists public.shop_items (
  id text primary key,
  type text not null check (type in ('theme', 'flair', 'sound_pack', 'consumable')),
  name text not null,
  description text not null,
  price int not null check (price >= 0),
  active boolean not null default true,
  sort int not null default 0,
  data jsonb not null default '{}'
);

create table if not exists public.owned_items (
  user_id uuid not null references public.profiles (id) on delete cascade,
  item_id text not null references public.shop_items (id),
  acquired_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

create table if not exists public.badges (
  id text primary key,
  name text not null,
  description text not null,
  reward int not null default 25,
  sort int not null default 0
);

create table if not exists public.player_badges (
  user_id uuid not null references public.profiles (id) on delete cascade,
  badge_id text not null references public.badges (id),
  earned_at timestamptz not null default now(),
  primary key (user_id, badge_id)
);

create table if not exists public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  followed_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followed_id),
  check (follower_id <> followed_id)
);
create index if not exists follows_followed_idx on public.follows (followed_id);

create table if not exists public.party_goals (
  puzzle_date date primary key,
  target int not null,
  paid boolean not null default false,
  paid_at timestamptz
);

-- One row per reward paid for a period, so nightly settling can run twice without paying twice.
create table if not exists public.payouts (
  kind text not null,
  period text not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount int not null,
  place int,
  created_at timestamptz not null default now(),
  primary key (kind, period, user_id)
);
create index if not exists payouts_user_idx on public.payouts (user_id, kind);

create table if not exists public.duels (
  id bigserial primary key,
  code text not null unique,
  room_puzzle_id bigint not null references public.room_puzzles (id),
  challenger_id uuid not null references public.profiles (id) on delete cascade,
  opponent_id uuid references public.profiles (id) on delete set null,
  stake int not null default 0 check (stake in (0, 25, 50, 100)),
  status text not null default 'pending' check (status in ('pending', 'open', 'playing', 'done', 'expired')),
  winner_id uuid references public.profiles (id) on delete set null,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists duels_challenger_idx on public.duels (challenger_id);
create index if not exists duels_opponent_idx on public.duels (opponent_id);

-- Timed play: Blitz, Bonus Blitz and Duel runs. The clock lives on the server.
create table if not exists public.runs (
  id bigserial primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('blitz', 'bonus_blitz', 'duel')),
  room_puzzle_id bigint not null references public.room_puzzles (id),
  duel_id bigint references public.duels (id) on delete cascade,
  seconds int not null,
  play_date date not null,
  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  found text[] not null default '{}',
  words int not null default 0,
  points int not null default 0,
  cost int not null default 0,
  payout int not null default 0,
  finished boolean not null default false,
  finished_at timestamptz
);
create index if not exists runs_user_idx on public.runs (user_id, play_date);
create index if not exists runs_board_idx on public.runs (kind, play_date, words desc);

create table if not exists public.mystery_days (
  day date primary key,
  room_puzzle_id bigint not null references public.room_puzzles (id)
);

create table if not exists public.mystery_plays (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  reveals int[] not null default '{}',
  guesses int not null default 0,
  started_at timestamptz not null default now(),
  solved_at timestamptz,
  primary key (user_id, day)
);

create table if not exists public.party_rooms (
  id bigserial primary key,
  code text not null unique,
  host_id uuid not null references public.profiles (id) on delete cascade,
  room_puzzle_id bigint not null references public.room_puzzles (id),
  status text not null default 'lobby' check (status in ('lobby', 'playing', 'done')),
  seconds int not null default 180,
  started_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.party_room_players (
  room_id bigint not null references public.party_rooms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  found text[] not null default '{}',
  words int not null default 0,
  points int not null default 0,
  joined_at timestamptz not null default now(),
  last_found_at timestamptz,
  primary key (room_id, user_id)
);

create table if not exists public.party_room_events (
  id bigserial primary key,
  room_id bigint not null references public.party_rooms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  len int not null,
  created_at timestamptz not null default now()
);
create index if not exists party_room_events_idx on public.party_room_events (room_id, id);

create table if not exists public.marathon_weeks (
  week_start date primary key,
  word text not null,
  definition text not null,
  part_of_speech text,
  total int not null,
  answers jsonb not null,
  full_anagrams jsonb not null default '[]',
  dictionary_version text not null
);

create table if not exists public.marathon_plays (
  user_id uuid not null references public.profiles (id) on delete cascade,
  week_start date not null references public.marathon_weeks (week_start),
  found text[] not null default '{}',
  words int not null default 0,
  points int not null default 0,
  last_found_at timestamptz,
  primary key (user_id, week_start)
);

alter table public.word_book enable row level security;
alter table public.shop_items enable row level security;
alter table public.owned_items enable row level security;
alter table public.badges enable row level security;
alter table public.player_badges enable row level security;
alter table public.follows enable row level security;
alter table public.party_goals enable row level security;
alter table public.payouts enable row level security;
alter table public.duels enable row level security;
alter table public.runs enable row level security;
alter table public.mystery_days enable row level security;
alter table public.mystery_plays enable row level security;
alter table public.party_rooms enable row level security;
alter table public.party_room_players enable row level security;
alter table public.party_room_events enable row level security;
alter table public.marathon_weeks enable row level security;
alter table public.marathon_plays enable row level security;

-- ============ Catalog ============
insert into public.shop_items (id, type, name, description, price, sort, data) values
  ('streak_freeze', 'consumable', 'Streak Freeze', 'Covers one missed day so your streak keeps going. Used automatically. Hold up to 2.', 150, 1, '{}'),
  ('streak_repair', 'consumable', 'Streak Repair', 'Brings back a streak that broke in the last day, if you had no freeze.', 300, 2, '{}'),
  ('theme_neon', 'theme', 'Neon Nights', 'Electric pink, cyan and lime tiles.', 250, 10, '{"key":"neon"}'),
  ('theme_pastel', 'theme', 'Pastel Party', 'Soft lavender, mint and peach tiles.', 250, 11, '{"key":"pastel"}'),
  ('theme_glitter', 'theme', 'Gold Glitter', 'Gold tiles with a sparkle edge.', 250, 12, '{"key":"glitter"}'),
  ('theme_holiday', 'theme', 'Holiday Lights', 'Red, green and silver tiles.', 250, 13, '{"key":"holiday"}'),
  ('flair_star', 'flair', 'Star', 'A star beside your name on the boards.', 100, 20, '{"symbol":"★","label":"star"}'),
  ('flair_crown', 'flair', 'Crown', 'A crown beside your name on the boards.', 100, 21, '{"symbol":"♛","label":"crown"}'),
  ('flair_note', 'flair', 'Music Note', 'A music note beside your name on the boards.', 100, 22, '{"symbol":"♪","label":"music note"}'),
  ('flair_balloon', 'flair', 'Balloon', 'A balloon beside your name on the boards.', 100, 23, '{"symbol":"🎈","label":"balloon"}'),
  ('flair_mic', 'flair', 'Microphone', 'A microphone beside your name on the boards.', 100, 24, '{"symbol":"🎙","label":"microphone"}'),
  ('flair_bolt', 'flair', 'Lightning', 'A lightning bolt beside your name on the boards.', 100, 25, '{"symbol":"⚡","label":"lightning"}')
on conflict (id) do update set name = excluded.name, description = excluded.description, price = excluded.price,
  sort = excluded.sort, data = excluded.data, type = excluded.type;

insert into public.badges (id, name, description, reward, sort) values
  ('full_house', 'Full House', 'Clear the board on any daily puzzle.', 25, 1),
  ('hard_hitter', 'Hard Hitter', 'Find a Full Anagram on a Hard day.', 25, 2),
  ('rare_find', 'Rare Find', 'Find the day''s rarest word 3 times.', 25, 3),
  ('pure_run', 'Pure Run', 'Clear a daily puzzle without any hints.', 25, 4),
  ('week_strong', 'Week Strong', 'Reach a 7-day streak.', 25, 5),
  ('month_strong', 'Month Strong', 'Reach a 30-day streak.', 25, 6),
  ('night_owl', 'Night Owl', 'Find a daily word within 15 minutes of the 1:00 AM drop.', 25, 7),
  ('all_ears', 'All Ears', 'Clear a daily puzzle in Listen Mode.', 25, 8),
  ('speed_demon', 'Speed Demon', 'Find 20 or more words in one Blitz.', 25, 9),
  ('duelist', 'Duelist', 'Win 10 Duels.', 25, 10),
  ('wordsmith', 'Wordsmith', 'Collect 1,000 words in your Word Book.', 25, 11)
on conflict (id) do update set name = excluded.name, description = excluded.description, reward = excluded.reward, sort = excluded.sort;

-- ============ Helpers ============
create or replace function public.level_index(pts int)
returns int language sql immutable set search_path = public as $$
  select case when pts >= 150000 then 5 when pts >= 75000 then 4 when pts >= 30000 then 3
              when pts >= 10000 then 2 when pts >= 2500 then 1 else 0 end;
$$;

create or replace function public.level_name(idx int)
returns text language sql immutable set search_path = public as $$
  select (array['Party Guest', 'Plus-One', 'Regular', 'Host', 'VIP', 'Life of the Party'])[idx + 1];
$$;

-- Logs every token change. Positive or negative; never lets a balance go below zero.
create or replace function public.grant_tokens(p_user uuid, p_amount int, p_reason text, p_puzzle bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set tokens = tokens + p_amount where id = p_user;
  insert into public.token_transactions (user_id, amount, reason, puzzle_id) values (p_user, p_amount, p_reason, p_puzzle);
end $$;

-- Takes tokens if the player has enough. Returns false and changes nothing if not.
create or replace function public.spend_tokens(p_user uuid, p_amount int, p_reason text, p_puzzle bigint default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare bal int;
begin
  select tokens into bal from public.profiles where id = p_user for update;
  if bal is null or bal < p_amount then return false; end if;
  if p_amount > 0 then perform public.grant_tokens(p_user, -p_amount, p_reason, p_puzzle); end if;
  return true;
end $$;

-- Pays a badge once. Returns the badge name when newly earned, null otherwise.
create or replace function public.award_badge(p_user uuid, p_badge text)
returns text language plpgsql security definer set search_path = public as $$
declare b public.badges; n int;
begin
  insert into public.player_badges (user_id, badge_id) values (p_user, p_badge) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then return null; end if;
  select * into b from public.badges where id = p_badge;
  if b.reward > 0 then perform public.grant_tokens(p_user, b.reward, 'badge', null); end if;
  return b.name;
end $$;

-- Adds lifetime points; pays 50 tokens per level reached and the level gifts. Returns the new level name if it went up.
create or replace function public.add_points(p_user uuid, p_pts int)
returns text language plpgsql security definer set search_path = public as $$
declare before_pts int; after_lvl int; before_lvl int; i int;
begin
  if p_pts <= 0 then return null; end if;
  update public.profiles set lifetime_points = lifetime_points + p_pts where id = p_user
  returning lifetime_points - p_pts into before_pts;
  if before_pts is null then return null; end if;
  before_lvl := public.level_index(before_pts);
  after_lvl := public.level_index(before_pts + p_pts);
  if after_lvl <= before_lvl then return null; end if;
  for i in before_lvl + 1 .. after_lvl loop
    perform public.grant_tokens(p_user, 50, 'level_up', null);
    if i = 3 then insert into public.owned_items (user_id, item_id) values (p_user, 'flair_star') on conflict do nothing; end if;
    if i = 4 then insert into public.owned_items (user_id, item_id) values (p_user, 'theme_glitter') on conflict do nothing; end if;
  end loop;
  return public.level_name(after_lvl);
end $$;

create or replace function public.ny_now_time()
returns time language sql stable set search_path = public as $$
  select (now() at time zone 'America/New_York')::time;
$$;

-- ============ Daily puzzle scoring ============
drop function if exists public.submit_word(uuid, bigint, text, date);
create or replace function public.submit_word(p_user uuid, p_puzzle bigint, p_word text, p_today date, p_listen boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  pz public.puzzles;
  pl public.plays;
  w text := lower(trim(p_word));
  is_today boolean;
  is_daily boolean;
  pts int := 0;
  is_full boolean := false;
  earned int := 0;
  streak_bonus int := 0;
  just_cleared boolean := false;
  prof public.profiles;
  missed int;
  new_level text;
  b text;
  badges text[] := '{}';
  freeze_used int := 0;
begin
  select * into pz from public.puzzles where id = p_puzzle;
  if not found then return jsonb_build_object('status', 'no_puzzle'); end if;

  is_today := pz.kind = 'daily' and pz.puzzle_date = p_today;
  is_daily := pz.kind = 'daily';
  if not (is_today or exists (select 1 from public.unlocks u where u.user_id = p_user and u.puzzle_id = p_puzzle)) then
    return jsonb_build_object('status', 'closed');
  end if;

  insert into public.plays (user_id, puzzle_id, ranked) values (p_user, p_puzzle, is_today)
  on conflict (user_id, puzzle_id) do nothing;
  select * into pl from public.plays where user_id = p_user and puzzle_id = p_puzzle for update;

  if w = any (pl.found) then return jsonb_build_object('status', 'repeat', 'word', w); end if;
  if w = any (pl.revealed) then return jsonb_build_object('status', 'revealed', 'word', w); end if;
  if not (pz.answers ? w) then return jsonb_build_object('status', 'wrong', 'word', w); end if;

  is_full := char_length(w) = char_length(pz.word);
  pts := public.word_points(char_length(w), char_length(pz.word));

  update public.plays p set
    found = array_append(p.found, w),
    words_found = p.words_found + 1,
    points = p.points + pts,
    last_found_at = now(),
    listen_only = p.listen_only and coalesce(p_listen, false)
  where p.id = pl.id
  returning p.* into pl;

  insert into public.word_book (user_id, word) values (p_user, w) on conflict do nothing;

  -- Revealed words (paid hint) fill their slot, so the board can still be finished.
  if pl.words_found + cardinality(pl.revealed) >= pz.total and not pl.cleared then
    update public.plays p set cleared = true, cleared_at = now(), points = p.points + 200
    where p.id = pl.id returning p.* into pl;
    just_cleared := true;
  end if;

  new_level := public.add_points(p_user, pts + case when just_cleared then 200 else 0 end);

  if is_today then
    if is_full then
      perform public.grant_tokens(p_user, 10, 'full_anagram', p_puzzle); earned := earned + 10;
    end if;
    if pl.words_found >= 5 and not pl.played_award then
      update public.plays set played_award = true where id = pl.id;
      perform public.grant_tokens(p_user, 25, 'daily_play', p_puzzle); earned := earned + 25;

      select * into prof from public.profiles where id = p_user for update;
      if prof.last_played = p_today then
        null;
      elsif prof.last_played = p_today - 1 then
        update public.profiles set current_streak = current_streak + 1,
          best_streak = greatest(best_streak, current_streak + 1), last_played = p_today
        where id = p_user returning * into prof;
      else
        missed := case when prof.last_played is null then 999 else p_today - prof.last_played - 1 end;
        if prof.current_streak > 0 and missed <= prof.streak_freezes then
          freeze_used := missed;
          update public.profiles set streak_freezes = streak_freezes - missed, current_streak = current_streak + 1,
            best_streak = greatest(best_streak, current_streak + 1), last_played = p_today
          where id = p_user returning * into prof;
          insert into public.token_transactions (user_id, amount, reason, puzzle_id) values (p_user, 0, 'streak_freeze_used', p_puzzle);
        else
          update public.profiles set
            prev_streak = case when current_streak > 0 then current_streak else prev_streak end,
            streak_broken_on = case when current_streak > 0 then p_today else streak_broken_on end,
            current_streak = 1, best_streak = greatest(best_streak, 1), last_played = p_today
          where id = p_user returning * into prof;
        end if;
      end if;
      if prof.current_streak = 30 then
        perform public.grant_tokens(p_user, 500, 'streak_30', p_puzzle); streak_bonus := 500;
      elsif prof.current_streak > 0 and prof.current_streak % 7 = 0 then
        perform public.grant_tokens(p_user, 100, 'streak_7', p_puzzle); streak_bonus := 100;
      end if;
      earned := earned + streak_bonus;
      if prof.current_streak >= 7 then b := public.award_badge(p_user, 'week_strong'); if b is not null then badges := badges || b; end if; end if;
      if prof.current_streak >= 30 then b := public.award_badge(p_user, 'month_strong'); if b is not null then badges := badges || b; end if; end if;
    end if;
    if pl.words_found * 2 >= pz.total and not pl.half_award then
      update public.plays set half_award = true where id = pl.id;
      perform public.grant_tokens(p_user, 15, 'half_found', p_puzzle); earned := earned + 15;
    end if;
    if just_cleared then
      perform public.grant_tokens(p_user, 50, 'cleared', p_puzzle); earned := earned + 50;
    end if;
    if public.ny_now_time() between time '01:00' and time '01:15' then
      b := public.award_badge(p_user, 'night_owl'); if b is not null then badges := badges || b; end if;
    end if;
  end if;

  if is_daily then
    if is_full and pz.tier = 'hard' then b := public.award_badge(p_user, 'hard_hitter'); if b is not null then badges := badges || b; end if; end if;
    if just_cleared then
      b := public.award_badge(p_user, 'full_house'); if b is not null then badges := badges || b; end if;
      if pl.hints_used = 0 then b := public.award_badge(p_user, 'pure_run'); if b is not null then badges := badges || b; end if; end if;
      if pl.listen_only then b := public.award_badge(p_user, 'all_ears'); if b is not null then badges := badges || b; end if; end if;
    end if;
  end if;

  return jsonb_build_object(
    'status', 'correct', 'word', w, 'points', pts, 'full', is_full,
    'words_found', pl.words_found, 'total', pz.total, 'score', pl.points,
    'cleared', pl.cleared, 'tokens_earned', earned + coalesce(array_length(badges, 1), 0) * 25 + case when new_level is not null then 50 else 0 end,
    'streak_bonus', streak_bonus, 'freeze_used', freeze_used, 'level_up', new_level, 'badges', to_jsonb(badges)
  );
end $$;

-- ============ Paid hints ============
-- letter (10): first letter and length of one missing word
-- starts (15): how many missing words start with each letter
-- reveal (25): shows one missing word; it goes on the board as revealed and never counts toward rank or points
create or replace function public.paid_hint(p_user uuid, p_puzzle bigint, p_today date, p_tier text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  pz public.puzzles; pl public.plays; is_today boolean; cost int; pick text; m jsonb;
begin
  cost := case p_tier when 'letter' then 10 when 'starts' then 15 when 'reveal' then 25 else null end;
  if cost is null then return jsonb_build_object('status', 'invalid'); end if;
  select * into pz from public.puzzles where id = p_puzzle;
  if not found then return jsonb_build_object('status', 'no_puzzle'); end if;
  is_today := pz.kind = 'daily' and pz.puzzle_date = p_today;
  if not (is_today or exists (select 1 from public.unlocks u where u.user_id = p_user and u.puzzle_id = p_puzzle)) then
    return jsonb_build_object('status', 'closed');
  end if;
  insert into public.plays (user_id, puzzle_id, ranked) values (p_user, p_puzzle, is_today) on conflict (user_id, puzzle_id) do nothing;
  select * into pl from public.plays where user_id = p_user and puzzle_id = p_puzzle for update;

  if not exists (select 1 from jsonb_array_elements_text(pz.answers) a(w) where not (a.w = any (pl.found)) and not (a.w = any (pl.revealed))) then
    return jsonb_build_object('status', 'all_found');
  end if;
  if not public.spend_tokens(p_user, cost, 'hint_paid', p_puzzle) then
    return jsonb_build_object('status', 'insufficient', 'cost', cost);
  end if;
  update public.plays set hints_used = hints_used + 1, paid_hints = paid_hints + 1 where id = pl.id;

  if p_tier = 'starts' then
    select jsonb_object_agg(l, c order by l) into m from (
      select upper(left(a.w, 1)) l, count(*) c from jsonb_array_elements_text(pz.answers) a(w)
      where not (a.w = any (pl.found)) and not (a.w = any (pl.revealed)) group by 1) s;
    return jsonb_build_object('status', 'ok', 'tier', p_tier, 'starts', m, 'cost', cost);
  end if;

  select a.w into pick from jsonb_array_elements_text(pz.answers) a(w)
  where not (a.w = any (pl.found)) and not (a.w = any (pl.revealed)) order by random() limit 1;
  if p_tier = 'letter' then
    return jsonb_build_object('status', 'ok', 'tier', p_tier, 'letter', upper(left(pick, 1)), 'length', char_length(pick), 'cost', cost);
  end if;
  update public.plays p set revealed = array_append(p.revealed, pick) where p.id = pl.id returning p.* into pl;
  if pl.words_found + cardinality(pl.revealed) >= pz.total and not pl.cleared then
    update public.plays set cleared = true, cleared_at = now() where id = pl.id;
  end if;
  return jsonb_build_object('status', 'ok', 'tier', p_tier, 'word', pick, 'cost', cost);
end $$;

-- ============ Shop ============
create or replace function public.buy_item(p_user uuid, p_item text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare it public.shop_items; prof public.profiles;
begin
  select * into it from public.shop_items where id = p_item and active;
  if not found then return jsonb_build_object('status', 'no_item'); end if;

  if it.id = 'streak_freeze' then
    select * into prof from public.profiles where id = p_user for update;
    if prof.streak_freezes >= 2 then return jsonb_build_object('status', 'max_freezes'); end if;
    if not public.spend_tokens(p_user, it.price, 'streak_freeze', null) then return jsonb_build_object('status', 'insufficient', 'cost', it.price); end if;
    update public.profiles set streak_freezes = streak_freezes + 1 where id = p_user;
    return jsonb_build_object('status', 'ok', 'item', it.name, 'freezes', prof.streak_freezes + 1);
  end if;

  if it.id = 'streak_repair' then return jsonb_build_object('status', 'use_repair'); end if;
  if it.type = 'consumable' then return jsonb_build_object('status', 'no_item'); end if;

  if exists (select 1 from public.owned_items where user_id = p_user and item_id = p_item) then
    return jsonb_build_object('status', 'owned');
  end if;
  if not public.spend_tokens(p_user, it.price, 'shop_purchase', null) then return jsonb_build_object('status', 'insufficient', 'cost', it.price); end if;
  insert into public.owned_items (user_id, item_id) values (p_user, p_item);
  return jsonb_build_object('status', 'ok', 'item', it.name);
end $$;

create or replace function public.equip_item(p_user uuid, p_type text, p_item text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if p_type not in ('theme', 'flair') then return jsonb_build_object('status', 'invalid'); end if;
  if p_item is not null and not exists (
    select 1 from public.owned_items o join public.shop_items s on s.id = o.item_id
    where o.user_id = p_user and o.item_id = p_item and s.type = p_type) then
    return jsonb_build_object('status', 'not_owned');
  end if;
  if p_type = 'theme' then update public.profiles set equipped_theme = p_item where id = p_user;
  else update public.profiles set equipped_flair = p_item where id = p_user; end if;
  return jsonb_build_object('status', 'ok');
end $$;

-- Streak Repair: 300 tokens, within the day the streak broke, only when no freeze was held.
create or replace function public.repair_streak(p_user uuid, p_today date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare prof public.profiles;
begin
  select * into prof from public.profiles where id = p_user for update;
  if prof.streak_freezes > 0 and prof.last_played = p_today - 2 then
    return jsonb_build_object('status', 'freeze_covers');
  end if;
  if prof.last_played = p_today - 2 and prof.current_streak > 0 then
    if not public.spend_tokens(p_user, 300, 'streak_repair', null) then return jsonb_build_object('status', 'insufficient', 'cost', 300); end if;
    update public.profiles set last_played = p_today - 1 where id = p_user;
    return jsonb_build_object('status', 'ok', 'streak', prof.current_streak);
  end if;
  if prof.streak_broken_on = p_today and prof.prev_streak > 0 then
    if not public.spend_tokens(p_user, 300, 'streak_repair', null) then return jsonb_build_object('status', 'insufficient', 'cost', 300); end if;
    update public.profiles set current_streak = prev_streak + current_streak,
      best_streak = greatest(best_streak, prev_streak + current_streak), prev_streak = 0, streak_broken_on = null
    where id = p_user returning * into prof;
    return jsonb_build_object('status', 'ok', 'streak', prof.current_streak);
  end if;
  return jsonb_build_object('status', 'nothing');
end $$;

-- ============ Practice (was the Puzzle Room): 3 free a day, then 20 tokens ============
drop function if exists public.room_new(uuid);
create or replace function public.room_new(p_user uuid, p_today date default null, p_pay boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cur bigint; n bigint; pick bigint; prof public.profiles; used int; paid boolean := false;
begin
  select * into prof from public.profiles where id = p_user for update;
  if not found then return jsonb_build_object('status', 'no_profile'); end if;
  used := case when prof.practice_date = p_today then prof.practice_used else 0 end;
  if p_today is not null and used >= 3 then
    if not p_pay then return jsonb_build_object('status', 'limit', 'used', used, 'cost', 20, 'tokens', prof.tokens); end if;
    if not public.spend_tokens(p_user, 20, 'practice_extra', null) then
      return jsonb_build_object('status', 'insufficient', 'cost', 20, 'tokens', prof.tokens);
    end if;
    paid := true;
  end if;
  if p_today is not null then update public.profiles set practice_date = p_today, practice_used = used + 1 where id = p_user; end if;

  select puzzle_id into cur from public.room_plays where user_id = p_user;
  select count(*) into n from public.room_puzzles;
  if n = 0 then return jsonb_build_object('status', 'empty'); end if;
  select id into pick from public.room_puzzles where id is distinct from cur
  offset floor(random() * greatest(n - 1, 1)) limit 1;
  if pick is null then select id into pick from public.room_puzzles limit 1; end if;

  insert into public.room_plays (user_id, puzzle_id, found, previous_puzzle_id, started_at, updated_at)
  values (p_user, pick, '{}', null, now(), now())
  on conflict (user_id) do update
    set previous_puzzle_id = public.room_plays.puzzle_id, puzzle_id = excluded.puzzle_id, found = '{}',
        started_at = now(), updated_at = now();
  return jsonb_build_object('status', 'ok', 'puzzle_id', pick, 'used', used + 1, 'paid', paid);
end $$;

create or replace function public.room_submit(p_user uuid, p_puzzle bigint, p_word text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare pl public.room_plays; pz public.room_puzzles; w text := lower(p_word); is_full boolean; cleared boolean; pts int; lvl text;
begin
  select * into pl from public.room_plays where user_id = p_user for update;
  if not found or pl.puzzle_id <> p_puzzle then return jsonb_build_object('status', 'stale'); end if;
  select * into pz from public.room_puzzles where id = p_puzzle;
  if w = any (pl.found) then return jsonb_build_object('status', 'repeat', 'word', w); end if;
  if not (pz.answers ? w) then return jsonb_build_object('status', 'wrong', 'word', w); end if;
  is_full := length(w) = length(pz.word);
  cleared := cardinality(pl.found) + 1 >= pz.total;
  pts := public.word_points(length(w), length(pz.word));
  update public.room_plays rp set found = array_append(rp.found, w),
    cleared_total = rp.cleared_total + (case when cleared then 1 else 0 end), updated_at = now()
  where rp.user_id = p_user;
  insert into public.word_book (user_id, word) values (p_user, w) on conflict do nothing;
  lvl := public.add_points(p_user, pts);
  return jsonb_build_object('status', 'correct', 'word', w, 'full', is_full, 'points', pts, 'cleared', cleared, 'level_up', lvl,
    'tokens_earned', case when lvl is not null then 50 else 0 end);
end $$;

-- ============ Timed runs: Blitz, Bonus Blitz, Duels ============
create or replace function public.pick_timed_puzzle()
returns bigint language sql volatile security definer set search_path = public as $$
  select id from public.room_puzzles where total between 25 and 90 and length(word) between 6 and 9
  order by random() limit 1;
$$;

create or replace function public.start_run(p_user uuid, p_kind text, p_seconds int, p_today date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.runs; pz bigint; cost int := 0;
begin
  if p_kind not in ('blitz', 'bonus_blitz') or p_seconds not in (60, 90) then return jsonb_build_object('status', 'invalid'); end if;
  perform 1 from public.profiles where id = p_user for update;
  if exists (select 1 from public.runs where user_id = p_user and not finished and ends_at > now()) then
    select * into r from public.runs where user_id = p_user and not finished and ends_at > now() order by id desc limit 1;
    return jsonb_build_object('status', 'running', 'run_id', r.id);
  end if;
  if p_kind = 'blitz' and exists (select 1 from public.runs where user_id = p_user and kind = 'blitz' and play_date = p_today) then
    return jsonb_build_object('status', 'used');
  end if;
  if p_kind = 'bonus_blitz' then
    cost := 40;
    if not public.spend_tokens(p_user, cost, 'bonus_blitz', null) then return jsonb_build_object('status', 'insufficient', 'cost', cost); end if;
  end if;
  pz := public.pick_timed_puzzle();
  insert into public.runs (user_id, kind, room_puzzle_id, seconds, play_date, ends_at, cost)
  values (p_user, p_kind, pz, p_seconds, p_today, now() + make_interval(secs => p_seconds + 1), cost)
  returning * into r;
  return jsonb_build_object('status', 'ok', 'run_id', r.id);
end $$;

create or replace function public.run_submit(p_user uuid, p_run bigint, p_word text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.runs; pz public.room_puzzles; w text := lower(trim(p_word)); pts int;
begin
  select * into r from public.runs where id = p_run and user_id = p_user for update;
  if not found then return jsonb_build_object('status', 'no_run'); end if;
  if r.finished or now() > r.ends_at + interval '2 seconds' then return jsonb_build_object('status', 'time_up'); end if;
  select * into pz from public.room_puzzles where id = r.room_puzzle_id;
  if char_length(w) < 3 then return jsonb_build_object('status', 'short', 'word', w, 'min', 3); end if;
  if w = any (r.found) then return jsonb_build_object('status', 'repeat', 'word', w); end if;
  if not (pz.answers ? w) then return jsonb_build_object('status', 'wrong', 'word', w); end if;
  pts := public.word_points(char_length(w), char_length(pz.word));
  update public.runs ru set found = array_append(ru.found, w), words = ru.words + 1, points = ru.points + pts where ru.id = r.id returning ru.* into r;
  insert into public.word_book (user_id, word) values (p_user, w) on conflict do nothing;
  return jsonb_build_object('status', 'correct', 'word', w, 'points', pts, 'full', char_length(w) = char_length(pz.word),
    'words_found', r.words, 'score', r.points, 'total', pz.total);
end $$;

create or replace function public.blitz_payout_for(words int)
returns int language sql immutable set search_path = public as $$
  select case when words >= 20 then 60 when words >= 15 then 45 when words >= 10 then 30 when words >= 5 then 20 else 10 end;
$$;

-- Ends a run (early, or once time is up) and settles everything that hangs off it. Safe to call twice.
create or replace function public.finish_run(p_run bigint, p_user uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.runs; d public.duels; other public.runs; net int; pay int := 0; lvl text; b text; badges text[] := '{}';
begin
  select * into r from public.runs where id = p_run for update;
  if not found or (p_user is not null and r.user_id <> p_user) then return jsonb_build_object('status', 'no_run'); end if;
  if r.finished then return jsonb_build_object('status', 'done', 'words', r.words, 'points', r.points, 'payout', r.payout); end if;
  if p_user is null and now() < r.ends_at then return jsonb_build_object('status', 'running'); end if;

  update public.runs set finished = true, finished_at = now() where id = r.id returning * into r;
  lvl := public.add_points(r.user_id, r.points);
  if r.kind in ('blitz', 'bonus_blitz') and r.words >= 20 then
    b := public.award_badge(r.user_id, 'speed_demon'); if b is not null then badges := badges || b; end if;
  end if;

  if r.kind = 'bonus_blitz' then
    select coalesce(sum(payout - cost), 0) into net from public.runs
    where user_id = r.user_id and kind = 'bonus_blitz' and play_date = r.play_date and finished and id <> r.id;
    pay := greatest(0, least(public.blitz_payout_for(r.words), 50 - net + r.cost));
    if pay > 0 then perform public.grant_tokens(r.user_id, pay, 'blitz_payout', null); end if;
    update public.runs set payout = pay where id = r.id;
  end if;

  if r.kind = 'duel' then
    select * into d from public.duels where id = r.duel_id for update;
    if d.status = 'pending' and r.user_id = d.challenger_id then
      update public.duels set status = 'open', expires_at = now() + interval '48 hours' where id = d.id;
    elsif d.status = 'playing' and r.user_id = d.opponent_id then
      select * into other from public.runs where duel_id = d.id and user_id = d.challenger_id order by id limit 1;
      if r.words > other.words or (r.words = other.words and r.points > other.points) then
        update public.duels set status = 'done', winner_id = d.opponent_id where id = d.id;
        if d.stake > 0 then perform public.grant_tokens(d.opponent_id, d.stake * 2, 'duel_win', null); end if;
      elsif r.words < other.words or (r.words = other.words and r.points < other.points) then
        update public.duels set status = 'done', winner_id = d.challenger_id where id = d.id;
        if d.stake > 0 then perform public.grant_tokens(d.challenger_id, d.stake * 2, 'duel_win', null); end if;
      else
        update public.duels set status = 'done' where id = d.id;
        if d.stake > 0 then
          perform public.grant_tokens(d.challenger_id, d.stake, 'duel_refund', null);
          perform public.grant_tokens(d.opponent_id, d.stake, 'duel_refund', null);
        end if;
      end if;
      select * into d from public.duels where id = d.id;
      if d.winner_id is not null and (select count(*) from public.duels where winner_id = d.winner_id) >= 10 then
        perform public.award_badge(d.winner_id, 'duelist');
      end if;
    end if;
  end if;

  return jsonb_build_object('status', 'done', 'words', r.words, 'points', r.points, 'payout', pay, 'level_up', lvl, 'badges', to_jsonb(badges));
end $$;

create or replace function public.create_duel(p_user uuid, p_stake int, p_code text, p_today date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d public.duels; r public.runs; pz bigint;
begin
  if p_stake not in (0, 25, 50, 100) then return jsonb_build_object('status', 'invalid'); end if;
  perform 1 from public.profiles where id = p_user for update;
  if exists (select 1 from public.runs where user_id = p_user and not finished and ends_at > now()) then
    return jsonb_build_object('status', 'running');
  end if;
  if p_stake > 0 and not public.spend_tokens(p_user, p_stake, 'duel_stake', null) then
    return jsonb_build_object('status', 'insufficient', 'cost', p_stake);
  end if;
  pz := public.pick_timed_puzzle();
  insert into public.duels (code, room_puzzle_id, challenger_id, stake) values (p_code, pz, p_user, p_stake) returning * into d;
  insert into public.runs (user_id, kind, room_puzzle_id, duel_id, seconds, play_date, ends_at)
  values (p_user, 'duel', pz, d.id, 120, p_today, now() + interval '121 seconds') returning * into r;
  return jsonb_build_object('status', 'ok', 'duel_id', d.id, 'code', d.code, 'run_id', r.id);
end $$;

create or replace function public.accept_duel(p_user uuid, p_code text, p_today date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d public.duels; r public.runs;
begin
  select * into d from public.duels where code = p_code for update;
  if not found then return jsonb_build_object('status', 'no_duel'); end if;
  if d.challenger_id = p_user then return jsonb_build_object('status', 'own_duel'); end if;
  if d.status <> 'open' then return jsonb_build_object('status', d.status); end if;
  if d.expires_at < now() then return jsonb_build_object('status', 'expired'); end if;
  if exists (select 1 from public.runs where user_id = p_user and not finished and ends_at > now()) then
    return jsonb_build_object('status', 'running');
  end if;
  if d.stake > 0 and not public.spend_tokens(p_user, d.stake, 'duel_stake', null) then
    return jsonb_build_object('status', 'insufficient', 'cost', d.stake);
  end if;
  update public.duels set opponent_id = p_user, status = 'playing' where id = d.id;
  insert into public.runs (user_id, kind, room_puzzle_id, duel_id, seconds, play_date, ends_at)
  values (p_user, 'duel', d.room_puzzle_id, d.id, 120, p_today, now() + interval '121 seconds') returning * into r;
  return jsonb_build_object('status', 'ok', 'run_id', r.id);
end $$;

-- ============ Mystery Word ============
create or replace function public.mystery_for(p_day date)
returns bigint language plpgsql security definer set search_path = public as $$
declare pick bigint;
begin
  select room_puzzle_id into pick from public.mystery_days where day = p_day;
  if pick is not null then return pick; end if;
  select id into pick from public.room_puzzles
  where length(word) between 6 and 8 and jsonb_array_length(full_anagrams) = 1
    and id not in (select room_puzzle_id from public.mystery_days)
  order by md5(id::text || p_day::text) limit 1;
  insert into public.mystery_days (day, room_puzzle_id) values (p_day, pick) on conflict (day) do nothing;
  select room_puzzle_id into pick from public.mystery_days where day = p_day;
  return pick;
end $$;

create or replace function public.mystery_guess(p_user uuid, p_day date, p_word text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare pz public.room_puzzles; mp public.mystery_plays; w text := lower(trim(p_word));
begin
  select * into pz from public.room_puzzles where id = public.mystery_for(p_day);
  insert into public.mystery_plays (user_id, day) values (p_user, p_day) on conflict do nothing;
  select * into mp from public.mystery_plays where user_id = p_user and day = p_day for update;
  if mp.solved_at is not null then return jsonb_build_object('status', 'solved_already'); end if;
  update public.mystery_plays set guesses = guesses + 1 where user_id = p_user and day = p_day;
  if pz.full_anagrams ? w then
    update public.mystery_plays set solved_at = now() where user_id = p_user and day = p_day;
    insert into public.word_book (user_id, word) values (p_user, w) on conflict do nothing;
    return jsonb_build_object('status', 'solved', 'word', w, 'reveals', cardinality(mp.reveals), 'guesses', mp.guesses + 1,
      'seconds', extract(epoch from now() - mp.started_at)::int);
  end if;
  return jsonb_build_object('status', 'wrong', 'word', w);
end $$;

create or replace function public.mystery_reveal(p_user uuid, p_day date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare pz public.room_puzzles; mp public.mystery_plays; pos int;
begin
  select * into pz from public.room_puzzles where id = public.mystery_for(p_day);
  insert into public.mystery_plays (user_id, day) values (p_user, p_day) on conflict do nothing;
  select * into mp from public.mystery_plays where user_id = p_user and day = p_day for update;
  if mp.solved_at is not null then return jsonb_build_object('status', 'solved_already'); end if;
  if cardinality(mp.reveals) >= length(pz.word) - 1 then return jsonb_build_object('status', 'max_reveals'); end if;
  select g into pos from generate_series(1, length(pz.word)) g where not (g = any (mp.reveals)) order by random() limit 1;
  if not public.spend_tokens(p_user, 15, 'mystery_reveal', null) then return jsonb_build_object('status', 'insufficient', 'cost', 15); end if;
  update public.mystery_plays set reveals = array_append(reveals, pos) where user_id = p_user and day = p_day;
  return jsonb_build_object('status', 'ok', 'position', pos, 'letter', upper(substr(pz.word, pos, 1)));
end $$;

-- ============ Live Party Rooms ============
create or replace function public.party_submit(p_user uuid, p_room bigint, p_word text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rm public.party_rooms; pl public.party_room_players; pz public.room_puzzles; w text := lower(trim(p_word)); pts int;
begin
  select * into rm from public.party_rooms where id = p_room;
  if not found then return jsonb_build_object('status', 'no_room'); end if;
  if rm.status <> 'playing' or now() > rm.ends_at + interval '2 seconds' then return jsonb_build_object('status', 'time_up'); end if;
  select * into pl from public.party_room_players where room_id = p_room and user_id = p_user for update;
  if not found then return jsonb_build_object('status', 'not_in_room'); end if;
  select * into pz from public.room_puzzles where id = rm.room_puzzle_id;
  if char_length(w) < 3 then return jsonb_build_object('status', 'short', 'word', w, 'min', 3); end if;
  if w = any (pl.found) then return jsonb_build_object('status', 'repeat', 'word', w); end if;
  if not (pz.answers ? w) then return jsonb_build_object('status', 'wrong', 'word', w); end if;
  pts := public.word_points(char_length(w), char_length(pz.word));
  update public.party_room_players rp set found = array_append(rp.found, w), words = rp.words + 1, points = rp.points + pts, last_found_at = now()
  where rp.room_id = p_room and rp.user_id = p_user returning rp.* into pl;
  insert into public.party_room_events (room_id, user_id, len) values (p_room, p_user, char_length(w));
  insert into public.word_book (user_id, word) values (p_user, w) on conflict do nothing;
  perform public.add_points(p_user, pts);
  return jsonb_build_object('status', 'correct', 'word', w, 'points', pts, 'full', char_length(w) = char_length(pz.word),
    'words_found', pl.words, 'score', pl.points, 'total', pz.total);
end $$;

-- ============ Weekly Marathon ============
create or replace function public.marathon_submit(p_user uuid, p_week date, p_today date, p_word text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare mw public.marathon_weeks; mp public.marathon_plays; w text := lower(trim(p_word)); pts int; lvl text;
begin
  if p_today < p_week or p_today > p_week + 6 then return jsonb_build_object('status', 'closed'); end if;
  select * into mw from public.marathon_weeks where week_start = p_week;
  if not found then return jsonb_build_object('status', 'no_puzzle'); end if;
  insert into public.marathon_plays (user_id, week_start) values (p_user, p_week) on conflict do nothing;
  select * into mp from public.marathon_plays where user_id = p_user and week_start = p_week for update;
  if w = any (mp.found) then return jsonb_build_object('status', 'repeat', 'word', w); end if;
  if not (mw.answers ? w) then return jsonb_build_object('status', 'wrong', 'word', w); end if;
  pts := public.word_points(char_length(w), char_length(mw.word));
  update public.marathon_plays m set found = array_append(m.found, w), words = m.words + 1, points = m.points + pts, last_found_at = now()
  where m.user_id = p_user and m.week_start = p_week returning m.* into mp;
  insert into public.word_book (user_id, word) values (p_user, w) on conflict do nothing;
  lvl := public.add_points(p_user, pts);
  return jsonb_build_object('status', 'correct', 'word', w, 'points', pts, 'full', char_length(w) = char_length(mw.word),
    'words_found', mp.words, 'score', mp.points, 'total', mw.total, 'level_up', lvl,
    'tokens_earned', case when lvl is not null then 50 else 0 end);
end $$;

-- ============ Boards ============
-- Daily boards over a date range: words found, then points. p_viewer + p_friends limits it to people they follow (and themselves).
create or replace function public.period_board(p_from date, p_to date, p_limit int default 100, p_viewer uuid default null, p_friends boolean default false)
returns table (username text, words bigint, points bigint, days bigint, clears bigint, lifetime_points int, flair text, is_viewer boolean)
language sql stable security definer set search_path = public as $$
  select pr.username, sum(p.words_found)::bigint, sum(p.points)::bigint, count(*)::bigint, count(*) filter (where p.cleared)::bigint,
         pr.lifetime_points, pr.equipped_flair, pr.id = p_viewer
  from public.plays p
  join public.puzzles z on z.id = p.puzzle_id and z.kind = 'daily'
  join public.profiles pr on pr.id = p.user_id and pr.username is not null
  where p.ranked and p.words_found > 0 and z.puzzle_date between p_from and p_to
    and (not p_friends or pr.id = p_viewer or exists (select 1 from public.follows f where f.follower_id = p_viewer and f.followed_id = pr.id))
  group by pr.id
  order by 2 desc, 3 desc, pr.username
  limit p_limit;
$$;

-- ============ Nightly settling (run once a day after the 1:00 AM reset, for the day that just closed) ============
create or replace function public.settle_day(p_day date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  pz public.puzzles; rare text; rare_n int; v_target int; v_progress int; n int; v_paid int := 0;
  wk date; mstart date; rec record; amounts int[]; place int; result jsonb := '{}';
begin
  select * into pz from public.puzzles where kind = 'daily' and puzzle_date = p_day;
  if found then
    -- Rarest find: 30 tokens to everyone who found the word the fewest players found.
    select w, c into rare, rare_n from (
      select f.w, count(*) c from public.plays p, unnest(p.found) f(w)
      where p.puzzle_id = pz.id and p.ranked group by f.w) s
    order by c, length(w) desc, w limit 1;
    if rare is not null then
      for rec in select p.user_id from public.plays p where p.puzzle_id = pz.id and p.ranked and rare = any (p.found) loop
        insert into public.payouts (kind, period, user_id, amount) values ('rarest', p_day::text, rec.user_id, 30) on conflict do nothing;
        get diagnostics n = row_count;
        if n > 0 then
          perform public.grant_tokens(rec.user_id, 30, 'rarest_find', pz.id); v_paid := v_paid + 1;
          if (select count(*) from public.payouts where kind = 'rarest' and user_id = rec.user_id) >= 3 then
            perform public.award_badge(rec.user_id, 'rare_find');
          end if;
        end if;
      end loop;
      result := result || jsonb_build_object('rarest', rare, 'rarest_paid', v_paid);
    end if;

    -- Party Goal: 25 tokens to everyone who played if the community hit the target.
    insert into public.party_goals (puzzle_date, target) values (p_day, greatest(50, pz.total * 2)) on conflict do nothing;
    select g.target into v_target from public.party_goals g where g.puzzle_date = p_day;
    select coalesce(sum(words_found), 0) into v_progress from public.plays where puzzle_id = pz.id and ranked;
    if v_progress >= v_target and not (select g.paid from public.party_goals g where g.puzzle_date = p_day) then
      for rec in select p.user_id from public.plays p where p.puzzle_id = pz.id and p.ranked and p.words_found > 0 loop
        insert into public.payouts (kind, period, user_id, amount) values ('party_goal', p_day::text, rec.user_id, 25) on conflict do nothing;
        get diagnostics n = row_count;
        if n > 0 then perform public.grant_tokens(rec.user_id, 25, 'party_goal', pz.id); end if;
      end loop;
      update public.party_goals set paid = true, paid_at = now() where puzzle_date = p_day;
    end if;
    result := result || jsonb_build_object('goal', v_target, 'progress', v_progress);
  end if;

  -- Weekly board (Monday to Sunday) and Weekly Marathon: pay the top 3 when Sunday closes.
  if extract(isodow from p_day) = 7 then
    wk := p_day - 6; amounts := array[150, 100, 75]; place := 0;
    for rec in select pr.id, sum(p.words_found) w, sum(p.points) pts from public.plays p
      join public.puzzles z on z.id = p.puzzle_id and z.kind = 'daily' join public.profiles pr on pr.id = p.user_id and pr.username is not null
      where p.ranked and p.words_found > 0 and z.puzzle_date between wk and p_day group by pr.id order by 2 desc, 3 desc limit 3 loop
      place := place + 1;
      insert into public.payouts (kind, period, user_id, amount, place) values ('weekly', wk::text, rec.id, amounts[place], place) on conflict do nothing;
      get diagnostics n = row_count;
      if n > 0 then perform public.grant_tokens(rec.id, amounts[place], 'weekly_top', null); end if;
    end loop;
    amounts := array[100, 60, 40]; place := 0;
    for rec in select mp.user_id id from public.marathon_plays mp join public.profiles pr on pr.id = mp.user_id and pr.username is not null
      where mp.week_start = wk and mp.words > 0 order by mp.words desc, mp.points desc, mp.last_found_at limit 3 loop
      place := place + 1;
      insert into public.payouts (kind, period, user_id, amount, place) values ('marathon', wk::text, rec.id, amounts[place], place) on conflict do nothing;
      get diagnostics n = row_count;
      if n > 0 then perform public.grant_tokens(rec.id, amounts[place], 'marathon_top', null); end if;
    end loop;
  end if;

  -- Monthly season: top 3 get tokens and keep a trophy when the month's last day closes.
  if extract(day from p_day + 1) = 1 then
    mstart := date_trunc('month', p_day)::date; amounts := array[500, 300, 200]; place := 0;
    for rec in select pr.id, sum(p.words_found) w, sum(p.points) pts from public.plays p
      join public.puzzles z on z.id = p.puzzle_id and z.kind = 'daily' join public.profiles pr on pr.id = p.user_id and pr.username is not null
      where p.ranked and p.words_found > 0 and z.puzzle_date between mstart and p_day group by pr.id order by 2 desc, 3 desc limit 3 loop
      place := place + 1;
      insert into public.payouts (kind, period, user_id, amount, place) values ('season', to_char(mstart, 'YYYY-MM'), rec.id, amounts[place], place) on conflict do nothing;
      get diagnostics n = row_count;
      if n > 0 then perform public.grant_tokens(rec.id, amounts[place], 'season_top', null); end if;
    end loop;
  end if;

  -- Wordsmith badge.
  for rec in select user_id from public.word_book group by user_id having count(*) >= 1000 loop
    perform public.award_badge(rec.user_id, 'wordsmith');
  end loop;

  -- Duels nobody accepted within 48 hours: hand the stake back.
  for rec in select * from public.duels where status = 'open' and expires_at < now() loop
    update public.duels set status = 'expired' where id = rec.id;
    if rec.stake > 0 then perform public.grant_tokens(rec.challenger_id, rec.stake, 'duel_refund', null); end if;
  end loop;

  return result;
end $$;

-- ============ Permissions: only the server calls these ============
do $$
declare f text;
begin
  foreach f in array array[
    'public.level_index(int)', 'public.level_name(int)', 'public.grant_tokens(uuid,int,text,bigint)', 'public.spend_tokens(uuid,int,text,bigint)',
    'public.award_badge(uuid,text)', 'public.add_points(uuid,int)', 'public.ny_now_time()',
    'public.submit_word(uuid,bigint,text,date,boolean)', 'public.paid_hint(uuid,bigint,date,text)', 'public.buy_item(uuid,text)',
    'public.equip_item(uuid,text,text)', 'public.repair_streak(uuid,date)', 'public.room_new(uuid,date,boolean)',
    'public.room_submit(uuid,bigint,text)', 'public.pick_timed_puzzle()', 'public.start_run(uuid,text,int,date)',
    'public.run_submit(uuid,bigint,text)', 'public.blitz_payout_for(int)', 'public.finish_run(bigint,uuid)',
    'public.create_duel(uuid,int,text,date)', 'public.accept_duel(uuid,text,date)', 'public.mystery_for(date)',
    'public.mystery_guess(uuid,date,text)', 'public.mystery_reveal(uuid,date)', 'public.party_submit(uuid,bigint,text)',
    'public.marathon_submit(uuid,date,date,text)', 'public.period_board(date,date,int,uuid,boolean)', 'public.settle_day(date)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
