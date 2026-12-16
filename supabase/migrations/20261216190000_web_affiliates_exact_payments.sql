-- Affiliates: every reward belongs to one exact Stripe payment, and a refund counts even when it is told to us first.

alter table public.web_affiliate_ledger add column if not exists stripe_charge text unique;
alter table public.web_affiliate_ledger drop column if exists stripe_customer;

-- payments that were refunded or disputed (Stripe's payment id only)
create table if not exists private.web_reversed (
  charge text primary key,
  why text not null,
  created_at timestamptz not null default now()
);
alter table private.web_reversed enable row level security;
revoke all on private.web_reversed from anon, authenticated;

drop function if exists public.web_affiliate_paid(uuid, text, text, timestamptz, numeric, text);
drop function if exists public.web_affiliate_refunded(text, timestamptz, text);
drop function if exists public.web_affiliate_withdraw(text, text);

-- A Premium payment was confirmed by Stripe. Only the first one ever counts for each invited person.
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

  if p_charge is not null then -- a refund of this payment waits until we are done, or we wait for it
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
  elsif exists (select 1 from auth.sessions x join auth.sessions y on
      network(set_masklen(x.ip, case family(x.ip) when 6 then 64 else 32 end)) = network(set_masklen(y.ip, case family(y.ip) when 6 then 64 else 32 end))
      where x.user_id = p_user and y.user_id = v_affiliate) then
    v_status := 'review'; v_note := 'Same internet connection as the person who invited them';
  elsif exists (select 1 from auth.users x join auth.users y on split_part(lower(x.email), '@', 2) = split_part(lower(y.email), '@', 2)
      where x.id = p_user and y.id = v_affiliate and split_part(lower(x.email), '@', 2) !~ '^(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|mac|aol|proton|protonmail|gmx|btinternet|sky|virginmedia|talktalk)\.') then
    v_status := 'review'; v_note := 'Same email domain as the person who invited them';
  end if;

  insert into public.web_affiliate_ledger (affiliate_id, referred_user_id, payment_tx_id, stripe_charge, status, note, paid_at, available_at)
  values (v_affiliate, p_user, p_tx, p_charge, v_status, v_note, p_paid_at, p_paid_at + interval '14 days')
  on conflict do nothing;
  return case when found then v_status else 'already counted' end;
end $$;

-- That payment was refunded or disputed. Remembered, so a reward that is written later knows it too.
create or replace function public.web_affiliate_refunded(p_charge text, p_why text) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare v_rows integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_charge, 0));
  insert into private.web_reversed (charge, why) values (p_charge, left(p_why, 200)) on conflict (charge) do nothing;
  update public.web_affiliate_ledger set status = 'clawed_back', note = left(p_why, 200) where stripe_charge = p_charge and status <> 'clawed_back';
  get diagnostics v_rows = row_count;
  return v_rows;
end $$;

-- asks for the whole available balance, and only if it is still the amount the person saw. The row lock makes a double click wait, and then find nothing left.
create or replace function public.web_affiliate_withdraw(p_method text, p_destination text, p_amount numeric) returns json
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_to text := trim(p_destination);
  v_blocked boolean;
  v_available numeric;
begin
  select blocked into v_blocked from public.web_affiliates where user_id = v_user for update;
  if not found then raise exception 'Please join the affiliate programme first.'; end if;
  if v_blocked then raise exception 'Your affiliate account is paused. Please contact us.'; end if;
  if p_method is null or p_method not in ('paypal', 'stripe') then raise exception 'Please choose PayPal or Stripe.'; end if;
  if v_to is null or char_length(v_to) > 200 or not (v_to ~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$' or (p_method = 'stripe' and v_to ~ '^acct_[A-Za-z0-9]{8,40}$')) then
    raise exception 'Please enter the email address of your % account.', case p_method when 'paypal' then 'PayPal' else 'Stripe' end;
  end if;
  select available into v_available from private.web_affiliate_balance(v_user);
  if v_available < 5 then raise exception 'You can withdraw once you have £5.00 available.'; end if;
  if p_amount is distinct from v_available then raise exception 'Your balance has just changed. Please refresh the page and try again.'; end if;
  insert into public.web_affiliate_payouts (affiliate_id, email, amount_gbp, method, destination)
  select v_user, u.email, v_available, p_method, v_to from auth.users u where u.id = v_user;
  return public.web_affiliate_me();
end $$;

-- the admin may change their mind, but never bring back a reward whose payment was given back
create or replace function public.web_admin_commission(p_id uuid, p_ok boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_charge text;
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select stripe_charge into v_charge from public.web_affiliate_ledger where id = p_id;
  if v_charge is not null then perform pg_advisory_xact_lock(hashtextextended(v_charge, 0)); end if;
  if p_ok and exists (select 1 from private.web_reversed where charge = v_charge) then raise exception 'That payment was refunded or disputed, so this reward can not be approved.'; end if;
  update public.web_affiliate_ledger set status = case when p_ok then 'earned' else 'clawed_back' end, note = case when p_ok then 'Approved by you' else 'Refused by you' end where id = p_id;
end $$;

-- the message says what happened at that moment, even when it is sent a little later
create or replace function private.web_payout_notify() returns trigger
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform net.http_post(url := 'https://groyltayfbxzsalzvsai.supabase.co/functions/v1/web-affiliate-notify',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || public.internal_secret('cron_secret')),
    body := jsonb_build_object('id', new.id, 'status', new.status));
  return new;
exception when others then
  raise warning 'payout message not sent: %', sqlerrm; -- never in the way of the payout itself
  return new;
end $$;

revoke all on function public.web_affiliate_paid(uuid, text, timestamptz, numeric, text, text) from public, anon, authenticated;
revoke all on function public.web_affiliate_refunded(text, text) from public, anon, authenticated;
revoke all on function public.web_affiliate_withdraw(text, text, numeric) from public, anon, authenticated;
grant execute on function public.web_affiliate_paid(uuid, text, timestamptz, numeric, text, text) to service_role;
grant execute on function public.web_affiliate_refunded(text, text) to service_role;
grant execute on function public.web_affiliate_withdraw(text, text, numeric) to authenticated;
