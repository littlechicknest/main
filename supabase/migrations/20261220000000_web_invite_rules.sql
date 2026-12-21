-- Invite programme, final rules (20 December 2026):
--   first payment of an invited person £1.00, every later payment of that person £0.50;
--   per inviter, the first 5 people paying from one IP address earn £1.00, first payments after that from there earn £0.50;
--   no card checks, nothing is held back: payouts are checked by hand; a refund or dispute takes back the reward of that payment.
-- Rows that are already in the ledger and in the payouts are not changed.

/* ---------- 1. one row per payment instead of one row per person ---------- */
alter table public.web_affiliate_ledger drop constraint if exists web_affiliate_ledger_referred_user_id_key;
alter table public.web_affiliate_ledger
  add column if not exists kind text check (kind in ('first', 'renewal')), -- empty = added by hand
  add column if not exists buyer_ip inet;                                  -- only for first payments: the IP rule counts these
create index if not exists web_affiliate_ledger_referred on public.web_affiliate_ledger (referred_user_id);
create unique index if not exists web_affiliate_ledger_one_first on public.web_affiliate_ledger (referred_user_id) where kind = 'first'; -- £1.00 once per person, whatever happens

/* ---------- 2. the IP address somebody pays from (called by web-checkout when the payment page opens) ---------- */
create or replace function public.web_saw_ip(p_user uuid, p_ip text) returns void
language sql volatile security definer set search_path = '' as $$
  insert into private.web_ips (user_id, ip) values (p_user, p_ip::inet)
  on conflict (user_id, ip) do update set times = private.web_ips.times + 1, last_seen = now()
$$;
revoke all on function public.web_saw_ip(uuid, text) from public, anon, authenticated;
grant execute on function public.web_saw_ip(uuid, text) to service_role;

/* ---------- 3. the reward for one payment (called by web-stripe-webhook for every paid invoice) ---------- */
-- p_card is no longer used. It stays so that the function can be changed before the webhook is.
create or replace function public.web_affiliate_paid(p_user uuid, p_tx text, p_paid_at timestamptz, p_amount numeric, p_charge text default null, p_card text default null) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_affiliate uuid;
  v_kind text := 'renewal';
  v_reward numeric := 0.50;
  v_status text := 'earned';
  v_note text := '';
  v_ip inet;
  v_why text;
begin
  -- the row lock lets payments for one inviter in one at a time, so two at once can't both be "the first" or "the 5th"
  select a.user_id into v_affiliate from public.web_referrals r join public.web_affiliates a on a.user_id = r.affiliate_id
  where r.user_id = p_user and not a.blocked for update of a;
  if not found then return 'not invited'; end if;
  if exists (select 1 from public.web_affiliate_ledger where payment_tx_id = p_tx) then return 'already counted'; end if; -- Stripe sends messages more than once

  if not exists (select 1 from public.web_affiliate_ledger where referred_user_id = p_user) then
    v_kind := 'first';
    select ip into v_ip from private.web_ips where user_id = p_user order by last_seen desc limit 1;
    -- one home has one IPv4 address, but a whole /64 block of IPv6 addresses
    if v_ip is null then
      v_reward := 1.00; v_note := 'IP address not known';
    elsif (select count(*) from public.web_affiliate_ledger
           where affiliate_id = v_affiliate and kind = 'first' and buyer_ip <<= network(set_masklen(v_ip, case family(v_ip) when 6 then 64 else 32 end))) < 5 then
      v_reward := 1.00;
    else
      v_note := 'More than 5 people paid from this IP address';
    end if;
  end if;
  if p_amount < v_reward then return 'less than the reward'; end if;

  if p_charge is null then
    v_note := concat_ws('. ', nullif(v_note, ''), 'Stripe did not tell us the payment number: check it for refunds before you pay out');
  else -- a refund of this payment waits until we are done, or we wait for it
    perform pg_advisory_xact_lock(hashtextextended(p_charge, 0));
    select why into v_why from private.web_reversed where charge = p_charge;
    if found then v_status := 'clawed_back'; v_note := v_why; end if;
  end if;

  insert into public.web_affiliate_ledger (affiliate_id, referred_user_id, payment_tx_id, stripe_charge, kind, amount_gbp, buyer_ip, status, note, paid_at, available_at)
  values (v_affiliate, p_user, p_tx, p_charge, v_kind, v_reward, v_ip, v_status, v_note, p_paid_at, p_paid_at)
  on conflict (payment_tx_id) do nothing;
  return case when found then v_status || ' ' || v_reward else 'already counted' end;
end $$;
revoke all on function public.web_affiliate_paid(uuid, text, timestamptz, numeric, text, text) from public, anon, authenticated;
grant execute on function public.web_affiliate_paid(uuid, text, timestamptz, numeric, text, text) to service_role;

