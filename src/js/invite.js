// The words and numbers of the invite programme. Everything comes from the settings in Admin > Affiliates > Programme settings,
// so the page, My account and what is really paid can never say different things.
import { sb } from './data.js';

const L = window.LCN || { base: '/' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** 2 -> £2, 0.5 -> 50p, 2.5 -> £2.50 */
export const cash = n => { n = Math.round(Number(n) * 100) / 100; return n > 0 && n < 1 ? `${Math.round(n * 100)}p` : `£${Number.isInteger(n) ? n : n.toFixed(2)}`; };
const TH = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'], NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const num = n => NUM[n] || String(n);
const cap = s => s[0].toUpperCase() + s.slice(1);
const list = (a, word = 'and') => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} ${word} ${a[a.length - 1]}`);
const nth = d => d + (d % 100 > 10 && d % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][d % 10] || 'th');
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** 22–31 December 2026, or 22 December 2026 to 5 January 2027 */
export function range(a, b, dash = '–') {
  const [y, m, d] = a.split('-').map(Number), [Y, M, D] = b.split('-').map(Number);
  return y === Y && m === M ? `${d === D ? d : d + dash + D} ${MONTH[m - 1]} ${y}` : `${d} ${MONTH[m - 1]}${y === Y ? '' : ' ' + y} to ${D} ${MONTH[M - 1]} ${Y}`;
}
export const WAYS = { paypal: ['PayPal', 'Your PayPal email'], stripe: ['Stripe', 'Your Stripe email or account ID (acct_…)'], payoneer: ['Payoneer', 'Your Payoneer email'], bank: ['Bank transfer', 'Account holder, sort code and account number (or IBAN)'], card: ['Card payout', 'Your email. We will write to you: never send us a card number'] };
const ways = w => list(w.methods.map(m => (WAYS[m]?.[0] || m).replace('Bank transfer', 'bank transfer').replace('Card', 'card')), 'or');

let asked;
/** What runs now. Asked once per page; a failed question is asked again the next time. */
export const info = () => (asked ||= sb.rpc('web_invite_info').then(({ data, error }) => { if (error || !data?.withdraw) throw error || new Error('no answer'); return data; }).catch(e => { asked = null; throw e; }));

/** Equal months in a row are one group: { from, to, amount } */
function groups(p) {
  const g = [];
  p.months.forEach((a, i) => { const l = g[g.length - 1]; l && l.amount === a ? (l.to = i + 1) : g.push({ from: i + 1, to: i + 1, amount: a }); });
  return g;
}
const which = g => (g.from !== g.to ? `months ${g.from} to ${g.to}` : TH[g.from - 1] ? `${TH[g.from - 1]} paid month` : `paid month ${g.from}`);
/** The most one friend can bring, or null when it goes on for ever. */
const most = p => (p.later > 0 ? null : p.months.reduce((t, a) => t + a, 0));
const intro = p => String(p.intro || '').replaceAll('{max}', most(p) === null ? cash(p.months[0]) : cash(most(p))).replaceAll('{shop}', `${p.shop_percent}%`);
const paras = t => String(t || '').split(/\n{2,}/).filter(s => s.trim()).map(s => `<p>${esc(s.trim()).replace(/\n/g, '<br>')}</p>`).join('');
export const adLine = p => `Ad: I earn commission if you subscribe${p.shop_percent > 0 ? ' or shop' : ''} through my link.`;
const E = p => (p.key === 'new' ? 'earn' : 'get'); // the old programme never says "earn"

const amounts = p => `${list([...groups(p).map(g => (g.from === g.to ? `<b>${cash(g.amount)}</b> for the ${which(g)}` : `<b>${cash(g.amount)}</b> for each of ${which(g)}`))])}${p.later > 0 ? `, then <b>${cash(p.later)}</b> for every month they pay after that` : ''}`;
const days = w => (w.days.length ? list(w.days.map(nth)) : '');
export function nextPayday(w, now = new Date()) {
  if (!w.days.length) return '';
  const t = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())), d = w.days.find(x => x > t.getUTCDate()); // asked on the day itself: the next one, there may be no time left today
  const to = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + (d ? 0 : 1), d || w.days[0]));
  return `${to.getUTCDate()} ${MONTH[to.getUTCMonth()]}`;
}

/** The short list in My account. */
export const rules = (p, w) => `<ul class="af-rules">
  <li>When a new person signs up with your link and pays for Premium${p.end ? ` for the first time between ${range(p.start, p.end, ' and ')}` : ''}, you ${E(p)} ${amounts(p)}.</li>
  ${p.shop_percent > 0 ? `<li>You also ${E(p)} <b>${p.shop_percent}%</b> of each item someone buys in our shop through your link.</li>` : ''}
  <li>If a payment is refunded or disputed, its reward is taken back.</li>
  <li>Withdraw from <b>${cash(w.min)}</b>, by ${ways(w)}. We check every request${w.days.length ? ` and pay on the ${days(w)} of each month` : ' and send the money by hand'}.</li>
  <li>Friends who already pay keep the rewards that were running at their first payment.</li>
  <li>You need to be 18 or over to be paid.</li></ul><p class="lcn-sub"><a href="${L.base}invite-friends/#terms">Terms apply</a>. <a href="${L.base}invite-friends/">See how it works</a></p>`;

const button = `<a class="lcn-btn" href="${L.base}membership-account/?tab=invite">Get my invite link</a>`;
function page({ running: p, withdraw: w }) {
  const picture = `<img src="${L.base}a/stock-95af4203d7d3f1.webp" alt="Two hens walking side by side on the grass" width="1024" height="683" decoding="async">`;
  if (!p) return `<section class="iv-hero"><div><h1>Invite friends to the nest</h1><p class="fl-lead">Our invite programme is taking a break right now. Please look here again soon.</p><p class="iv-small">Rewards you already have are still yours. You can see and withdraw them in <a class="iv-more" href="${L.base}membership-account/?tab=invite">My account</a>.</p></div>${picture}</section>`;
  const g = groups(p), e = E(p), top = most(p), n = p.months.length, need = Math.ceil(Math.round(w.min * 100) / Math.round(p.months[0] * 100)), offer = !!p.end, dates = offer && range(p.start, p.end), between = offer && range(p.start, p.end, ' and ');
  const cards = [...g.map(x => [cash(x.amount), cap(which(x)), x.from === x.to ? 'One payment' : 'Each paid month']), ...(p.later > 0 ? [[cash(p.later), 'Every month after that', 'For as long as they stay']] : [])];
  const sum = g.map(x => (x.from === x.to ? cash(x.amount) : `${num(x.to - x.from + 1)} payments of ${cash(x.amount)}`)).join(' + ');
  const shop = p.shop_percent > 0, same = p.ip_limit > 0;
  return `
