-- Client feedback 2026-12-13
-- 1) Nobody has to give an email to watch: the free camera is open to everyone.
--    'free' (free account) cameras become 'public', and web_cams() treats any leftover 'free' row as public too.
update public.web_cams set tier = 'public' where tier = 'free';

create or replace function public.web_cams()
returns table(id uuid, slug text, title text, tier text, icon text, sort integer, locked boolean, youtube_id text, embed_html text)
language sql stable security definer set search_path to ''
as $$
  select c.id, c.slug, c.title, c.tier, c.icon, c.sort, not ok.allowed,
         case when ok.allowed then c.youtube_id end, case when ok.allowed then c.embed_html end
  from public.web_cams c
  cross join lateral (select (c.tier in ('public', 'free')
      or (c.tier = 'premium' and (select public.web_tier()) = 'premium')) as allowed) ok
  where c.active order by c.sort, c.title
$$;

-- 2) Kids corner photo gallery (chick pictures), filled from the website admin.
create table if not exists public.web_gallery (
  id uuid primary key default gen_random_uuid(),
  image_url text not null check (image_url ~ '^https://'),
  caption text not null default '' check (char_length(caption) <= 200),
  sort integer not null default 0,
  published boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.web_gallery enable row level security;
revoke all on public.web_gallery from anon, authenticated;
grant select on public.web_gallery to anon, authenticated;
grant insert, update, delete on public.web_gallery to authenticated;
create policy "web_gallery: public read" on public.web_gallery for select to anon, authenticated using (published);
create policy "web_gallery: admin all" on public.web_gallery for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create index if not exists web_gallery_sort_idx on public.web_gallery (sort, created_at);
