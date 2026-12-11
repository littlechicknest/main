// Admin-only: connects Stripe to the website (price, webhook, billing portal) and imports existing subscribers.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
function stripeKey(): string | null {
  const vals = Object.values(Deno.env.toObject()).filter(v => /^[sr]k_(live|test)_/.test(v));
  return vals.find(v => /_live_/.test(v)) || vals[0] || null;
}
async function st(key: string, path: string, params?: Record<string, string> | URLSearchParams, method = 'POST') {
  const qs = method === 'GET' && params ? '?' + new URLSearchParams(params as Record<string, string>) : '';
  const r = await fetch('https://api.stripe.com/v1/' + path + qs, { method, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: method === 'GET' || method === 'DELETE' ? undefined : (params instanceof URLSearchParams ? params : new URLSearchParams(params || {})) });
  const j = await r.json(); if (!r.ok) throw new Error(j?.error?.message || 'Stripe error'); return j;
}
const EVENTS = ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'invoice.paid', 'invoice.payment_failed'];

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: { user } } = await admin.auth.getUser((req.headers.get('Authorization') || '').replace('Bearer ', ''));
  if (!user) return json({ error: 'Log in first.' }, 401);
  const { data: prof } = await admin.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (prof?.role !== 'admin') return json({ error: 'Admins only.' }, 403);
  const key = stripeKey();
  const { action } = await req.json().catch(() => ({ action: 'status' }));
  const hook = `${url}/functions/v1/web-stripe-webhook`;
  const out: Record<string, unknown> = { stripe_key: key ? (key.startsWith('rk_') ? 'restricted' : 'secret') + (/_live_/.test(key) ? ' live' : ' test') : 'missing' };
  if (!key) return json(out);
  const step = async (name: string, fn: () => Promise<unknown>) => { try { out[name] = await fn(); } catch (e) { out[name] = 'ERROR: ' + (e as Error).message; } };

  try {
    await step('price', async () => {
      let p = (await st(key, 'prices', { 'lookup_keys[]': 'lcn_premium_monthly', active: 'true' }, 'GET')).data?.[0];
      if (!p && action !== 'status') {
        const prod = await st(key, 'products', { name: 'Little Chick Nest Premium', description: 'Every live camera, 24/7' });
        p = await st(key, 'prices', { product: prod.id, unit_amount: '599', currency: 'gbp', 'recurring[interval]': 'month', lookup_key: 'lcn_premium_monthly', nickname: 'Premium monthly' });
      }
      return p ? `${p.id} ${p.unit_amount / 100} ${p.currency}/${p.recurring?.interval}` : 'not created yet';
    });
    const { data: have } = await admin.from('web_private').select('key').eq('key', 'stripe_webhook_secret').maybeSingle();
    await step('webhook', async () => {
      const eps = (await st(key, 'webhook_endpoints', { limit: '100' }, 'GET')).data as any[];
      const mine = eps.find(e => e.url === hook);
      if (action === 'status') return mine ? (have ? 'connected' : 'endpoint exists but secret not stored') : 'not connected';
      if (mine && have) return 'connected';
      if (mine) await st(key, 'webhook_endpoints/' + mine.id, undefined, 'DELETE'); // recreate to learn the secret
      const body = new URLSearchParams({ url: hook, description: 'Little Chick Nest website memberships' });
      EVENTS.forEach((e, i) => body.append(`enabled_events[${i}]`, e));
      const ep = await st(key, 'webhook_endpoints', body);
      await admin.from('web_private').upsert({ key: 'stripe_webhook_secret', value: ep.secret });
      return 'connected';
    });
    if (action === 'sync') {
      await step('sync', async () => {
        let n = 0, pend = 0, starting_after = '';
        for (let page = 0; page < 20; page++) {
          const params: Record<string, string> = { status: 'active', limit: '100', 'expand[0]': 'data.customer' }; if (starting_after) params.starting_after = starting_after;
          const r = await st(key, 'subscriptions', params, 'GET');
          for (const s of r.data) {
            starting_after = s.id;
            const pr = s.items?.data?.[0]?.price;
            if (!(pr?.lookup_key === 'lcn_premium_monthly' || (pr?.currency === 'gbp' && pr?.unit_amount === 599 && pr?.recurring?.interval === 'month'))) continue;
            const email = s.customer?.email; if (!email) continue;
            const end = s.current_period_end ?? s.items?.data?.[0]?.current_period_end;
            const row = { status: s.status, stripe_customer: s.customer.id, stripe_subscription: s.id, current_period_end: end ? new Date(end * 1000).toISOString() : null, cancel_at_period_end: !!s.cancel_at_period_end };
            const { data: uid } = await admin.rpc('web_user_by_email', { p_email: email });
            if (uid) { await admin.from('web_memberships').upsert({ user_id: uid, tier: 'premium', source: 'stripe', updated_at: new Date().toISOString(), ...row }); n++; }
            else { await admin.from('web_pending_members').upsert({ email: email.toLowerCase(), ...row }); pend++; }
          }
          if (!r.has_more) break;
        }
        return `${n} members linked, ${pend} waiting for their first login on the new site`;
      });
    }
  } catch (e) { out.error = (e as Error).message; }
  return json(out);
});