<section class="iv-hero"><div>
  ${offer ? `<p class="iv-tag">${esc(p.title)} <span>${dates}</span></p>` : ''}
  <h1>Invite friends to the nest</h1>
  <div class="fl-lead">${paras(intro(p))}</div>
  <div class="fl-row">${button}<a class="lcn-btn ghost" href="#terms">Read the terms</a></div>
  <p class="iv-small"><a class="iv-ta" href="#terms">Terms apply</a>. A free account is all you need.</p>
</div>${picture}</section>

<h2 id="how">How to use it: 6 easy steps</h2>
${howTo(p, w)}

<h2>What you ${e}</h2>
<p class="iv-lead">${offer ? `If your friend first pays for Premium between ${between} inclusive, you ${e} rewards for ${top === null ? 'every paid month' : n === 1 ? 'their first paid month' : `up to ${num(n)} paid months, including renewals after the offer ends`}.` : `When a friend you invited pays for Premium, you ${e}:`}</p>
<div class="iv-two">${cards.map(([a, b, c]) => `<div class="lcn-card"><b class="iv-sum">${a}</b><p><b>${b}</b></p><p>${c}</p></div>`).join('')}</div>
<p class="iv-small iv-gap">${top === null ? 'This goes on for as long as your friend keeps paying for Premium.' : n > 1 ? `${cap(num(n))} paid months add up to <b>${cash(top)}</b>: ${sum}. Subscription commission stops after month ${num(n)}, even if your friend stays with us.` : 'There is one reward for each friend.'}${same ? ` Friends in one home, on the same wifi, can each join with your link too: see <a href="#same-ip">the same internet connection</a> below.` : ''}</p>
${shop ? `<h2>${cap(e)} ${p.shop_percent}% on shop sales</h2><p>You also ${e} ${p.shop_percent}% on each item someone buys through your link. For example, a £20 item ${e === 'earn' ? 'earns' : 'gives'} you ${cash(20 * p.shop_percent / 100)}. Delivery does not count.${top !== null ? ` Shop commission is separate from the ${cash(top)} subscription limit.` : ''}</p>` : ''}

