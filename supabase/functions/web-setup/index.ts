// Admin only: connects Stripe to the website, re-reads subscriptions, and tests the whole payment chain without charging anyone.
// POST {action: 'status' | 'init' | 'sync' | 'test'}   ('test' may carry user_id: an account without Premium to switch on and off)
// deno-lint-ignore-file no-explicit-any
import { admin, isOurs, json, LOOKUP, PAID, preflight, premiumPrice, saveSubscription, st, stripeKey, UUID } from '../_shared/web.ts';

const EVENTS = ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'invoice.paid', 'invoice.payment_failed'];
const SHOP_EVENTS = ['checkout.session.completed', 'checkout.session.expired', 'charge.refunded'];
const FUNCTIONS = `${Deno.env.get('SUPABASE_URL')}/functions/v1/`;

async function allowed(bearer: string): Promise<boolean> {
  const { data: cron } = await admin.rpc('internal_secret', { p_name: 'cron_secret' }); // the owner can run it from SQL
  if (cron && bearer === cron) return true;
  const { data: { user } } = await admin.auth.getUser(bearer);
  if (!user) return false;
  const { data: p } = await admin.from('profiles').select('role').eq('id', user.id).maybeSingle();
  return p?.role === 'admin';
}

const endpoint = async (name: string) => ((await st('webhook_endpoints', { limit: '100' }, 'GET')).data as any[]).find((e) => e.url === FUNCTIONS + name);
const problem = (e: any, need: string[]) => !e ? 'not connected' : e.status !== 'enabled' ? 'switched off in Stripe'
  : !e.enabled_events.includes('*') && need.some((x) => !e.enabled_events.includes(x)) ? 'missing some events' : '';

async function connect(create: boolean): Promise<string> {
  const mine = await endpoint('web-stripe-webhook');
  const { data: have } = await admin.from('web_private').select('key').eq('key', 'stripe_webhook_secret').maybeSingle();
  const bad = problem(mine, EVENTS) || (have ? '' : 'secret not stored');
  if (!bad) return 'connected';
  if (!create) return bad;
  const body = new URLSearchParams({ url: FUNCTIONS + 'web-stripe-webhook', description: 'Little Chick Nest website memberships' });
  EVENTS.forEach((e, i) => body.append(`enabled_events[${i}]`, e));
  const ep = await st('webhook_endpoints', body); // Stripe shows the secret only once, so a broken connection is replaced
  const { error } = await admin.from('web_private').upsert({ key: 'stripe_webhook_secret', value: ep.secret });
  if (error) throw error;
  if (mine) await st('webhook_endpoints/' + mine.id, undefined, 'DELETE');
  return 'connected';
}

async function sync(): Promise<string> {
  const price = await premiumPrice();
  const all: any[] = [];
  for (let after = '', more = true; more;) {
    const r = await st('subscriptions', { price: price.id, status: 'all', limit: '100', ...(after && { starting_after: after }) }, 'GET');
    all.push(...r.data);
    after = r.data.at(-1)?.id ?? '';
    more = r.has_more && !!after;
  }
  let n = 0;
  for (const s of all.reverse()) if (isOurs(s) && await saveSubscription(s)) n++; // oldest first: a person's newest one wins
  return `${n} checked`;
}

/** A free trial with no card goes through the real Stripe webhook and is cancelled again. Nobody is charged. */
async function roundTrip(userId: string): Promise<string> {
  const status = async () => (await admin.from('web_memberships').select('status').eq('user_id', userId).maybeSingle()).data?.status as string | undefined;
  if (PAID.includes(await status() ?? '')) return 'skipped: that account already has Premium';
  const until = async (want: string) => {
    for (let i = 0; i < 25; i++) {
      if (await status() === want) return true;
      await new Promise((r) => setTimeout(r, 1000));
    }
    return false;
  };
  const price = await premiumPrice();
  const c = await st('customers', { description: 'Payment test (safe to delete)', 'metadata[user_id]': userId });
  try {
    const sub = await st('subscriptions', { customer: c.id, 'items[0][price]': price.id, trial_period_days: '1', 'metadata[user_id]': userId });
    const on = await until('trialing');
    await st('subscriptions/' + sub.id, { cancel_at_period_end: 'true' });
    await st('subscriptions/' + sub.id, undefined, 'DELETE');
    const off = await until('canceled');
    return on && off ? 'OK' : `FAILED: Premium ${on ? 'switched on' : 'did not switch on'}, ${off ? 'switched off' : 'did not switch off'}`;
  } finally {
    await st('customers/' + c.id, undefined, 'DELETE').catch((e) => console.error('test customer', e.message)); // also ends its subscription
  }
}

/** Makes a real payment page and closes it again, unpaid. */
async function payPage(params: Record<string, string>): Promise<string> {
  const s = await st('checkout/sessions', { 'line_items[0][quantity]': '1', success_url: 'https://littlechicknest.com/', ...params });
  await st(`checkout/sessions/${s.id}/expire`, {});
  return s.url ? 'OK' : 'FAILED';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!(await allowed((req.headers.get('Authorization') || '').replace('Bearer ', '')))) return json({ error: 'Admins only.' }, 403);
  const { action = 'status', user_id } = await req.json().catch(() => ({}));
  const key = stripeKey();
  const out: Record<string, unknown> = { 'Stripe key': key ? (/_live_/.test(key) ? 'OK (live)' : 'TEST KEY: no real money') : 'missing' };
  if (!key) return json(out);
  const step = async (name: string, fn: () => Promise<unknown>) => { try { out[name] = await fn(); } catch (e) { out[name] = 'ERROR: ' + (e as Error).message.slice(0, 300); } };

  await step('Premium price', async () => {
    const p = action === 'status' ? (await st('prices', { 'lookup_keys[]': LOOKUP, active: 'true' }, 'GET')).data?.[0] : await premiumPrice();
    return p ? `OK (${p.unit_amount / 100} ${p.currency.toUpperCase()} a ${p.recurring?.interval})` : 'not created yet';
  });
  await step('Premium payment messages', () => connect(action === 'init'));
  await step('Shop payment messages', async () => problem(await endpoint('stripe-webhook'), SHOP_EVENTS) || 'connected');
  if (action === 'sync') await step('Subscriptions', sync);
  if (action === 'test') {
    await step('Stripe account', async () => {
      const a = await st('account', undefined, 'GET');
      return `taking payments: ${a.charges_enabled ? 'OK' : 'NO, finish the account setup in Stripe'}; payouts to your bank: ${a.payouts_enabled ? 'OK' : 'NOT SWITCHED ON'}`;
    });
    await step('Premium payment page', async () => payPage({ mode: 'subscription', 'line_items[0][price]': (await premiumPrice()).id }));
    for (const currency of ['gbp', 'eur', 'usd']) {
      await step(`Shop payment page in ${currency.toUpperCase()}`, () => payPage({
        mode: 'payment', 'line_items[0][price_data][currency]': currency, 'line_items[0][price_data][unit_amount]': '500', 'line_items[0][price_data][product_data][name]': 'Payment test',
      }));
    }
    if (UUID.test(user_id ?? '')) await step('Premium switches on and off', () => roundTrip(user_id));
  }
  return json(out);
});
