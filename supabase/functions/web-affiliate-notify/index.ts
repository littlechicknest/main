// Payout messages. The database calls this (with the cron secret) when an affiliate asks for a payout and when the admin has handled it.
// Email needs RESEND_API_KEY and EMAIL_FROM, Telegram needs TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID. Without them nothing is sent:
// the admin panel still shows the request, and the affiliate still sees the answer on their account page.
import { admin, json, UUID } from '../_shared/web.ts';

const env = (k: string) => Deno.env.get(k)?.trim() || '';
const post = async (url: string, body: unknown, headers: Record<string, string> = {}) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`${new URL(url).hostname} answered ${r.status}`);
  return 'sent';
};
const email = (to: string, subject: string, text: string) => !env('RESEND_API_KEY') || !env('EMAIL_FROM') ? Promise.resolve('not set up')
  : post('https://api.resend.com/emails', { from: env('EMAIL_FROM'), to, subject, text }, { Authorization: `Bearer ${env('RESEND_API_KEY')}` });
const telegram = (text: string) => !env('TELEGRAM_BOT_TOKEN') || !env('TELEGRAM_CHAT_ID') ? Promise.resolve('not set up')
  : post(`https://api.telegram.org/bot${env('TELEGRAM_BOT_TOKEN')}/sendMessage`, { chat_id: env('TELEGRAM_CHAT_ID'), text });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const { data: secret } = await admin.rpc('internal_secret', { p_name: 'cron_secret' });
  if (!secret || req.headers.get('Authorization') !== `Bearer ${secret}`) return json({ error: 'Not allowed' }, 403);
  const { id, status } = await req.json().catch(() => ({}));
  if (!UUID.test(id ?? '')) return json({ error: 'Which payout?' }, 400);
  const { data: p, error } = await admin.from('web_affiliate_payouts').select('email,amount_gbp,method,destination,status,admin_note').eq('id', id).maybeSingle();
  if (error || !p) return json({ error: 'Payout not found' }, 404);

  const money = `£${Number(p.amount_gbp).toFixed(2)}`, via = p.method === 'paypal' ? 'PayPal' : 'Stripe';
  const jobs: Record<string, Promise<string>> = {};
  const now = status ?? p.status; // what happened when the message was asked for
  if (now === 'pending') {
    const text = `Affiliate payout request: ${p.email} asked for ${money} by ${via}.\n\nCheck it and pay: https://littlechicknest.com/panel-admin/#/affiliates`;
    jobs.email = email(env('ADMIN_EMAIL') || 'littlechicknest@gmail.com', `Affiliate payout request: ${money}`, text);
    jobs.telegram = telegram(text);
  } else if (now === 'paid') {
    jobs.email = email(p.email, `We have sent your ${money}`, `Hello,\n\nWe have sent your affiliate payout of ${money} by ${via} to ${p.destination}.${p.admin_note ? `\nReference: ${p.admin_note}` : ''}\n\nThank you for telling people about our hens!\nLittle Chick Nest`);
  } else {
    jobs.email = email(p.email, 'About your affiliate payout', `Hello,\n\nWe could not send your affiliate payout of ${money}.${p.admin_note ? `\nReason: ${p.admin_note}` : ''}\nThe money is back in your affiliate balance. Please reply to littlechicknest@gmail.com if you have a question.\n\nLittle Chick Nest`);
  }
  return json(Object.fromEntries(await Promise.all(Object.entries(jobs).map(async ([k, job]) => [k, await job.catch((e) => { console.error('payout message', k, e.message); return 'failed'; })]))));
});