<h2>Getting paid</h2>
<p>Once your total balance reaches ${cash(w.min)}, choose Withdraw in your account. We check each request${w.days.length ? ` and process payouts on the ${days(w)} of each month` : ' and send the money by hand, so it does not arrive instantly'}.${need > 1 && need < 13 ? ` You don't have to wait for renewals: if ${num(need)} new friends each pay for their first month${offer ? ' during the offer' : ''}, you ${e} ${need} × ${cash(p.months[0])} = ${cash(need * p.months[0])} and can ask for a withdrawal.` : ''}</p>

<section class="lcn-card iv-terms" id="terms"><h2>Programme terms</h2><p class="lcn-sub">${offer ? `${esc(p.title)}, ${dates}` : 'In force now'}</p>
  <h3>Who can take part?</h3><p>Anyone with a free or Premium Little Chick Nest account can share an invite link. You must be 18 or over to receive a payout.</p>
  <h3>Which friends count?</h3><p>Your friend must be new to Little Chick Nest, create their own account through your link and pay for Premium. Existing accounts do not count${shop ? ' for Premium rewards' : ''}. Their browser remembers your link for ${p.link_days} day${p.link_days === 1 ? '' : 's'}. If they use several invite links, only one person gets the reward.</p>
  ${offer ? `<p>The first Premium payment must fall within ${dates}, UK time. The ${p.link_days} days for the link do not extend this deadline.</p>` : ''}
  <h3>${top === null ? 'How much do you get?' : 'When do rewards stop?'}</h3><p>You ${e} ${amounts(p)}. ${top === null ? 'If they cancel and join again later, they go on where they were.' : `The maximum is ${cash(top)} per invited subscriber. Cancelling and joining again does not restart the count.`} Free accounts, Premium given as a gift, and payments smaller than the reward itself give nothing.</p>
  <p>The amounts that are running when your friend first pays stay the same for that friend, also when the programme changes later.</p>
  ${shop ? `<h3>Shop sales</h3><p>You ${e} ${p.shop_percent}% of the price of each item, without delivery, when someone who opened your link while logged in, or made an account with it, buys in our shop within ${p.link_days} day${p.link_days === 1 ? '' : 's'}${offer ? ` and while the offer runs` : ''}. It is added once the order can no longer be cancelled. Prices in other currencies are turned into pounds.</p>` : ''}
  ${same ? `<h3 id="same-ip">The same internet connection</h3><p>We look at the internet address (IP address) each friend pays from. People on the same wifi normally share one. The first ${p.ip_limit} of your friends who pay from the same address give you ${cash(p.months[0])} each for their first payment. After that, first payments from that address give you ${cash(p.ip_first)} each.</p>` : ''}
  <h3>How do withdrawals work?</h3><p>You can withdraw all or part of your balance in pounds, by ${ways(w)}. The smallest withdrawal is ${cash(w.min)}. Send one request at a time. ${w.days.length ? `We process requests on the ${days(w)}. In exceptional circumstances we may agree a different date.` : 'We check each request and send the money by hand.'} <a href="${L.base}contact-new">Contact us</a> to talk about other ways.</p>
  <h3>Cancellations, refunds and disputes</h3><p>Premium renews every month until it is cancelled. Cancelling stops future renewals. We do not normally refund a month already paid for, but we will consider exceptional circumstances. This does not affect your statutory rights.</p><p>If a payment is refunded or disputed, we take back its reward. If you have already withdrawn it, we take it off your balance.</p>
  <h3>Fair play and changes</h3><p>${e === 'earn' ? `Start public promotions with “Ad” and say that you earn commission. For example: “${adLine(p)}”` : 'If you share your link in public, please say that you get a reward when people join.'}</p><p>Do not invite yourself, create fake accounts, send spam or use someone else's card without permission. If we find abuse, we may refuse or reverse rewards and pause your account.</p>
  <p>We may change or end the programme, and will update this page when we do. You keep any rewards you have fairly received.</p>
  ${p.extra ? `<h3>More terms</h3>${paras(p.extra)}` : ''}
  <p>These terms are part of our <a href="${L.base}terms-conditions">Terms &amp; Conditions</a>. How we use IP addresses is in our <a href="${L.base}privacy-policy">Privacy Policy</a>.</p>
