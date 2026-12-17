-- Affiliates, simpler: no 14-day hold (subscriptions are never refunded), any amount from £5.00 can be withdrawn,
-- and the IP addresses of every log in are kept, so the admin can check invites before paying.

/* ---------- 1. rewards are ready at once ---------- */
update public.web_affiliate_ledger set available_at = paid_at where available_at <> paid_at;

-- "pending" now means: waiting for the admin to check it. Everything earned can be withdrawn.
create or replace function private.web_affiliate_balance(p_user uuid, out pending numeric, out available numeric, out requested numeric, out withdrawn numeric)
language sql stable security definer set search_path = '' as $$
  select l.pending, l.earned - p.requested - p.withdrawn, p.requested, p.withdrawn
  from (select coalesce(sum(amount_gbp) filter (where status = 'review'), 0) pending,
               coalesce(sum(amount_gbp) filter (where status = 'earned'), 0) earned
        from public.web_affiliate_ledger where affiliate_id = p_user) l,
       (select coalesce(sum(amount_gbp) filter (where status = 'pending'), 0) requested,
               coalesce(sum(amount_gbp) filter (where status = 'paid'), 0) withdrawn
        from public.web_affiliate_payouts where affiliate_id = p_user) p
$$;

-- same as before, except the £1.00 is available straight away
create or replace function public.web_affiliate_paid(p_user uuid, p_tx text, p_paid_at timestamptz, p_amount numeric, p_charge text default null, p_card text default null) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_affiliate uuid;
  v_status text := 'earned';
  v_note text := '';
begin
  if p_card is not null then insert into private.web_cards (card, user_id) values (p_card, p_user) on conflict do nothing; end if;
  if p_amount < 1.00 then return 'less than the reward'; end if;
  select r.affiliate_id into v_affiliate from public.web_referrals r join public.web_affiliates a on a.user_id = r.affiliate_id where r.user_id = p_user and not a.blocked;
  if not found then return 'not invited'; end if;

  if p_charge is not null then -- a dispute of this payment waits until we are done, or we wait for it
    perform pg_advisory_xact_lock(hashtextextended(p_charge, 0));
    select 'clawed_back', why into v_status, v_note from private.web_reversed where charge = p_charge;
    if not found then v_status := 'earned'; v_note := ''; end if;
  end if;

  if v_status = 'clawed_back' then null;
  elsif exists (select 1 from private.web_cards where card = p_card and user_id = v_affiliate) then
    v_status := 'clawed_back'; v_note := 'Same card as the person who invited them';
  elsif exists (select 1 from private.web_cards where card = p_card and user_id <> p_user) then
    v_status := 'review'; v_note := 'This card also paid for another account';
  elsif p_charge is null or p_card is null then
    v_status := 'review'; v_note := 'The card could not be checked. Look at this payment in Stripe first';
  elsif exists (select 1 from private.web_ips x join private.web_ips y on x.ip = y.ip where x.user_id = p_user and y.user_id = v_affiliate)
     or exists (select 1 from auth.sessions x join auth.sessions y on x.ip = y.ip where x.user_id = p_user and y.user_id = v_affiliate) then
    v_status := 'review'; v_note := 'Same IP address as the person who invited them';
  elsif exists (select 1 from auth.users x join auth.users y on split_part(lower(x.email), '@', 2) = split_part(lower(y.email), '@', 2)
      where x.id = p_user and y.id = v_affiliate and split_part(lower(x.email), '@', 2) !~ '^(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|mac|aol|proton|protonmail|gmx|btinternet|sky|virginmedia|talktalk)\.') then
    v_status := 'review'; v_note := 'Same email domain as the person who invited them';
  end if;

  insert into public.web_affiliate_ledger (affiliate_id, referred_user_id, payment_tx_id, stripe_charge, status, note, paid_at, available_at)
  values (v_affiliate, p_user, p_tx, p_charge, v_status, v_note, p_paid_at, p_paid_at)
  on conflict do nothing;
  return case when found then v_status else 'already counted' end;
end $$;

/* ---------- 2. withdraw any amount from £5.00 up to the balance, one request at a time ---------- */
create or replace function public.web_affiliate_withdraw(p_method text, p_destination text, p_amount numeric) returns json
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_to text := trim(p_destination);
  v_amount numeric := round(p_amount, 2);
  v_blocked boolean;
  v_available numeric;
