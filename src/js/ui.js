// Replaces what Elementor / Astra / SmartMenus JavaScript did on the WordPress site.
// Plain DOM code, no jQuery. Everything is optional: a missing element just skips its block.
import Swiper from 'swiper';
import { Navigation, Pagination, Autoplay } from 'swiper/modules';
import 'swiper/css';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const json = s => { try { return JSON.parse(s || '{}'); } catch { return {}; } };

/* ---- Astra: body class that decides desktop vs mobile header ---- */
export function breakpointClass() {
  const mq = matchMedia('(max-width:921.99px)');
  const apply = m => { document.body.classList.toggle('ast-header-break-point', m); document.body.classList.toggle('ast-desktop', !m); };
  apply(mq.matches);
  mq.addEventListener?.('change', e => apply(e.matches));
}

/* ---- Elementor "stretch section to full width" ---- */
export function stretchSections() {
  const run = () => $$('.elementor-section-stretched').forEach(s => {
    s.style.width = ''; s.style.left = '';
    const w = document.documentElement.clientWidth;
    const off = s.getBoundingClientRect().left + scrollX;
    s.style.width = w + 'px';
    s.style.left = (parseFloat(s.style.left || 0) - off) + 'px';
  });
  run(); addEventListener('resize', run, { passive: true }); addEventListener('load', run);
}

/* ---- Navigation menus (burger + sub menus) ---- */
export function menus() {
  $$('.elementor-menu-toggle').forEach(t => {
    const toggle = () => {
      const open = !t.classList.contains('elementor-active');
      t.classList.toggle('elementor-active', open);
      t.setAttribute('aria-expanded', open);
      const nav = t.parentElement.querySelector('.elementor-nav-menu--dropdown');
      if (nav) { nav.setAttribute('aria-hidden', !open); $$('a', nav).forEach(a => a.tabIndex = open ? 0 : -1); }
    };
    t.addEventListener('click', toggle);
    t.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
  });
  // sub menus: open on click of the arrow (or the link when it has no real target)
  $$('.elementor-nav-menu li.menu-item-has-children').forEach(li => {
    const a = li.querySelector(':scope > a'); const sub = li.querySelector(':scope > .sub-menu'); if (!a || !sub) return;
    const set = open => { li.classList.toggle('lcn-open', open); sub.style.display = open ? 'block' : ''; a.setAttribute('aria-expanded', open); a.classList.toggle('highlighted', open); };
    const arrow = a.querySelector('.sub-arrow, .dropdown-menu-toggle');
    li.addEventListener('mouseenter', () => { if (matchMedia('(hover:hover) and (min-width:922px)').matches && !li.closest('.elementor-nav-menu--dropdown')) set(true); });
    li.addEventListener('mouseleave', () => { if (matchMedia('(hover:hover) and (min-width:922px)').matches && !li.closest('.elementor-nav-menu--dropdown')) set(false); });
    li.querySelectorAll(':scope > a .sub-arrow, :scope > a .dropdown-menu-toggle').forEach(x => x.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); set(!li.classList.contains('lcn-open')); }));
    void arrow;
  });
  document.addEventListener('click', e => { if (!e.target.closest('.menu-item-has-children')) $$('.lcn-open').forEach(li => { li.classList.remove('lcn-open'); const s = li.querySelector(':scope > .sub-menu'); if (s) s.style.display = ''; }); });
}

/* ---- Carousels (Elementor loop/nested carousel -> Swiper) ---- */
export function carousels(root = document) {
  $$('.elementor-widget-loop-carousel, .elementor-widget-nested-carousel', root).forEach(w => {
    const el = $('.swiper', w); if (!el || el.swiper) return;
    const s = json(w.dataset.settings);
    const gap = n => { const v = s['image_spacing_custom' + n]?.size; return v === undefined || v === '' ? undefined : Number(v) || 0; }; // 0 is a real setting
    const per = n => Number(s['slides_to_show' + n]) || undefined;
    const d = per('') || 1, t = per('_tablet') || Math.min(d, 2), m = per('_mobile') || 1;
    const sp = gap('') ?? 0, spT = gap('_tablet') ?? sp, spM = gap('_mobile') ?? spT;
    if (s.pagination === 'bullets' && !$('.swiper-pagination', w)) el.insertAdjacentHTML('afterend', '<div class="swiper-pagination"></div>');
    new Swiper(el, {
      modules: [Navigation, Pagination, Autoplay],
      slidesPerView: m, spaceBetween: spM, speed: Number(s.speed) || 500, loop: false,
      slidesPerGroup: 1,
      breakpoints: { 768: { slidesPerView: t, spaceBetween: spT }, 1025: { slidesPerView: d, spaceBetween: sp } },
      autoplay: s.autoplay === 'yes' ? { delay: Number(s.autoplay_speed) || 5000, pauseOnMouseEnter: s.pause_on_hover === 'yes', disableOnInteraction: false } : false,
      navigation: { prevEl: $('.elementor-swiper-button-prev', w), nextEl: $('.elementor-swiper-button-next', w) },
      pagination: s.pagination === 'bullets' ? { el: $('.swiper-pagination', w), clickable: true } : false,
    });
  });
}