</section>
<p class="iv-end">${button} <a class="iv-more" href="${L.base}faq">More questions and answers</a></p>`;
}

/** "How to use it" in six plain steps, for the page and for My account. */
export function howTo(p, w) {
  const e = p.key === 'new' ? 'earn' : 'get', sum = p.months.reduce((t, a) => t + a, 0);
  const steps = [
    ['Make a free account', 'Press <b>Log in</b> at the top of the page. New here? Make an account. It is free.'],
    ['Get your link', 'Go to <b>My account</b>, then <b>Invite friends</b>. Press the orange <b>Get my invite link</b> button. Your link is your own special web address.'],
    ['Copy your link', 'Press <b>Copy link</b>. Now your phone or computer remembers it, ready to paste.'],
    ['Send it to a friend', '<b>The most important step!</b> Open WhatsApp, Messenger, text or email. Press and hold where you type, choose <b>Paste</b>, then press <b>Send</b>.'],
    ['Your friend joins', 'Your friend taps <b>your</b> link, makes a free account, then pays for Premium.'],
    [`You ${e} money`, `For each friend who pays:<br>${p.months.map((a, i) => `Paid month ${i + 1}: <b>${cash(a)}</b>`).join('<br>')}${p.later > 0 ? `<br>Every month after that: <b>${cash(p.later)}</b>` : `<br>That is up to <b>${cash(sum)}</b> for each friend.`}<br>When you have <b>${cash(w.min)}</b>, press <b>Withdraw</b> in My account.`],
  ];
  return `<ol class="iv-steps">${steps.map(([t, x]) => `<li><b>${t}</b><span>${x}</span></li>`).join('')}</ol>
<p><b>No link sent = no money.</b> Your friend must use your link, and must be new to Little Chick Nest.</p>
<p class="lcn-sub">Sharing on Facebook, TikTok or YouTube? Write <b>Ad</b> at the start and say you ${e === 'earn' ? 'earn money' : 'get a reward'} from it. Only people aged 18 or over can be paid, so ask a grown-up if you are younger.</p>`;
}

/** The Invite friends page. */
export async function invitePage() {
  const root = document.querySelector('[data-invite]'); if (!root) return;
  try { root.innerHTML = page(await info()); } catch { const el = root.querySelector('[data-wait]'); if (el) el.innerHTML = 'We could not load the current rewards. <a class="iv-more" href="">Please try again</a>.'; return; }
  if (/^#[\w-]+$/.test(location.hash)) root.querySelector(location.hash)?.scrollIntoView();
}
