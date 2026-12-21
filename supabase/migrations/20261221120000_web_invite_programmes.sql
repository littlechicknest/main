-- Invite programme: the old one stays, a new one (year-end offer) comes next to it, and the admin decides everything:
-- which one runs, dates, the reward of each paid month, shop commission, the same-IP rule, withdrawals and the words.
--   * every save is a new row, so a payment is always judged by the settings of its own moment
--   * a friend keeps the rewards that were running at their first Premium payment, whatever is changed later
--   * shop orders are only READ here. No shop table, trigger or function is changed.
-- Starts with the old programme running, so nothing changes until the admin switches. Existing rewards and payouts are not touched.

/* ---------- 1. settings ---------- */
create table if not exists private.web_invite_settings (
  id bigint generated always as identity primary key,
  value jsonb not null,
  saved_by uuid,
  saved_at timestamptz not null default now()
);
alter table private.web_invite_settings enable row level security;
revoke all on private.web_invite_settings from public, anon, authenticated;

create or replace function private.web_invite_num(p jsonb, p_key text, p_min numeric, p_max numeric, p_name text) returns numeric
language plpgsql stable set search_path = '' as $$
declare v numeric;
begin
  begin v := round((p ->> p_key)::numeric, 2); exception when others then v := null; end;
  if v is null or v < p_min or v > p_max then raise exception '% must be a number from % to %.', p_name, p_min, p_max; end if;
  return v;
end $$;

-- one programme: checks every value and keeps only what we know
create or replace function private.web_invite_programme(p jsonb, p_dates boolean) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_name text := case when p_dates then 'New programme' else 'Old programme' end;
  v_months jsonb := '[]';
  v_start date;
  v_end date;
  v_n integer;
begin
  if jsonb_typeof(p) is distinct from 'object' or jsonb_typeof(p -> 'months') is distinct from 'array' then raise exception '%: the settings are not complete. Please refresh the page.', v_name; end if;
  v_n := jsonb_array_length(p -> 'months');
  if v_n < 1 or v_n > 24 then raise exception '%: please set a reward for 1 to 24 paid months.', v_name; end if;
  for i in 0 .. v_n - 1 loop
    v_months := v_months || to_jsonb(private.web_invite_num(jsonb_build_object('x', p -> 'months' -> i), 'x', 0.01, 100, format('%s: the reward for paid month %s', v_name, i + 1)));
  end loop;
  if coalesce(trim(p ->> 'title'), '') = '' then raise exception '%: please write a title.', v_name; end if;
  if char_length(p ->> 'title') > 80 or char_length(coalesce(p ->> 'intro', '')) > 800 or char_length(coalesce(p ->> 'extra', '')) > 3000 then raise exception '%: a text is too long.', v_name; end if;
  if p_dates then
    begin v_start := (p ->> 'start')::date; v_end := (p ->> 'end')::date; exception when others then v_start := null; end;
    if v_start is null or v_end is null or v_end < v_start then raise exception '%: please choose a first and a last day, the last one not before the first.', v_name; end if;
  end if;
  return jsonb_build_object(
      'title', trim(p ->> 'title'), 'intro', trim(coalesce(p ->> 'intro', '')), 'extra', trim(coalesce(p ->> 'extra', '')), 'months', v_months,
      'later', private.web_invite_num(p, 'later', 0, 100, v_name || ': the reward after the last month'),
      'shop_percent', private.web_invite_num(p, 'shop_percent', 0, 50, v_name || ': the shop percentage'),
      'link_days', trunc(private.web_invite_num(p, 'link_days', 1, 365, v_name || ': the days a link is remembered')),
      'ip_limit', case when p ->> 'ip_limit' is not null then trunc(private.web_invite_num(p, 'ip_limit', 1, 1000, v_name || ': the number of people from one IP address')) end,
      'ip_first', case when p ->> 'ip_limit' is not null then private.web_invite_num(p, 'ip_first', 0.01, 100, v_name || ': the lower reward for the same IP address') end)
    || case when p_dates then jsonb_build_object('start', v_start, 'end', v_end) else '{}' end;
