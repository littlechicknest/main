// Member pages: login/sign up, account, checkout, confirmation, camera pages. Each lives in <div data-app="...">.
import { sb, img } from './data.js';

const L = window.LCN || { base: '/', url: '', key: '' };
const $ = (s, r = document) => r.querySelector(s);
const esc = s => { const d = document.createElement('div'); d.textContent = s ?? ''; return d.innerHTML; };
const go = path => { location.href = L.base + path.replace(/^\//, ''); };
const params = new URLSearchParams(location.search);
const PRICE_LABEL = '£5.99';

export const getUser = async () => (await sb.auth.getSession()).data.session?.user || null;

async function callFn(name, body) {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(`${L.url}/functions/v1/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: L.key, Authorization: `Bearer ${session?.access_token || L.key}` },
    body: JSON.stringify(body || {}),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Something went wrong. Please try again.');
  return j;
}

const redirectBack = () => {
  const to = params.get('redirect_to');
  try { const u = new URL(to, location.origin); if (u.origin === location.origin) return u.pathname + u.search; } catch {}
  return null;
};

const msg = (el, text, ok) => { el.textContent = text; el.className = 'lcn-msg ' + (ok ? 'ok' : 'err'); el.hidden = !text; };

/* ---------------- login / sign up / forgot / reset ---------------- */
function loginPage(root) {
  let mode = location.hash === '#signup' ? 'signup' : 'signin';
  const draw = () => {
    root.innerHTML = `
      <div class="lcn-card lcn-narrow">
        <h1>${mode === 'signup' ? 'Create your account' : mode === 'forgot' ? 'Reset your password' : mode === 'reset' ? 'Choose a new password' : 'Welcome back'}</h1>
        <p class="lcn-sub">${mode === 'signup' ? 'One account for the live cams and the shop.' : mode === 'forgot' ? 'We will email you a link to set a new one.' : mode === 'reset' ? 'Pick something you will remember.' : 'Log in to watch the hens live.'}</p>
        <form class="lcn-form" novalidate>
          ${mode === 'signup' ? '<label>Your name<input name="name" autocomplete="name" required></label>' : ''}
          ${mode !== 'reset' ? '<label>Email<input name="email" type="email" autocomplete="email" required></label>' : ''}
          ${mode !== 'forgot' ? `<label>${mode === 'reset' ? 'New password' : 'Password'}<input name="password" type="password" minlength="8" autocomplete="${mode === 'signin' ? 'current-password' : 'new-password'}" required></label>` : ''}
          <button class="lcn-btn" type="submit">${{ signin: 'Log in', signup: 'Create account', forgot: 'Send reset link', reset: 'Save password' }[mode]}</button>
          <div class="lcn-msg" hidden></div>
        </form>
        <p class="lcn-links">
          ${mode === 'signin' ? '<a href="#" data-m="forgot">Forgot your password?</a> · <a href="#" data-m="signup">Create an account</a>' : mode === 'reset' ? '' : '<a href="#" data-m="signin">Back to log in</a>'}
        </p>
      </div>`;
    root.querySelectorAll('[data-m]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); mode = a.dataset.m; draw(); }));
    const form = $('form', root), out = $('.lcn-msg', root);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(form));
      const btn = $('button', form); btn.disabled = true; msg(out, '');
      try {
        if (mode === 'signin') {
          const { error } = await sb.auth.signInWithPassword({ email: f.email.trim(), password: f.password });
          if (error) throw error;
          go(redirectBack() || 'membership-account');
        } else if (mode === 'signup') {
          const { data, error } = await sb.auth.signUp({ email: f.email.trim(), password: f.password, options: { data: { full_name: f.name?.trim() }, emailRedirectTo: location.origin + L.base + 'membership-account' } });
          if (error) throw error;
          if (data.session) go(redirectBack() || 'membership-account');
          else msg(out, 'Check your email to confirm your address, then log in.', true);
        } else if (mode === 'forgot') {
          const { error } = await sb.auth.resetPasswordForEmail(f.email.trim(), { redirectTo: location.origin + L.base + 'password-recovery' });
          if (error) throw error;
          msg(out, 'If that email has an account, a reset link is on its way.', true);
        } else if (mode === 'reset') {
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

/* ---------------- account ---------------- */
const fmt = d => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
async function accountPage(root) {
  const user = await getUser();
  if (!user) return go('login?redirect_to=' + encodeURIComponent(location.pathname));
  root.innerHTML = '<div class="lcn-card"><p>Loading…</p></div>';
  await sb.rpc('web_claim').then(() => {}, () => {}); // attaches an existing WordPress/Stripe subscription by email
  const { data: m } = await sb.rpc('web_my_membership');
  const tier = (await sb.rpc('web_tier')).data;
  const name = user.user_metadata?.full_name || '';
  let plan;
  if (tier === 'premium') plan = m?.cancel_at_period_end ? `Premium, ends ${fmt(m.current_period_end)}` : `Premium, renews ${m?.current_period_end ? fmt(m.current_period_end) : 'monthly'}`;
  else if (tier === 'free') plan = `Free access until ${fmt(m.free_until)}`;
  else plan = m?.tier ? 'No active plan' : 'No plan yet';
  const canFree = !m?.tier;
  root.innerHTML = `
    <div class="lcn-card">
      <h1>My account</h1>
      <dl class="lcn-dl"><dt>Name</dt><dd>${esc(name) || '—'}</dd><dt>Email</dt><dd>${esc(user.email)}</dd><dt>Plan</dt><dd><b>${esc(plan)}</b></dd></dl>
      <div class="lcn-actions">
        ${tier === 'premium' ? `<a class="lcn-btn" href="${L.base}premium">Watch all cameras</a>` : `<button class="lcn-btn" id="up">Get Premium · ${PRICE_LABEL}/month</button>`}
        ${canFree ? '<button class="lcn-btn alt" id="free">Try 5 days free</button>' : tier === 'free' ? `<a class="lcn-btn alt" href="${L.base}free-access">Watch free cameras</a>` : ''}
        ${m?.has_stripe ? '<button class="lcn-btn alt" id="bill">Billing &amp; cancel</button>' : ''}
        <button class="lcn-btn ghost" id="out">Log out</button>
      </div>
      <div class="lcn-msg" hidden></div>
      <h2>Change password</h2>
      <form class="lcn-form" id="pw"><label>New password<input type="password" name="password" minlength="8" autocomplete="new-password" required></label><button class="lcn-btn alt" type="submit">Save password</button></form>
    </div>`;
  const out = $('.lcn-msg', root);
  const run = (id, fn) => $(id, root)?.addEventListener('click', async e => { e.target.disabled = true; try { await fn(); } catch (err) { msg(out, err.message, false); } e.target.disabled = false; });
  run('#up', async () => { const j = await callFn('web-checkout', { origin: location.origin + L.base }); location.href = j.url; });
  run('#free', async () => { const { error } = await sb.rpc('web_start_free'); if (error) throw error; go('free-access'); });
  run('#bill', async () => { const j = await callFn('web-portal', { origin: location.origin + L.base }); location.href = j.url; });
  run('#out', async () => { await sb.auth.signOut(); go(''); });
  $('#pw', root).addEventListener('submit', async e => {
    e.preventDefault();
    const { error } = await sb.auth.updateUser({ password: new FormData(e.target).get('password') });
    msg(out, error ? error.message : 'Password saved.', !error); if (!error) e.target.reset();
  });
}

/* ---------------- checkout (links from the old site: ?pmpro_level=1 free, 3 premium) ---------------- */
async function checkoutPage(root) {
  const level = params.get('pmpro_level') || params.get('level') || '3';
  const user = await getUser();
  if (!user) return go('login?redirect_to=' + encodeURIComponent(location.pathname + location.search) + (location.hash || '') + '#signup');
  root.innerHTML = `<div class="lcn-card lcn-narrow"><h1>${level === '1' ? 'Starting your free access…' : 'Taking you to secure payment…'}</h1><p class="lcn-sub">One moment.</p><div class="lcn-msg" hidden></div></div>`;
  const out = $('.lcn-msg', root);
  try {
    if (level === '1') {
      const tier = (await sb.rpc('web_tier')).data;
      if (tier === 'premium') return go('premium');
      const { error } = await sb.rpc('web_start_free'); if (error) throw error;
      go('free-access');
    } else {
      if ((await sb.rpc('web_tier')).data === 'premium' && !(await sb.rpc('web_is_admin').then(r => r.data, () => false))) return go('membership-account');
      const j = await callFn('web-checkout', { origin: location.origin + L.base });
      location.href = j.url;
    }
  } catch (err) { msg(out, err.message, false); }
}

async function confirmPage(root) {
  root.innerHTML = '<div class="lcn-card lcn-narrow"><h1>Thank you!</h1><p class="lcn-sub" id="st">Confirming your payment…</p></div>';
  for (let i = 0; i < 15; i++) {
    if ((await sb.rpc('web_tier')).data === 'premium') { $('#st', root).innerHTML = `You are now Premium. <a class="lcn-btn" href="${L.base}premium">Watch all cameras</a>`; return; }
    await new Promise(r => setTimeout(r, 2000));
  }
  $('#st', root).innerHTML = `Payment received. It can take a minute to show up, so please check <a href="${L.base}membership-account">your account</a>.`;
}

/* ---------------- camera pages ---------------- */
async function camsPage(root, which) {
  const user = await getUser();
  const [{ data: cams }, tier] = await Promise.all([sb.rpc('web_cams'), sb.rpc('web_tier').then(r => r.data)]);
  const list = (cams || []).filter(c => which === 'premium' ? true : c.tier !== 'premium');
  const need = which === 'premium' ? 'premium' : 'free';
  const has = tier === 'premium' || (need === 'free' && tier === 'free');
  const card = c => c.locked
    ? `<div class="lcn-cam locked"><div class="lcn-cam-box"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg><span>${c.tier === 'premium' ? 'Premium camera' : 'Free access camera'}</span></div><h3>${esc(c.title)}</h3></div>`
    : `<div class="lcn-cam"><div class="lcn-cam-box" data-yt="${esc(c.youtube_id)}"><img loading="lazy" alt="" src="https://i.ytimg.com/vi/${esc(c.youtube_id)}/hqdefault.jpg"><button aria-label="Play ${esc(c.title)}"><svg width="54" height="54" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#fb5b12"/><path d="M10 8l6 4-6 4z" fill="#fff"/></svg></button></div><h3>${esc(c.title)}</h3></div>`;
  const head = which === 'premium' ? 'Premium cameras' : 'Free access';
  const gate = has ? '' : `<div class="lcn-card lcn-gate"><h2>${which === 'premium' ? 'Premium members only' : 'Log in to watch'}</h2><p>${which === 'premium' ? `Every camera, one pass: ${PRICE_LABEL}/month, cancel any time.` : 'Start your 5 days of free access to watch the flock.'}</p>
      <p>${which === 'premium' ? `<a class="lcn-btn" href="${L.base}membership-checkout/?pmpro_level=3">Get Premium access</a>` : `<a class="lcn-btn" href="${L.base}membership-checkout/?pmpro_level=1">Try 5 days free</a>`} ${user ? '' : `<a class="lcn-btn alt" href="${L.base}login?redirect_to=${encodeURIComponent(location.pathname)}">Log in</a>`}</p></div>`;
  root.innerHTML = `<h1 class="lcn-h1">${head}</h1>${gate}<div class="lcn-grid">${list.map(card).join('')}</div>`;
  root.addEventListener('click', e => {
    const box = e.target.closest('[data-yt]'); if (!box) return;
    box.innerHTML = `<iframe src="https://www.youtube.com/embed/${encodeURIComponent(box.dataset.yt)}?autoplay=1&mute=1&playsinline=1&rel=0" allow="autoplay; encrypted-media; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
  });
}

const APPS = {
  login: loginPage, account: accountPage, checkout: checkoutPage, confirm: confirmPage,
  premium: r => camsPage(r, 'premium'), free: r => camsPage(r, 'free'),
  signup: r => { location.hash = '#signup'; loginPage(r); },
};

export function memberPages() {
  const root = document.querySelector('[data-app]');
  if (root) APPS[root.dataset.app]?.(root);
}
