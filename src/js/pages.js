// Member pages: log in, my account, checkout, confirmation, live cams, premium. Each lives in <div data-app="...">.
// Two plans only: Free (any signed-in account) and Premium (£5.99/month).
import { sb, img } from './data.js';
import { mountPlayer } from './player.js';
import { learn } from './breaks.js';
import { FLOCK_APPS } from './flock.js';
import { affiliatePanel, claimInvite, inviteCode } from './affiliate.js';

const L = window.LCN || { base: '/', url: '', key: '' };
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); // safe in text and attributes
const go = path => { location.href = path.startsWith('/') ? path : L.base + path; }; // safeBack() paths already include the base
const params = new URLSearchParams(location.search);
const PRICE = '£5.99';
const SHOP = L.base === '/' ? '/shop/' : 'https://littlechicknest.com/shop/';

export const getUser = async () => (await sb.auth.getSession()).data.session?.user || null;
export const getTier = async () => { const { data, error } = await sb.rpc('web_tier'); if (error) throw new Error('We could not check your membership. Please refresh the page.'); return data || 'none'; };

async function callFn(name, body) {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(`${L.url}/functions/v1/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: L.key, Authorization: `Bearer ${session?.access_token || L.key}` },
    body: JSON.stringify(body || {}),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'That did not work. Please try again in a moment.');
  return j;
}

const safeBack = () => {
  const to = params.get('redirect_to'); if (!to) return null;
  try { const u = new URL(to, location.origin); if (u.origin === location.origin && !u.pathname.startsWith('//')) return u.pathname + u.search; } catch {}
  return null;
};
const msg = (el, text, ok) => { el.textContent = text; el.className = 'lcn-msg ' + (ok ? 'ok' : 'err'); el.hidden = !text; };
const loginUrl = (back = location.pathname + location.search) => `${L.base}login?redirect_to=${encodeURIComponent(back)}`;
const GOOGLE_SVG = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
async function google(back) {
  const to = location.origin + (back || safeBack() || L.base + 'membership-account');
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: to } });
  if (error) throw error;
}
const googleBtn = label => `<button type="button" class="lcn-google" data-google>${GOOGLE_SVG}<span>${label}</span></button>`;
const wireGoogle = (root, out, back) => root.querySelectorAll('[data-google]').forEach(b => b.addEventListener('click', async () => { b.disabled = true; try { await google(back); } catch (e) { out && msg(out, e.message, false); b.disabled = false; } }));

/* ---------------- log in / sign up / forgot / reset ---------------- */
function loginPage(root) {
  // WordPress (kept for the shop's printing) sends its admins here: pass them on to WordPress's own log in
  if (L.base === '/' && /^\/wp-admin(\/|$)/.test(safeBack() || '')) return location.replace('/wp-login.php?redirect_to=' + encodeURIComponent(location.origin + safeBack()));
  // an invite link (registration/?ref=…): a friendly hello, sign up first, then straight to Premium
  const invited = params.has('ref') && !!inviteCode(), toShop = invited && params.get('go') === 'shop', next = toShop ? 'registration/' + location.search : invited ? 'premium/' : null; // a shop link comes back here logged in, so the invite is saved before the shop opens
  if (invited) getUser().then(async u => { if (!u) return; if (toShop) await claimInvite().catch(() => {}); location.replace(toShop ? SHOP : L.base + 'premium/'); }).catch(() => {}); // already has an account: nothing to sign up for
  let mode = location.hash === '#signup' || invited ? 'signup' : 'signin';
  const draw = () => {
    const T = {
      signin: ['Log in', 'One account for the live cams and the shop.'],
      signup: ['Create your free account', 'Only needed for Premium. The free camera needs no account. Same account works in the shop.'],
      forgot: ['Reset your password', 'We will email you a link to choose a new one.'],
      reset: ['Choose a new password', 'At least 8 characters.'],
    }[mode];
    root.innerHTML = `
      <div class="lcn-card lcn-narrow lcn-auth">
        ${invited && mode === 'signup' ? `<div class="lcn-invited"><b>A friend invited you to Little Chick Nest!</b><span>${toShop ? 'Create your free account or log in, and we take you to our shop.' : 'Create your free account, then get Premium to watch every camera of our happy hens, live.'}</span></div>` : ''}
        <h1>${T[0]}</h1><p class="lcn-sub">${invited && mode === 'signup' ? 'It takes a minute. Same account works in the shop.' : T[1]}</p>
        ${mode === 'signin' || mode === 'signup' ? `${googleBtn('Continue with Google')}<div class="lcn-or"><span>or use your email</span></div>` : ''}
        <form class="lcn-form" novalidate>
          ${mode === 'signup' ? '<label>Your name<input name="name" autocomplete="name" required></label>' : ''}
          ${mode !== 'reset' ? '<label>Email<input name="email" type="email" autocomplete="email" required></label>' : ''}
          ${mode !== 'forgot' ? `<label>${mode === 'reset' ? 'New password' : 'Password'}<input name="password" type="password" minlength="8" autocomplete="${mode === 'signin' ? 'current-password' : 'new-password'}" required></label>` : ''}
          <button class="lcn-btn" type="submit">${{ signin: 'Log in', signup: 'Create free account', forgot: 'Send reset link', reset: 'Save password' }[mode]}</button>
          <div class="lcn-msg" hidden></div>
        </form>
        <p class="lcn-links">
          ${mode === 'signin' ? '<a href="#" data-m="signup">New here? Create a free account</a><a href="#" data-m="forgot">Forgot your password?</a>' : mode === 'reset' ? '' : '<a href="#" data-m="signin">I already have an account</a>'}
        </p>
      </div>`;
    root.querySelectorAll('[data-m]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); mode = a.dataset.m; draw(); }));
    const form = $('form', root), out = $('.lcn-msg', root);
    wireGoogle(root, out, safeBack() || (next && L.base + next));
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(form));
      const btn = $('button[type=submit]', form); btn.disabled = true; msg(out, '');
      try {
        if (mode === 'signin') {
          const { error } = await sb.auth.signInWithPassword({ email: f.email.trim(), password: f.password });
          if (error) throw error;
          go(safeBack() || (toShop && next) || 'membership-account');
        } else if (mode === 'signup') {
          const { data, error } = await sb.auth.signUp({ email: f.email.trim(), password: f.password, options: { data: { full_name: f.name?.trim(), ref: inviteCode() || undefined }, emailRedirectTo: location.origin + L.base + (next || 'membership-account') } });
          if (error) throw error;
          if (data.session) go(safeBack() || next || 'live-cam');
          else msg(out, 'Check your inbox and tap the link to confirm your email. Then log in.', true);
        } else if (mode === 'forgot') {
          const { error } = await sb.auth.resetPasswordForEmail(f.email.trim(), { redirectTo: location.origin + L.base + 'password-recovery' });
          if (error) throw error;
          msg(out, 'If that email has an account, a reset link is on its way.', true);
        } else {
          const { error } = await sb.auth.updateUser({ password: f.password });
          if (error) throw error;
          msg(out, 'Password saved. Taking you to your account…', true); setTimeout(() => go('membership-account'), 900);
        }
      } catch (err) { msg(out, /invalid login/i.test(err.message) ? 'That email and password do not match.' : err.message, false); }
      btn.disabled = false;
    });
  };
  sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') { mode = 'reset'; draw(); } });
  if (/type=recovery/.test(location.hash + location.search)) mode = 'reset';
  draw();
}

/* ---------------- my account ---------------- */
const fmt = d => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
async function accountPage(root) {
  const user = await getUser();
  const invite = location.hash === '#affiliate' || params.get('tab') === 'invite'; // ?tab=invite survives the log in page, a # does not
  if (!user) return go('login?redirect_to=' + encodeURIComponent(location.pathname + (invite ? '?tab=invite' : '')));
  if (params.has('tab')) history.replaceState(null, '', location.pathname + (invite ? '#affiliate' : ''));
  root.innerHTML = '<div class="lcn-card"><p class="lcn-sub">Loading your account…</p></div>';
  await claimInvite().catch(() => {}); // before they can pay
  await sb.rpc('web_claim').then(() => {}, () => {}); // Premium bought on the old site or gifted by email
  let m, tier;
  try { const [r, t] = await Promise.all([sb.rpc('web_my_membership'), getTier()]); if (r.error) throw r.error; m = r.data; tier = t; }
  catch { root.innerHTML = `<div class="lcn-card"><p class="lcn-sub">We could not load your account just now.</p><button class="lcn-btn" onclick="location.reload()">Try again</button></div>`; return; }
  const name = user.user_metadata?.full_name || user.user_metadata?.name || '';
  const first = (name || user.email).split(/[ @]/)[0];
  const premium = tier === 'premium';
  const usesPassword = (user.app_metadata?.providers || [user.app_metadata?.provider]).includes('email');
  const renew = !premium ? '' : m?.current_period_end
    ? (m.cancel_at_period_end || !m.has_stripe ? `Premium until ${fmt(m.current_period_end)}` : `Renews on ${fmt(m.current_period_end)}`)
    : 'Premium, no end date';
  const owes = !premium && ['past_due', 'unpaid'].includes(m?.status);
  root.innerHTML = `
    <div class="lcn-acc">
      <header class="lcn-acc-head">
        <div class="lcn-avatar" aria-hidden="true">${esc(first[0]?.toUpperCase() || '?')}</div>
        <div><h1>Hello, ${esc(first)}</h1><p class="lcn-sub">${esc(user.email)}</p></div>
        <span class="lcn-plan ${premium ? 'p' : ''}">${premium ? 'Premium' : 'Free'}</span>
      </header>
      <nav class="lcn-tabs" aria-label="My account"><a href="#">Account</a><a href="#affiliate">Invite friends</a></nav>
      <div id="tabAff" hidden></div><div id="tabAcc">
      ${premium ? `
      <section class="lcn-card lcn-acc-plan">
        <h2>Your Premium membership</h2>
        <p>${esc(renew)}. Every camera is unlocked on the live cam page.</p>
        <div class="lcn-actions"><a class="lcn-btn" href="${L.base}live-cam">Watch all cameras</a>${m?.has_stripe ? '<button class="lcn-btn alt" id="bill">Payments, receipts and cancelling</button>' : ''}</div>
      </section>` : `
      <section class="lcn-card lcn-acc-plan lcn-upsell">
        <h2>${owes ? 'Your last payment did not go through' : "You're on the free plan"}</h2>
        <p>${owes ? 'Your card was declined, so Premium is paused. Pay now and every camera opens again.' : `You can watch the multi-camera stream. Premium unlocks every camera on its own, in full screen, for ${PRICE} a month. Cancel any time. Payments are not refunded.`}</p>
        <div class="lcn-actions"><button class="lcn-btn" id="up">${owes ? `Pay ${PRICE} now` : `Get Premium · ${PRICE}/month`}</button>${owes ? '<button class="lcn-btn alt" id="bill">Change card or cancel</button>' : ''}<a class="lcn-btn alt" href="${L.base}live-cam">Watch the free stream</a></div>
      </section>`}
      <div class="lcn-acc-grid">
        <a class="lcn-tile" href="${L.base}live-cam"><b>Live cams</b><span>${premium ? 'All cameras' : 'Multi-camera stream'}</span></a>
        <a class="lcn-tile" href="${SHOP}#/orders"><b>Shop orders</b><span>Your merch orders, same account</span></a>
        <a class="lcn-tile" href="${L.base}contact-new"><b>Help</b><span>Questions about your account</span></a>
      </div>
      <section class="lcn-card">
        <h2>Your details</h2>
        <form class="lcn-form lcn-row" id="nm"><label>Name<input name="name" value="${esc(name)}" autocomplete="name"></label><button class="lcn-btn alt" type="submit">Save name</button></form>
        ${usesPassword ? '<form class="lcn-form lcn-row" id="pw"><label>New password<input type="password" name="password" minlength="8" autocomplete="new-password" required></label><button class="lcn-btn alt" type="submit">Change password</button></form>' : '<p class="lcn-sub">You log in with Google, so there is no password to manage here.</p>'}
        <div class="lcn-msg" hidden></div>
        <p><button class="lcn-btn ghost" id="out">Log out</button></p>
      </section></div>
    </div>`;
  const tab = () => {
    const aff = location.hash === '#affiliate';
    $('#tabAff', root).hidden = !aff; $('#tabAcc', root).hidden = aff;
    root.querySelectorAll('.lcn-tabs a').forEach(a => a.toggleAttribute('aria-current', (a.hash === '#affiliate') === aff));
    if (aff) affiliatePanel($('#tabAff', root));
  };
  tab(); addEventListener('hashchange', tab);
  const out = $('.lcn-msg', root);
  const run = (id, fn) => $(id, root)?.addEventListener('click', async e => { const b = e.currentTarget; b.disabled = true; try { await fn(); } catch (err) { msg(out, err.message, false); b.scrollIntoView({ block: 'center' }); } b.disabled = false; });
  run('#up', async () => { location.href = (await callFn('web-checkout', { origin: location.origin + L.base })).url; });
  run('#bill', async () => { location.href = (await callFn('web-portal', { origin: location.origin + L.base })).url; });
  run('#out', async () => { await sb.auth.signOut(); go(''); });
  $('#nm', root).addEventListener('submit', async e => {
    e.preventDefault(); const n = new FormData(e.target).get('name').trim();
    const { error } = await sb.auth.updateUser({ data: { full_name: n } });
    const p = error ? null : await sb.from('profiles').update({ full_name: n }).eq('id', user.id);
    const err = error || p?.error;
    msg(out, err ? err.message : 'Name saved.', !err);
  });
  $('#pw', root)?.addEventListener('submit', async e => {
    e.preventDefault();
    const { error } = await sb.auth.updateUser({ password: new FormData(e.target).get('password') });
    msg(out, error ? error.message : 'Password changed.', !error); if (!error) e.target.reset();
  });
}

/* ---------------- checkout (old links: ?pmpro_level=1 free, 3 premium) ---------------- */
async function checkoutPage(root) {
  const level = params.get('pmpro_level') || params.get('level') || '3';
  if (level === '1') return go('live-cam'); // free watching needs no account
  const user = await getUser();
  if (!user) return go('login?redirect_to=' + encodeURIComponent(location.pathname + location.search));
  root.innerHTML = '<div class="lcn-card lcn-narrow"><h1>Taking you to secure payment…</h1><p class="lcn-sub">Payments are handled by Stripe.</p><div class="lcn-msg" hidden></div></div>';
  try {
    if (await getTier().catch(() => 'none') === 'premium' && !(await sb.rpc('web_is_admin').then(r => r.data, () => false))) return go('membership-account');
    location.href = (await callFn('web-checkout', { origin: location.origin + L.base })).url;
  } catch (err) { msg($('.lcn-msg', root), err.message, false); }
}

async function confirmPage(root) {
  root.innerHTML = '<div class="lcn-card lcn-narrow"><h1>Thank you!</h1><p class="lcn-sub" id="st">Confirming your payment…</p></div>';
  for (let i = 0; i < 15; i++) {
    if (await getTier().catch(() => 'none') === 'premium') { $('#st', root).innerHTML = `You're Premium now. <a class="lcn-btn" href="${L.base}live-cam">Watch all cameras</a>`; document.documentElement.classList.add('lcn-premium'); return; }
    if (i % 5 === 2) await callFn('web-checkout', { check: true }).catch(() => {}); // Stripe's message is slow: ask Stripe directly
    await new Promise(r => setTimeout(r, 2000));
  }
  $('#st', root).innerHTML = `Payment received. It can take a minute to show, so check <a href="${L.base}membership-account">your account</a> shortly.`;
}

