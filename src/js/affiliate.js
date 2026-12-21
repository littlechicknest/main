// Affiliates: remembers the invite code of a link (?ref=...), hands it over after sign-up, and draws My account > Invite friends.
// All sums and rules live in the database; this page only shows them.
import { sb } from './data.js';
import { info, rules, cash, WAYS, nextPayday, adLine, howTo } from './invite.js';

const L = window.LCN || { base: '/' };
const KEY = 'lcn-invite', DAYS = 30;
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pounds = n => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(Number(n) || 0);

/** Called on every page. The last link a visitor opened counts, for as many days as the admin decided. */
export function rememberInvite() {
  const code = new URLSearchParams(location.search).get('ref')?.trim().toLowerCase();
  if (!/^[a-z0-9]{8}$/.test(code || '')) return;
  const at = Date.now(), save = days => { try { localStorage.setItem(KEY, JSON.stringify({ code, at, days })); } catch { /* storage blocked */ } };
  save(DAYS);
  info().then(i => i.running && inviteCode() === code && save(i.running.link_days)).catch(() => {});
}
const saved = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (v && Date.now() - v.at < (v.days || DAYS) * 864e5) return v;
    localStorage.removeItem(KEY);
  } catch { /* storage blocked */ }
  return null;
};
export const inviteCode = () => saved()?.code || null;
/** At every log in: a new account counts as invited (Google gives us no other chance), an older one only for shop commission. The database decides which. */
export async function claimInvite() {
  const v = saved(); if (!v) return;
  const { data: { session } } = await sb.auth.getSession(); if (!session) return;
  if ((await sb.rpc('web_affiliate_ref', { p_code: v.code, p_at: new Date(v.at).toISOString() })).error) return; // try again on the next page
  try { localStorage.removeItem(KEY); } catch { /* storage blocked */ }
}

const STATE = { pending: 'Being checked', paid: 'Sent', rejected: 'Not sent, money back in your balance' };

export async function affiliatePanel(root) {
  root.innerHTML = '<section class="lcn-card"><p class="lcn-sub">Loading…</p></section>';
  let data, now;
  try { const [r, i] = await Promise.all([sb.rpc('web_affiliate_me'), info()]); if (r.error) throw r.error; data = r.data; now = i; }
  catch { root.innerHTML = '<section class="lcn-card"><p class="lcn-sub">We could not load this just now.</p><button class="lcn-btn" id="afRetry">Try again</button></section>'; $('#afRetry', root).onclick = () => affiliatePanel(root); return; }
  draw(root, data, now);
}

const say = (el, text, ok) => { el.textContent = text; el.className = 'lcn-msg ' + (ok ? 'ok' : 'err'); el.hidden = !text; };

