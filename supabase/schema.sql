-- Apex Suite: Math Lab
-- Google ログイン後の進捗をデバイス間で同期するためのテーブル。
-- Supabase SQL Editor で実行してください。

create table if not exists public.user_progress (
  user_id uuid primary key references auth.users (id) on delete cascade,
  total_xp integer not null default 0,
  streak_days integer not null default 0,
  last_active_date_iso text,
  energy integer not null default 100,
  max_energy integer not null default 100,
  last_energy_refill_date_iso text,
  cleared_pattern_ids jsonb not null default '[]'::jsonb,
  discovered_patterns jsonb not null default '[]'::jsonb,
  unlocked_weapon_ids jsonb not null default '[]'::jsonb,
  current_difficulty integer not null default 5,
  consecutive_correct integer not null default 0,
  consecutive_incorrect integer not null default 0,
  solution_notes jsonb not null default '{}'::jsonb,
  strategy_overrides jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_progress enable row level security;

create policy "user_progress_select_own"
  on public.user_progress
  for select
  using (auth.uid() = user_id);

create policy "user_progress_insert_own"
  on public.user_progress
  for insert
  with check (auth.uid() = user_id);

create policy "user_progress_update_own"
  on public.user_progress
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create or replace function public.touch_user_progress_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists user_progress_updated_at on public.user_progress;
create trigger user_progress_updated_at
  before update on public.user_progress
  for each row
  execute procedure public.touch_user_progress_updated_at();

-- ------------------------------------------
-- user_app_data（Google アカウントごとの全学習データ。正本）
-- ------------------------------------------

create table if not exists public.user_app_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  xp integer not null default 0,
  level integer not null default 1,
  streak_days integer not null default 0,
  last_active_date_iso text,
  last_streak_grant_date_iso text,
  energy integer not null default 300,
  max_energy integer not null default 300,
  last_energy_refill_date_iso text,
  mastered_pattern_ids jsonb not null default '[]'::jsonb,
  discovered_patterns jsonb not null default '[]'::jsonb,
  pattern_notes jsonb not null default '{}'::jsonb,
  pattern_custom_names jsonb not null default '{}'::jsonb,
  pattern_variant_counts jsonb not null default '{}'::jsonb,
  pattern_variants jsonb not null default '{}'::jsonb,
  custom_files jsonb not null default '[]'::jsonb,
  unlocked_weapon_ids jsonb not null default '[]'::jsonb,
  mastered_weapon_ids jsonb not null default '[]'::jsonb,
  current_difficulty integer not null default 3,
  consecutive_correct integer not null default 0,
  consecutive_incorrect integer not null default 0,
  solution_notes jsonb not null default '{}'::jsonb,
  daily_quests jsonb not null default '{}'::jsonb,
  solved_problems jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- アプリは基本列（user_id, xp, level, streak_days, energy, updated_at）と、
-- それ以外の全データを格納する app_state(jsonb) だけを読み書きする。
-- 既存テーブルにも必ず app_state を追加する（個別カラムの不一致エラー対策）。
alter table public.user_app_data
  add column if not exists app_state jsonb not null default '{}'::jsonb;

alter table public.user_app_data enable row level security;

create policy "user_app_data_select_own"
  on public.user_app_data
  for select
  using (auth.uid() = user_id);

create policy "user_app_data_insert_own"
  on public.user_app_data
  for insert
  with check (auth.uid() = user_id);

create policy "user_app_data_update_own"
  on public.user_app_data
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create or replace function public.touch_user_app_data_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists user_app_data_updated_at on public.user_app_data;
create trigger user_app_data_updated_at
  before update on public.user_app_data
  for each row
  execute procedure public.touch_user_app_data_updated_at();

alter table public.user_app_data replica identity full;

do $$
begin
  begin
    alter publication supabase_realtime add table public.user_app_data;
  exception
    when duplicate_object then null;
    when undefined_object then null;
  end;
end;
$$;
