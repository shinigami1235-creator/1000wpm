-- Operator numbers in sign-up order (Gid, 5 Dec 2026): #000001, #000002 ... shown on the Operator ID.
-- Players can't write it: the column grants in 001 only allow name and birth_date.
alter table public.profiles add column if not exists number integer generated always as identity;
alter table public.profiles add constraint profiles_number_key unique (number);
