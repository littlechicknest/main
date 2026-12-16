// Stripe billing portal (receipts, change card, cancel) for website subscribers.
import { admin, json, preflight, siteOf, st, StripeError, stripeKey } from '../_shared/web.ts';

const KEY = 'stripe_portal_config';

/** Our own portal settings, made once: the account's default belongs to the other business and may not allow cancelling. */
async function portalConfig(fresh = false): Promise<string> {
  if (!fresh) {
    const { data } = await admin.from('web_private').select('value').eq('key', KEY).maybeSingle();
    if (data?.value) return data.value;
  }
  const c = await st('billing_portal/configurations', {
    'business_profile[headline]': 'Little Chick Nest membership',
    'features[invoice_history][enabled]': 'true', 'features[payment_method_update][enabled]': 'true',
    'features[subscription_cancel][enabled]': 'true', 'features[subscription_cancel][mode]': 'at_period_end',
  });
  await admin.from('web_private').upsert({ key: KEY, value: c.id });
  return c.id;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    if (!stripeKey()) return json({ error: 'Payments are not set up yet.' }, 503);
    const { data: { user } } = await admin.auth.getUser((req.headers.get('Authorization') || '').replace('Bearer ', ''));
    if (!user) return json({ error: 'Please log in first.' }, 401);
    const body = await req.json().catch(() => ({}));
    const { data: m, error } = await admin.from('web_memberships').select('stripe_customer').eq('user_id', user.id).maybeSingle();
    if (error) throw error;
    if (!m?.stripe_customer) return json({ error: 'No billing details yet.' }, 404);

    const open = async (configuration: string) =>
      (await st('billing_portal/sessions', { customer: m.stripe_customer, return_url: `${siteOf(body.origin)}/membership-account`, configuration })).url;
    // the remembered settings can be gone (deleted in Stripe, or another Stripe account): make them again
    const url = await open(await portalConfig()).catch(async (e) => {
      if (e instanceof StripeError && /configuration/i.test(e.message)) return open(await portalConfig(true));
      throw e;
    });
    return json({ url });
  } catch (e) {
    console.error('web-portal', e instanceof Error ? e.message : e);
    return json({ error: 'Could not open billing. Please try again.' }, 500);
  }
});