end $$;

create or replace function private.web_invite_check(p jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  w jsonb := p -> 'withdraw';
  v_days jsonb;
  v_methods jsonb;
begin
  if coalesce(p ->> 'mode', '') not in ('old', 'new', 'off') or coalesce(p ->> 'after', '') not in ('old', 'off') then raise exception 'Please choose which programme is running.'; end if;
  if jsonb_typeof(w -> 'days') is distinct from 'array' or jsonb_typeof(w -> 'methods') is distinct from 'array' then raise exception 'The withdrawal settings are not complete. Please refresh the page.'; end if;
  if exists (select 1 from jsonb_array_elements_text(w -> 'days') d where d !~ '^([1-9]|1[0-9]|2[0-8])$') or jsonb_array_length(w -> 'days') > 8 then raise exception 'Payout days must be days of the month from 1 to 28.'; end if;
  select coalesce(jsonb_agg(d order by d), '[]') into v_days from (select distinct d::int d from jsonb_array_elements_text(w -> 'days') d) x;
  select jsonb_agg(m order by n) into v_methods from unnest(array['paypal', 'stripe', 'payoneer', 'bank', 'card']) with ordinality t(m, n) where w -> 'methods' ? m;
  if v_methods is null then raise exception 'Please leave at least one way to pay people out.'; end if;
  return jsonb_build_object('mode', p ->> 'mode', 'after', p ->> 'after', 'old', private.web_invite_programme(p -> 'old', false), 'new', private.web_invite_programme(p -> 'new', true),
    'withdraw', jsonb_build_object('min', private.web_invite_num(w, 'min', 1, 500, 'The smallest withdrawal'), 'days', v_days, 'methods', v_methods));
end $$;

insert into private.web_invite_settings (value)
select private.web_invite_check($j${
  "mode": "old", "after": "old",
  "withdraw": {"min": 5, "days": [1, 15], "methods": ["paypal", "stripe"]},
  "old": {"title": "Invite friends", "months": [1], "later": 0.5, "shop_percent": 0, "link_days": 30, "ip_limit": 5, "ip_first": 0.5, "extra": "",
    "intro": "Know someone who would love our hens? Share your own link. Get £1 when a friend joins Premium, and 50p every month they stay."},
  "new": {"title": "Year-end offer", "start": "2026-12-22", "end": "2026-12-31", "months": [2, 1, 0.5, 0.5, 0.5, 0.5], "later": 0, "shop_percent": 5, "link_days": 30, "ip_limit": null, "extra": "",
    "intro": "Know someone who'd love to watch a chick hatch? Share your link and earn up to {max} for each new Premium subscriber. Every referral helps us feed the flock and keep the cameras running.\n\nYour friends can watch one live view for free. With Premium, they can choose from 10 live streams for £5.99 a month."}
}$j$::jsonb)
where not exists (select 1 from private.web_invite_settings);

-- the settings at one moment (the first ones ever, for anything older)
create or replace function private.web_invite_at(p_at timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  select value from private.web_invite_settings order by (saved_at <= p_at) desc, case when saved_at <= p_at then id end desc nulls last, id limit 1
$$;

-- the programme that runs at one moment, or null. Days are UK days. Before its first day the old programme runs.
create or replace function private.web_invite_running(p_at timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  select (s -> k) || jsonb_build_object('key', k) from (
    select s, case
      when s ->> 'mode' = 'off' then null
      when s ->> 'mode' = 'old' or d < (s -> 'new' ->> 'start')::date then 'old'
      when d <= (s -> 'new' ->> 'end')::date then 'new'
      when s ->> 'after' = 'old' then 'old' end as k
    from (select private.web_invite_at(p_at) s, (p_at at time zone 'Europe/London')::date d) x) y
  where k is not null
$$;

-- for the website: only what runs now, and how withdrawing works
create or replace function public.web_invite_info() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('running', private.web_invite_running(now()), 'withdraw', private.web_invite_at(now()) -> 'withdraw')
$$;

create or replace function public.web_admin_invite_settings() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return (select jsonb_build_object('id', s.id, 'value', s.value, 'saved_at', s.saved_at, 'saved_by', p.email, 'running', private.web_invite_running(now()) ->> 'key', 'saves', (select count(*) from private.web_invite_settings))
          from private.web_invite_settings s left join public.profiles p on p.id = s.saved_by order by s.id desc limit 1);
end $$;

-- p_id: the settings the admin was looking at, so two open tabs can not overwrite each other
create or replace function public.web_admin_invite_save(p_id bigint, p_value jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  lock table private.web_invite_settings in share row exclusive mode;
  if p_id is distinct from (select max(id) from private.web_invite_settings) then raise exception 'These settings were changed in another window. Please refresh the page first.'; end if;
  insert into private.web_invite_settings (value, saved_by, saved_at) values (private.web_invite_check(p_value), (select auth.uid()), clock_timestamp());
  return public.web_admin_invite_settings();
end $$;

/* ---------- 2. who invited whom ---------- */
alter table public.web_referrals
  add column if not exists programme text check (programme in ('old', 'new', 'none')), -- set at their first Premium payment. none = nothing was running then
  add column if not exists terms jsonb;                                                 -- the rewards of that moment
alter table public.web_affiliate_ledger drop constraint if exists web_affiliate_ledger_kind_check;
alter table public.web_affiliate_ledger add constraint web_affiliate_ledger_kind_check check (kind in ('first', 'renewal', 'shop'));

-- which invite link a person opened and when: only for shop commission
create table if not exists private.web_invite_clicks (
  user_id uuid not null references auth.users(id) on delete cascade,
  affiliate_id uuid not null references public.web_affiliates(user_id) on delete cascade,
  at timestamptz not null default now(),
  primary key (user_id, at)
);
create index if not exists web_invite_clicks_affiliate on private.web_invite_clicks (affiliate_id);
alter table private.web_invite_clicks enable row level security;
revoke all on private.web_invite_clicks from public, anon, authenticated;

create or replace function private.web_invite_click(p_user uuid, p_code text, p_at timestamptz) returns void
language sql volatile security definer set search_path = '' as $$
  insert into private.web_invite_clicks (user_id, affiliate_id, at)
  select u.id, a.user_id, x.at
  from auth.users u, public.web_affiliates a join auth.users au on au.id = a.user_id, (select greatest(least(coalesce(p_at, now()), now()), now() - interval '365 days') at) x
  where u.id = p_user and a.code = lower(trim(p_code)) and not a.blocked and a.user_id <> u.id and private.web_plain_email(au.email) <> private.web_plain_email(u.email)
    -- the same link again on the same day adds nothing
    and a.user_id is distinct from (select c.affiliate_id from private.web_invite_clicks c where c.user_id = u.id and c.at > x.at - interval '1 day' and c.at <= x.at order by c.at desc limit 1)
  on conflict do nothing
$$;

create or replace function private.web_refer(p_user uuid, p_code text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into public.web_referrals (user_id, affiliate_id)
  select u.id, a.user_id
  from auth.users u, public.web_affiliates a join auth.users au on au.id = a.user_id
  where u.id = p_user and a.code = lower(trim(p_code)) and not a.blocked
    and a.user_id <> u.id and private.web_plain_email(au.email) <> private.web_plain_email(u.email)
    and u.created_at > now() - interval '1 day'
    and not exists (select 1 from public.web_memberships m where m.user_id = u.id and m.stripe_subscription is not null)
  on conflict (user_id) do nothing; -- the first one stays for good
  if found then perform private.web_invite_click(p_user, p_code, now()); end if;
end $$;

-- the website sends the code of the link when somebody is logged in. New accounts count as invited; everybody else only for the shop.
drop function if exists public.web_affiliate_ref(text);
create or replace function public.web_affiliate_ref(p_code text, p_at timestamptz default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'Please log in first.'; end if;
  perform private.web_refer((select auth.uid()), p_code);
  perform private.web_invite_click((select auth.uid()), p_code, p_at);
end $$;

/* ---------- 3. the reward for one Premium payment (called by web-stripe-webhook for every paid invoice) ---------- */
create or replace function public.web_affiliate_paid(p_user uuid, p_tx text, p_paid_at timestamptz, p_amount numeric, p_charge text default null, p_card text default null) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_affiliate uuid;
  v_programme text;
  v_terms jsonb;
  v_run jsonb;
  v_paid integer; -- payments of this person that were rewarded before, also when taken back later
  v_reward numeric;
  v_status text := 'earned';
  v_note text := '';
  v_ip inet;
  v_why text;
begin
  -- the row lock lets payments for one inviter in one at a time, so two at once can't both be "the first"
  select a.user_id into v_affiliate from public.web_referrals r join public.web_affiliates a on a.user_id = r.affiliate_id
  where r.user_id = p_user and not a.blocked for update of a;
  if not found then return 'not invited'; end if;
  if exists (select 1 from public.web_affiliate_ledger where payment_tx_id = p_tx) then return 'already counted'; end if; -- Stripe sends messages more than once
  select programme, terms into v_programme, v_terms from public.web_referrals where user_id = p_user;
  select count(*) into v_paid from public.web_affiliate_ledger where referred_user_id = p_user and kind in ('first', 'renewal');

  if v_programme is null then -- their first payment: from now on these rewards are theirs
    v_run := case when v_paid > 0 then private.web_invite_at(p_paid_at) -> 'old' || '{"key":"old"}' else private.web_invite_running(p_paid_at) end; -- paid before there were two programmes: the old one
    v_programme := coalesce(v_run ->> 'key', 'none');
    v_terms := jsonb_build_object('months', v_run -> 'months', 'later', v_run -> 'later', 'ip_limit', v_run -> 'ip_limit', 'ip_first', v_run -> 'ip_first');
    update public.web_referrals set programme = v_programme, terms = v_terms where user_id = p_user;
  end if;
  if v_programme = 'none' then return 'no programme was running at the first payment'; end if;

  v_reward := coalesce((v_terms -> 'months' ->> v_paid)::numeric, (v_terms ->> 'later')::numeric);
  if v_paid = 0 then
    select ip into v_ip from private.web_ips where user_id = p_user order by last_seen desc limit 1;
    if v_ip is null then v_note := 'IP address not known';
    -- one home has one IPv4 address, but a whole /64 block of IPv6 addresses
    elsif (select count(*) from public.web_affiliate_ledger
           where affiliate_id = v_affiliate and kind = 'first' and buyer_ip <<= network(set_masklen(v_ip, case family(v_ip) when 6 then 64 else 32 end))) >= (v_terms ->> 'ip_limit')::int then
      v_reward := (v_terms ->> 'ip_first')::numeric;
      v_note := format('More than %s people paid from this IP address', v_terms ->> 'ip_limit');
    end if;
  end if;
  if v_reward <= 0 then return 'all paid months are rewarded'; end if;
  if p_amount < v_reward then return 'less than the reward'; end if;

  if p_charge is null then
    v_note := concat_ws('. ', nullif(v_note, ''), 'Stripe did not tell us the payment number: check it for refunds before you pay out');
  else -- a refund of this payment waits until we are done, or we wait for it
    perform pg_advisory_xact_lock(hashtextextended(p_charge, 0));
    select why into v_why from private.web_reversed where charge = p_charge;
    if found then v_status := 'clawed_back'; v_note := v_why; end if;
  end if;

  insert into public.web_affiliate_ledger (affiliate_id, referred_user_id, payment_tx_id, stripe_charge, kind, amount_gbp, buyer_ip, status, note, paid_at, available_at)
  values (v_affiliate, p_user, p_tx, p_charge, case when v_paid = 0 then 'first' else 'renewal' end, v_reward, v_ip, v_status, v_note, p_paid_at, p_paid_at)
  on conflict (payment_tx_id) do nothing;
  return case when found then v_status || ' ' || v_reward else 'already counted' end;
end $$;

/* ---------- 4. shop commission: looks at the shop's orders every 5 minutes, changes nothing there ---------- */
create or replace function private.web_shop_rewards() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  o record;
  v_run jsonb;
  v_rate numeric;
  v_sum numeric;
  v_why text;
  v_rows integer := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended('web_shop_rewards', 0));
  -- money went back to the buyer: the commission goes back too
  update public.web_affiliate_ledger l set status = 'clawed_back', note = 'Shop order ' || s.status
  from public.orders s where l.kind = 'shop' and l.status <> 'clawed_back' and l.payment_tx_id = 'shop-' || s.id and s.status in ('cancelled', 'refunded');

  for o in
    select s.id, s.user_id, s.items, s.currency, s.fx_rate, s.paid_at, s.stripe_payment_intent_id as pi, c.affiliate_id, c.at
    from public.orders s
    cross join lateral (select affiliate_id, at from private.web_invite_clicks where user_id = s.user_id and at <= s.paid_at order by at desc limit 1) c -- the last link they opened before buying
    join public.web_affiliates a on a.user_id = c.affiliate_id and not a.blocked
    where s.status in ('paid', 'processing', 'printing', 'shipped', 'delivered') and not s.is_test and s.paid_at > now() - interval '120 days'
      and coalesce(s.place_at, s.paid_at) <= now() -- the buyer can not cancel any more
      and not exists (select 1 from public.web_affiliate_ledger l where l.payment_tx_id = 'shop-' || s.id)
  loop
    v_run := private.web_invite_running(o.paid_at);
    continue when v_run is null or (v_run ->> 'shop_percent')::numeric <= 0 or o.paid_at >= o.at + make_interval(days => (v_run ->> 'link_days')::int);
    -- fx_rate = dollars for 1 unit of the order's currency
    v_rate := case lower(o.currency) when 'gbp' then 1 else o.fx_rate / nullif((select (usd_rates ->> 'GBP')::numeric from public.store_settings where id = 1), 0) end;
    continue when v_rate is null; -- no rate yet: tried again next time
    select sum(round((i ->> 'unit_price')::numeric * (i ->> 'quantity')::numeric * v_rate * (v_run ->> 'shop_percent')::numeric / 100, 2)) into v_sum from jsonb_array_elements(o.items) i; -- items only, not delivery
    continue when coalesce(v_sum, 0) <= 0;
    v_why := null;
    if o.pi is not null then
      perform pg_advisory_xact_lock(hashtextextended(o.pi, 0));
      select why into v_why from private.web_reversed where charge = o.pi;
    end if;
    insert into public.web_affiliate_ledger (affiliate_id, referred_user_id, payment_tx_id, stripe_charge, kind, amount_gbp, status, note, paid_at, available_at)
    values (o.affiliate_id, o.user_id, 'shop-' || o.id, o.pi, 'shop', v_sum, case when v_why is null then 'earned' else 'clawed_back' end, coalesce(v_why, (v_run ->> 'shop_percent') || '% of shop order ' || left(o.id::text, 8)), o.paid_at, o.paid_at)
    on conflict do nothing;
    if found then v_rows := v_rows + 1; end if;
  end loop;
  return v_rows;
end $$;
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then perform cron.schedule('web-shop-rewards', '4-59/5 * * * *', 'select private.web_shop_rewards()'); end if;
end $$;

/* ---------- 5. withdrawing: the smallest amount and the ways to be paid come from the settings ---------- */
alter table public.web_affiliate_payouts drop constraint if exists web_affiliate_payouts_method_check;
alter table public.web_affiliate_payouts add constraint web_affiliate_payouts_method_check check (method in ('paypal', 'stripe', 'payoneer', 'bank', 'card'));
alter table public.web_affiliate_payouts drop constraint if exists web_affiliate_payouts_amount_gbp_check;
alter table public.web_affiliate_payouts add constraint web_affiliate_payouts_amount_gbp_check check (amount_gbp > 0);

create or replace function public.web_affiliate_withdraw(p_method text, p_destination text, p_amount numeric) returns json
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_to text := trim(p_destination);
  v_amount numeric := round(p_amount, 2);
  v_set jsonb := private.web_invite_at(now()) -> 'withdraw';
  v_min numeric := (v_set ->> 'min')::numeric;
  v_blocked boolean;
  v_available numeric;
begin
  select blocked into v_blocked from public.web_affiliates where user_id = v_user for update; -- a double click waits here
  if not found then raise exception 'Please get your invite link first.'; end if;
  if v_blocked then raise exception 'Your invite account is paused. Please contact us.'; end if;
  if exists (select 1 from public.web_affiliate_payouts where affiliate_id = v_user and status = 'pending') then
    raise exception 'You already have a withdrawal being checked. You can ask again once it is paid.';
  end if;
  if p_method is null or not (v_set -> 'methods' ? p_method) then raise exception 'Please choose one of the ways to be paid.'; end if;
  if v_to is null or char_length(v_to) > 200 then raise exception 'Please tell us where to send the money.'; end if;
  if p_method = 'bank' then
    if char_length(v_to) < 12 or char_length(regexp_replace(v_to, '\D', '', 'g')) < 8 then raise exception 'Please enter the account holder''s name with the sort code and account number, or the IBAN.'; end if;
  elsif not (v_to ~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$' or (p_method = 'stripe' and v_to ~ '^acct_[A-Za-z0-9]{8,40}$')) then -- a card number is refused here too: we never keep those
    raise exception 'Please enter %.', case p_method when 'card' then 'your email address. We will write to you about the card payout' else format('the email address of your %s account', case p_method when 'paypal' then 'PayPal' when 'payoneer' then 'Payoneer' else 'Stripe' end) end;
  end if;
  select b.available - coalesce((select sum(l.amount_gbp) from public.web_affiliate_ledger l where l.affiliate_id = v_user and l.status = 'earned' and l.payment_tx_id like 'manual-qa-%'), 0) -- test money can never leave
    into v_available from private.web_affiliate_balance(v_user) b;
  if v_amount is null or v_amount < v_min then raise exception 'The smallest withdrawal is £%.', to_char(v_min, 'FM999990.00'); end if;
  if v_amount > v_available then raise exception 'You can withdraw up to £% now.', to_char(greatest(v_available, 0), 'FM999990.00'); end if;
  insert into public.web_affiliate_payouts (affiliate_id, email, amount_gbp, method, destination)
  select v_user, u.email, v_amount, p_method, v_to from auth.users u where u.id = v_user;
  return public.web_affiliate_me();
end $$;

/* ---------- 6. the member's page and the admin pages: the same, plus shop commission and the programme of each friend ---------- */
create or replace function public.web_affiliate_me() returns json
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select json_build_object('code', a.code, 'blocked', a.blocked,
      'signups', (select count(*) from public.web_referrals r join auth.users u on u.id = r.user_id where r.affiliate_id = a.user_id and u.email_confirmed_at is not null),
      'converted', l.converted, 'renewals', l.renewals, 'renewals_gbp', l.renewals_gbp, 'shop', l.shop, 'shop_gbp', l.shop_gbp,
      'pending', b.pending, 'available', b.available, 'requested', b.requested, 'withdrawn', b.withdrawn,
      'payouts', (select coalesce(json_agg(json_build_object('amount', p.amount_gbp, 'method', p.method, 'status', p.status, 'created_at', p.created_at, 'paid_at', p.paid_at) order by p.created_at desc), '[]'::json)
                  from public.web_affiliate_payouts p where p.affiliate_id = a.user_id))
    from public.web_affiliates a, private.web_affiliate_balance(a.user_id) b,
      lateral (select count(*) filter (where kind = 'first') converted, count(*) filter (where kind = 'renewal') renewals, coalesce(sum(amount_gbp) filter (where kind = 'renewal'), 0) renewals_gbp,
                 count(*) filter (where kind = 'shop') shop, coalesce(sum(amount_gbp) filter (where kind = 'shop'), 0) shop_gbp
               from public.web_affiliate_ledger where affiliate_id = a.user_id and status <> 'clawed_back') l
    where a.user_id = (select auth.uid())), '{}'::json)
$$;

create or replace function public.web_admin_affiliates() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return (select coalesce(json_agg(x order by x.requested desc, x.converted desc, x.signups desc, x.created_at), '[]'::json) from (
    select a.user_id, p.full_name as name, p.email, a.code, a.blocked, a.created_at, b.pending, b.available, b.requested, b.withdrawn, l.converted, l.renewals, l.shop, l.review,
      (select count(*) from public.web_referrals r join auth.users u on u.id = r.user_id where r.affiliate_id = a.user_id and u.email_confirmed_at is not null) as signups,
      (select count(distinct r.user_id) from public.web_referrals r join private.web_ips x on x.user_id = r.user_id join private.web_ips y on y.ip = x.ip and y.user_id = a.user_id where r.affiliate_id = a.user_id) as same_ip
    from public.web_affiliates a join public.profiles p on p.id = a.user_id, private.web_affiliate_balance(a.user_id) b,
      lateral (select count(*) filter (where kind = 'first' and status <> 'clawed_back') converted, count(*) filter (where kind = 'renewal' and status <> 'clawed_back') renewals,
                 count(*) filter (where kind = 'shop' and status <> 'clawed_back') shop, count(*) filter (where status = 'review') review
               from public.web_affiliate_ledger where affiliate_id = a.user_id) l) x);
end $$;

create or replace function public.web_admin_affiliate(p_user uuid) returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return json_build_object(
    'ips', private.web_ips_of(p_user),
    'invited', (select coalesce(json_agg(x order by x.at desc, x.paid_at desc), '[]'::json) from ( -- one line per payment, and one for each person who has not paid yet
      select coalesce(r.created_at, l.paid_at) as at, coalesce(r.user_id, l.referred_user_id) as user_id, p.email, p.full_name as name, u.email_confirmed_at is not null as confirmed, m.tier, m.status as premium,
        r.user_id is not null as invited, r.programme, l.id, l.status, l.note, l.paid_at, l.available_at, l.payment_tx_id as tx, l.kind, l.amount_gbp as amount, host(l.buyer_ip) as buyer_ip,
        private.web_ips_of(p.id) as ips,
        (select coalesce(json_agg(distinct host(a.ip)), '[]'::json) from private.web_ips a join private.web_ips b on a.ip = b.ip where a.user_id = p.id and b.user_id = p_user) as shared
      from (select * from public.web_referrals where affiliate_id = p_user) r
      full join (select * from public.web_affiliate_ledger where affiliate_id = p_user) l on l.referred_user_id = r.user_id
      left join public.profiles p on p.id = coalesce(r.user_id, l.referred_user_id)
      left join auth.users u on u.id = p.id left join public.web_memberships m on m.user_id = p.id) x),
    'payouts', (select coalesce(json_agg(y order by y.created_at desc), '[]'::json) from public.web_affiliate_payouts y where y.affiliate_id = p_user));
end $$;

/* ---------- 7. who may call what ---------- */
do $$
declare f text;
begin
  foreach f in array array['private.web_invite_num(jsonb, text, numeric, numeric, text)', 'private.web_invite_programme(jsonb, boolean)', 'private.web_invite_check(jsonb)', 'private.web_invite_at(timestamptz)',
    'private.web_invite_running(timestamptz)', 'private.web_invite_click(uuid, text, timestamptz)', 'private.web_refer(uuid, text)', 'private.web_shop_rewards()',
    'public.web_invite_info()', 'public.web_admin_invite_settings()', 'public.web_admin_invite_save(bigint, jsonb)', 'public.web_affiliate_ref(text, timestamptz)',
    'public.web_affiliate_paid(uuid, text, timestamptz, numeric, text, text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.web_invite_info() to anon, authenticated;
grant execute on function public.web_admin_invite_settings(), public.web_admin_invite_save(bigint, jsonb), public.web_affiliate_ref(text, timestamptz) to authenticated;
grant execute on function public.web_affiliate_paid(uuid, text, timestamptz, numeric, text, text) to service_role;
