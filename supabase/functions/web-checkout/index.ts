// Website Premium subscription checkout (£5.99/month). Separate from the shop's functions.
// POST {origin}              -> {url}: where to send the visitor to pay
// POST {origin, check: true} -> {premium}: asks Stripe directly whether they have paid (used if the webhook is slow)
import { admin, json, PAID, preflight, premiumPrice, saveSubscription, siteOf, st, StripeError, stripeKey } from '../_shared/web.ts';

/** Customers are remembered; if one was deleted in Stripe, a new one is made instead of failing for ever. */
async function customerOf(user: { id: string; email?: string }, saved?: string | null): Promise<string> {
  if (saved) {
    const c = await st('customers/' + saved, undefined, 'GET').catch((e) => { if (e instanceof StripeError && e.code === 'resource_missing') return null; throw e; });
    if (c && !c.deleted) return c.id;
  }
  return (await st('customers', { email: user.email!, 'metadata[user_id]': user.id })).id;
}

type Sub = { status: string; metadata?: { user_id?: string }; latest_invoice?: { status?: string; hosted_invoice_url?: string } };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    if (!stripeKey()) return json({ error: 'Payments are not set up yet.' }, 503);
    const { data: { user } } = await admin.auth.getUser((req.headers.get('Authorization') || '').replace('Bearer ', ''));
    if (!user?.email) return json({ error: 'Please log in first.' }, 401);
    const body = await req.json().catch(() => ({}));
    const site = siteOf(body.origin);

    const { data: m, error } = await admin.from('web_memberships').select('*').eq('user_id', user.id).maybeSingle();
    if (error) throw error;
    if (body.check && !m?.stripe_customer) return json({ premium: false });
    const customer = await customerOf(user, m?.stripe_customer);
    if (customer !== m?.stripe_customer) {
      const { error: e } = await admin.from('web_memberships').upsert({ user_id: user.id, tier: m?.tier || 'free', status: m?.status || 'inactive', stripe_customer: customer, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
      if (e) throw e;
    }

    // already subscribed? never charge twice
    const all = (await st('subscriptions', { customer, status: 'all', limit: '20', 'expand[0]': 'data.latest_invoice' }, 'GET')).data as Sub[];
    const mine = all.filter((s) => s.metadata?.user_id === user.id);
    const paid = mine.find((s) => PAID.includes(s.status));
    if (paid) await saveSubscription(paid);
    if (body.check) return json({ premium: !!paid });
    if (paid) return json({ url: `${site}/membership-checkout/membership-confirmation` });

    // their card failed on a renewal: let them pay that open bill, which switches Premium back on
    const owing = mine.find((s) => ['past_due', 'unpaid'].includes(s.status) && s.latest_invoice?.status === 'open' && s.latest_invoice.hosted_invoice_url);
    if (owing) return json({ url: owing.latest_invoice!.hosted_invoice_url });

    const price = await premiumPrice();
    const s = await st('checkout/sessions', {
      mode: 'subscription', customer, 'line_items[0][price]': price.id, 'line_items[0][quantity]': '1',
      success_url: `${site}/membership-checkout/membership-confirmation?session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${site}/membership`,
      client_reference_id: user.id, 'metadata[user_id]': user.id, 'subscription_data[metadata][user_id]': user.id, allow_promotion_codes: 'true',
    });
    return json({ url: s.url });
  } catch (e) {
    console.error('web-checkout', e instanceof Error ? e.message : e);
    return json({ error: 'Could not start the payment. You have not been charged. Please try again in a moment.' }, 500);
  }
});
