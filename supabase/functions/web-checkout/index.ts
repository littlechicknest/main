// Website Premium subscription checkout (£5.99/month). Separate from the shop's functions.
// POST {origin}              -> {url}: where to send the visitor to pay
// POST {origin, check: true} -> {premium}: asks Stripe directly whether they have paid (used if the webhook is slow)
import { admin, json, NO_REFUNDS, PAID, preflight, premiumPrice, rpc, saveSubscription, siteOf, st, StripeError, stripeKey, ticket } from '../_shared/web.ts';

/** Customers are remembered; if one was deleted in Stripe, a new one is made instead of failing for ever. */
async function customerOf(user: { id: string; email?: string }, saved?: string | null): Promise<string> {
  if (saved) {
    const c = await st('customers/' + saved, undefined, 'GET').catch((e) => { if (e instanceof StripeError && e.code === 'resource_missing') return null; throw e; });
    if (c && !c.deleted) return c.id;
  }
  return (await st('customers', { email: user.email!, 'metadata[user_id]': user.id })).id;
}

type Sub = { status: string; metadata?: { user_id?: string }; latest_invoice?: { status?: string; hosted_invoice_url?: string } };
type Page = { id: string; url?: string; mode: string; success_url?: string; expires_at: number; metadata?: { user_id?: string; price?: string } };

/** This person's website subscriptions. One that is paid for is saved on the way, so Premium opens even if Stripe's message is late. */
async function subscriptions(userId: string, customer: string) {
  const t = await ticket();
  const all = (await st('subscriptions', { customer, status: 'all', limit: '20', 'expand[0]': 'data.latest_invoice' }, 'GET')).data as Sub[];
  const mine = all.filter((s) => s.metadata?.user_id === userId);
  const paid = mine.find((s) => PAID.includes(s.status));
  if (paid) await saveSubscription(paid, t);
  return { mine, paid };
}

/** Where this person goes to pay. Runs for one person at a time, so two tabs can never become two subscriptions. */
async function payUrl(user: { id: string; email?: string }, site: string): Promise<string> {
  const { data: m, error } = await admin.from('web_memberships').select('stripe_customer').eq('user_id', user.id).maybeSingle();
  if (error) throw error;
  const customer = await customerOf(user, m?.stripe_customer);
  if (customer !== m?.stripe_customer) {
    const { error: e } = await admin.from('web_memberships').update({ stripe_customer: customer, updated_at: new Date().toISOString() }).eq('user_id', user.id);
    if (e) throw e;
  }

  // a payment page that is still open is used again; one that no longer fits is closed. This comes before the check for
  // subscriptions: a page paid in the meantime then shows up there.
  const price = await premiumPrice();
  const open = ((await st('checkout/sessions', { customer, status: 'open', limit: '20' }, 'GET')).data as Page[]).filter((p) => p.mode === 'subscription' && p.metadata?.user_id === user.id);
  const same = open.find((p) => p.url && p.success_url?.startsWith(site + '/') && p.metadata?.price === price.id && p.expires_at > Date.now() / 1000 + 900);
  for (const p of open) {
    if (p === same) continue;
    await st(`checkout/sessions/${p.id}/expire`, {}).catch(async (e) => { // fine if it was just paid or closed, but never leave two pages open
      if (!(e instanceof StripeError) || (await st('checkout/sessions/' + p.id, undefined, 'GET')).status === 'open') throw e;
    });
  }

  const { mine, paid } = await subscriptions(user.id, customer);
  if (paid) return `${site}/membership-checkout/membership-confirmation`; // never charge twice
  // their card failed on a renewal: let them pay that open bill, which switches Premium back on
  const owing = mine.find((s) => ['past_due', 'unpaid'].includes(s.status) && s.latest_invoice?.status === 'open' && s.latest_invoice.hosted_invoice_url);
  if (owing) return owing.latest_invoice!.hosted_invoice_url!;
  if (same) return same.url!;

  const s = await st('checkout/sessions', {
    mode: 'subscription', customer, 'line_items[0][price]': price.id, 'line_items[0][quantity]': '1',
    success_url: `${site}/membership-checkout/membership-confirmation?session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${site}/membership`,
    client_reference_id: user.id, 'metadata[user_id]': user.id, 'metadata[price]': price.id, 'subscription_data[metadata][user_id]': user.id, allow_promotion_codes: 'true',
    'custom_text[submit][message]': NO_REFUNDS,
  });
  return s.url;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    if (!stripeKey()) return json({ error: 'Payments are not set up yet.' }, 503);
    const { data: { user } } = await admin.auth.getUser((req.headers.get('Authorization') || '').replace('Bearer ', ''));
    if (!user?.email) return json({ error: 'Please log in first.' }, 401);
    const body = await req.json().catch(() => ({}));

    if (body.check) {
      const { data: m, error } = await admin.from('web_memberships').select('stripe_customer').eq('user_id', user.id).maybeSingle();
      if (error) throw error;
      return json({ premium: !!m?.stripe_customer && !!(await subscriptions(user.id, m.stripe_customer)).paid });
    }

    // the invite programme counts first payments per IP address. Cloudflare sets this header itself, a visitor can't make it up
    const ip = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-real-ip');
    if (ip) await rpc('web_saw_ip', { p_user: user.id, p_ip: ip }).catch((e) => console.error('ip not saved', e.message)); // never in the way of a payment

    let key: string | null = null;
    for (let i = 0; i < 20 && !(key = await rpc<string | null>('web_checkout_lock', { p_user: user.id })); i++) await new Promise((r) => setTimeout(r, 700));
    if (!key) return json({ error: 'Your payment page is already opening in another tab. Please wait a moment and try again.' }, 409);
    try {
      return json({ url: await payUrl(user, siteOf(body.origin)) });
    } finally {
      await rpc('web_checkout_unlock', { p_user: user.id, p_key: key }).catch((e) => console.error('unlock', e.message)); // ends by itself after 3 minutes
    }
  } catch (e) {
    console.error('web-checkout', e instanceof Error ? e.message : e);
    return json({ error: 'Could not start the payment. Please try again in a moment.' }, 500);
  }
});