/* ---------------- snapshots (premium teaser, refreshed every hour) ---------------- */
async function snapshotsHtml() {
  const { data } = await sb.from('web_snapshots').select('title,image_url,taken_at').order('sort').order('cam_slug');
  const list = (data || []).filter(s => s.image_url);
  if (!list.length) return '';
  const at = new Date(Math.max(...list.map(s => +new Date(s.taken_at))));
  return `<section class="lcn-snaps"><h2>In the nest this hour</h2><p class="lcn-sub">Still pictures from the Premium cameras, updated every hour. Last taken at ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.</p>
    <div class="lcn-snap-grid">${list.map(s => `<figure><img loading="lazy" decoding="async" src="${esc(img(s.image_url))}" alt="${esc(s.title)} camera"><figcaption>${esc(s.title)}</figcaption></figure>`).join('')}</div></section>`;
}
const buyCard = user => `<section class="lcn-card lcn-buy lcn-upsell"><div><h2>Premium</h2><p class="lcn-price"><b>${PRICE}</b> a month</p>
  <ul><li>Every camera, live, on its own screen</li><li>Full screen on phone, tablet and computer</li><li>Cancel any time from your account</li></ul></div>
  <div class="lcn-buy-go"><a class="lcn-btn" href="${L.base}membership-checkout/?pmpro_level=3">Get Premium · ${PRICE}/month</a><small>Secure payment by Stripe${user ? '' : '. You will log in or create an account first'}. Renews monthly until you cancel. <a href="${L.base}terms-conditions">Subscription payments are not refunded</a>.</small></div></section>`;

