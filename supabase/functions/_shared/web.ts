// Shared by the website's Premium functions (web-*). The shop has its own functions in the shop admin repo.
// deno-lint-ignore-file no-explicit-any
import { createClient } from 'jsr:@supabase/supabase-js@2';

export const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
export const preflight = () => new Response('ok', { headers: cors });
export const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

export const LOOKUP = 'lcn_premium_monthly';
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The Stripe key is saved in Edge Function secrets, under any name. A live key wins over a test key. */
export function stripeKey(): string | null {
  const vals = Object.values(Deno.env.toObject()).map(v => v.trim()).filter(v => /^[sr]k_(live|test)_\w+$/.test(v));
  return vals.find(v => /_live_/.test(v)) || vals[0] || null;
}

export class StripeError extends Error {
  constructor(message: string, public code: string, public status: number) { super(message); }
}

export async function st(path: string, params?: Record<string, string> | URLSearchParams, method = 'POST'): Promise<any> {
  const key = stripeKey();
  if (!key) throw new StripeError('Payments are not set up yet.', 'no_key', 503);
  const q = new URLSearchParams(params || {});
  const r = await fetch('https://api.stripe.com/v1/' + path + (method === 'GET' && params ? '?' + q : ''), {
    method, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: method === 'POST' ? q : undefined, signal: AbortSignal.timeout(20_000),
  });
  const j = await r.json();
  if (!r.ok) throw new StripeError(j?.error?.message || 'Stripe error', j?.error?.code || j?.error?.type || '', r.status);
  return j;
}

/** Where to send people back to: the page they came from if it is ours, else the real domain. */
const SITES = ['https://littlechicknest.com', 'https://www.littlechicknest.com', 'https://littlechicknest.github.io', 'http://localhost:8099'];
export function siteOf(origin: unknown): string {
  const o = String(origin || '').replace(/\/$/, '');
  return SITES.some(a => o === a || o.startsWith(a + '/')) ? o : SITES[0];
}

export async function premiumPrice() {
  const found = (await st('prices', { 'lookup_keys[]': LOOKUP, active: 'true' }, 'GET')).data?.[0];
  if (found) return found;
  const prod = await st('products', { name: 'Little Chick Nest Premium', description: 'Every live camera, 24/7' });
  return st('prices', { product: prod.id, unit_amount: '599', currency: 'gbp', 'recurring[interval]': 'month', lookup_key: LOOKUP, nickname: 'Premium monthly' });
}

/** Shown right above Stripe's pay button. */
export const NO_REFUNDS = 'Premium renews every month until you cancel. Subscription payments are not refunded. By subscribing you ask us to open the cameras straight away and accept that you lose the 14-day right to change your mind. Your legal rights if something is faulty are not affected.';

export const PAID = ['active', 'trialing'];
const iso = (s?: number | null) => (s ? new Date(s * 1000).toISOString() : null);

/** The Stripe account is shared with another business: only subscriptions made by this website count. */
export const isOurs = (sub: any): boolean => UUID.test(sub?.metadata?.user_id ?? '') && !!sub.items?.data?.some((i: any) => i.price?.lookup_key === LOOKUP);

export async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await admin.rpc(name, args);
  if (error) throw error;
  return data as T;
}

/** Take one BEFORE reading a subscription from Stripe: the database keeps the answer with the highest ticket. */
export const ticket = () => rpc<number>('web_stripe_ticket');

/** Copies one Stripe subscription into web_memberships. Always pass the current subscription from Stripe, not an event's copy. */
export async function saveSubscription(sub: any, readTicket: number, paid?: { at: number; amount: number }): Promise<{ user_id: string; email: string } | null> {
  if (!isOurs(sub)) return null;
  const user_id = sub.metadata.user_id as string;
  const { data: u, error: userErr } = await admin.auth.admin.getUserById(user_id);
  if (userErr && userErr.status !== 404) throw userErr; // a hiccup: let Stripe send it again
  if (!u?.user) return null; // the account was deleted

  // cancelled by Stripe because the card kept failing: that period was never paid for
  const unpaid = sub.status === 'canceled' && sub.cancellation_details?.reason === 'payment_failed';
  const end = unpaid ? sub.ended_at : sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
  await rpc('web_save_subscription', {
    p_user: user_id, p_ticket: readTicket, p_status: sub.status, p_customer: typeof sub.customer === 'string' ? sub.customer : sub.customer?.id, p_subscription: sub.id,
    p_end: iso(end), p_cancelling: !!(sub.cancel_at_period_end || sub.cancel_at),
    p_started: iso(sub.start_date), p_canceled: iso(sub.canceled_at), p_ended: iso(sub.ended_at),
    p_paid_at: iso(paid?.at), p_amount: paid?.amount ?? null,
  });
  return { user_id, email: u.user.email ?? '' };
}

export const PORTAL_KEY = 'stripe_portal_config';

/** Our own portal settings, made once: the account's default belongs to the other business and may not allow cancelling. */
export async function portalConfig(fresh = false): Promise<string> {
  if (!fresh) {
    const { data } = await admin.from('web_private').select('value').eq('key', PORTAL_KEY).maybeSingle();
    if (data?.value) return data.value;
  }
  const c = await st('billing_portal/configurations', {
    'business_profile[headline]': 'Little Chick Nest membership',
    'features[invoice_history][enabled]': 'true', 'features[payment_method_update][enabled]': 'true',
    'features[subscription_cancel][enabled]': 'true', 'features[subscription_cancel][mode]': 'at_period_end',
  });
  await admin.from('web_private').upsert({ key: PORTAL_KEY, value: c.id });
  return c.id;
}
