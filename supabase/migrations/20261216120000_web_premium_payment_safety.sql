-- Premium payments: an older Stripe answer can not replace a newer one, and one person has one payment page at a time.
-- Only the Edge Functions (service role) may call these.

alter table public.web_memberships
  add column if not exists stripe_ticket bigint not null default 0, -- which read from Stripe this row came from
  add column if not exists checkout_lock timestamptz;               -- a payment page is being made right now

create sequence if not exists public.web_stripe_ticket_seq;
revoke all on sequence public.web_stripe_ticket_seq from anon, authenticated;

-- Take a ticket BEFORE asking Stripe. Every change in Stripe sends its own message, so the highest ticket has seen the last change.
create or replace function public.web_stripe_ticket() returns bigint
language sql volatile security definer set search_path = '' as $$ select nextval('public.web_stripe_ticket_seq') $$;

create or replace function public.web_save_subscription(
  p_user uuid, p_ticket bigint, p_status text, p_customer text, p_subscription text, p_end timestamptz, p_cancelling boolean,
  p_started timestamptz, p_canceled timestamptz, p_ended timestamptz, p_paid_at timestamptz default null, p_amount numeric default null
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_open boolean := p_status in ('active', 'trialing') or (p_status = 'canceled' and coalesce(p_end > now(), false)); -- gives Premium, same rule as web_tier()
begin
  insert into public.web_memberships as m
    (user_id, tier, status, source, stripe_customer, stripe_subscription, current_period_end, cancel_at_period_end, started_at, canceled_at, ended_at, stripe_ticket, updated_at)
  values (p_user, 'premium', p_status, 'stripe', p_customer, p_subscription, p_end, p_cancelling, p_started, p_canceled, p_ended, p_ticket, now())
  on conflict (user_id) do update set
    tier = excluded.tier, status = excluded.status, source = excluded.source, stripe_customer = excluded.stripe_customer,
    stripe_subscription = excluded.stripe_subscription, current_period_end = excluded.current_period_end,
    cancel_at_period_end = excluded.cancel_at_period_end, started_at = excluded.started_at, canceled_at = excluded.canceled_at,
    ended_at = excluded.ended_at, stripe_ticket = excluded.stripe_ticket, updated_at = excluded.updated_at
  where case
    -- the same subscription: the newest read wins
    when m.stripe_subscription = excluded.stripe_subscription then excluded.stripe_ticket >= m.stripe_ticket
    -- another subscription: the one that gives Premium wins (this also protects Premium given by the admin), otherwise the one started last
    when v_open <> (m.tier = 'premium' and (m.status in ('active', 'trialing') or (m.status = 'canceled' and coalesce(m.current_period_end > now(), false)))) then v_open
    else excluded.started_at >= coalesce(m.started_at, '-infinity')
  end;

  -- invoices can arrive late too: keep the latest payment
  if p_paid_at is not null then
    update public.web_memberships set last_paid_at = p_paid_at, last_amount = p_amount
    where user_id = p_user and (last_paid_at is null or last_paid_at < p_paid_at);
  end if;
end $$;

-- Returns a key for web_checkout_unlock(), or null when another payment page is being made for this person.
-- A lock left behind by a crash ends by itself after 3 minutes.
create or replace function public.web_checkout_lock(p_user uuid) returns timestamptz
language plpgsql volatile security definer set search_path = '' as $$
declare v_key timestamptz;
begin
  insert into public.web_memberships (user_id, tier, status) values (p_user, 'free', 'inactive') on conflict (user_id) do nothing;
  update public.web_memberships set checkout_lock = clock_timestamp()
  where user_id = p_user and (checkout_lock is null or checkout_lock < clock_timestamp() - interval '3 minutes')
  returning checkout_lock into v_key;
  return v_key;
end $$;

create or replace function public.web_checkout_unlock(p_user uuid, p_key timestamptz) returns void
language sql volatile security definer set search_path = '' as $$
  update public.web_memberships set checkout_lock = null where user_id = p_user and checkout_lock = p_key
$$;

revoke all on function public.web_stripe_ticket() from public, anon, authenticated;
revoke all on function public.web_save_subscription(uuid, bigint, text, text, text, timestamptz, boolean, timestamptz, timestamptz, timestamptz, timestamptz, numeric) from public, anon, authenticated;
revoke all on function public.web_checkout_lock(uuid) from public, anon, authenticated;
revoke all on function public.web_checkout_unlock(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.web_stripe_ticket() to service_role;
grant execute on function public.web_save_subscription(uuid, bigint, text, text, text, timestamptz, boolean, timestamptz, timestamptz, timestamptz, timestamptz, numeric) to service_role;
grant execute on function public.web_checkout_lock(uuid) to service_role;
grant execute on function public.web_checkout_unlock(uuid, timestamptz) to service_role;
