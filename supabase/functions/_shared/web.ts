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

export const PAID = ['active', 'trialing'];
const iso = (s?: number | null) => (s ? new Date(s * 1000).toISOString() : null);

/** The Stripe account is shared with another business: only subscriptions made by this website count. */
export const isOurs = (sub: any): boolean => UUID.test(sub?.metadata?.user_id ?? '') && !!sub.items?.data?.some((i: any) => i.price?.lookup_key === LOOKUP);

/** Copies one Stripe subscription into web_memberships. Always pass the current subscription from Stripe, not an event's copy. */
export async function saveSubscription(sub: any, paid?: { at: number; amount: number }): Promise<{ user_id: string; email: string } | null> {
  if (!isOurs(sub)) return null;
  const user_id = sub.metadata.user_id as string;
  const { data: u, error: userErr } = await admin.auth.admin.getUserById(user_id);
  if (userErr && userErr.status !== 404) throw userErr; // a hiccup: let Stripe send it again
  if (!u?.user) return null; // the account was deleted
  const who = { user_id, email: u.user.email ?? '' };

  const { data: old, error: readErr } = await admin.from('web_memberships').select('status,stripe_subscription').eq('user_id', user_id).maybeSingle();
  if (readErr) throw readErr;
  // late news about an old subscription must not switch off the new one they pay for now
  if (old?.stripe_subscription && old.stripe_subscription !== sub.id && PAID.includes(old.status) && !PAID.includes(sub.status)) return who;

  // cancelled by Stripe because the card kept failing: that period was never paid for
  const unpaid = sub.status === 'canceled' && sub.cancellation_details?.reason === 'payment_failed';
  const end = unpaid ? sub.ended_at : sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
  const { error } = await admin.from('web_memberships').upsert({
    user_id, tier: 'premium', status: sub.status, source: 'stripe',
    stripe_customer: typeof sub.customer === 'string' ? sub.customer : sub.customer?.id, stripe_subscription: sub.id,
    current_period_end: iso(end), cancel_at_period_end: !!(sub.cancel_at_period_end || sub.cancel_at),
    started_at: iso(sub.start_date), canceled_at: iso(sub.canceled_at), ended_at: iso(sub.ended_at),
    ...(paid && { last_paid_at: iso(paid.at), last_amount: paid.amount }), updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' });
  if (error) throw error;
  return who;
}
