-- Stormtyper accounts: one profile and one cloud save per player.
-- Run once in the Supabase SQL editor. Row level security keeps every player to their own rows.

create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  name        text not null default 'Guest' check (char_length(name) between 1 and 20),
  birth_date  date not null check (birth_date > date '1900-01-01'),
  owner       boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.saves (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  data        jsonb not null default '{}'::jsonb check (pg_column_size(data) < 1000000),
  rev         integer not null default 0,
  updated_at  timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.saves enable row level security;

-- players can write their name and birth date, never the owner flag
revoke all on public.profiles from anon, authenticated;
revoke all on public.saves from anon, authenticated;
grant select on public.profiles to authenticated;
grant insert (id, name, birth_date) on public.profiles to authenticated;
grant update (name, updated_at) on public.profiles to authenticated;
grant select, insert, update on public.saves to authenticated;

drop policy if exists "own profile read" on public.profiles;
drop policy if exists "own profile create" on public.profiles;
drop policy if exists "own profile edit" on public.profiles;
create policy "own profile read" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
-- accounts are 13 and over; younger players keep playing as guests
create policy "own profile create" on public.profiles
  for insert to authenticated
  with check (id = (select auth.uid()) and birth_date <= current_date - interval '13 years');
create policy "own profile edit" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists "own save read" on public.saves;
drop policy if exists "own save create" on public.saves;
drop policy if exists "own save edit" on public.saves;
create policy "own save read" on public.saves
  for select to authenticated using (user_id = (select auth.uid()));
create policy "own save create" on public.saves
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own save edit" on public.saves
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
