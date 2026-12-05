-- Server-side name check (Gid, 5 Dec 2026). Mirrors NetFilter.nameOk in js/net/filter.js, so a player who calls
-- the API directly can't save a name the game would refuse. Re-runnable.
--
--   public.name_filter     the lists: stem (matches anywhere), word (whole word only), pattern (regex), allow (regex of
--                          real words that contain a stem), thai, reserved. Add rows here when the client list grows.
--   public.name_problem()  null for a good name, else the reason the game shows
--   trigger on profiles    a new account with a bad name is saved as 'Guest'; renaming to a bad name is refused.
--                          Owner accounts may use reserved names. Changes from the dashboard (not the player roles)
--                          are never checked.

create table if not exists public.name_filter (
  kind text not null check (kind in ('stem', 'word', 'pattern', 'allow', 'thai', 'reserved')),
  term text not null,
  primary key (kind, term)
);
alter table public.name_filter enable row level security;
revoke all on public.name_filter from anon, authenticated;

delete from public.name_filter;
insert into public.name_filter (kind, term) values
  ('stem', 'fuck'),
  ('stem', 'fuk'),
  ('stem', 'fck'),
  ('stem', 'shit'),
  ('stem', 'bitch'),
  ('stem', 'cunt'),
  ('stem', 'nigg'),
  ('stem', 'niga'),
  ('stem', 'fagot'),
  ('stem', 'faggot'),
  ('stem', 'retard'),
  ('stem', 'whore'),
  ('stem', 'slut'),
  ('stem', 'asshole'),
  ('stem', 'bastard'),
  ('stem', 'wanker'),
  ('stem', 'porn'),
  ('stem', 'hitler'),
  ('stem', 'killyourself'),
  ('stem', 'kike'),
  ('stem', 'tranny'),
  ('stem', 'penis'),
  ('stem', 'vagina'),
  ('stem', 'dildo'),
  ('stem', 'jizz'),
  ('stem', 'onlyfans'),
  ('stem', 'motherf'),
  ('stem', 'bollock'),
  ('stem', 'molest'),
  ('stem', 'pedophile'),
  ('stem', 'fvck'),
  ('stem', 'phuck'),
  ('stem', 'phuk'),
  ('stem', 'fuq'),
  ('stem', 'biatch'),
  ('stem', 'beyotch'),
  ('stem', 'biotch'),
  ('stem', 'beatch'),
  ('stem', 'sluts'),
  ('stem', 'skank'),
  ('stem', 'pussy'),
  ('stem', 'cocksuck'),
  ('stem', 'dickhead'),
  ('stem', 'dikhead'),
  ('stem', 'douche'),
  ('stem', 'blowjob'),
  ('stem', 'handjob'),
  ('stem', 'rimjob'),
  ('stem', 'boner'),
  ('stem', 'jerkoff'),
  ('stem', 'jackoff'),
  ('stem', 'jackass'),
  ('stem', 'dumbass'),
  ('stem', 'fatass'),
  ('stem', 'badass'),
  ('stem', 'smartass'),
  ('stem', 'shithead'),
  ('stem', 'goddamn'),
  ('stem', 'bullsh'),
  ('stem', 'masturb'),
  ('stem', 'orgasm'),
  ('stem', 'erection'),
  ('stem', 'cumshot'),
  ('stem', 'creampie'),
  ('stem', 'hentai'),
  ('stem', 'nsfw'),
  ('stem', 'nudes'),
  ('stem', 'retart'),
  ('stem', 'niqq'),
  ('stem', 'fagg'),
  ('stem', 'wetback'),
  ('stem', 'raghead'),
  ('stem', 'towelhead'),
  ('stem', 'kill urself'),
  ('stem', 'killurself'),
  ('stem', 'kmsnow'),
  ('stem', 'neck yourself'),
  ('stem', 'hang yourself'),
  ('stem', 'die bitch'),
  ('stem', 'putangina'),
  ('stem', 'putang'),
  ('stem', 'tangina'),
  ('stem', 'tanginamo'),
  ('stem', 'pakyu'),
  ('stem', 'pakshet'),
  ('stem', 'kantot'),
  ('stem', 'pokpok'),
  ('stem', 'tarantado'),
  ('stem', 'punyeta'),
  ('stem', 'ulol'),
  ('stem', 'burat'),
  ('stem', 'pekpek'),
  ('stem', 'kupal'),
  ('stem', 'tamod'),
  ('stem', 'hindot'),
  ('stem', 'iyot'),
  ('word', 'ass'),
  ('word', 'arse'),
  ('word', 'dick'),
  ('word', 'dicks'),
  ('word', 'cock'),
  ('word', 'cocks'),
  ('word', 'cum'),
  ('word', 'tit'),
  ('word', 'tits'),
  ('word', 'titty'),
  ('word', 'boob'),
  ('word', 'boobs'),
  ('word', 'sex'),
  ('word', 'sexy'),
  ('word', 'nude'),
  ('word', 'nudes'),
  ('word', 'rape'),
  ('word', 'raped'),
  ('word', 'spic'),
  ('word', 'chink'),
  ('word', 'coon'),
  ('word', 'dyke'),
  ('word', 'negro'),
  ('word', 'fag'),
  ('word', 'fags'),
  ('word', 'piss'),
  ('word', 'damn'),
  ('word', 'crap'),
  ('word', 'hoe'),
  ('word', 'hoes'),
  ('word', 'thot'),
  ('word', 'wtf'),
  ('word', 'stfu'),
  ('word', 'gtfo'),
  ('word', 'milf'),
  ('word', 'anal'),
  ('word', 'rapist'),
  ('word', 'pedo'),
  ('word', 'horny'),
  ('word', 'kys'),
  ('word', 'sht'),
  ('word', 'sperm'),
  ('word', 'nibba'),
  ('word', 'beaner'),
  ('word', 'beaners'),
  ('word', 'hooker'),
  ('word', 'hookers'),
  ('word', 'xxx'),
  ('word', 'gago'),
  ('word', 'twat'),
  ('word', 'twats'),
  ('word', 'nazi'),
  ('word', 'nazis'),
  ('word', 'gook'),
  ('word', 'gooks'),
  ('word', 'prick'),
  ('word', 'pricks'),
  ('word', 'cunts'),
  ('word', 'slag'),
  ('word', 'bimbo'),
  ('word', 'kms'),
  ('word', 'shits'),
  ('word', 'shat'),
  ('word', 'puta'),
  ('word', 'titi'),
  ('word', 'tite'),
  ('word', 'tanga'),
  ('word', 'kuay'),
  ('word', 'semen'),
  ('word', 'bilat'),
  ('word', 'butthole'),
  ('word', 'arsehole'),
  ('word', 'bj'),
  ('word', 'stripper'),
  ('word', 'sexting'),
  ('pattern', 'bitc(?!oi)'),
  ('pattern', 'btch'),
  ('pattern', 'bytch'),
  ('pattern', 'whore'),
  ('pattern', 'hoe?s?bag'),
  ('pattern', 'cnt(?!r|i)'),
  ('pattern', 'fck'),
  ('pattern', 'fcking'),
  ('allow', '^(?:shiitakes?|mishit\w*|cannibal\w*|minibar\w*|poorness|annals?|rapp\w*|retardan\w*|pusillanim\w*|mortgag\w*|niggard\w*|niggl\w*|snigg\w*|denigrat\w*|scunthorpe|whittl\w*|\w*watch\w*|\w*water\w*|\w+sperm\w*|sperma\w*|spermi\w*|spermo\w*|pussycat\w*|pussyfoot\w*|gobbledygook|choker\w*|beanery|marconigraph|wanigan|snazz\w*|monazite|phenazine|denazif\w*|xxx[ivxl]+|titis?|e?vaginat\w*|invaginat\w*|cocktail\w*|cockpit\w*|cockroach\w*|hancock|peacock\w*|shuttlecock|dickens|analys\w*|analog\w*|canal\w*|banal\w*|basement|assassin\w*|classic\w*|grasshopper|bichloride|bichromate|babiche|nebbich|nigrescent|nigrif\w*|nigritude|nigrosine|shenanigan\w*|bastardiz\w*)$'),
  ('thai', 'ควย'),
  ('thai', 'เย็ด'),
  ('thai', 'เหี้ย'),
  ('thai', 'เหี่ย'),
  ('thai', 'สัส'),
  ('thai', 'สัตว์นรก'),
  ('thai', 'ไอ้สัตว์'),
  ('thai', 'อีสัตว์'),
  ('thai', 'ระยำ'),
  ('thai', 'ส้นตีน'),
  ('thai', 'แตด'),
  ('thai', 'กระหรี่'),
  ('thai', 'อีดอก'),
  ('thai', 'ชาติหมา'),
  ('thai', 'หน้าหี'),
  ('thai', 'จู๋'),
  ('thai', 'หำ'),
  ('reserved', 'art'),
  ('reserved', 'keymaster'),
  ('reserved', 'sybil'),
  ('reserved', 'developer'),
  ('reserved', '10000wpm'),
  ('reserved', '1000wpm'),
  ('reserved', 'admin'),
  ('reserved', 'moderator'),
  ('reserved', 'mod'),
  ('reserved', 'staff'),
  ('reserved', 'official'),
  ('reserved', 'system'),
  ('reserved', 'server'),
  ('reserved', 'typemaster');

