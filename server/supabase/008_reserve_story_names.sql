-- The story names (Gid, 5 Dec 2026): Art is The Keymaster and Gid is The Developer in the game, so players can't
-- take either name. Same list as RESERVED in js/net/filter.js; 004 has them too for a fresh database.
insert into public.name_filter (kind, term) values
  ('reserved', 'keymaster'),
  ('reserved', 'developer')
on conflict do nothing;