function draw(root, a, now) {
  const p = now.running, w = now.withdraw, RULES = p && rules(p, w);
  if (!a?.code && !p) { root.innerHTML = '<section class="lcn-card"><h2>Invite friends to the nest</h2><p>Our invite programme is taking a break right now. Please look here again soon.</p></section>'; return; }
  if (!a?.code) {
    root.innerHTML = `<section class="lcn-card"><h2>Invite friends to the nest</h2><p>Share your own link and ${p.key === 'new' ? 'earn' : 'get'} rewards when friends join.</p>${RULES}
      <div class="lcn-actions"><button class="lcn-btn" id="afJoin">Get my invite link</button></div><div class="lcn-msg" hidden></div></section>${p ? `<section class="lcn-card"><h2>How to use it: 6 easy steps</h2>${howTo(p, w)}</section>` : ''}`;
    $('#afJoin', root).onclick = async e => {
      const b = e.currentTarget; b.disabled = true;
      const { data, error } = await sb.rpc('web_affiliate_join');
      if (error) { say($('.lcn-msg', root), error.message, false); b.disabled = false; } else draw(root, data, now);
    };
    return;
  }
  const link = `${location.origin}${L.base}registration/?ref=${a.code}`, have = Math.max(0, Number(a.available) || 0), asked = Number(a.requested) > 0;
  const can = !a.blocked && !asked && have >= w.min, payday = nextPayday(w), shop = p?.shop_percent > 0;
  const people = [['Sign-ups', a.signups], ['Paid invites', a.converted], [`Renewal rewards (${Number(a.renewals) || 0})`, pounds(a.renewals_gbp)], ...(shop || a.shop > 0 ? [[`Shop commission (${Number(a.shop) || 0})`, pounds(a.shop_gbp)]] : [])];
  const money = [['Available', pounds(have)], ['Pending', pounds(a.pending)], ['Requested', pounds(a.requested)], ['Withdrawn', pounds(a.withdrawn)]];
  const tiles = list => `<div class="af-stats">${list.map(([t, v]) => `<div><b>${esc(v)}</b><span>${t}</span></div>`).join('')}</div>`;
  root.innerHTML = `
    <section class="lcn-card"><h2>Your invite link</h2>${a.blocked ? '<p class="lcn-msg err">Your invite account is paused. Please contact us.</p>' : ''}
      <div class="af-link"><input readonly value="${esc(link)}" aria-label="Your invite link"><button class="lcn-btn" id="afCopy">Copy link</button><button class="lcn-btn alt" id="afShare">Share</button></div>
      ${shop ? `<p class="af-shop">Link that opens our shop:</p><div class="af-link"><input readonly value="${esc(link)}&go=shop" aria-label="Your shop link"><button class="lcn-btn alt" id="afCopyShop">Copy shop link</button></div>` : ''}
      ${p ? '' : '<p class="lcn-msg err">The programme is taking a break: new friends do not count right now. Your balance stays yours.</p>'}
      <p class="lcn-sub" id="afSaid" role="status"></p></section>
    ${tiles(people)}${tiles(money)}
    <section class="lcn-card"><h2>Withdraw</h2>
      <p>${asked ? `You asked for ${pounds(a.requested)}. We are checking it${payday ? `. Our next payout day is ${payday}` : ' and will send it soon'}. You can ask again once it is paid.` : can ? `You have ${pounds(have)}. Take it all, or only part of it (from ${cash(w.min)}).${payday ? ` Next payout day: ${payday}.` : ''}` : `You can withdraw once you have ${pounds(w.min)}. You have ${pounds(have)}.`}</p>
      <button class="lcn-btn" id="afOut" ${can ? '' : 'disabled'}>Withdraw</button>
      ${a.payouts.length ? `<ul class="af-pay">${a.payouts.map(p => `<li><b>${pounds(p.amount)}</b> by ${WAYS[p.method]?.[0] || esc(p.method)}, ${new Date(p.paid_at || p.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} <span class="af-s ${esc(p.status)}">${STATE[p.status] || ''}</span></li>`).join('')}</ul>` : ''}</section>
    ${p ? `<section class="lcn-card"><h2>How to use it: 6 easy steps</h2>${howTo(p, w)}</section>` : ''}
    ${p ? `<section class="lcn-card"><h2>How it works</h2>${RULES}</section>` : ''}
    <dialog class="af-box" aria-labelledby="afT"><form class="lcn-form" method="dialog" novalidate><h2 id="afT">Withdraw</h2><p class="lcn-sub">You have ${pounds(have)} available.</p>
      <label>How should we send it?<select name="method" class="af-sel">${w.methods.map(m => `<option value="${esc(m)}">${WAYS[m]?.[0] || esc(m)}</option>`).join('')}</select></label>
      <label><span id="afL">${WAYS[w.methods[0]]?.[1]}</span><input name="to" maxlength="200" autocomplete="off" required></label>
      <label>How much? (£)<span class="af-amt"><input name="amount" type="number" inputmode="decimal" min="${w.min}" max="${have.toFixed(2)}" step="0.01" value="${have.toFixed(2)}" required><button class="lcn-btn alt" type="button" id="afAll">All ${pounds(have)}</button></span></label>
      <div class="lcn-msg" hidden></div>
      <div class="lcn-actions"><button class="lcn-btn" type="submit">Send request</button><button class="lcn-btn ghost" type="button" id="afNo">Cancel</button></div></form></dialog>`;

  const said = $('#afSaid', root), field = $('.af-link input', root), box = $('dialog', root), form = $('form', box), F = form.elements;
  const copyFrom = async el => { try { await navigator.clipboard.writeText(el.value); } catch { el.select(); document.execCommand('copy'); } said.textContent = 'Link copied.'; }, copy = () => copyFrom(field);
  root.querySelectorAll('.af-link input').forEach(i => { i.onclick = () => i.select(); });
  $('#afCopy', root).onclick = copy;
  if (shop) $('#afCopyShop', root).onclick = () => copyFrom(root.querySelectorAll('.af-link input')[1]);
  $('#afShare', root).onclick = async () => {
    if (!navigator.share) return copy();
    try { await navigator.share({ title: 'Little Chick Nest', text: `${p?.key === 'new' ? adLine(p) + ' ' : ''}Watch these happy hens live!`, url: link }); } catch (e) { if (e.name !== 'AbortError') copy(); }
  };
  $('#afOut', root).onclick = () => { say($('.lcn-msg', form), '', true); box.showModal(); };
  $('#afNo', root).onclick = () => box.close();
  $('#afAll', root).onclick = () => { F.amount.value = have.toFixed(2); };
  F.method.onchange = () => { $('#afL', box).textContent = WAYS[F.method.value]?.[1] || ''; };
  form.onsubmit = async e => {
    e.preventDefault();
    const msg = $('.lcn-msg', form), amount = Math.round(parseFloat(String(F.amount.value).replace(',', '.')) * 100) / 100;
    if (!F.to.value.trim()) return say(msg, 'Please tell us where to send the money.', false);
    if (!(amount >= w.min)) return say(msg, `The smallest withdrawal is ${pounds(w.min)}.`, false);
    if (amount > have) return say(msg, `You can withdraw up to ${pounds(have)}.`, false);
    const b = $('[type=submit]', form); b.disabled = true;
    const { data, error } = await sb.rpc('web_affiliate_withdraw', { p_method: F.method.value, p_destination: F.to.value, p_amount: amount });
    if (error) { say(msg, error.message, false); b.disabled = false; return; }
    box.close(); draw(root, data, now);
    $('#afSaid', root).textContent = `Thank you. We got your request for ${pounds(amount)} and will check it soon.`;
  };
}
