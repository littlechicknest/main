// Affiliates: remembers the invite code of a link (?ref=...), hands it over after sign-up, and draws My account > Affiliate.
// All sums and rules live in the database; this page only shows them.
import { sb } from './data.js';

const L = window.LCN || { base: '/' };
const KEY = 'lcn-invite', DAYS = 30;
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pounds = n => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(Number(n) || 0);

/** Called on every page. The last link a visitor opened counts, for 30 days. */
export function rememberInvite() {
  const code = new URLSearchParams(location.search).get('ref')?.trim().toLowerCase();
  if (/^[a-z0-9]{8}$/.test(code || '')) try { localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() })); } catch { /* storage blocked */ }
}
export function inviteCode() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (v && Date.now() - v.at < DAYS * 864e5) return v.code;
    localStorage.removeItem(KEY);
  } catch { /* storage blocked */ }
  return null;
}
/** The first log in of a new account (Google gives us no other chance). The database refuses accounts that are older than a day. */
export async function claimInvite() {
  const code = inviteCode(); if (!code) return;
  const { data: { session } } = await sb.auth.getSession(); if (!session) return;
  if (Date.now() - new Date(session.user.created_at) < 864e5 && (await sb.rpc('web_affiliate_ref', { p_code: code })).error) return; // try again on the next page
  try { localStorage.removeItem(KEY); } catch { /* storage blocked */ }
}

const RULES = `<ul class="af-rules">
  <li>You earn <b>£1.00</b> for each new person who signs up with your link and pays for Premium. Free accounts earn nothing.</li>
  <li>Each £1.00 is <b>pending for 14 days</b>. If that payment is refunded or disputed, the £1.00 is taken back.</li>
  <li>You can withdraw from <b>£5.00</b>, to PayPal or Stripe. We check every request and send the money by hand.</li>
  <li>You can't invite yourself or use your own card for other accounts. We may pause accounts that try.</li>
  <li>You must be 18 or over to be paid.</li></ul>`;
const STATE = { pending: 'Being checked', paid: 'Sent', rejected: 'Not sent, money back in your balance' };

export async function affiliatePanel(root) {
  root.innerHTML = '<section class="lcn-card"><p class="lcn-sub">Loading…</p></section>';
  const { data, error } = await sb.rpc('web_affiliate_me');
  if (error) { root.innerHTML = '<section class="lcn-card"><p class="lcn-sub">We could not load this just now.</p><button class="lcn-btn" id="afRetry">Try again</button></section>'; $('#afRetry', root).onclick = () => affiliatePanel(root); return; }
  draw(root, data);
}

const say = (el, text, ok) => { el.textContent = text; el.className = 'lcn-msg ' + (ok ? 'ok' : 'err'); el.hidden = !text; };

function draw(root, a) {
  if (!a?.code) {
    root.innerHTML = `<section class="lcn-card"><h2>Share the nest and earn</h2><p>Give friends your own link. When one of them pays for Premium, you get £1.00. Joining is free.</p>${RULES}
      <div class="lcn-actions"><button class="lcn-btn" id="afJoin">Join Affiliate</button></div><div class="lcn-msg" hidden></div></section>`;
    $('#afJoin', root).onclick = async e => {
      const b = e.currentTarget; b.disabled = true;
      const { data, error } = await sb.rpc('web_affiliate_join');
      if (error) { say($('.lcn-msg', root), error.message, false); b.disabled = false; } else draw(root, data);
    };
    return;
  }
  const link = `${location.origin}${L.base}?ref=${a.code}`, can = !a.blocked && Number(a.available) >= 5;
  root.innerHTML = `
    <section class="lcn-card"><h2>Your invite link</h2>${a.blocked ? '<p class="lcn-msg err">Your affiliate account is paused. Please contact us.</p>' : ''}
      <div class="af-link"><input readonly value="${esc(link)}" aria-label="Your invite link"><button class="lcn-btn" id="afCopy">Copy link</button><button class="lcn-btn alt" id="afShare">Share</button></div>
      <p class="lcn-sub" id="afSaid" role="status"></p></section>
    <div class="af-stats">${[['Invited sign-ups', a.signups], ['Paid for Premium', a.converted], ['Pending', pounds(a.pending)], ['Available', pounds(a.available)], ['Total withdrawn', pounds(a.withdrawn)]].map(([t, v]) => `<div><b>${esc(v)}</b><span>${t}</span></div>`).join('')}</div>
    <section class="lcn-card"><h2>Withdraw</h2>
      <p>${Number(a.requested) > 0 ? `You asked for ${pounds(a.requested)}. We are checking it and will send it soon.` : can ? `You can withdraw ${pounds(a.available)} now.` : `You can withdraw once you have £5.00 available. You have ${pounds(a.available)}.`}</p>
      <button class="lcn-btn" id="afOut" ${can ? '' : 'disabled'}>Withdraw${can ? ' ' + pounds(a.available) : ''}</button>
      ${a.payouts.length ? `<ul class="af-pay">${a.payouts.map(p => `<li><b>${pounds(p.amount)}</b> by ${p.method === 'paypal' ? 'PayPal' : 'Stripe'}, ${new Date(p.paid_at || p.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} <span class="af-s ${esc(p.status)}">${STATE[p.status] || ''}</span></li>`).join('')}</ul>` : ''}</section>
    <section class="lcn-card"><h2>The rules</h2>${RULES}</section>
    <dialog class="af-box" aria-labelledby="afT"><form class="lcn-form" method="dialog"><h2 id="afT">Withdraw ${pounds(a.available)}</h2>
      <label>How should we send it?<select name="method" class="af-sel"><option value="paypal">PayPal</option><option value="stripe">Stripe</option></select></label>
      <label><span id="afL">Your PayPal email</span><input name="to" maxlength="200" autocomplete="email" required></label>
      <div class="lcn-msg" hidden></div>
      <div class="lcn-actions"><button class="lcn-btn" type="submit">Ask for my money</button><button class="lcn-btn ghost" type="button" id="afNo">Cancel</button></div></form></dialog>`;

  const said = $('#afSaid', root), field = $('.af-link input', root), box = $('dialog', root), form = $('form', box);
  const copy = async () => { try { await navigator.clipboard.writeText(link); } catch { field.select(); document.execCommand('copy'); } said.textContent = 'Link copied.'; };
  field.onclick = () => field.select();
  $('#afCopy', root).onclick = copy;
  $('#afShare', root).onclick = async () => {
    if (!navigator.share) return copy();
    try { await navigator.share({ title: 'Little Chick Nest', text: 'Watch these happy hens live!', url: link }); } catch (e) { if (e.name !== 'AbortError') copy(); }
  };
  $('#afOut', root).onclick = () => box.showModal();
  $('#afNo', root).onclick = () => box.close();
  form.method.onchange = () => { $('#afL', box).textContent = form.elements.method.value === 'paypal' ? 'Your PayPal email' : 'Your Stripe email or account ID (acct_…)'; };
  form.onsubmit = async e => {
    e.preventDefault(); const b = $('[type=submit]', form); b.disabled = true;
    const { data, error } = await sb.rpc('web_affiliate_withdraw', { p_method: form.elements.method.value, p_destination: form.elements.to.value, p_amount: a.available });
    if (error) { say($('.lcn-msg', form), error.message, false); b.disabled = false; return; }
    box.close(); draw(root, data);
  };
}
