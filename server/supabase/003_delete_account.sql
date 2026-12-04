-- Delete account (Gid, 5 Dec 2026). A signed-in player calls rpc('delete_my_account') and their login, profile and
-- save are gone (profiles and saves cascade from auth.users). Runs as the owner so it can reach auth.users, and
-- only ever touches the caller's own row.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