begin
  select blocked into v_blocked from public.web_affiliates where user_id = v_user for update; -- a double click waits here
  if not found then raise exception 'Please join the affiliate programme first.'; end if;
  if v_blocked then raise exception 'Your affiliate account is paused. Please contact us.'; end if;
  if exists (select 1 from public.web_affiliate_payouts where affiliate_id = v_user and status = 'pending') then
    raise exception 'You already have a withdrawal being checked. You can ask again once it is paid.';
  end if;
  if p_method is null or p_method not in ('paypal', 'stripe') then raise exception 'Please choose PayPal or Stripe.'; end if;
  if v_to is null or char_length(v_to) > 200 or not (v_to ~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$' or (p_method = 'stripe' and v_to ~ '^acct_[A-Za-z0-9]{8,40}$')) then
    raise exception 'Please enter the email address of your % account.', case p_method when 'paypal' then 'PayPal' else 'Stripe' end;
  end if;
  select available into v_available from private.web_affiliate_balance(v_user);
  if v_amount is null or v_amount < 5 then raise exception 'The smallest withdrawal is £5.00.'; end if;
  if v_amount > v_available then raise exception 'You can withdraw up to £% now.', to_char(greatest(v_available, 0), 'FM999990.00'); end if;
  insert into public.web_affiliate_payouts (affiliate_id, email, amount_gbp, method, destination)
  select v_user, u.email, v_amount, p_method, v_to from auth.users u where u.id = v_user;
  return public.web_affiliate_me();
end $$;

/* ---------- 3. IP addresses of every log in (Supabase keeps no history of its own) ---------- */
create table if not exists private.web_ips (
  user_id uuid not null,
  ip inet not null,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  times integer not null default 1,
  primary key (user_id, ip)
);
alter table private.web_ips enable row level security;
revoke all on private.web_ips from anon, authenticated;

create or replace function private.web_ip_seen() returns trigger
language plpgsql volatile security definer set search_path = '' as $$
begin
  if new.ip is not null and new.user_id is not null then
    insert into private.web_ips (user_id, ip) values (new.user_id, new.ip)
    on conflict (user_id, ip) do update set last_seen = now(), times = private.web_ips.times + 1;
  end if;
  return null;
exception when others then
  raise warning 'ip not saved: %', sqlerrm; -- never in the way of a log in
  return null;
end $$;
drop trigger if exists web_ip_login on auth.sessions;
drop trigger if exists web_ip_changed on auth.sessions;
create trigger web_ip_login after insert on auth.sessions for each row execute function private.web_ip_seen();
create trigger web_ip_changed after update of ip on auth.sessions for each row when (old.ip is distinct from new.ip) execute function private.web_ip_seen();

-- what is known today
insert into private.web_ips (user_id, ip, first_seen, last_seen, times)
select user_id, ip, min(created_at), max(coalesce(updated_at, created_at)), count(*) from auth.sessions where ip is not null and user_id is not null group by user_id, ip
on conflict (user_id, ip) do nothing;

create or replace function private.web_ips_of(p_user uuid) returns json
language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(json_build_object('ip', host(ip), 'first', first_seen, 'last', last_seen, 'times', times) order by last_seen desc), '[]'::json)
  from private.web_ips where user_id = p_user
$$;

/* ---------- 4. admin: who they invited, with IPs (for the download) ---------- */
create or replace function public.web_admin_affiliate(p_user uuid) returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return json_build_object(
    'ips', private.web_ips_of(p_user),
    'invited', (select coalesce(json_agg(x order by x.at desc), '[]'::json) from (
      select coalesce(r.created_at, l.paid_at) as at, p.email, p.full_name as name, u.email_confirmed_at is not null as confirmed, m.tier, m.status as premium,
        l.id, l.status, l.note, l.paid_at, l.available_at, l.payment_tx_id as tx,
        private.web_ips_of(p.id) as ips,
        (select coalesce(json_agg(distinct host(a.ip)), '[]'::json) from private.web_ips a join private.web_ips b on a.ip = b.ip where a.user_id = p.id and b.user_id = p_user) as shared
      from (select * from public.web_referrals where affiliate_id = p_user) r
      full join (select * from public.web_affiliate_ledger where affiliate_id = p_user) l on l.referred_user_id = r.user_id
      left join public.profiles p on p.id = coalesce(r.user_id, l.referred_user_id)
      left join auth.users u on u.id = p.id left join public.web_memberships m on m.user_id = p.id) x),
    'payouts', (select coalesce(json_agg(y order by y.created_at desc), '[]'::json) from public.web_affiliate_payouts y where y.affiliate_id = p_user));
end $$;

-- the list also says how many invited people share an IP with the affiliate
create or replace function public.web_admin_affiliates() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return (select coalesce(json_agg(x order by x.requested desc, x.converted desc, x.signups desc, x.created_at), '[]'::json) from (
    select a.user_id, p.full_name as name, p.email, a.code, a.blocked, a.created_at, b.pending, b.available, b.requested, b.withdrawn,
      (select count(*) from public.web_referrals r join auth.users u on u.id = r.user_id where r.affiliate_id = a.user_id and u.email_confirmed_at is not null) as signups,
      (select count(*) from public.web_affiliate_ledger l where l.affiliate_id = a.user_id and l.status <> 'clawed_back') as converted,
      (select count(*) from public.web_affiliate_ledger l where l.affiliate_id = a.user_id and l.status = 'review') as review,
      (select count(distinct r.user_id) from public.web_referrals r join private.web_ips x on x.user_id = r.user_id join private.web_ips y on y.ip = x.ip and y.user_id = a.user_id where r.affiliate_id = a.user_id) as same_ip
    from public.web_affiliates a join public.profiles p on p.id = a.user_id, private.web_affiliate_balance(a.user_id) b) x);
end $$;

revoke all on function private.web_ips_of(uuid) from public, anon, authenticated;
revoke all on function public.web_admin_affiliate(uuid), public.web_admin_affiliates(), public.web_affiliate_withdraw(text, text, numeric) from public, anon;
grant execute on function public.web_admin_affiliate(uuid), public.web_admin_affiliates(), public.web_affiliate_withdraw(text, text, numeric) to authenticated;
