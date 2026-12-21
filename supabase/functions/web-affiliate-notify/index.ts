// Payout emails. The database calls this (with the cron secret) when an affiliate asks for a payout, and when the admin marks it as paid or refuses it.
// An admin can also call it with {test: true} (from Admin > Affiliates) to check that emails work.
// Email works with EITHER a Gmail account (GMAIL_USER + GMAIL_APP_PASSWORD, an app password from myaccount.google.com/apppasswords)
// OR Resend (RESEND_API_KEY + EMAIL_FROM). Telegram is optional (TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID). ADMIN_EMAIL changes who gets the requests.
// Without them nothing is sent: the admin panel still shows the request, and the affiliate still sees the answer on their account page.
import { admin, json, preflight, UUID } from '../_shared/web.ts';

const VIA: Record<string, string> = { paypal: 'PayPal', stripe: 'Stripe', payoneer: 'Payoneer', bank: 'bank transfer', card: 'card payout' };
const env = (k: string) => Deno.env.get(k)?.trim() || '';
const ADMIN_EMAIL = () => env('ADMIN_EMAIL') || 'littlechicknest@gmail.com';
const post = async (url: string, body: unknown, headers: Record<string, string> = {}) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`${new URL(url).hostname} answered ${r.status}`);
  return 'sent';
};

async function gmail(to: string, subject: string, text: string): Promise<string> {
  const { default: nodemailer } = await import('npm:nodemailer@6.9.16');
  const user = env('GMAIL_USER'), pass = env('GMAIL_APP_PASSWORD').replace(/\s+/g, ''); // Google shows the app password in groups of 4
  const t = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass }, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 20_000 });
  await t.sendMail({ from: `"Little Chick Nest" <${user}>`, replyTo: ADMIN_EMAIL(), to, subject, text });
  return 'sent';
}
const email = (to: string, subject: string, text: string): Promise<string> =>
  env('GMAIL_USER') && env('GMAIL_APP_PASSWORD') ? gmail(to, subject, text)
  : env('RESEND_API_KEY') && env('EMAIL_FROM') ? post('https://api.resend.com/emails', { from: env('EMAIL_FROM'), to, subject, text, reply_to: ADMIN_EMAIL() }, { Authorization: `Bearer ${env('RESEND_API_KEY')}` })
  : Promise.resolve('not set up');
const telegram = (text: string) => !env('TELEGRAM_BOT_TOKEN') || !env('TELEGRAM_CHAT_ID') ? Promise.resolve('not set up')
  : post(`https://api.telegram.org/bot${env('TELEGRAM_BOT_TOKEN')}/sendMessage`, { chat_id: env('TELEGRAM_CHAT_ID'), text });

async function isAdmin(bearer: string): Promise<boolean> {
  const { data: { user } } = await admin.auth.getUser(bearer);
  if (!user) return false;
  const { data: p } = await admin.from('profiles').select('role').eq('id', user.id).maybeSingle();
  return p?.role === 'admin';
}
const settle = async (jobs: Record<string, Promise<string>>) => Object.fromEntries(await Promise.all(Object.entries(jobs).map(async ([k, job]) =>
  [k, await job.catch((e) => { console.error('payout message', k, e?.message); return 'failed'; })])));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const bearer = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
  const body = await req.json().catch(() => ({}));

  if (body.test === true) { // Admin > Affiliates > "Send me a test email"
    if (!bearer || !(await isAdmin(bearer))) return json({ error: 'Please log in as an admin.' }, 403);
    const to = ADMIN_EMAIL();
    let why = '';
    const email_ = await email(to, 'Test email from your website', 'Hello,\n\nEmails from littlechicknest.com work. You will get one like this when somebody asks for their affiliate money.\n\nLittle Chick Nest')
      .catch((e) => { why = String(e?.message || e).slice(0, 200); console.error('test email', why); return 'failed'; });
    return json({ email: email_, to, why });
  }

  const { data: secret } = await admin.rpc('internal_secret', { p_name: 'cron_secret' });
  if (!secret || bearer !== secret) return json({ error: 'Not allowed' }, 403);
  const { id, status } = body;
  if (!UUID.test(id ?? '')) return json({ error: 'Which payout?' }, 400);
  const { data: p, error } = await admin.from('web_affiliate_payouts').select('email,amount_gbp,method,destination,status,admin_note,created_at').eq('id', id).maybeSingle();
  if (error || !p) return json({ error: 'Payout not found' }, 404);

  const money = `£${Number(p.amount_gbp).toFixed(2)}`, via = VIA[p.method] ?? p.method;
  const bank = p.method === 'bank'; // account numbers never go into an email or a chat
  const jobs: Record<string, Promise<string>> = {};
  const now = status ?? p.status; // what happened when the message was asked for
  if (now === 'pending') {
    const text = `Someone asked for their affiliate money.\n\nWho: ${p.email}\nAmount: ${money}\nBy: ${via}\nSend it to: ${bank ? 'their bank account (open the admin page to see it)' : p.destination}\n\nCheck their invites, send the money, then press "Mark as paid":\nhttps://littlechicknest.com/panel-admin/#/affiliates`;
    jobs.email = email(ADMIN_EMAIL(), `Affiliate withdrawal request: ${money} by ${via}`, text);
    jobs.telegram = telegram(text);
  } else if (now === 'paid') {
    jobs.email = email(p.email, `We have sent your ${money}`, `Hello,\n\nGood news: we have sent your affiliate money of ${money} by ${via} to ${bank ? 'your bank account' : p.destination}.${p.admin_note ? `\nReference: ${p.admin_note}` : ''}\n\nThank you for telling people about our hens!\nLittle Chick Nest`);
  } else {
    jobs.email = email(p.email, 'About your affiliate withdrawal', `Hello,\n\nWe could not send your affiliate money of ${money}.${p.admin_note ? `\nReason: ${p.admin_note}` : ''}\nThe money is back in your affiliate balance. Please reply to this email if you have a question.\n\nLittle Chick Nest`);
  }
  return json(await settle(jobs));
});
