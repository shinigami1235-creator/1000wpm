-- The one-time move of every existing player's coins and items from their save into the server economy
-- (Gid, 5 Dec 2026). Run after 005_economy.sql and 006_catalog.sql. Each player's wallet is made from their save,
-- capped (5,000 coins, items under 2,000 coins, 100,000 XP; owners get every item anyway when they next load the
-- game), with a ledger row "moved from save" for everything moved. Players are moved one at a time, so one broken
-- save only skips that player (a warning names them). A player who already has a wallet is skipped, so running it
-- twice does nothing more. Then the first move is closed: from here on a new account's guest progress gets the
-- smaller carry-over (ECONOMY.md). The last query lists what was moved, to check Gid's and Art's by hand.
do $$
declare u uuid;
begin
  for u in select s.user_id from public.saves s where not exists (select 1 from public.wallet w where w.user_id = s.user_id) loop
    begin
      perform public.econ_wallet(u);
    exception when others then
      raise warning 'move failed for %: %', u, sqlerrm;
    end;
  end loop;
  update public.econ_config set value = 0 where key = 'move_open';
end $$;

select p.number, p.name, p.owner, w.coins, w.xp, w.level, w.moved,
       (select count(*) from public.inventory i where i.user_id = w.user_id) as items
  from public.wallet w join public.profiles p on p.id = w.user_id
 order by p.number;
