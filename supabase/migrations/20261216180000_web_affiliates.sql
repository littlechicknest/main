-- Affiliates: £1.00 for each invited person who pays for Premium. Held for 14 days, paid out by hand from £5.00. GBP only.
-- Visitors can only join, see their own numbers and ask for a payout. Money is only ever added by the Stripe webhook (service role).

create table if not exists public.web_affiliates (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique check (code ~ '^[a-z0-9]{8}$'),
  blocked boolean not null default false,
  created_at timestamptz not null default now()
);

-- who invited whom: written once, when the new account is made
create table if not exists public.web_referrals (
  user_id uuid primary key references auth.users(id) on delete cascade,
  affiliate_id uuid not null references public.web_affiliates(user_id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists web_referrals_affiliate on public.web_referrals (affiliate_id);

-- one row per £1.00. "earned" can be withdrawn once available_at has passed; "review" waits for the admin
create table if not exists public.web_affiliate_ledger (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid references auth.users(id) on delete set null,
  referred_user_id uuid unique references auth.users(id) on delete set null,
  payment_tx_id text not null unique,
  stripe_customer text not null,
  amount_gbp numeric(10,2) not null default 1.00 check (amount_gbp > 0),
  status text not null default 'earned' check (status in ('earned', 'review', 'clawed_back')),
  note text not null default '',
  paid_at timestamptz not null,
  available_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists web_affiliate_ledger_affiliate on public.web_affiliate_ledger (affiliate_id);
create index if not exists web_affiliate_ledger_customer on public.web_affiliate_ledger (stripe_customer);

create table if not exists public.web_affiliate_payouts (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid references auth.users(id) on delete set null,
  email text not null,                        -- kept as a payment record
  amount_gbp numeric(10,2) not null check (amount_gbp >= 5.00),
  method text not null check (method in ('paypal', 'stripe')),
  destination text not null check (char_length(destination) between 5 and 200),
  status text not null default 'pending' check (status in ('pending', 'paid', 'rejected')),
  admin_note text not null default '',
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists web_affiliate_payouts_affiliate on public.web_affiliate_payouts (affiliate_id);

-- which cards paid for which accounts (Stripe's anonymous fingerprint, never a card number). Kept after an account is deleted.
create table if not exists private.web_cards (
  card text not null,
  user_id uuid not null,
  primary key (card, user_id)
);

alter table public.web_affiliates enable row level security;
alter table public.web_referrals enable row level security;
alter table public.web_affiliate_ledger enable row level security;
alter table public.web_affiliate_payouts enable row level security;
alter table private.web_cards enable row level security;
revoke all on public.web_affiliates, public.web_referrals, public.web_affiliate_ledger, public.web_affiliate_payouts, private.web_cards from anon, authenticated;
grant select on public.web_affiliates, public.web_referrals, public.web_affiliate_ledger, public.web_affiliate_payouts to authenticated;
grant select on public.web_affiliate_payouts to service_role;
drop policy if exists "web_affiliates: admin read" on public.web_affiliates;
drop policy if exists "web_referrals: admin read" on public.web_referrals;
drop policy if exists "web_affiliate_ledger: admin read" on public.web_affiliate_ledger;
drop policy if exists "web_affiliate_payouts: admin read" on public.web_affiliate_payouts;
create policy "web_affiliates: admin read" on public.web_affiliates for select to authenticated using ((select private.is_admin()));
create policy "web_referrals: admin read" on public.web_referrals for select to authenticated using ((select private.is_admin()));
create policy "web_affiliate_ledger: admin read" on public.web_affiliate_ledger for select to authenticated using ((select private.is_admin()));
create policy "web_affiliate_payouts: admin read" on public.web_affiliate_payouts for select to authenticated using ((select private.is_admin()));

/* ---------- who invited whom ---------- */

-- me+shop@gmail.com, m.e@gmail.com and me@googlemail.com are one person
create or replace function private.web_plain_email(p_email text) returns text
language sql immutable set search_path = '' as $$
  select case when d in ('gmail.com', 'googlemail.com') then replace(n, '.', '') || '@gmail.com' else n || '@' || d end
  from (select split_part(split_part(lower(trim(p_email)), '@', 1), '+', 1) n, split_part(lower(trim(p_email)), '@', 2) d) x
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
end $$;

-- email sign-ups carry the code with them, so it is saved in the same moment as the account
create or replace function private.web_refer_on_signup() returns trigger
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.web_refer(new.id, (select u.raw_user_meta_data ->> 'ref' from auth.users u where u.id = new.id));
  return new;
exception when others then
  raise warning 'invite code not saved: %', sqlerrm; -- never in the way of a sign-up
  return new;
end $$;
drop trigger if exists web_refer_on_signup on public.profiles;
create trigger web_refer_on_signup after insert on public.profiles for each row execute function private.web_refer_on_signup();

-- Google sign-ups: the website sends the code at the first log in. Only accounts made in the last day are accepted.
create or replace function public.web_affiliate_ref(p_code text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'Please log in first.'; end if;
  perform private.web_refer((select auth.uid()), p_code);
end $$;

/* ---------- the affiliate's own page ---------- */

create or replace function private.web_affiliate_balance(p_user uuid, out pending numeric, out available numeric, out requested numeric, out withdrawn numeric)
language sql stable security definer set search_path = '' as $$
  select l.pending, l.ready - p.requested - p.withdrawn, p.requested, p.withdrawn
  from (select coalesce(sum(amount_gbp) filter (where status = 'review' or (status = 'earned' and available_at > now())), 0) pending,
               coalesce(sum(amount_gbp) filter (where status = 'earned' and available_at <= now()), 0) ready
        from public.web_affiliate_ledger where affiliate_id = p_user) l,
       (select coalesce(sum(amount_gbp) filter (where status = 'pending'), 0) requested,
               coalesce(sum(amount_gbp) filter (where status = 'paid'), 0) withdrawn
        from public.web_affiliate_payouts where affiliate_id = p_user) p
$$;

create or replace function public.web_affiliate_me() returns json
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select json_build_object('code', a.code, 'blocked', a.blocked,
      'signups', (select count(*) from public.web_referrals r join auth.users u on u.id = r.user_id where r.affiliate_id = a.user_id and u.email_confirmed_at is not null),
      'converted', (select count(*) from public.web_affiliate_ledger l where l.affiliate_id = a.user_id and l.status <> 'clawed_back'),
      'pending', b.pending, 'available', b.available, 'requested', b.requested, 'withdrawn', b.withdrawn,
      'payouts', (select coalesce(json_agg(json_build_object('amount', p.amount_gbp, 'method', p.method, 'status', p.status, 'created_at', p.created_at, 'paid_at', p.paid_at) order by p.created_at desc), '[]'::json)
                  from public.web_affiliate_payouts p where p.affiliate_id = a.user_id))
    from public.web_affiliates a, private.web_affiliate_balance(a.user_id) b
    where a.user_id = (select auth.uid())), '{}'::json)
$$;

create or replace function public.web_affiliate_join() returns json
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_bytes bytea;
begin
  if not exists (select 1 from auth.users where id = v_user and email_confirmed_at is not null) then raise exception 'Please log in and confirm your email first.'; end if;
  while not exists (select 1 from public.web_affiliates where user_id = v_user) loop
    v_bytes := uuid_send(gen_random_uuid()); -- strong random bytes; 6 and 8 are fixed in a uuid, so they are not used
    insert into public.web_affiliates (user_id, code)
    select v_user, string_agg(substr('abcdefghijkmnpqrstuvwxyz23456789', (get_byte(v_bytes, i) & 31) + 1, 1), '') from unnest(array[0, 1, 2, 3, 4, 5, 10, 11]) i
    on conflict do nothing;
  end loop;
  return public.web_affiliate_me();
end $$;

-- asks for the whole available balance. The row lock makes a double click wait, and then find nothing left.
create or replace function public.web_affiliate_withdraw(p_method text, p_destination text) returns json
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
  insert into public.web_affiliate_payouts (affiliate_id, email, amount_gbp, method, destination)
  select v_user, u.email, v_available, p_method, v_to from auth.users u where u.id = v_user;
  return public.web_affiliate_me();
end $$;

/* ---------- only the Stripe webhook may call these ---------- */

-- A Premium payment was confirmed by Stripe. Only the first one ever counts for each invited person.
create or replace function public.web_affiliate_paid(p_user uuid, p_tx text, p_customer text, p_paid_at timestamptz, p_amount numeric, p_card text default null) returns text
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

  if exists (select 1 from private.web_cards where card = p_card and user_id = v_affiliate) then
    v_status := 'clawed_back'; v_note := 'Same card as the person who invited them';
  elsif exists (select 1 from private.web_cards where card = p_card and user_id <> p_user) then
    v_status := 'review'; v_note := 'This card also paid for another account';
  elsif p_card is null then
    v_status := 'review'; v_note := 'The card could not be compared';
  elsif exists (select 1 from auth.sessions x join auth.sessions y on
      network(set_masklen(x.ip, case family(x.ip) when 6 then 64 else 32 end)) = network(set_masklen(y.ip, case family(y.ip) when 6 then 64 else 32 end))
      where x.user_id = p_user and y.user_id = v_affiliate) then
    v_status := 'review'; v_note := 'Same internet connection as the person who invited them';
  elsif exists (select 1 from auth.users x join auth.users y on split_part(lower(x.email), '@', 2) = split_part(lower(y.email), '@', 2)
      where x.id = p_user and y.id = v_affiliate and split_part(lower(x.email), '@', 2) !~ '^(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|mac|aol|proton|protonmail|gmx|btinternet|sky|virginmedia|talktalk)\.') then
    v_status := 'review'; v_note := 'Same email domain as the person who invited them';
  end if;

  insert into public.web_affiliate_ledger (affiliate_id, referred_user_id, payment_tx_id, stripe_customer, status, note, paid_at, available_at)
  values (v_affiliate, p_user, p_tx, p_customer, v_status, v_note, p_paid_at, p_paid_at + interval '14 days')
  on conflict do nothing;
  return case when found then v_status else 'already counted' end;
end $$;

-- That payment was refunded or disputed. Monthly payments are weeks apart, so the time tells which one it was.
create or replace function public.web_affiliate_refunded(p_customer text, p_charged_at timestamptz, p_why text) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare v_rows integer;
begin
  update public.web_affiliate_ledger set status = 'clawed_back', note = left(p_why, 200)
  where stripe_customer = p_customer and status <> 'clawed_back' and p_charged_at between paid_at - interval '3 days' and paid_at + interval '3 days';
  get diagnostics v_rows = row_count;
  return v_rows;
end $$;

/* ---------- admin panel ---------- */

create or replace function public.web_admin_affiliates() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return (select coalesce(json_agg(x order by x.requested desc, x.converted desc, x.signups desc, x.created_at), '[]'::json) from (
    select a.user_id, p.full_name as name, p.email, a.code, a.blocked, a.created_at, b.pending, b.available, b.requested, b.withdrawn,
      (select count(*) from public.web_referrals r join auth.users u on u.id = r.user_id where r.affiliate_id = a.user_id and u.email_confirmed_at is not null) as signups,
      (select count(*) from public.web_affiliate_ledger l where l.affiliate_id = a.user_id and l.status <> 'clawed_back') as converted,
      (select count(*) from public.web_affiliate_ledger l where l.affiliate_id = a.user_id and l.status = 'review') as review
    from public.web_affiliates a join public.profiles p on p.id = a.user_id, private.web_affiliate_balance(a.user_id) b) x);
end $$;

create or replace function public.web_admin_affiliate(p_user uuid) returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return json_build_object(
    'invited', (select coalesce(json_agg(x order by x.at desc), '[]'::json) from (
      select coalesce(r.created_at, l.paid_at) as at, p.email, p.full_name as name, u.email_confirmed_at is not null as confirmed, m.tier, m.status as premium,
        l.id, l.status, l.note, l.paid_at, l.available_at, l.payment_tx_id as tx
      from (select * from public.web_referrals where affiliate_id = p_user) r
      full join (select * from public.web_affiliate_ledger where affiliate_id = p_user) l on l.referred_user_id = r.user_id
      left join public.profiles p on p.id = coalesce(r.user_id, l.referred_user_id)
      left join auth.users u on u.id = p.id left join public.web_memberships m on m.user_id = p.id) x),
    'payouts', (select coalesce(json_agg(y order by y.created_at desc), '[]'::json) from public.web_affiliate_payouts y where y.affiliate_id = p_user));
end $$;

-- after the money was sent by hand, or to refuse the request (the money goes back to their balance)
create or replace function public.web_admin_payout(p_id uuid, p_paid boolean, p_note text default '') returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.web_affiliate_payouts set status = case when p_paid then 'paid' else 'rejected' end, paid_at = case when p_paid then now() end, admin_note = left(coalesce(trim(p_note), ''), 300)
  where id = p_id and status = 'pending';
  if not found then raise exception 'This request was already handled. Please refresh the page.'; end if;
end $$;

create or replace function public.web_admin_commission(p_id uuid, p_ok boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.web_affiliate_ledger set status = case when p_ok then 'earned' else 'clawed_back' end, note = case when p_ok then 'Approved by you' else 'Refused by you' end where id = p_id;
end $$;

create or replace function public.web_admin_affiliate_block(p_user uuid, p_blocked boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.web_affiliates set blocked = p_blocked where user_id = p_user;
end $$;

/* ---------- tell people (email and Telegram, once their keys are set in Edge Function secrets) ---------- */

create or replace function private.web_payout_notify() returns trigger
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform net.http_post(url := 'https://groyltayfbxzsalzvsai.supabase.co/functions/v1/web-affiliate-notify',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || public.internal_secret('cron_secret')),
    body := jsonb_build_object('id', new.id));
  return new;
exception when others then
  raise warning 'payout message not sent: %', sqlerrm; -- never in the way of the payout itself
  return new;
end $$;
drop trigger if exists web_payout_asked on public.web_affiliate_payouts;
drop trigger if exists web_payout_answered on public.web_affiliate_payouts;
create trigger web_payout_asked after insert on public.web_affiliate_payouts for each row execute function private.web_payout_notify();
create trigger web_payout_answered after update of status on public.web_affiliate_payouts for each row when (old.status is distinct from new.status) execute function private.web_payout_notify();

/* ---------- who may call what ---------- */
do $$
declare f text;
begin
  foreach f in array array['private.web_plain_email(text)', 'private.web_refer(uuid, text)', 'private.web_refer_on_signup()', 'private.web_affiliate_balance(uuid)', 'private.web_payout_notify()',
    'public.web_affiliate_paid(uuid, text, text, timestamptz, numeric, text)', 'public.web_affiliate_refunded(text, timestamptz, text)',
    'public.web_affiliate_ref(text)', 'public.web_affiliate_me()', 'public.web_affiliate_join()', 'public.web_affiliate_withdraw(text, text)',
    'public.web_admin_affiliates()', 'public.web_admin_affiliate(uuid)', 'public.web_admin_payout(uuid, boolean, text)', 'public.web_admin_commission(uuid, boolean)', 'public.web_admin_affiliate_block(uuid, boolean)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f ~ '^public\.web_affiliate_(paid|refunded)' then execute format('grant execute on function %s to service_role', f);
    elsif f like 'public.%' then execute format('grant execute on function %s to authenticated', f); end if;
  end loop;
end $$;
