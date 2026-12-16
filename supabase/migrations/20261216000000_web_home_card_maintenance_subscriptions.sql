-- 1. Home card + maintenance mode: one JSON row each in web_content (public read, admin write: existing policies).
-- 2. Premium: who joined, paid, cancelled and when, for the admin panel.
-- 3. web_tier(): only a paid period keeps Premium open. Failed or never-completed payments no longer count.

insert into public.web_content (key, page, kind, label, value) values
  ('setting.home_card', 'Home', 'setting', 'Home page card (edit it under "Home card")', json_build_object(
    'show', true,
    'label', 'Live from the incubator',
    'title', coalesce((select nullif(value, '') from public.web_content where key = 'setting.countdown_title'), 'Our chicks are on their way!'),
    'text', 'Watch the eggs in our incubator. Hatch day is {date}.',
    'timer', true,
    'to', coalesce((select nullif(value, '') from public.web_content where key = 'setting.countdown_to'), '2026-12-18T00:00:00.000Z'),
    'done', coalesce((select nullif(value, '') from public.web_content where key = 'setting.countdown_done'), 'Hatch day is here! Watch the chicks arrive live.'),
    'media', 'video',
    'video', coalesce((select nullif(value, '') from public.web_content where key = 'home.video.81448ad2'), 'mNg_NBOtyFE'),
    'image', '')::text),
  ('setting.maintenance', 'Every page', 'setting', 'Maintenance mode (edit it under "Maintenance")', json_build_object(
    'on', false, 'title', 'We will be back soon', 'subtitle', 'We are tidying up the nest. Please check back in a little while.', 'image', '')::text)
on conflict (key) do nothing;

alter table public.web_memberships
  add column if not exists started_at timestamptz,
  add column if not exists canceled_at timestamptz, -- when they pressed cancel (access may run on to current_period_end)
  add column if not exists ended_at timestamptz,
  add column if not exists last_paid_at timestamptz,
  add column if not exists last_amount numeric(10,2);

-- One line per thing that happened. Keeps the email, so the history survives a deleted account.
create table if not exists public.web_subscription_events (
  id text primary key, -- Stripe event id: the same event delivered twice is stored once
  user_id uuid references auth.users(id) on delete set null,
  email text not null default '',
  kind text not null check (kind in ('joined','renewed','payment_failed','cancel_requested','cancel_undone','ended')),
  amount numeric(10,2),
  currency text,
  detail text not null default '',
  stripe_subscription text,
  at timestamptz not null default now()
);
create index if not exists web_subscription_events_at on public.web_subscription_events (at desc);
create index if not exists web_subscription_events_user on public.web_subscription_events (user_id);
alter table public.web_subscription_events enable row level security;
drop policy if exists "web_subscription_events: admin read" on public.web_subscription_events;
create policy "web_subscription_events: admin read" on public.web_subscription_events for select to authenticated using ((select private.is_admin()));
revoke all on public.web_subscription_events from anon, authenticated;
grant select on public.web_subscription_events to authenticated;

create or replace function public.web_tier() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when (select private.is_admin()) then 'premium'
    when exists (select 1 from public.web_memberships m
                 where m.user_id = (select auth.uid()) and m.tier = 'premium'
                   and (m.status in ('active', 'trialing')
                        or (m.status = 'canceled' and m.current_period_end > now()))) then 'premium' -- cancelled, but paid until then
    when (select auth.uid()) is not null then 'free'
    else 'none' end
$$;
