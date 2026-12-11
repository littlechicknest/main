// Stripe -> website memberships. Only handles Premium subscription events; the shop's own webhook is separate and untouched.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const enc = new TextEncoder();

function stripeKey(): string | null {
  const vals = Object.values(Deno.env.toObject()).filter(v => /^[sr]k_(live|test)_/.test(v));
  return vals.find(v => /_live_/.test(v)) || vals[0] || null;
}
async function stGet(path: string) {
  const r = await fetch('https://api.stripe.com/v1/' + path, { headers: { Authorization: `Bearer ${stripeKey()}` } });
  const j = await r.json(); if (!r.ok) throw new Error(j?.error?.message || 'Stripe error'); return j;
}

async function verify(payload: string, header: string, secret: string) {
  const parts = Object.fromEntries(header.split(',').map(p => p.split('=') as [string, string]));
  const t = parts.t; const sig = header.split(',').filter(p => p.startsWith('v1=')).map(p => p.slice(3));
  if (!t || !sig.length || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(`${t}.${payload}`)));
  const hex = [...mac].map(b => b.toString(16).padStart(2, '0')).join('');
  return sig.some(s => s === hex);
}

const isOurs = (sub: any) => {
  if (sub.metadata?.user_id) return true;
  const p = sub.items?.data?.[0]?.price;
  return p?.lookup_key === 'lcn_premium_monthly' || (p?.currency === 'gbp' && p?.unit_amount === 599 && p?.recurring?.interval === 'month');
};

async function syncSubscription(sub: any) {
  if (!isOurs(sub)) return 'ignored';
  const end = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
  const row = {
    tier: 'premium', status: sub.status, stripe_customer: sub.customer, stripe_subscription: sub.id,
    current_period_end: end ? new Date(end * 1000).toISOString() : null, cancel_at_period_end: !!sub.cancel_at_period_end, updated_at: new Date().toISOString(),
  };
  let uid: string | null = sub.metadata?.user_id || null;
  if (!uid) { const { data } = await admin.from('web_memberships').select('user_id').eq('stripe_customer', sub.customer).maybeSingle(); uid = data?.user_id || null; }
  let email: string | null = null;
  if (!uid) {
    const c = await stGet(`customers/${sub.customer}`); email = c.email || null;
    if (email) { const { data } = await admin.rpc('web_user_by_email', { p_email: email }); uid = data || null; }
  }
  if (uid) {
    // access ends by itself: web_tier() needs status active/trialing, or a period end in the future
    const { error } = await admin.from('web_memberships').upsert({ user_id: uid, ...row, source: 'stripe' }, { onConflict: 'user_id' });
    if (error) throw error;
    return 'member ' + uid;
  }
  if (email) {
    await admin.from('web_pending_members').upsert({ email: email.toLowerCase(), stripe_customer: sub.customer, stripe_subscription: sub.id, status: sub.status, current_period_end: row.current_period_end, cancel_at_period_end: row.cancel_at_period_end });
    return 'pending ' + email;
  }
  return 'no user';
}

Deno.serve(async req => {
  const payload = await req.text();
  const { data: sec } = await admin.from('web_private').select('value').eq('key', 'stripe_webhook_secret').maybeSingle();
  if (!sec?.value || !(await verify(payload, req.headers.get('stripe-signature') || '', sec.value))) return new Response('bad signature', { status: 400 });
  const ev = JSON.parse(payload);
  try {
    const o = ev.data.object;
    let res = 'skipped';
    if (ev.type === 'checkout.session.completed' && o.mode === 'subscription' && o.subscription) res = await syncSubscription(await stGet(`subscriptions/${o.subscription}`));
    else if (/^customer\.subscription\.(created|updated|deleted)$/.test(ev.type)) res = await syncSubscription(o);
    else if (/^invoice\.(paid|payment_failed|payment_succeeded)$/.test(ev.type) && o.subscription) res = await syncSubscription(await stGet(`subscriptions/${o.subscription}`));
    console.log(ev.type, res);
    return new Response('ok');
  } catch (e) {
    console.error('web-stripe-webhook', ev.type, e);
    return new Response('error', { status: 500 }); // Stripe will retry
  }
});
