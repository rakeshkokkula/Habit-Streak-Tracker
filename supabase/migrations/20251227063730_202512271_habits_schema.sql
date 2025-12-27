BEGIN;

create extension if not exists "pgcrypto";

-- updated_at helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- HABITS
create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  notes text not null default '',
  frequency_kind text not null check (frequency_kind in ('daily','weekly')),
  frequency_days smallint[] null,
  status text not null default 'active' check (status in ('active','paused','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint habits_name_len check (char_length(name) between 1 and 80),
  constraint habits_notes_len check (char_length(notes) <= 280),
  constraint habits_weekly_days_valid check (
    (frequency_kind = 'daily' and frequency_days is null)
    or
    (frequency_kind = 'weekly' and frequency_days is not null and array_length(frequency_days, 1) between 1 and 7)
  )
);

create index if not exists habits_user_id_idx on public.habits(user_id);

drop trigger if exists set_habits_updated_at on public.habits;
create trigger set_habits_updated_at
before update on public.habits
for each row execute function public.set_updated_at();

alter table public.habits enable row level security;

do $$ begin
  create policy habits_select_own on public.habits
    for select
    using (auth.uid() = user_id);
exception when duplicate_object then null; end $$;

do $$ begin
  create policy habits_insert_own on public.habits
    for insert
    with check (auth.uid() = user_id);
exception when duplicate_object then null; end $$;

do $$ begin
  create policy habits_update_own on public.habits
    for update
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);
exception when duplicate_object then null; end $$;

do $$ begin
  create policy habits_delete_own on public.habits
    for delete
    using (auth.uid() = user_id);
exception when duplicate_object then null; end $$;

-- COMPLETIONS
create table if not exists public.habit_completions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  habit_id uuid not null references public.habits(id) on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  constraint habit_completions_unique unique (habit_id, day)
);

create index if not exists habit_completions_user_day_idx on public.habit_completions(user_id, day desc);
create index if not exists habit_completions_habit_day_idx on public.habit_completions(habit_id, day desc);

alter table public.habit_completions enable row level security;

do $$ begin
  create policy habit_completions_select_own on public.habit_completions
    for select
    using (auth.uid() = user_id);
exception when duplicate_object then null; end $$;

do $$ begin
  create policy habit_completions_insert_own on public.habit_completions
    for insert
    with check (
      auth.uid() = user_id
      and exists (
        select 1 from public.habits h
        where h.id = habit_id and h.user_id = auth.uid()
      )
    );
exception when duplicate_object then null; end $$;

do $$ begin
  create policy habit_completions_delete_own on public.habit_completions
    for delete
    using (auth.uid() = user_id);
exception when duplicate_object then null; end $$;

-- USER PREFERENCES
create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reminder_enabled boolean not null default false,
  reminder_time time not null default '09:00',
  reminder_tone text not null default 'gentle' check (reminder_tone in ('gentle','neutral','cheerful')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_user_preferences_updated_at on public.user_preferences;
create trigger set_user_preferences_updated_at
before update on public.user_preferences
for each row execute function public.set_updated_at();

alter table public.user_preferences enable row level security;

do $$ begin
  create policy user_preferences_select_own on public.user_preferences
    for select
    using (auth.uid() = user_id);
exception when duplicate_object then null; end $$;

do $$ begin
  create policy user_preferences_insert_own on public.user_preferences
    for insert
    with check (auth.uid() = user_id);
exception when duplicate_object then null; end $$;

do $$ begin
  create policy user_preferences_update_own on public.user_preferences
    for update
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);
exception when duplicate_object then null; end $$;

COMMIT;