-- 0 -> o, 1 -> i, 3 -> e, 4 -> a, 5 -> s, 7 -> t, @ -> a, $ -> s, ! -> i, | -> i, + -> t
create or replace function public.name_fold(t text) returns text
language sql immutable set search_path = '' as $$
  select translate(lower(coalesce(t, '')), '013457@$!|+', 'oieastasiit')
$$;

-- doubled letters squeezed to one: shiiit -> shit
create or replace function public.name_squeeze(t text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(t, '(.)\1+', '\1', 'g')
$$;

create or replace function public.name_stem_in(f text, sq text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
      select 1 from public.name_filter
      where kind = 'stem' and position(' ' in term) = 0
        and (position(term in f) > 0
             or (length(public.name_squeeze(term)) >= 4 and position(public.name_squeeze(term) in sq) > 0)))
    or (sq ~ 'niger(?!ia)' and f <> 'niger')
$$;

create or replace function public.name_bad_token(tok text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare f text; sq text;
begin
  f := regexp_replace(public.name_fold(tok), '[^a-z]', '', 'g');
  if f = '' then return false; end if;
  if exists (select 1 from public.name_filter where kind = 'allow' and f ~ term) then return false; end if;
  sq := public.name_squeeze(f);
  if exists (select 1 from public.name_filter where kind = 'word' and term in (f, sq)) then return true; end if;
  return public.name_stem_in(f, sq)
    or exists (select 1 from public.name_filter where kind = 'pattern' and (f ~ term or sq ~ term));
end;
$$;

-- a word spelled out with spaces or dots ("f u c k", "s.h.i.t"): runs of 1-2 letter tokens are joined with the words
-- either side and checked as one word
create or replace function public.name_spaced(t text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare toks text[]; n int; i int := 1; j int; shorts int; a int; b int; f text; l text;
begin
  toks := array(select x from regexp_split_to_table(coalesce(t, ''), '[\s._\-*]+') as x where x <> '');
  n := coalesce(array_length(toks, 1), 0);
  while i <= n loop
    if length(regexp_replace(public.name_fold(toks[i]), '[^a-z]', '', 'g')) > 2 then i := i + 1; continue; end if;
    j := i; shorts := 0;
    while j <= n and length(regexp_replace(public.name_fold(toks[j]), '[^a-z]', '', 'g')) <= 2 loop shorts := shorts + 1; j := j + 1; end loop;
    if shorts >= 2 then
      for a in greatest(1, i - 1) .. i loop
        for b in j .. least(n + 1, j + 1) loop
          f := regexp_replace(public.name_fold(array_to_string(toks[a:b - 1], '')), '[^a-z]', '', 'g');
          l := public.name_squeeze(f);
          if f <> '' and (public.name_stem_in(f, l)
              or exists (select 1 from public.name_filter where kind = 'word' and term in (f, l))
              or exists (select 1 from public.name_filter where kind = 'pattern' and (f ~ term or l ~ term))) then
            return true;
          end if;
        end loop;
      end loop;
      i := j;
    else
      i := i + 1;
    end if;
  end loop;
  return false;
end;
$$;

create or replace function public.name_blocked(t text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare f text;
begin
  t := coalesce(t, '');
  -- links and domains
  if t ~* '\y(?:https?://|www\.)\S+|\y[a-z0-9-]+\.(?:com|net|org|gg|io|me|ly|co|tv|xyz|ru|ph|th)\y' then return true; end if;
  if exists (select 1 from public.name_filter where kind = 'thai' and position(term in t) > 0) then return true; end if;
  f := ' ' || regexp_replace(public.name_fold(t), '[^a-z]+', ' ', 'g') || ' ';
  if exists (select 1 from public.name_filter where kind = 'stem' and position(' ' in term) > 0 and position(' ' || term in f) > 0) then return true; end if;
  if exists (select 1 from regexp_split_to_table(t, '[^a-zA-Z0-9@$!|+]+') as tok where tok <> '' and public.name_bad_token(tok)) then return true; end if;
  return public.name_spaced(t);
end;
$$;

-- null for a good name, else the reason the game shows (the same words as NetFilter.nameOk)
create or replace function public.name_problem(name text, is_owner boolean default false) returns text
language plpgsql stable security definer set search_path = '' as $$
declare n text := btrim(coalesce(name, '')); f text; plain text; leet text;
begin
  if length(n) < 1 then return 'Use at least 1 characters.'; end if;
  if length(n) > 20 then return 'Use 20 characters or fewer.'; end if;
  if n !~ '^[[:alpha:][:digit:] _.-]+$' then return 'Use letters, numbers, spaces, dots, dashes and underscores.'; end if;
  if public.name_blocked(n) then return 'Pick another name.'; end if;
  if not is_owner then
    f := public.name_squeeze(regexp_replace(public.name_fold(n), '[^a-z]', '', 'g'));
    plain := regexp_replace(lower(n), '[^a-z0-9]', '', 'g');
    leet := regexp_replace(public.name_fold(n), '[^a-z0-9]', '', 'g');
    if exists (select 1 from public.name_filter r, unnest(array[plain, leet, f]) as x
               where r.kind = 'reserved' and (x = r.term or (length(r.term) > 4 and position(r.term in x) > 0))) then
      return 'That name is reserved.';
    end if;
  end if;
  return null;
end;
$$;

create or replace function public.profiles_name_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare why text;
begin
  -- the dashboard and server code are trusted; only players' own requests are checked
  -- (PostgREST sets the role to anon or authenticated for every player request; security definer doesn't change it)
  if coalesce(current_setting('role', true), 'none') not in ('anon', 'authenticated') then
    return new;
  end if;
  why := public.name_problem(new.name, coalesce(case when tg_op = 'UPDATE' then old.owner end, false));
  if why is null then return new; end if;
  if tg_op = 'INSERT' then
    new.name := 'Guest';   -- a bad name never stops an account being made
    return new;
  end if;
  raise exception '%', why using errcode = 'check_violation';
end;
$$;

drop trigger if exists profiles_name_check on public.profiles;
create trigger profiles_name_check before insert or update of name on public.profiles
  for each row execute function public.profiles_name_check();

-- players never call these directly
revoke all on function public.name_fold(text), public.name_squeeze(text), public.name_stem_in(text, text),
  public.name_bad_token(text), public.name_spaced(text), public.name_blocked(text),
  public.name_problem(text, boolean), public.profiles_name_check() from public, anon, authenticated;
