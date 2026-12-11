// Stripe billing portal (update card / cancel) for website subscribers.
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
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: { user } } = await admin.auth.getUser((req.headers.get('Authorization') || '').replace('Bearer ', ''));
    if (!user) return json({ error: 'Please log in first.' }, 401);
    const body = await req.json().catch(() => ({}));
    const o = String(body.origin || '').replace(/\/$/, '');
    const site = ALLOWED.find(a => o === a || o.startsWith(a + '/')) ? o : 'https://littlechicknest.com';
    const { data: m } = await admin.from('web_memberships').select('stripe_customer').eq('user_id', user.id).maybeSingle();
    if (!m?.stripe_customer) return json({ error: 'No billing details yet.' }, 404);
    const params = { customer: m.stripe_customer, return_url: `${site}/membership-account` };
    try {
      const s = await st(key, 'billing_portal/sessions', params);
      return json({ url: s.url });
    } catch (e) {
      if (!/configuration/i.test((e as Error).message)) throw e;
      // first use: create a portal configuration that lets people cancel and update their card
      const c = await st(key, 'billing_portal/configurations', {
        'business_profile[headline]': 'Little Chick Nest membership',
        'features[invoice_history][enabled]': 'true', 'features[payment_method_update][enabled]': 'true',
        'features[subscription_cancel][enabled]': 'true', 'features[subscription_cancel][mode]': 'at_period_end',
      });
      const s = await st(key, 'billing_portal/sessions', { ...params, configuration: c.id });
      return json({ url: s.url });
    }
  } catch (e) {
    console.error('web-portal', e);
    return json({ error: 'Could not open billing. Please try again.' }, 500);
  }
});
