-- Undoes 005_economy.sql, 006_catalog.sql and 007_economy_move.sql (Gid, 5 Dec 2026).
-- Before anything is dropped, each player's coins, XP and owned items go back into their save, so the old page
-- (main before the economy-server branch) finds them where it always did. Merge the page back first (revert the
-- economy-server merge on main), then run this in the SQL editor.
begin;

-- a save whose wpm-player-v1 isn't JSON gets a fresh one with just the economy, rather than stopping the rollback
create or replace function pg_temp.try_jsonb(t text) returns jsonb language plpgsql as
  $f$ begin return t::jsonb; exception when others then return null; end $f$;

drop trigger if exists saves_strip_economy on public.saves;

update public.saves s set data = jsonb_set(s.data, '{wpm-player-v1}', to_jsonb((
    coalesce(
      case when jsonb_typeof(s.data -> 'wpm-player-v1') = 'string'
            and jsonb_typeof(pg_temp.try_jsonb(s.data ->> 'wpm-player-v1')) = 'object'
           then pg_temp.try_jsonb(s.data ->> 'wpm-player-v1') end, '{}'::jsonb)
    || jsonb_build_object(
         'coins', w.coins,
         'xp', w.xp,
         'owned', (select coalesce(jsonb_agg(distinct x), '[]'::jsonb) from (
                     select jsonb_array_elements_text('["desk-basic","chair-basic","monitor-basic","keyboard-basic"]'::jsonb) as x
                     union select i.item_id from public.inventory i where i.user_id = w.user_id and i.source <> 'owner') q)))::text))
  from public.wallet w where w.user_id = s.user_id;

drop function if exists public.economy_state(), public.buy_item(text), public.open_box(text),
  public.earn(text, integer, integer, text), public.claim_daily(date, integer, integer), public.claim_gift(text, text),
  public.spend_coins(text, integer, text), public.refund_spend(text),
  public.finish_run(text, text, numeric, numeric, integer, integer, integer, numeric, integer, text, jsonb),
  public.owner_grant(uuid, text, integer, text), public.saves_strip_economy(),
  public.econ_wallet(uuid), public.econ_pay(uuid, bigint, bigint, text, text, text), public.econ_today(uuid, text),
  public.econ_run_log_check(text, text, jsonb, integer, integer), public.econ_strip_save(jsonb),
  public.econ_uid(), public.econ_cfg(text), public.econ_box_pool(), public.econ_level(bigint), public.econ_need(integer);

drop table if exists public.runs, public.box_opens, public.box_state, public.ledger, public.inventory, public.wallet,
  public.econ_legacy, public.econ_rules, public.econ_config, public.box_rarity, public.catalog;

commit;
