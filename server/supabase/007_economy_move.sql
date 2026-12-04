-- The one-time move of every existing player's coins and items from their save into the server economy
-- (Gid, 5 Dec 2026). Run after 005_economy.sql and 006_catalog.sql. Each player's wallet is made from their save,
-- capped (5,000 coins, items under 2,000 coins, 100,000 XP; owners get every item anyway when they next load the
-- game), with a ledger row "moved from save" for everything moved. A player who already has a wallet is skipped,
-- so running it twice does nothing more. The last query lists what was moved, to check Gid's and Art's by hand.
begin;
select public.econ_wallet(s.user_id) from public.saves s
 where not exists (select 1 from public.wallet w where w.user_id = s.user_id);
commit;

select p.number, p.name, p.owner, w.coins, w.xp, w.level, w.moved,
       (select count(*) from public.inventory i where i.user_id = w.user_id) as items
  from public.wallet w join public.profiles p on p.id = w.user_id
 order by p.number;
