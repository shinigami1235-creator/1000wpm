-- Sybil, the CTRL admin who greets new operators (Gid, 5 Dec 2026), is reserved like the Typemaster and the Developer.
insert into public.name_filter (kind, term) values ('reserved', 'sybil') on conflict do nothing;
