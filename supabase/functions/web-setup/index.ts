// Admin only: connects Stripe to the website, re-reads subscriptions, and tests the whole payment chain without charging anyone.
// POST {action: 'status' | 'init' | 'sync' | 'test'}   ('test' may carry user_id: an account without Premium to switch on and off)
// deno-lint-ignore-file no-explicit-any
import { admin, isOurs, json, LOOKUP, NO_REFUNDS, PAID, PORTAL_KEY, portalConfig, preflight, premiumPrice, saveSubscription, st, StripeError, stripeKey, ticket, UUID } from '../_shared/web.ts';

const EVENTS = ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'invoice.paid', 'invoice.payment_failed', 'charge.refunded', 'charge.dispute.created'];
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
  const { data: kept } = await admin.from('web_private').select('key,value').in('key', ['stripe_webhook_secret', 'stripe_webhook_endpoint']);
  const have = (key: string) => kept?.find((k) => k.key === key)?.value;
  const bad = problem(mine, EVENTS) || (!have('stripe_webhook_secret') ? 'secret not stored' : have('stripe_webhook_endpoint') !== mine.id ? 'not connected: press "Connect Stripe again"' : ''); // the stored secret must be this connection's own
  if (!bad) return 'connected';
  if (!create) return bad;
  const body = new URLSearchParams({ url: FUNCTIONS + 'web-stripe-webhook', description: 'Little Chick Nest website memberships' });
  EVENTS.forEach((e, i) => body.append(`enabled_events[${i}]`, e));
  const ep = await st('webhook_endpoints', body); // Stripe shows the secret only once, so a broken connection is replaced
  const { error } = await admin.from('web_private').upsert([{ key: 'stripe_webhook_secret', value: ep.secret }, { key: 'stripe_webhook_endpoint', value: ep.id }]);
  if (error) throw error;
  if (mine) await st('webhook_endpoints/' + mine.id, undefined, 'DELETE');
  return 'connected';
}

async function sync(): Promise<string> {
  const t = await ticket(); // one ticket for the whole list: anything Stripe tells us meanwhile is newer
  const price = await premiumPrice();
  const all: any[] = [];
  for (let after = '', more = true; more;) {
    const r = await st('subscriptions', { price: price.id, status: 'all', limit: '100', ...(after && { starting_after: after }) }, 'GET');
    all.push(...r.data);
    after = r.data.at(-1)?.id ?? '';
    more = r.has_more && !!after;
  }
  let n = 0;
  for (const s of all.reverse()) if (isOurs(s) && await saveSubscription(s, t)) n++;
  return `${n} checked`;
}

/** A free trial with no card goes through the real Stripe webhook and is cancelled again. Nobody is charged. */
async function roundTrip(userId: string): Promise<string> {
  const row = async () => (await admin.from('web_memberships').select('status,stripe_customer').eq('user_id', userId).maybeSingle()).data;
  const status = async () => (await row())?.status as string | undefined;
  const before = await row();
  if (PAID.includes(before?.status ?? '')) return 'skipped: that account has Premium';
  if (before?.stripe_customer) { // a customer left over from an earlier test was deleted in Stripe; a real one still exists
    const old = await st('customers/' + before.stripe_customer, undefined, 'GET').catch((e) => { if (e instanceof StripeError && e.code === 'resource_missing') return { deleted: true }; throw e; });
    if (!old.deleted) return 'skipped: that account has real billing details';
  }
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

/** What members do later (stop Premium, open their bills), on a customer made for this test: no account of ours is touched and nobody is charged. */
async function memberTools(): Promise<string> {
  const c = await st('customers', { description: 'Payment test (safe to delete)' });
  try {
    const sub = await st('subscriptions', { customer: c.id, 'items[0][price]': (await premiumPrice()).id, trial_period_days: '1' });
    const stop = await st('subscriptions/' + sub.id, { cancel_at_period_end: 'true' });
    const undo = await st('subscriptions/' + sub.id, { cancel_at_period_end: 'false' });
    const { data: cfg } = await admin.from('web_private').select('value').eq('key', PORTAL_KEY).maybeSingle();
    const portal = await st('billing_portal/sessions', { customer: c.id, return_url: 'https://littlechicknest.com/', configuration: cfg?.value ?? await portalConfig() });
    const end = await st('subscriptions/' + sub.id, undefined, 'DELETE');
    return stop.cancel_at_period_end && !undo.cancel_at_period_end && portal.url && end.status === 'canceled' ? 'OK' : 'FAILED';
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
    await step('Premium payment page', async () => payPage({ mode: 'subscription', 'line_items[0][price]': (await premiumPrice()).id, 'custom_text[submit][message]': NO_REFUNDS }));
    for (const currency of ['gbp', 'eur', 'usd']) {
      await step(`Shop payment page in ${currency.toUpperCase()}`, () => payPage({
        mode: 'payment', 'line_items[0][price_data][currency]': currency, 'line_items[0][price_data][unit_amount]': '500', 'line_items[0][price_data][product_data][name]': 'Payment test',
      }));
    }
    await step('Cancelling and the billing page', memberTools);
    await step('Affiliate checks (cards and refunds)', async () => {
      await st('charges', { limit: '1' }, 'GET');
      const last = (await st('invoices', { limit: '1' }, 'GET')).data[0];
      if (!last || !('payment_intent' in last)) await st('invoice_payments', { limit: '1' }, 'GET'); // where newer Stripe versions keep it
      return 'OK';
    });
    if (UUID.test(user_id ?? '')) await step('Premium switches on and off', () => roundTrip(user_id));
  }
  return json(out);
});
