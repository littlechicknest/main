// Website Premium subscription checkout (£5.99/month). Separate from the shop's functions.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const ALLOWED = ['https://littlechicknest.com', 'https://www.littlechicknest.com', 'https://littlechicknest.github.io', 'http://localhost:8099'];
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

function stripeKey(): string | null {
  const vals = Object.values(Deno.env.toObject()).filter(v => /^[sr]k_(live|test)_/.test(v));
  return vals.find(v => /_live_/.test(v)) || vals[0] || null;
}
async function st(key: string, path: string, params?: Record<string, string>, method = 'POST') {
  const url = 'https://api.stripe.com/v1/' + path + (method === 'GET' && params ? '?' + new URLSearchParams(params) : '');
  const r = await fetch(url, { method, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: method === 'GET' ? undefined : new URLSearchParams(params || {}) });
  const j = await r.json();
  if (!r.ok) throw new Error(j?.error?.message || 'Stripe error');
  return j;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const key = stripeKey();
    if (!key) return json({ error: 'Payments are not set up yet.' }, 503);
    const url = Deno.env.get('SUPABASE_URL')!;
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
    const { data: { user } } = await admin.auth.getUser(token);
    if (!user?.email) return json({ error: 'Please log in first.' }, 401);

    const body = await req.json().catch(() => ({}));
    const o = String(body.origin || '').replace(/\/$/, '');
    const site = ALLOWED.find(a => o === a || o.startsWith(a + '/')) ? o : 'https://littlechicknest.com';

    // price (created once, found again by lookup key)
    let price = (await st(key, 'prices', { 'lookup_keys[]': 'lcn_premium_monthly', active: 'true' }, 'GET')).data?.[0];
    if (!price) {
      const prod = await st(key, 'products', { name: 'Little Chick Nest Premium', description: 'Every live camera, 24/7' });
      price = await st(key, 'prices', { product: prod.id, unit_amount: '599', currency: 'gbp', 'recurring[interval]': 'month', lookup_key: 'lcn_premium_monthly', nickname: 'Premium monthly' });
    }

    // customer: reuse the one from the old WordPress checkout (same email) so billing history continues
    const { data: m } = await admin.from('web_memberships').select('*').eq('user_id', user.id).maybeSingle();
    let customer = m?.stripe_customer as string | undefined;
    if (!customer) {
      const found = (await st(key, 'customers', { email: user.email, limit: '1' }, 'GET')).data?.[0];
      customer = found?.id || (await st(key, 'customers', { email: user.email, 'metadata[user_id]': user.id })).id;
      await admin.from('web_memberships').upsert({ user_id: user.id, tier: m?.tier || 'free', status: m?.status || 'inactive', free_until: m?.free_until ?? null, stripe_customer: customer, updated_at: new Date().toISOString() });
    }

    // already paying (e.g. bought on the old site)? do not charge twice
    const subs = (await st(key, 'subscriptions', { customer: customer!, status: 'all', limit: '10' }, 'GET')).data as any[];
    const live = subs.find(s => ['active', 'trialing', 'past_due'].includes(s.status));
    if (live) {
      const end = live.current_period_end ?? live.items?.data?.[0]?.current_period_end;
      await admin.from('web_memberships').upsert({ user_id: user.id, tier: 'premium', status: live.status, stripe_customer: customer, stripe_subscription: live.id, current_period_end: end ? new Date(end * 1000).toISOString() : null, cancel_at_period_end: !!live.cancel_at_period_end, updated_at: new Date().toISOString() });
      return json({ url: `${site}/membership-checkout/membership-confirmation` });
    }

    const s = await st(key, 'checkout/sessions', {
      mode: 'subscription', customer: customer!, 'line_items[0][price]': price.id, 'line_items[0][quantity]': '1',
      success_url: `${site}/membership-checkout/membership-confirmation?session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${site}/membership`,
      client_reference_id: user.id, 'metadata[user_id]': user.id, 'subscription_data[metadata][user_id]': user.id, allow_promotion_codes: 'true',
    });
    return json({ url: s.url });
  } catch (e) {
    console.error('web-checkout', e);
    return json({ error: (e as Error).message.includes('permission') ? 'Payments are not fully set up yet (Stripe permission). The site owner has been notified in the admin panel.' : 'Could not start checkout. Please try again.' }, 500);
  }
});
