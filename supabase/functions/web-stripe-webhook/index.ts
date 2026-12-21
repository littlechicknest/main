// Stripe -> website memberships + their history. Only handles Premium subscriptions; the shop's own webhook is separate.
// Events can arrive late, twice or out of order, so the current subscription is always read back from Stripe.
// deno-lint-ignore-file no-explicit-any
import { admin, rpc, saveSubscription, st, StripeError, ticket } from '../_shared/web.ts';

const enc = new TextEncoder();
async function verify(payload: string, header: string, secret: string) {
  const parts = header.split(',').map((p) => p.trim());
  const t = parts.find((p) => p.startsWith('t='))?.slice(2);
  const sigs = parts.filter((p) => p.startsWith('v1=')).map((p) => p.slice(3)).filter((s) => /^[0-9a-f]{64}$/.test(s));
  if (!t || !(Math.abs(Date.now() / 1000 - Number(t)) <= 300)) return false;
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  for (const s of sigs) {
    if (await crypto.subtle.verify('HMAC', k, Uint8Array.from(s.match(/../g)!, (x) => parseInt(x, 16)), enc.encode(`${t}.${payload}`))) return true;
  }
  return false;
}

const cancelling = (s: any) => !!(s.cancel_at_period_end || s.cancel_at);
const WHY: Record<string, string> = { payment_failed: 'Card payment kept failing', cancellation_requested: 'Cancelled', payment_disputed: 'Payment disputed' };

/** What this event means for the history, if anything. */
function story(type: string, o: any, prev: any): { kind: string; amount?: number; currency?: string; detail?: string } | null {
  if (type === 'checkout.session.completed') return { kind: 'joined', amount: (o.amount_total ?? 0) / 100, currency: o.currency };
  if (type === 'invoice.paid' && o.billing_reason === 'subscription_cycle') return { kind: 'renewed', amount: (o.amount_paid ?? 0) / 100, currency: o.currency };
  if (type === 'invoice.payment_failed' && o.billing_reason === 'subscription_cycle') return { kind: 'payment_failed', amount: (o.amount_due ?? 0) / 100, currency: o.currency };
  if (type === 'customer.subscription.deleted') return { kind: 'ended', detail: WHY[o.cancellation_details?.reason] ?? '' };
  if (type === 'customer.subscription.updated' && prev && ('cancel_at_period_end' in prev || 'cancel_at' in prev)) {
    const now = cancelling(o), before = cancelling({ ...o, ...prev });
    const why = o.cancellation_details;
    if (now && !before) return { kind: 'cancel_requested', detail: [why?.feedback?.replaceAll('_', ' '), why?.comment].filter(Boolean).join(': ').slice(0, 500) };
    if (!now && before) return { kind: 'cancel_undone' };
  }
  return null;
}

/** The exact payment behind an invoice, so a refund or dispute of it later takes back its own reward. Null = the key may not read it: the reward gets a note for the admin. */
async function chargeOf(invoice: any): Promise<any> {
  const id = (x: any) => (typeof x === 'string' ? x : x?.id);
  try {
    if (invoice.charge) return await st('charges/' + id(invoice.charge), undefined, 'GET');
    const pi = id(invoice.payment_intent) ?? // newer Stripe versions keep it in a list of its own
      id((await st('invoice_payments', { invoice: invoice.id, limit: '20' }, 'GET')).data.find((p: any) => p.status === 'paid')?.payment?.payment_intent);
    return pi ? (await st('charges', { payment_intent: pi, limit: '20' }, 'GET')).data.find((c: any) => c.paid) ?? null : null;
  } catch (e) {
    if (e instanceof StripeError && e.status < 500 && e.status !== 429) { console.error('payment not read', e.message); return null; }
    throw e;
  }
}

async function handle(ev: any): Promise<string> {
  const o = ev.data.object;
  if (ev.type === 'charge.refunded' || ev.type === 'charge.dispute.created') { // only matters when that payment earned the inviter a reward
    const id = (x: any) => (typeof x === 'string' ? x : x?.id), why = ev.type === 'charge.refunded' ? 'Payment refunded' : 'Payment disputed';
    // shop commission is kept under the payment's pi_ number. A refunded shop order is seen by the database itself, a disputed one only here
    const ids = ev.type === 'charge.refunded' ? [o.id] : [id(o.charge), id(o.payment_intent)].filter(Boolean);
    let n = 0;
    for (const p_charge of ids) n += await rpc<number>('web_affiliate_refunded', { p_charge, p_why: why });
    return n ? 'affiliate reward taken back' : 'no affiliate reward';
  }
  const ref = ev.type.startsWith('customer.subscription.') ? o.id
    : ev.type === 'checkout.session.completed' ? (o.mode === 'subscription' ? o.subscription : null)
    : ev.type.startsWith('invoice.') ? o.subscription ?? o.parent?.subscription_details?.subscription : null; // moved in newer Stripe versions
  if (!ref) return 'skipped';
  const paid = ev.type === 'invoice.paid' && o.amount_paid > 0 ? { at: o.status_transitions?.paid_at ?? ev.created, amount: o.amount_paid / 100 } : undefined;
  let sub: any, who: Awaited<ReturnType<typeof saveSubscription>> = null;
  for (let i = 0; ; i++) {
    const t = await ticket();
    sub = await st(`subscriptions/${typeof ref === 'string' ? ref : ref.id}`, undefined, 'GET');
    who = await saveSubscription(sub, t, paid);
    if (!who) return 'not ours';
    // somebody with a higher ticket was faster and may have seen an older answer: read it once more
    const { data: m, error } = await admin.from('web_memberships').select('stripe_subscription,stripe_ticket').eq('user_id', who.user_id).maybeSingle();
    if (error) throw error;
    if (!m || m.stripe_subscription !== sub.id || m.stripe_ticket <= t) break;
    if (i === 4) throw new Error('others keep saving this subscription'); // Stripe sends it again later
  }
  const s = story(ev.type, o, ev.data.previous_attributes);
  if (s) {
    const { error } = await admin.from('web_subscription_events')
      .upsert({ id: ev.id, ...who, ...s, stripe_subscription: sub.id, at: new Date(ev.created * 1000).toISOString() }, { onConflict: 'id', ignoreDuplicates: true });
    if (error) throw error;
  }
  // last, so Premium and the history are already saved. Safe to repeat: each invoice counts once. Which programme and how much: the database decides.
  if (paid) {
    const charge = await chargeOf(o);
    console.log('affiliate', await rpc('web_affiliate_paid', { p_user: who.user_id, p_tx: o.id, p_paid_at: new Date(paid.at * 1000).toISOString(), p_amount: paid.amount, p_charge: charge?.id ?? null }));
    if (charge?.amount_refunded > 0 || charge?.disputed) await rpc('web_affiliate_refunded', { p_charge: charge.id, p_why: 'Payment refunded or disputed' });
  }
  return s?.kind ?? 'saved';
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const payload = await req.text();
  const { data: sec, error } = await admin.from('web_private').select('value').eq('key', 'stripe_webhook_secret').maybeSingle();
  if (error) return new Response('try again', { status: 500 });
  if (!sec?.value || !(await verify(payload, req.headers.get('stripe-signature') || '', sec.value))) return new Response('bad signature', { status: 400 });
  const ev = JSON.parse(payload);
  try {
    console.log(ev.type, await handle(ev));
    return new Response('ok');
  } catch (e) {
    console.error('web-stripe-webhook', ev.type, e instanceof Error ? e.message : e);
    return new Response('error', { status: 500 }); // Stripe tries again for up to 3 days
  }
});
