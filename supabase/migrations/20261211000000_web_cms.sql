-- Website (WordPress replacement) tables. All new, all prefixed web_. The shop's tables are NOT touched.
-- Admin = existing private.is_admin() (profiles.role = 'admin').

-- ===== editable text / links / images / settings (key -> value) =====
create table if not exists public.web_content (
  key text primary key,
  page text not null default '',
  kind text not null default 'text' check (kind in ('text','link','image','html','setting','video')),
  label text not null default '',
  value text not null default '',
  default_value text not null default '',
  sort int not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.web_hens (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  title text not null default '',
  tagline text not null default '',
  image_url text not null default '',
  body_html text not null default '',
  gallery jsonb not null default '[]',
  sort int not null default 0,
  published boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.web_stories (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  text text not null default '',
  image_url text not null default '',
  story_date date not null default current_date,
  published boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.web_cams (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  youtube_id text not null default '',
  tier text not null default 'premium' check (tier in ('public','free','premium')),
  icon text not null default '',
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.web_memberships (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tier text not null default 'free' check (tier in ('free','premium')),
  status text not null default 'active',
  free_until timestamptz,
  stripe_customer text,
  stripe_subscription text,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  source text not null default 'web',
  updated_at timestamptz not null default now()
);
create index if not exists web_memberships_customer on public.web_memberships(stripe_customer);

-- ===== RLS =====
alter table public.web_content enable row level security;
alter table public.web_hens enable row level security;
alter table public.web_stories enable row level security;
alter table public.web_cams enable row level security;
alter table public.web_memberships enable row level security;

create policy "web_content: public read" on public.web_content for select using (true);
create policy "web_content: admin write" on public.web_content for all using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "web_hens: public read" on public.web_hens for select using (published or (select private.is_admin()));
create policy "web_hens: admin write" on public.web_hens for all using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "web_stories: public read" on public.web_stories for select using (published or (select private.is_admin()));
create policy "web_stories: admin write" on public.web_stories for all using ((select private.is_admin())) with check ((select private.is_admin()));

-- cams: only admin reads the table directly; everybody else goes through web_cams() which hides locked ids
create policy "web_cams: admin all" on public.web_cams for all using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "web_memberships: own or admin read" on public.web_memberships for select using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy "web_memberships: admin write" on public.web_memberships for all using ((select private.is_admin())) with check ((select private.is_admin()));

-- ===== access level of the signed-in visitor: 'premium' | 'free' | 'none' =====
create or replace function public.web_tier() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when (select private.is_admin()) then 'premium'
    when exists (select 1 from public.web_memberships m
                 where m.user_id = (select auth.uid()) and m.tier = 'premium'
                   and (m.status in ('active','trialing') or m.current_period_end > now())) then 'premium'
    when exists (select 1 from public.web_memberships m
                 where m.user_id = (select auth.uid()) and m.tier = 'free' and m.free_until > now()) then 'free'
    else 'none' end
$$;

-- cams with the YouTube id removed unless the visitor is allowed to watch
create or replace function public.web_cams() returns table (id uuid, slug text, title text, tier text, icon text, sort int, locked boolean, youtube_id text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.slug, c.title, c.tier, c.icon, c.sort,
         not ok.allowed as locked,
         case when ok.allowed then c.youtube_id else null end
  from public.web_cams c
  cross join lateral (select (c.tier = 'public'
      or (c.tier = 'free' and (select public.web_tier()) in ('free','premium'))
      or (c.tier = 'premium' and (select public.web_tier()) = 'premium')) as allowed) ok
  where c.active
  order by c.sort, c.title
$$;

-- start the 5-day free access once per account
create or replace function public.web_start_free() returns json
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); m public.web_memberships;
begin
  if uid is null then raise exception 'sign in first'; end if;
  select * into m from public.web_memberships where user_id = uid;
  if found then return json_build_object('tier', m.tier, 'free_until', m.free_until, 'started', false); end if;
  insert into public.web_memberships (user_id, tier, status, free_until) values (uid, 'free', 'active', now() + interval '5 days') returning * into m;
  return json_build_object('tier', m.tier, 'free_until', m.free_until, 'started', true);
end $$;

create or replace function public.web_my_membership() returns json
language sql stable security definer set search_path = '' as $$
  select coalesce((select row_to_json(x) from (
    select m.tier, m.status, m.free_until, m.current_period_end, m.cancel_at_period_end, (m.stripe_customer is not null) as has_stripe
    from public.web_memberships m where m.user_id = (select auth.uid())) x), '{}'::json)
$$;

revoke all on function public.web_tier(), public.web_cams(), public.web_start_free(), public.web_my_membership() from public;
grant execute on function public.web_tier(), public.web_cams(), public.web_my_membership() to anon, authenticated;
grant execute on function public.web_start_free() to authenticated;

-- ===== pictures uploaded from the admin panel =====
insert into storage.buckets (id, name, public, file_size_limit)
values ('web-media', 'web-media', true, 15728640) on conflict (id) do nothing;
create policy "web-media: admin write" on storage.objects for insert to authenticated with check (bucket_id = 'web-media' and (select private.is_admin()));
create policy "web-media: admin update" on storage.objects for update to authenticated using (bucket_id = 'web-media' and (select private.is_admin()));
create policy "web-media: admin delete" on storage.objects for delete to authenticated using (bucket_id = 'web-media' and (select private.is_admin()));