/* ---- Forms (newsletter + contact) are wired in data.js ---- */

/* ---- Site scripts ported from the WordPress snippets ---- */
export function youtubeLazy() {
  const go = () => $$('iframe[data-lcn-src]').forEach(f => { if (f.offsetParent !== null && !f.src) f.src = f.getAttribute('data-lcn-src'); });
  ['scroll', 'touchstart', 'mousemove', 'keydown', 'click'].forEach(ev => addEventListener(ev, go, { once: true, passive: true }));
  addEventListener('load', () => setTimeout(go, 1500));
  addEventListener('resize', go, { passive: true });
}

export function countdown() {
  const el = document.getElementById('lcnCd'); if (!el) return;
  (function t() {
    const to = new Date(el.dataset.to).getTime(); // re-read each second: the admin setting can change it after load
    const s = Math.max(0, Math.floor((to - Date.now()) / 1000));
    el.hidden = !s; if (el.nextElementSibling) el.nextElementSibling.hidden = !!s;
    const v = { d: Math.floor(s / 86400), h: Math.floor(s % 86400 / 3600), m: Math.floor(s % 3600 / 60), s: s % 60 };
    if (s) $$('b', el).forEach(b => b.textContent = v[b.dataset.u]);
    setTimeout(t, 1000);
  })();
}

export function installPrompt() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const box = document.getElementById('lcn-install'), go = document.getElementById('lcn-install-go'), msg = document.getElementById('lcn-install-msg');
  if (!box || !go || !msg) return;
  let deferred; const ua = navigator.userAgent;
  const isIOS = /iphone|ipad|ipod/i.test(ua) || (ua.includes('Mac') && 'ontouchend' in document);
  const mobile = /android|mobi/i.test(ua) || isIOS;
  const seen = +localStorage.getItem('lcnInstallSeen') || 0;
  const autoOK = !standalone && Date.now() - seen > 30 * 864e5;
  const show = () => { localStorage.setItem('lcnInstallSeen', Date.now()); box.classList.add('show'); };
  const hide = () => box.classList.remove('show');
  const setHelp = () => {
    if (deferred) { msg.textContent = 'Watch the flock live in one tap on your phone, tablet or computer, right from your home screen or desktop.'; go.textContent = 'Install app'; return; }
    if (isIOS) msg.innerHTML = 'Tap the <b>Share</b> button <span style="font-size:18px">&#x2191;&#xFE0E;</span> at the bottom of Safari, then choose <b>Add to Home Screen</b>.';
    else if (mobile) msg.innerHTML = 'Open your browser menu <b>&#8942;</b> and tap <b>Install app</b> or <b>Add to Home screen</b>.';
    else msg.innerHTML = 'Click the <b>install</b> icon at the right of the address bar (Chrome or Edge), or open this site on your phone and add it to your home screen.';
    go.textContent = 'Got it';
  };
  box.querySelector('.x')?.addEventListener('click', hide); box.querySelector('.later')?.addEventListener('click', hide);
  box.addEventListener('click', e => { if (e.target === box) hide(); });
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; setHelp(); if (autoOK) setTimeout(show, 2500); });
  go.addEventListener('click', () => { if (deferred) { deferred.prompt(); deferred.userChoice.then(hide); deferred = null; setHelp(); } else hide(); });
  addEventListener('appinstalled', hide);
  document.addEventListener('click', e => {
    const a = e.target.closest?.('a[href$="#get-app"], .lcn-get-app'); if (!a) return;
    e.preventDefault(); setHelp(); box.classList.add('show');
  });
  setHelp();
  if (isIOS && autoOK) setTimeout(show, 2500);
}

export function initUI() {
  breakpointClass(); stretchSections(); menus(); carousels(); countdown();
}