/* ---------- 4. withdrawing: the same rules, and test money (payment_tx_id manual-qa-…) can never leave ---------- */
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
  if not found then raise exception 'Please get your invite link first.'; end if;
  if v_blocked then raise exception 'Your invite account is paused. Please contact us.'; end if;
  if exists (select 1 from public.web_affiliate_payouts where affiliate_id = v_user and status = 'pending') then
    raise exception 'You already have a withdrawal being checked. You can ask again once it is paid.';
  end if;
  if p_method is null or p_method not in ('paypal', 'stripe') then raise exception 'Please choose PayPal or Stripe.'; end if;
  if v_to is null or char_length(v_to) > 200 or not (v_to ~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$' or (p_method = 'stripe' and v_to ~ '^acct_[A-Za-z0-9]{8,40}$')) then
    raise exception 'Please enter the email address of your % account.', case p_method when 'paypal' then 'PayPal' else 'Stripe' end;
  end if;
  select b.available - coalesce((select sum(l.amount_gbp) from public.web_affiliate_ledger l where l.affiliate_id = v_user and l.status = 'earned' and l.payment_tx_id like 'manual-qa-%'), 0)
    into v_available from private.web_affiliate_balance(v_user) b;
  if v_amount is null or v_amount < 5 then raise exception 'The smallest withdrawal is £5.00.'; end if;
  if v_amount > v_available then raise exception 'You can withdraw up to £% now.', to_char(greatest(v_available, 0), 'FM999990.00'); end if;
  insert into public.web_affiliate_payouts (affiliate_id, email, amount_gbp, method, destination)
  select v_user, u.email, v_amount, p_method, v_to from auth.users u where u.id = v_user;
  return public.web_affiliate_me();
end $$;

/* ---------- 5. the member's page: people and renewals are counted apart ---------- */
create or replace function public.web_affiliate_me() returns json
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select json_build_object('code', a.code, 'blocked', a.blocked,
      'signups', (select count(*) from public.web_referrals r join auth.users u on u.id = r.user_id where r.affiliate_id = a.user_id and u.email_confirmed_at is not null),
      'converted', l.converted, 'renewals', l.renewals, 'renewals_gbp', l.renewals_gbp,
      'pending', b.pending, 'available', b.available, 'requested', b.requested, 'withdrawn', b.withdrawn,
      'payouts', (select coalesce(json_agg(json_build_object('amount', p.amount_gbp, 'method', p.method, 'status', p.status, 'created_at', p.created_at, 'paid_at', p.paid_at) order by p.created_at desc), '[]'::json)
                  from public.web_affiliate_payouts p where p.affiliate_id = a.user_id))
    from public.web_affiliates a, private.web_affiliate_balance(a.user_id) b,
      lateral (select count(*) filter (where kind = 'first') converted, count(*) filter (where kind = 'renewal') renewals, coalesce(sum(amount_gbp) filter (where kind = 'renewal'), 0) renewals_gbp
               from public.web_affiliate_ledger where affiliate_id = a.user_id and status <> 'clawed_back') l
    where a.user_id = (select auth.uid())), '{}'::json)
$$;

/* ---------- 6. the admin pages: the same, plus the amount, kind and IP of each payment ---------- */
create or replace function public.web_admin_affiliates() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return (select coalesce(json_agg(x order by x.requested desc, x.converted desc, x.signups desc, x.created_at), '[]'::json) from (
    select a.user_id, p.full_name as name, p.email, a.code, a.blocked, a.created_at, b.pending, b.available, b.requested, b.withdrawn, l.converted, l.renewals, l.review,
      (select count(*) from public.web_referrals r join auth.users u on u.id = r.user_id where r.affiliate_id = a.user_id and u.email_confirmed_at is not null) as signups,
      (select count(distinct r.user_id) from public.web_referrals r join private.web_ips x on x.user_id = r.user_id join private.web_ips y on y.ip = x.ip and y.user_id = a.user_id where r.affiliate_id = a.user_id) as same_ip
    from public.web_affiliates a join public.profiles p on p.id = a.user_id, private.web_affiliate_balance(a.user_id) b,
      lateral (select count(*) filter (where kind = 'first' and status <> 'clawed_back') converted, count(*) filter (where kind = 'renewal' and status <> 'clawed_back') renewals, count(*) filter (where status = 'review') review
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
        l.id, l.status, l.note, l.paid_at, l.available_at, l.payment_tx_id as tx, l.kind, l.amount_gbp as amount, host(l.buyer_ip) as buyer_ip,
        private.web_ips_of(p.id) as ips,
        (select coalesce(json_agg(distinct host(a.ip)), '[]'::json) from private.web_ips a join private.web_ips b on a.ip = b.ip where a.user_id = p.id and b.user_id = p_user) as shared
      from (select * from public.web_referrals where affiliate_id = p_user) r
      full join (select * from public.web_affiliate_ledger where affiliate_id = p_user) l on l.referred_user_id = r.user_id
      left join public.profiles p on p.id = coalesce(r.user_id, l.referred_user_id)
      left join auth.users u on u.id = p.id left join public.web_memberships m on m.user_id = p.id) x),
    'payouts', (select coalesce(json_agg(y order by y.created_at desc), '[]'::json) from public.web_affiliate_payouts y where y.affiliate_id = p_user));
end $$;