/* ---------------- premium page ---------------- */
async function premiumPage(root) {
  const [user, tier] = await Promise.all([getUser(), getTier()]);
  if (tier === 'premium') {
    root.innerHTML = `<div class="lcn-card lcn-narrow"><h1>You're Premium</h1><p class="lcn-sub">Every camera is unlocked.</p><a class="lcn-btn" href="${L.base}live-cam">Watch all cameras</a></div>`;
    return;
  }
  root.innerHTML = `<h1 class="lcn-h1">See every corner of the nest</h1>${buyCard(user)}${await snapshotsHtml()}`;
}

/* ---------------- live cams ---------------- */
async function livePage(root) {
  let user, tier, cams;
  try { const [u, t, c] = await Promise.all([getUser(), getTier(), sb.rpc('web_cams')]); if (c.error) throw c.error; user = u; tier = t; cams = c.data; }
  catch { root.innerHTML = `<div class="lcn-card"><p class="lcn-sub">We could not load the cameras just now.</p><button class="lcn-btn" onclick="location.reload()">Try again</button></div>`; return; }
  const open = (cams || []).filter(c => !c.locked && (c.youtube_id || c.embed_html));
  const premium = tier === 'premium';
  learn(open.map(c => c.slug)); // all at once, so switching camera does not have to wait
  if (premium) {
    root.innerHTML = `<h1 class="lcn-h1">Live cams</h1><div class="lcn-stage"></div>
      <div class="lcn-cam-list" role="group" aria-label="Choose a camera">${open.map((c, i) => `<button type="button" class="lcn-cam-pick${i ? '' : ' on'}" data-i="${i}" aria-pressed="${!i}"><span class="lcn-live-dot"></span><span class="t">${esc(c.title)}</span></button>`).join('')}</div>`;
    const stage = $('.lcn-stage', root);
    const show = c => { stage.innerHTML = ''; mountPlayer(stage.appendChild(document.createElement('div')), c); };
    if (open[0]) show(open[0]);
    // switching camera keeps the page where it is (no jump): the player box keeps its size while the new camera loads
    root.querySelectorAll('.lcn-cam-pick').forEach(b => b.addEventListener('click', () => {
      if (b.classList.contains('on')) return;
      root.querySelectorAll('.lcn-cam-pick').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
      const y = scrollY; show(open[+b.dataset.i]); if (scrollY !== y) scrollTo(0, y);
    }));
    return;
  }
  // the free camera is open to everyone: no account, no email (client request)
  const free = open.filter(c => c.tier !== 'premium');
  const teaser = await snapshotsHtml();
  root.innerHTML = `<h1 class="lcn-h1">Live cams</h1><div class="lcn-stage"></div>
    <p class="lcn-sub">${free[0] ? 'You are watching the free multi-camera stream. No sign-up needed.' : 'The free camera is resting just now. Please check back soon.'}</p>${buyCard(user)}${teaser}`;
  if (free[0]) mountPlayer($('.lcn-stage', root).appendChild(document.createElement('div')), free[0]);
  else $('.lcn-stage', root).remove();
}

