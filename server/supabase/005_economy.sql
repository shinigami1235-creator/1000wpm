-- Stormtyper economy on the server (SECURITY.md phase 2, written 5 Dec 2026, not applied yet).
-- Coins, XP, owned items, loot box rolls and run pay move out of the browser into tables players can only read.
-- Every change goes through one of the functions below, each security definer with search_path = '', taking plain
-- parameters. server/supabase/ECONOMY.md says what each one does, the order to run the files and how to undo them.
--
--   tables      catalog, box_rarity, econ_config, econ_rules, econ_legacy (the game's numbers, readable by anyone)
--               wallet, inventory, ledger, box_state, box_opens, runs (one player's own, readable by that player only)
--   player      economy_state, buy_item, open_box, finish_run, earn, claim_daily, claim_gift, spend_coins, refund_spend
--   owner       owner_grant
--   inside      econ_wallet (makes a wallet, moving the save's coins and items over once, capped), econ_pay,
--               econ_level, econ_need, econ_run_log_check (the keystroke replay hook), econ_strip_save
--
-- Re-runnable: tables are made if missing, functions are replaced. 006_catalog.sql fills the catalogue afterwards.

begin;

-- ---------------------------------------------------------------- the game's numbers
create table if not exists public.catalog (
  item_id    text primary key,
  kind       text not null,                       -- gear, bot-part, bot, battery, room
  name       text not null,
  price      integer not null check (price >= 0),
  for_sale   boolean not null default true,       -- false: gift-only, streak bonus, a maker's board with no deal yet
  in_box     boolean not null default false,      -- can drop from a loot box (same rules as LootBox.pool)
  gift_ok    boolean not null default false,      -- can come as a gift (same rules as progress.js giftPool)
  from_day   date,                                -- limited items: only sold between these days
  until_day  date
);

create table if not exists public.box_rarity (
  id          text primary key,
  name        text not null,
  ord         integer not null unique,
  from_price  integer not null,
  chance      numeric not null check (chance >= 0)
);

create table if not exists public.econ_config (
  key    text primary key,
  value  numeric not null
);

-- what earn() and claim_daily() accept for each reason: most per call and most per UTC day, coins and XP.
-- The page decides these amounts (tasks, achievements, drops ...), so the server can only cap them; the caps leave
-- room for the CTRL Pass (x2) and a drop's coin boost (x1.5) on top of the biggest single reward.
create table if not exists public.econ_rules (
  reason      text primary key,
  call_coins  integer not null,
  day_coins   integer not null,
  call_xp     integer not null,
  day_xp      integer not null
);

-- room item ids from the old 3D room that the tier rooms renamed (RoomTiers.LEGACY)
create table if not exists public.econ_legacy (
  old_id  text primary key,
  new_id  text not null
);

insert into public.econ_rules (reason, call_coins, day_coins, call_xp, day_xp) values
  ('typing',       100000, 6000, 100000, 20000),   -- finish_run works out each run's pay itself; this is the day cap
  ('task',            240,  1000,    330,  1500),
  ('weekly',         1200,  4000,   1200,  4000),
  ('achievement',     900,  6000,    900,  6000),
  ('streak',          300,   300,    225,   225),   -- claim_daily: once per day, by date
  ('academy',        1500,  4000,   1500,  4000),
  ('free typing',       3,   300,      0,     0),
  ('boss rush',       750,  6000,   1500, 10000),
  ('world boss',     4000, 12000,   4000, 12000),
  ('outbreak',       2000,  8000,   2000,  8000),
  ('superboss',      1000,  6000,   1000,  6000),
  ('duel',            500,  4000,    800,  6000),
  ('party',           500,  4000,    800,  6000),
  ('gift',           2000,  5000,      0,     0),   -- coins from a gift or a surprise drop
  ('xp',                0,     0,   2000, 10000)    -- XP sent on its own
on conflict (reason) do nothing;

insert into public.econ_config (key, value) values
  ('box_price', 1000), ('box_pity', 30), ('box_refund', 0.3), ('box_pity_from', 3),
  ('start_coins', 500),          -- a new wallet with no save behind it, the same as a new guest (js/state.js blank)
  ('move_coins_max', 5000),      -- the one-time move from the save: coins kept at most
  ('move_item_price_max', 1999), -- ... items kept: only those priced under 2,000
  ('move_xp_max', 100000),       -- ... XP kept at most (about level 23)
  ('move_open', 1),              -- 1 until 007 has run the first move; then a new account's guest progress gets the carry-over caps
  ('carry_xp_max', 5000),        -- a guest's XP carried onto a new account, at most
  ('earn_day_coins', 15000),     -- earn(): every reason together, coins a UTC day
  ('earn_day_xp', 25000),        -- ... and XP
  ('runs_per_day', 300),         -- finish_run calls a UTC day, refused ones too
  ('run_wpm_max', 350),
  ('gifts_per_day', 15),
  ('spend_max', 50000)
on conflict (key) do nothing;

-- ---------------------------------------------------------------- each player's own
create table if not exists public.wallet (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  coins       bigint not null default 0 check (coins >= 0),
  xp          bigint not null default 0 check (xp >= 0),
  level       integer not null default 1,
  moved       jsonb,                                -- what the one-time move took from the save, for checking by hand
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.inventory (
  user_id  uuid not null references auth.users(id) on delete cascade,
  item_id  text not null,
  source   text not null check (source in ('shop', 'box', 'gift', 'pass', 'purchase', 'save', 'grant', 'owner', 'room')),
  at       timestamptz not null default now(),
  primary key (user_id, item_id)
);

-- one row per change, never updated or deleted (a deleted account takes its rows with it)
create table if not exists public.ledger (
  id       bigint generated always as identity primary key,
  user_id  uuid not null references auth.users(id) on delete cascade,
  delta    bigint not null default 0,      -- coins
  xp       bigint not null default 0,
  item_id  text,
  reason   text not null,
  ref      text,                           -- run id, box id, payment id, date ...: the same ref pays once
  by_user  uuid,                           -- the owner who gave a grant
  at       timestamptz not null default now()
);
create unique index if not exists ledger_once on public.ledger (user_id, reason, ref) where ref is not null;
create index if not exists ledger_day on public.ledger (user_id, reason, at);

create table if not exists public.box_state (
  user_id  uuid primary key references auth.users(id) on delete cascade,
  pity     integer not null default 0,     -- boxes since the last Epic or better
  opened   integer not null default 0
);

create table if not exists public.box_opens (
  user_id   uuid not null references auth.users(id) on delete cascade,
  ref       text not null,
  item_id   text not null,
  rarity    text not null,
  fresh     boolean not null,
  refund    integer not null default 0,
  pity_box  boolean not null default false,
  at        timestamptz not null default now(),
  primary key (user_id, ref)
);

create table if not exists public.runs (
  user_id  uuid not null references auth.users(id) on delete cascade,
  run_id   text not null check (char_length(run_id) between 8 and 64),
  mode     text not null,
  wpm      numeric not null,
  acc      numeric not null,
  correct  integer not null,
  keys     integer not null,
  ms       integer not null,
  seed     text,
  log      jsonb check (log is null or pg_column_size(log) < 200000),   -- keystroke gaps in ms; checked, not kept until phase 3 needs it
  verdict  text not null,                  -- ok, or why it paid nothing
  coins    integer not null default 0,
  xp       integer not null default 0,
  at       timestamptz not null default now(),
  primary key (user_id, run_id)
);
create index if not exists runs_best on public.runs (user_id, mode, wpm) where verdict = 'ok';

-- ---------------------------------------------------------------- who can read and write
-- players read their own rows and the game's numbers; nobody but these functions writes any of it
alter table public.catalog enable row level security;
alter table public.box_rarity enable row level security;
alter table public.econ_config enable row level security;
alter table public.econ_rules enable row level security;
alter table public.econ_legacy enable row level security;
alter table public.wallet enable row level security;
alter table public.inventory enable row level security;
alter table public.ledger enable row level security;
alter table public.box_state enable row level security;
alter table public.box_opens enable row level security;
alter table public.runs enable row level security;

revoke all on public.catalog, public.box_rarity, public.econ_config, public.econ_rules, public.econ_legacy,
  public.wallet, public.inventory, public.ledger, public.box_state, public.box_opens, public.runs from anon, authenticated;
grant select on public.catalog, public.box_rarity, public.econ_config, public.econ_rules, public.econ_legacy to anon, authenticated;
grant select on public.wallet, public.inventory, public.ledger, public.box_state, public.box_opens, public.runs to authenticated;

do $$
declare t text;
begin
  foreach t in array array['catalog', 'box_rarity', 'econ_config', 'econ_rules', 'econ_legacy'] loop
    execute format('drop policy if exists "anyone reads" on public.%I', t);
    execute format('create policy "anyone reads" on public.%I for select to anon, authenticated using (true)', t);
  end loop;
  foreach t in array array['wallet', 'inventory', 'ledger', 'box_state', 'box_opens', 'runs'] loop
    execute format('drop policy if exists "own rows read" on public.%I', t);
    execute format('create policy "own rows read" on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- inside helpers
-- level n needs 100 * n^1.5 XP more than level n-1 (WPM.levelInfo in js/state.js)
create or replace function public.econ_need(n integer) returns bigint
language sql immutable set search_path = '' as $$
  select round(100 * power(n::numeric, 1.5))::bigint
$$;

create or replace function public.econ_level(total bigint) returns integer
language plpgsql immutable set search_path = '' as $$
declare lvl integer := 1; left_ bigint := greatest(coalesce(total, 0), 0);
begin
  while left_ >= public.econ_need(lvl) and lvl < 100000 loop
    left_ := left_ - public.econ_need(lvl);
    lvl := lvl + 1;
  end loop;
  return lvl;
end;
$$;

create or replace function public.econ_cfg(k text) returns numeric
language sql stable security definer set search_path = '' as $$
  select value from public.econ_config where key = k
$$;

create or replace function public.econ_uid() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  return uid;
end;
$$;

-- the save's coins and items once they live in the wallet: wpm-player-v1 loses coins, xp, owned, test, pass and boost,
-- and the loot box counter (wpm-box) goes, so a hand-edited save changes nothing
create or replace function public.econ_strip_save(d jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare p jsonb;
begin
  if d is null then return d; end if;
  if d ? 'wpm-player-v1' then
    begin
      p := (d ->> 'wpm-player-v1')::jsonb;
      if jsonb_typeof(p) = 'object' then
        p := p - 'coins' - 'xp' - 'owned' - 'test' - 'pass' - 'boost';
        d := jsonb_set(d, '{wpm-player-v1}', to_jsonb(p::text));
      end if;
    exception when others then null;   -- not JSON: leave it, there's nothing in it the server reads
    end;
  end if;
  return d - 'wpm-box';
end;
$$;

-- the player's wallet, made the first time it's needed. The first time also moves what the player's save holds into
-- it, once and capped, with a ledger row for each thing moved. Test coins (wpm-player-v1.test) never move: the real
-- balance and only the real items do.
--   007's move (move_open = 1, the players there before the economy): coins up to 5,000, XP up to 100,000, every
--   item under 2,000 coins, the loot box pity counter.
--   After it (move_open = 0): a new account starts from zero with the starting coins, whatever its save holds
--   (Gid, 5 Dec 2026: guest progress never moves to an account).
create or replace function public.econ_wallet(uid uuid) returns public.wallet
language plpgsql security definer set search_path = '' as $$
declare
  w public.wallet; d jsonb; p jsonb; coins_ numeric; xp_ numeric; owned_ jsonb; fake jsonb; pity_ integer;
  n integer := 0; it record; open_ boolean := coalesce(public.econ_cfg('move_open'), 0) = 1;
  budget numeric := public.econ_cfg('move_coins_max'); spent numeric := 0;
begin
  select * into w from public.wallet where user_id = uid;
  if found then return w; end if;

  -- after the first move a new account starts from zero (Gid, 5 Dec 2026): its save is never read, so nothing
  -- edited as a guest turns into earned coins or items
  if open_ then select data into d from public.saves where user_id = uid; end if;
  begin p := (d ->> 'wpm-player-v1')::jsonb; exception when others then p := null; end;
  if jsonb_typeof(p) is distinct from 'object' then p := null; end if;

  coins_ := public.econ_cfg('start_coins');
  xp_ := 0; owned_ := '[]'::jsonb; fake := '[]'::jsonb;
  if p is not null then
    begin
      coins_ := coalesce((case when jsonb_typeof(p -> 'test') = 'object' then p -> 'test' ->> 'real' else p ->> 'coins' end)::numeric, coins_);
    exception when others then null; end;
    begin xp_ := coalesce((p ->> 'xp')::numeric, 0); exception when others then xp_ := 0; end;
    if jsonb_typeof(p -> 'owned') = 'array' then owned_ := p -> 'owned'; end if;
    if jsonb_typeof(p -> 'test' -> 'bought') = 'array' then fake := p -> 'test' -> 'bought'; end if;
  end if;
  begin coins_ := greatest(floor(coins_), 0); exception when others then coins_ := 0; end;
  if coins_ = 'NaN'::numeric then coins_ := 0; end if;
  if xp_ = 'NaN'::numeric then xp_ := 0; end if;
  xp_ := least(greatest(floor(xp_), 0), case when open_ then public.econ_cfg('move_xp_max') else public.econ_cfg('carry_xp_max') end);

  insert into public.wallet (user_id, coins, xp, level, moved)
  values (uid, 0, xp_, public.econ_level(xp_::bigint),
          jsonb_build_object('had_save', p is not null, 'move', case when open_ then 'first move' else 'guest carry-over' end,
                             'save_coins', left((p -> 'coins')::text, 40), 'save_xp', left((p -> 'xp')::text, 40), 'test_on', p ? 'test'))
  on conflict (user_id) do nothing
  returning * into w;
  if not found then select * into w from public.wallet where user_id = uid; return w; end if;

  -- items: catalogue items under the price cap, cheapest first, old room ids under their new id, never test-coin buys.
  -- After the first move they share the 5,000 budget with the coins.
  for it in
    select c.item_id, c.price from public.catalog c
     where c.price > 0 and c.price <= public.econ_cfg('move_item_price_max')
       and c.item_id in (select coalesce(l.new_id, x.id) from jsonb_array_elements_text(owned_) as x(id)
                          left join public.econ_legacy l on l.old_id = x.id
                          where not exists (select 1 from jsonb_array_elements_text(fake) f(id) where f.id = x.id))
     order by c.price, c.item_id
  loop
    exit when not open_ and spent + it.price > budget;
    insert into public.inventory (user_id, item_id, source) values (uid, it.item_id, 'save') on conflict do nothing;
    if found then
      insert into public.ledger (user_id, item_id, reason, ref) values (uid, it.item_id, 'moved from save', 'item:' || it.item_id);
      n := n + 1; spent := spent + it.price;
    end if;
  end loop;
  coins_ := least(coins_, case when open_ then budget else greatest(0, budget - spent) end);
  -- a player with no save starts with the same coins as a new guest
  if p is null then coins_ := public.econ_cfg('start_coins'); end if;
  update public.wallet set coins = coins_ where user_id = uid;
  insert into public.ledger (user_id, delta, xp, reason, ref)
  values (uid, coins_, xp_, case when p is null then 'start' else 'moved from save' end, 'wallet');

  pity_ := 0;
  if open_ then begin pity_ := ((d ->> 'wpm-box')::jsonb ->> 'pity')::integer; exception when others then pity_ := 0; end; end if;
  insert into public.box_state (user_id, pity, opened)
  values (uid, least(greatest(coalesce(pity_, 0), 0), public.econ_cfg('box_pity')::integer - 1), 0)
  on conflict (user_id) do nothing;

  update public.wallet set moved = moved || jsonb_build_object('coins', coins_, 'xp', xp_, 'items', n, 'items_value', spent)
   where user_id = uid returning * into w;
  -- the save no longer carries coins or items from here on (a save that can't be rewritten is left; nothing reads it again)
  begin
    update public.saves set data = public.econ_strip_save(data) where user_id = uid;
  exception when others then null;
  end;
  return w;
end;
$$;

-- pays coins and XP into the wallet with a ledger row; crossing a level pays 50 x the new level, as WPM.addXP does
create or replace function public.econ_pay(uid uuid, coins_ bigint, xp_ bigint, why text, ref_ text, item text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare w public.wallet; before_ integer; after_ integer; bonus bigint := 0;
begin
  if coins_ < 0 or xp_ < 0 then raise exception 'econ_pay only pays'; end if;
  select * into w from public.wallet where user_id = uid for update;
  before_ := w.level;
  after_ := public.econ_level(w.xp + greatest(xp_, 0));
  if after_ > before_ then bonus := after_ * 50; end if;
  update public.wallet
     set coins = greatest(0, coins + coins_ + bonus), xp = xp + greatest(xp_, 0), level = after_, updated_at = now()
   where user_id = uid returning * into w;
  insert into public.ledger (user_id, delta, xp, item_id, reason, ref) values (uid, coins_, greatest(xp_, 0), item, why, ref_);
  if bonus > 0 then
    insert into public.ledger (user_id, delta, reason, ref) values (uid, bonus, 'level up', 'level:' || after_);
  end if;
  return jsonb_build_object('coins', w.coins, 'xp', w.xp, 'level', w.level, 'level_up', case when bonus > 0 then after_ end,
                            'level_coins', bonus);
end;
$$;

-- coins and XP already paid today (UTC) for a reason
create or replace function public.econ_today(uid uuid, why text) returns table (coins bigint, xp bigint)
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(delta), 0)::bigint, coalesce(sum(xp), 0)::bigint from public.ledger
   where user_id = uid and reason = why and at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'
$$;

-- The keystroke replay hook (SECURITY.md phase 3). log is the gap in ms before each keystroke. For now it checks
-- that the log fits the run and that the gaps are humanly possible; phase 3 replays it against the mode's text
-- (seed) with the page's own rules and compares the score. Returns null when the run passes, else why not.
create or replace function public.econ_run_log_check(mode text, seed text, log jsonb, keys integer, ms integer)
returns text
language plpgsql immutable set search_path = '' as $$
declare n integer; total numeric; fast integer;
begin
  if log is null then return null; end if;   -- no log sent: the caps in finish_run are all that applies
  if jsonb_typeof(log) <> 'array' then return 'log is not a list'; end if;
  n := jsonb_array_length(log);
  if n = 0 then return null; end if;
  select sum(v::numeric), count(*) filter (where v::numeric < 15) into total, fast
    from jsonb_array_elements_text(log) as g(v);
  if abs(n - keys) > greatest(5, keys * 0.05) then return 'log does not match the keystrokes'; end if;
  if abs(total - ms) > greatest(2000, ms * 0.1) then return 'log does not match the time'; end if;
  if fast > n * 0.1 then return 'keystrokes too close together'; end if;
  return null;
exception when others then
  return 'log is not readable';
end;
$$;

-- the loot box pool: every box item with the rarity its price puts it in
create or replace function public.econ_box_pool() returns table (item_id text, ord integer, price integer)
language sql stable security definer set search_path = '' as $$
  select c.item_id, (select max(b.ord) from public.box_rarity b where b.from_price <= c.price), c.price
    from public.catalog c where c.in_box and c.price > 0
$$;

-- ---------------------------------------------------------------- what players call
-- everything the page needs to show the economy: coins, XP, level, owned items, the loot box counter.
-- Owner accounts own every item in the catalogue (Gid and Art test with full unlocks, no test coins).
create or replace function public.economy_state() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.econ_uid(); w public.wallet; b public.box_state; is_owner boolean;
begin
  w := public.econ_wallet(uid);
  select coalesce(owner, false) into is_owner from public.profiles where id = uid;
  if is_owner then
    with added as (
      insert into public.inventory (user_id, item_id, source)
      select uid, c.item_id, 'owner' from public.catalog c
      on conflict do nothing returning item_id)
    insert into public.ledger (user_id, item_id, reason)
    select uid, item_id, 'owner unlock' from added;
  end if;
  -- an old room id bought before the rename shows under its new one
  insert into public.inventory (user_id, item_id, source)
  select uid, l.new_id, 'room' from public.inventory i join public.econ_legacy l on l.old_id = i.item_id
   where i.user_id = uid
  on conflict do nothing;
  select * into b from public.box_state where user_id = uid;
  return jsonb_build_object(
    'coins', w.coins, 'xp', w.xp, 'level', w.level, 'owner', coalesce(is_owner, false),
    'items', coalesce((select jsonb_agg(item_id order by item_id) from public.inventory where user_id = uid), '[]'::jsonb),
    'pity', coalesce(b.pity, 0), 'opened', coalesce(b.opened, 0));
end;
$$;

create or replace function public.buy_item(p_item text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.econ_uid(); c public.catalog; w public.wallet; today date := (now() at time zone 'utc')::date;
begin
  perform public.econ_wallet(uid);
  select * into w from public.wallet where user_id = uid for update;   -- one purchase at a time per player
  select * into c from public.catalog where item_id = p_item;
  if not found then return jsonb_build_object('ok', false, 'why', 'unknown', 'coins', w.coins); end if;
  if not c.for_sale or c.price <= 0
     or (c.from_day is not null and today < c.from_day) or (c.until_day is not null and today > c.until_day) then
    return jsonb_build_object('ok', false, 'why', 'not for sale', 'coins', w.coins);
  end if;
  if exists (select 1 from public.inventory where user_id = uid and item_id = p_item) then
    return jsonb_build_object('ok', false, 'why', 'owned', 'coins', w.coins);
  end if;
  if w.coins < c.price then return jsonb_build_object('ok', false, 'why', 'coins', 'coins', w.coins); end if;
  update public.wallet set coins = coins - c.price, updated_at = now() where user_id = uid returning * into w;
  insert into public.inventory (user_id, item_id, source) values (uid, p_item, 'shop');
  insert into public.ledger (user_id, delta, item_id, reason, ref) values (uid, -c.price, p_item, 'shop', null);
  return jsonb_build_object('ok', true, 'item', p_item, 'price', c.price, 'coins', w.coins);
end;
$$;

-- one loot box, rolled here with the same rules as js/app/lootbox.js: the rarity by its chance (only Epic and up on the
-- pity box), then an item of that rarity the player doesn't own, all equally likely; owning them all pays back
-- box_refund of one item's price. p_ref is the page's id for this box: sending it again returns the same box, unpaid.
create or replace function public.open_box(p_ref text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.econ_uid(); ref_ text := coalesce(nullif(p_ref, ''), gen_random_uuid()::text);
  w public.wallet; st public.box_state; o public.box_opens;
  price_ integer := public.econ_cfg('box_price')::integer; pity_n integer := public.econ_cfg('box_pity')::integer;
  pity_from integer := public.econ_cfg('box_pity_from')::integer; refund_k numeric := public.econ_cfg('box_refund');
  pity_box boolean; total numeric; x numeric; r record; pick record; item text; fresh boolean; refund_ integer := 0;
begin
  if char_length(ref_) > 64 then return jsonb_build_object('ok', false, 'why', 'ref'); end if;
  perform public.econ_wallet(uid);
  select * into w from public.wallet where user_id = uid for update;
  select * into o from public.box_opens where user_id = uid and ref = ref_;
  if found then
    return jsonb_build_object('ok', true, 'repeat', true, 'item', o.item_id, 'rarity', o.rarity, 'fresh', o.fresh,
      'refund', o.refund, 'pity', o.pity_box, 'coins', w.coins,
      'pity_left', greatest(1, pity_n - (select pity from public.box_state where user_id = uid)));
  end if;
  if w.coins < price_ then return jsonb_build_object('ok', false, 'why', 'coins', 'coins', w.coins); end if;

  insert into public.box_state (user_id) values (uid) on conflict do nothing;
  select * into st from public.box_state where user_id = uid for update;
  pity_box := st.pity + 1 >= pity_n;

  -- every rarity that has an item; a rarity's items are the box items priced in its band (econ_box_pool)
  select coalesce(sum(b.chance), 0) into total from public.box_rarity b
   where exists (select 1 from public.econ_box_pool() p where p.ord = b.ord) and (not pity_box or b.ord >= pity_from);
  if total <= 0 then return jsonb_build_object('ok', false, 'why', 'empty', 'coins', w.coins); end if;

  x := random() * total;
  for r in select b.* from public.box_rarity b
            where exists (select 1 from public.econ_box_pool() p where p.ord = b.ord) and (not pity_box or b.ord >= pity_from)
            order by b.ord loop
    pick := r;
    x := x - r.chance;
    exit when x < 0;
  end loop;

  select p.item_id into item from public.econ_box_pool() p
   where p.ord = pick.ord and not exists (select 1 from public.inventory i where i.user_id = uid and i.item_id = p.item_id)
   order by random() limit 1;
  fresh := item is not null;
  if fresh then
    insert into public.inventory (user_id, item_id, source) values (uid, item, 'box');
  else
    select p.item_id, p.price into item, refund_ from public.econ_box_pool() p where p.ord = pick.ord order by random() limit 1;
    refund_ := greatest(1, round(refund_ * refund_k));
  end if;

  update public.wallet set coins = coins - price_ + refund_, updated_at = now() where user_id = uid returning * into w;
  insert into public.ledger (user_id, delta, item_id, reason, ref) values (uid, -price_, case when fresh then item end, 'box', ref_);
  if refund_ > 0 then
    insert into public.ledger (user_id, delta, item_id, reason, ref) values (uid, refund_, item, 'box refund', ref_);
  end if;
  update public.box_state set pity = case when pick.ord >= pity_from then 0 else pity + 1 end, opened = opened + 1
   where user_id = uid returning * into st;
  insert into public.box_opens (user_id, ref, item_id, rarity, fresh, refund, pity_box)
  values (uid, ref_, item, pick.id, fresh, refund_, pity_box);
  return jsonb_build_object('ok', true, 'ref', ref_, 'item', item, 'rarity', pick.id, 'fresh', fresh, 'refund', refund_,
    'pity', pity_box, 'coins', w.coins, 'pity_left', greatest(1, pity_n - st.pity));
end;
$$;

-- coins and XP the page earned (tasks, achievements, a raid ...), capped per call and per day by econ_rules.
-- p_ref makes it pay once: the page sends a fresh id for each reward and the same id again if it has to retry.
create or replace function public.earn(p_reason text, p_coins integer, p_xp integer default 0, p_ref text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.econ_uid(); rule public.econ_rules; t record; c bigint; x bigint; w public.wallet; res jsonb;
begin
  if p_reason in ('typing', 'streak') then return jsonb_build_object('ok', false, 'why', 'use finish_run or claim_daily'); end if;
  select * into rule from public.econ_rules where reason = p_reason;
  if not found then return jsonb_build_object('ok', false, 'why', 'reason'); end if;
  if coalesce(p_coins, 0) < 0 or coalesce(p_xp, 0) < 0 then return jsonb_build_object('ok', false, 'why', 'negative'); end if;
  if p_ref is not null and char_length(p_ref) > 64 then return jsonb_build_object('ok', false, 'why', 'ref'); end if;
  w := public.econ_wallet(uid);
  perform 1 from public.wallet where user_id = uid for update;
  if p_ref is not null and exists (select 1 from public.ledger where user_id = uid and reason = p_reason and ref = p_ref) then
    select * into w from public.wallet where user_id = uid;
    return jsonb_build_object('ok', true, 'repeat', true, 'paid', 0, 'paid_xp', 0, 'coins', w.coins, 'xp', w.xp, 'level', w.level);
  end if;
  -- weekly tasks are capped per week (Monday, UTC), the rest per day
  if p_reason = 'weekly' then
    select coalesce(sum(delta), 0)::bigint as coins, coalesce(sum(l.xp), 0)::bigint as xp into t from public.ledger l
     where user_id = uid and reason = 'weekly' and at >= date_trunc('week', now() at time zone 'utc') at time zone 'utc';
  else
    select * into t from public.econ_today(uid, p_reason);
  end if;
  c := least(coalesce(p_coins, 0), rule.call_coins, greatest(0, rule.day_coins - t.coins));
  x := least(coalesce(p_xp, 0), rule.call_xp, greatest(0, rule.day_xp - t.xp));
  -- and every reason together has its own day cap
  select coalesce(sum(delta), 0)::bigint as coins, coalesce(sum(l.xp), 0)::bigint as xp into t from public.ledger l
   where user_id = uid and reason in (select r.reason from public.econ_rules r where r.reason not in ('typing', 'streak'))
     and at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  c := least(c, greatest(0, public.econ_cfg('earn_day_coins') - t.coins));
  x := least(x, greatest(0, public.econ_cfg('earn_day_xp') - t.xp));
  -- nothing to pay: no ledger row, so a capped player can't fill the table
  if c = 0 and x = 0 then
    select * into w from public.wallet where user_id = uid;
    return jsonb_build_object('ok', true, 'paid', 0, 'paid_xp', 0, 'capped', true, 'coins', w.coins, 'xp', w.xp, 'level', w.level);
  end if;
  res := public.econ_pay(uid, c, x, p_reason, p_ref);
  return res || jsonb_build_object('ok', true, 'paid', c, 'paid_xp', x, 'capped', c < coalesce(p_coins, 0) or x < coalesce(p_xp, 0));
end;
$$;

-- the sign-in streak's reward, once per date. p_day is the player's own date, which may be a day either side of the
-- server's; the page works out the streak day, the server caps the amount (the 7th day with the full week bonus).
create or replace function public.claim_daily(p_day date, p_coins integer, p_xp integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.econ_uid(); rule public.econ_rules; today date := (now() at time zone 'utc')::date;
  c bigint; x bigint; w public.wallet; res jsonb;
begin
  if p_day is null or p_day < today - 1 or p_day > today + 1 then return jsonb_build_object('ok', false, 'why', 'date'); end if;
  if coalesce(p_coins, 0) < 0 or coalesce(p_xp, 0) < 0 then return jsonb_build_object('ok', false, 'why', 'negative'); end if;
  w := public.econ_wallet(uid);
  perform 1 from public.wallet where user_id = uid for update;
  if exists (select 1 from public.ledger where user_id = uid and reason = 'streak' and ref = p_day::text) then
    select * into w from public.wallet where user_id = uid;
    return jsonb_build_object('ok', true, 'repeat', true, 'paid', 0, 'paid_xp', 0, 'coins', w.coins, 'xp', w.xp, 'level', w.level);
  end if;
  -- and one claim a UTC day, whatever date the page sent
  if exists (select 1 from public.ledger where user_id = uid and reason = 'streak'
             and at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc') then
    select * into w from public.wallet where user_id = uid;
    return jsonb_build_object('ok', false, 'why', 'claimed today', 'coins', w.coins, 'xp', w.xp, 'level', w.level);
  end if;
  select * into rule from public.econ_rules where reason = 'streak';
  c := least(coalesce(p_coins, 0), rule.call_coins);
  x := least(coalesce(p_xp, 0), rule.call_xp);
  res := public.econ_pay(uid, c, x, 'streak', p_day::text);
  return res || jsonb_build_object('ok', true, 'paid', c, 'paid_xp', x);
end;
$$;

-- an item that came as a gift (streak day, monthly, a run, a surprise drop): only items that can be gifts, a few a day
create or replace function public.claim_gift(p_item text, p_ref text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.econ_uid(); n integer;
begin
  if p_ref is null or char_length(p_ref) > 64 then return jsonb_build_object('ok', false, 'why', 'ref'); end if;
  perform public.econ_wallet(uid);
  perform 1 from public.wallet where user_id = uid for update;
  if exists (select 1 from public.ledger where user_id = uid and reason = 'gift item' and ref = p_ref) then
    return jsonb_build_object('ok', true, 'repeat', true,
      'item', (select item_id from public.ledger where user_id = uid and reason = 'gift item' and ref = p_ref));
  end if;
  if not exists (select 1 from public.catalog where item_id = p_item and gift_ok) then
    return jsonb_build_object('ok', false, 'why', 'not a gift');
  end if;
  if exists (select 1 from public.inventory where user_id = uid and item_id = p_item) then
    return jsonb_build_object('ok', false, 'why', 'owned');
  end if;
  select count(*) into n from public.ledger
   where user_id = uid and reason = 'gift item' and at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  if n >= public.econ_cfg('gifts_per_day') then return jsonb_build_object('ok', false, 'why', 'too many today'); end if;
  insert into public.inventory (user_id, item_id, source) values (uid, p_item, 'gift');
  insert into public.ledger (user_id, item_id, reason, ref) values (uid, p_item, 'gift item', p_ref);
  return jsonb_build_object('ok', true, 'item', p_item);
end;
$$;

-- coins spent on something that isn't an item: a battery recharge, a Superboss viewer item
create or replace function public.spend_coins(p_reason text, p_amount integer, p_ref text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.econ_uid(); w public.wallet;
begin
  if p_reason is null or p_reason not in ('battery', 'superboss', 'spend') then return jsonb_build_object('ok', false, 'why', 'reason'); end if;
  if p_amount is null or p_amount <= 0 or p_amount > public.econ_cfg('spend_max') then
    return jsonb_build_object('ok', false, 'why', 'amount');
  end if;
  if p_ref is null or char_length(p_ref) > 64 then return jsonb_build_object('ok', false, 'why', 'ref'); end if;
  perform public.econ_wallet(uid);
  select * into w from public.wallet where user_id = uid for update;
  -- one ref, one spend, whatever the reason
  if exists (select 1 from public.ledger where user_id = uid and reason in ('battery', 'superboss', 'spend') and ref = p_ref) then
    return jsonb_build_object('ok', true, 'repeat', true, 'coins', w.coins);
  end if;
  if w.coins < p_amount then return jsonb_build_object('ok', false, 'why', 'coins', 'coins', w.coins); end if;
  update public.wallet set coins = coins - p_amount, updated_at = now() where user_id = uid returning * into w;
  insert into public.ledger (user_id, delta, reason, ref) values (uid, -p_amount, p_reason, p_ref);
  return jsonb_build_object('ok', true, 'coins', w.coins);
end;
$$;

-- gives back a spend that didn't happen: a Superboss viewer item that didn't land, within 10 minutes, once. A battery
-- recharge or a general spend is never refunded.
create or replace function public.refund_spend(p_ref text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.econ_uid(); s public.ledger; w public.wallet;
begin
  perform public.econ_wallet(uid);
  select * into w from public.wallet where user_id = uid for update;
  select * into s from public.ledger where user_id = uid and ref = p_ref and reason = 'superboss' and delta < 0
     and at > now() - interval '10 minutes' order by id desc limit 1;
  if not found then return jsonb_build_object('ok', false, 'why', 'no spend', 'coins', w.coins); end if;
  if exists (select 1 from public.ledger where user_id = uid and reason = 'refund' and ref = p_ref) then
    return jsonb_build_object('ok', true, 'repeat', true, 'coins', w.coins);
  end if;
  update public.wallet set coins = coins - s.delta, updated_at = now() where user_id = uid returning * into w;
  insert into public.ledger (user_id, delta, reason, ref) values (uid, -s.delta, 'refund', p_ref);
  return jsonb_build_object('ok', true, 'paid', -s.delta, 'coins', w.coins);
end;
$$;

-- the end of any typing run (WPM.record). The server works out the pay with the page's own formula from what it can
-- check: under run_wpm_max, the characters fit the time, the time fits a run, a run id pays once. p_coins is the
-- set amount some modes pay instead of the formula (academy lessons, free typing), capped at 500. p_mult is the
-- page's clearance and combo-rule share, capped at 1.10 x 1.15. p_log goes through econ_run_log_check.
create or replace function public.finish_run(p_run_id text, p_mode text, p_wpm numeric, p_acc numeric, p_correct integer,
  p_keys integer, p_ms integer, p_mult numeric default 1, p_coins integer default null, p_seed text default null,
  p_log jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.econ_uid(); w public.wallet; why text; real_wpm numeric; used_wpm numeric; words numeric; acc_f numeric;
  best numeric; new_best boolean; mult numeric; base numeric; c bigint; x bigint; rule public.econ_rules; t record; res jsonb;
  wpm_max numeric := public.econ_cfg('run_wpm_max');
begin
  if p_run_id is null or char_length(p_run_id) not between 8 and 64 then return jsonb_build_object('ok', false, 'why', 'run id'); end if;
  if p_mode is null or char_length(p_mode) not between 1 and 40 then return jsonb_build_object('ok', false, 'why', 'mode'); end if;
  if p_seed is not null and char_length(p_seed) > 128 then return jsonb_build_object('ok', false, 'why', 'seed'); end if;
  w := public.econ_wallet(uid);
  perform 1 from public.wallet where user_id = uid for update;
  if (select count(*) from public.runs where user_id = uid
       and at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc') >= public.econ_cfg('runs_per_day') then
    return jsonb_build_object('ok', false, 'why', 'too many runs today', 'coins', w.coins, 'xp', w.xp, 'level', w.level);
  end if;
  if exists (select 1 from public.runs where user_id = uid and run_id = p_run_id) then
    select * into w from public.wallet where user_id = uid;
    return jsonb_build_object('ok', true, 'repeat', true, 'paid', 0, 'paid_xp', 0, 'coins', w.coins, 'xp', w.xp, 'level', w.level);
  end if;

  if p_ms is null or p_ms < 1000 or p_ms > 7200000 then why := 'run length';
  elsif p_correct is null or p_keys is null or p_correct < 0 or p_keys < p_correct then why := 'keystrokes';
  elsif p_keys > p_ms / 1000.0 * 35 then why := 'too many keystrokes for the time';
  elsif p_acc is null or p_acc < 0 or p_acc > 100 then why := 'accuracy';
  elsif p_wpm is null or p_wpm < 0 or p_wpm > wpm_max then why := 'too fast';
  else
    real_wpm := (p_correct / 5.0) / (p_ms / 60000.0);
    if real_wpm > wpm_max then why := 'too fast'; end if;
  end if;
  if why is null then why := public.econ_run_log_check(p_mode, p_seed, p_log, p_keys, p_ms); end if;
  if why is not null then
    insert into public.runs (user_id, run_id, mode, wpm, acc, correct, keys, ms, seed, log, verdict)
    values (uid, p_run_id, p_mode, coalesce(p_wpm, 0), coalesce(p_acc, 0), coalesce(p_correct, 0), coalesce(p_keys, 0),
            coalesce(p_ms, 0), p_seed, null, why);
    return jsonb_build_object('ok', false, 'why', why, 'coins', w.coins, 'xp', w.xp, 'level', w.level);
  end if;

  used_wpm := least(p_wpm, real_wpm + 1);
  words := p_correct / 5.0;
  acc_f := greatest(0, (p_acc - 50) / 50);
  select max(r.wpm) into best from public.runs r where r.user_id = uid and r.mode = p_mode and r.verdict = 'ok';
  -- a best only counts for a real run: 15 seconds and 10 words or more
  new_best := (best is null or used_wpm > best) and p_ms >= 15000 and words >= 10;
  mult := least(greatest(coalesce(p_mult, 1), 0), 1.265);
  -- a set amount only for the modes that pay one (academy lessons, the placement test, free typing)
  base := case when p_coins is not null and (p_mode like 'learn-%' or p_mode in ('placement', 'free')) then least(greatest(p_coins, 0), 500)
               else round(words / 2 * acc_f) + case when new_best then 25 else 0 end end;
  c := round(base * mult);
  x := round((words * acc_f * 2 + used_wpm / 4) * least(mult, 1.15));
  select * into rule from public.econ_rules where reason = 'typing';
  select * into t from public.econ_today(uid, 'typing');
  c := least(c, greatest(0, rule.day_coins - t.coins));
  x := least(x, greatest(0, rule.day_xp - t.xp));
  insert into public.runs (user_id, run_id, mode, wpm, acc, correct, keys, ms, seed, log, verdict, coins, xp)
  values (uid, p_run_id, p_mode, used_wpm, p_acc, p_correct, p_keys, p_ms, p_seed, null, 'ok', c, x);
  res := public.econ_pay(uid, c, x, 'typing', p_run_id);
  return res || jsonb_build_object('ok', true, 'paid', c, 'paid_xp', x, 'new_best', new_best);
end;
$$;

-- ---------------------------------------------------------------- owners
-- Gid and Art give or take back items and coins by hand (refunds, prizes, fixing a mistake), from the page as an owner
-- or from the SQL editor. p_coins may be negative; a wallet never goes below 0. Every grant writes the ledger with who
-- gave it (empty from the SQL editor).
create or replace function public.owner_grant(p_user uuid, p_item text default null, p_coins integer default 0, p_reason text default 'grant')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); w public.wallet; c bigint;
begin
  -- the SQL editor and server code (not a player's role) are trusted; a player must be an owner
  if coalesce(current_setting('role', true), 'none') in ('anon', 'authenticated')
     and not coalesce((select owner from public.profiles where id = me), false) then
    raise exception 'owners only' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = p_user) then return jsonb_build_object('ok', false, 'why', 'no such player'); end if;
  p_reason := left(coalesce(p_reason, ''), 100);
  perform public.econ_wallet(p_user);
  select * into w from public.wallet where user_id = p_user for update;
  if p_item is not null then
    if not exists (select 1 from public.catalog where item_id = p_item) then return jsonb_build_object('ok', false, 'why', 'unknown item'); end if;
    insert into public.inventory (user_id, item_id, source) values (p_user, p_item, 'grant') on conflict do nothing;
    insert into public.ledger (user_id, item_id, reason, by_user) values (p_user, p_item, 'grant: ' || coalesce(p_reason, ''), me);
  end if;
  c := greatest(coalesce(p_coins, 0), -w.coins);
  if c <> 0 then
    update public.wallet set coins = coins + c, updated_at = now() where user_id = p_user returning * into w;
    insert into public.ledger (user_id, delta, reason, by_user) values (p_user, c, 'grant: ' || coalesce(p_reason, ''), me);
  end if;
  return jsonb_build_object('ok', true, 'coins', w.coins, 'item', p_item);
end;
$$;

-- ---------------------------------------------------------------- the save stops holding coins and items
create or replace function public.saves_strip_economy() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.wallet where user_id = new.user_id) then
    new.data := public.econ_strip_save(new.data);
  end if;
  return new;
end;
$$;
drop trigger if exists saves_strip_economy on public.saves;
create trigger saves_strip_economy before insert or update of data on public.saves
  for each row execute function public.saves_strip_economy();

-- ---------------------------------------------------------------- who can call what
revoke all on sequence public.ledger_id_seq from anon, authenticated;
revoke all on function public.econ_box_pool() from public, anon, authenticated;
revoke all on function public.econ_need(integer), public.econ_level(bigint), public.econ_cfg(text), public.econ_uid(),
  public.econ_strip_save(jsonb), public.econ_wallet(uuid), public.econ_pay(uuid, bigint, bigint, text, text, text),
  public.econ_today(uuid, text), public.econ_run_log_check(text, text, jsonb, integer, integer),
  public.saves_strip_economy() from public, anon, authenticated;

revoke all on function public.economy_state(), public.buy_item(text), public.open_box(text),
  public.earn(text, integer, integer, text), public.claim_daily(date, integer, integer), public.claim_gift(text, text),
  public.spend_coins(text, integer, text), public.refund_spend(text),
  public.finish_run(text, text, numeric, numeric, integer, integer, integer, numeric, integer, text, jsonb),
  public.owner_grant(uuid, text, integer, text) from public, anon;
grant execute on function public.economy_state(), public.buy_item(text), public.open_box(text),
  public.earn(text, integer, integer, text), public.claim_daily(date, integer, integer), public.claim_gift(text, text),
  public.spend_coins(text, integer, text), public.refund_spend(text),
  public.finish_run(text, text, numeric, numeric, integer, integer, integer, numeric, integer, text, jsonb),
  public.owner_grant(uuid, text, integer, text) to authenticated;

commit;
