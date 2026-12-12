// Header (dropdowns, mobile drawer, active link) + "Get the app" (installs the PWA where the browser allows it, clear steps where it doesn't).
const L = window.LCN || { base: '/' };
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function header() {
  const hdr = $('#lcnHdr'); if (!hdr) return;
  // active page
  const here = location.pathname.replace(/\/+$/, '/');
  $$('.hdr-nav a.nl, .drawer nav a').forEach(a => {
    const p = new URL(a.href, location.href).pathname.replace(/\/+$/, '/');
    if (p === here || (p !== L.base && here.startsWith(p)) || (p.endsWith('/our-hens/') && here.includes('/archives/hens/'))) a.setAttribute('aria-current', 'page');
  });
  // dropdowns: hover opens on desktop (CSS); click/keyboard toggles everywhere
  const subs = $$('.has-sub', hdr);
  const close = except => subs.forEach(li => { if (li !== except) { li.classList.remove('open'); $('button', li).setAttribute('aria-expanded', 'false'); } });
  subs.forEach(li => {
    const b = $('button', li);
    b.addEventListener('click', e => { e.stopPropagation(); const o = !li.classList.contains('open'); close(li); li.classList.toggle('open', o); b.setAttribute('aria-expanded', String(o)); });
    li.addEventListener('keydown', e => { if (e.key === 'Escape') { close(); b.focus(); } });
  });
  document.addEventListener('click', () => close());
  // shadow once the page scrolls
  const onScroll = () => hdr.classList.toggle('scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  // mobile drawer
  const dr = $('#lcnDrawer'), burger = $('.hdr-burger', hdr);
  const setDr = open => {
    if (open) { dr.hidden = false; requestAnimationFrame(() => dr.classList.add('on')); document.documentElement.classList.add('lcn-lock'); }
    else { dr.classList.remove('on'); document.documentElement.classList.remove('lcn-lock'); setTimeout(() => { if (!dr.classList.contains('on')) dr.hidden = true; }, 250); }
    burger.setAttribute('aria-expanded', String(open));
  };
  burger?.addEventListener('click', () => setDr(true));
  dr?.addEventListener('click', e => { if (e.target.closest('[data-close]') || e.target.closest('a[href]')) setDr(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && dr && !dr.hidden) setDr(false); });
}

/* ---------- Get the app ---------- */
const SHARE = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m0 0-4 4m4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
const PLUS = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/></svg>';
const DOTS = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="19" r="1.6" fill="currentColor"/></svg>';
const steps = list => `<ol class="app-steps">${list.map((s, i) => `<li><span class="n">${i + 1}</span><span>${s}</span></li>`).join('')}</ol>`;

export function getApp() {
  const m = $('#lcnApp'); if (!m) return;
  const body = $('.app-m-body', m);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register(L.base + 'sw.js', { scope: L.base }).catch(() => {});
  if (standalone) { document.documentElement.classList.add('lcn-app'); return; }

  const ua = navigator.userAgent;
  const iOS = /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /android/i.test(ua);
  const safariMac = !iOS && /Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua);
  const firefox = /firefox|fxios/i.test(ua);
  const samsung = /SamsungBrowser/i.test(ua);
  let deferred = null;

  const render = () => {
    if (deferred) {
      body.innerHTML = '<button type="button" class="pbtn app-go">Install the app</button><p class="app-note">Free. Takes a second. You can remove it any time.</p>';
      $('.app-go', body).onclick = async () => { const d = deferred; deferred = null; d.prompt(); const r = await d.userChoice.catch(() => ({})); if (r.outcome === 'accepted') done(); else render(); };
      return;
    }
    if (iOS) body.innerHTML = steps([`Tap the <b>Share</b> button ${SHARE} in the browser bar`, `Scroll down and tap <b>Add to Home Screen</b> ${PLUS}`, 'Tap <b>Add</b>. The chick icon appears on your home screen']);
    else if (safariMac) body.innerHTML = steps(['In the menu bar, click <b>File</b>', 'Choose <b>Add to Dock</b>', 'Click <b>Add</b>. Open it from your Dock any time']);
    else if (firefox && !android) body.innerHTML = '<p class="app-note">Firefox on computers can’t install web apps. Open this page in <b>Chrome</b>, <b>Edge</b> or <b>Safari</b>, or on your phone, and tap Get the app again.</p>';
    else if (android || samsung || firefox) body.innerHTML = steps([`Tap the browser menu ${DOTS}`, 'Tap <b>Install app</b> or <b>Add to Home screen</b>', 'Tap <b>Install</b>']);
    else body.innerHTML = steps([`Click the install icon at the right end of the address bar, or open the menu ${DOTS}`, 'Choose <b>Install Little Chick Nest</b> (in Edge: <b>Apps</b> then <b>Install this site as an app</b>)', 'Click <b>Install</b>']);
  };
  const open = () => { render(); m.hidden = false; requestAnimationFrame(() => m.classList.add('on')); $('.app-go, .app-m-x', m)?.focus(); };
  const shut = () => { m.classList.remove('on'); setTimeout(() => { if (!m.classList.contains('on')) m.hidden = true; }, 200); };
  const done = () => { body.innerHTML = '<p class="app-ok">All set. Find Little Chick Nest on your home screen.</p>'; setTimeout(shut, 2200); };

  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; if (!m.hidden) render(); });
  addEventListener('appinstalled', () => { deferred = null; done(); document.documentElement.classList.add('lcn-app'); });
  m.addEventListener('click', e => { if (e.target.closest('[data-close]')) shut(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !m.hidden) shut(); });
  document.addEventListener('click', e => {
    const a = e.target.closest?.('a[href$="#get-app"], .lcn-get-app'); if (!a) return;
    e.preventDefault(); open();
  });
}