/* ---------------- our chicks (added in the admin) ---------------- */
async function chicksPage(root) {
  const { data } = await sb.from('web_chicks').select('name,title,tagline,image_url,body_html').eq('published', true).order('sort');
  const list = data || [];
  root.innerHTML = `<h1 class="lcn-h1">Our chicks</h1>${list.length ? `<div class="lcn-chicks">${list.map(c => `<article class="lcn-chick">${c.image_url ? `<img loading="lazy" decoding="async" src="${esc(img(c.image_url))}" alt="${esc(c.name)}">` : ''}<h2>${esc(c.name)}</h2>${c.title ? `<p class="lcn-sub">${esc(c.title)}</p>` : ''}${c.body_html ? `<p>${esc(c.body_html)}</p>` : ''}</article>`).join('')}</div>`
    : `<div class="lcn-card"><h2>The chicks are still in their eggs</h2><p>Watch the incubator camera on the home page. Each chick gets its own card here once it hatches.</p><a class="lcn-btn" href="${L.base}">Watch the incubator</a></div>`}`;
}

const APPS = {
  ...FLOCK_APPS,
  login: loginPage, account: accountPage, checkout: checkoutPage, confirm: confirmPage,
  premium: premiumPage, live: livePage, free: livePage,
  signup: r => { location.hash = '#signup'; loginPage(r); },
};

export function memberPages() {
  const root = document.querySelector('[data-app]');
  if (root) Promise.resolve(APPS[root.dataset.app]?.(root)).catch(() => { root.innerHTML = '<div class="lcn-card"><p class="lcn-sub">This page could not load just now.</p><button class="lcn-btn" onclick="location.reload()">Try again</button></div>'; });
}
