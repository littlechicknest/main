// Cookie consent (+ Meta Pixel only after "targeting" consent, as on the old site) and the language switcher (Google Translate).
const COOKIE = 'lcn_cookie_consent';
const PIXEL_ID = '1456642673297758';
const $ = (s, r = document) => r.querySelector(s);

const getConsent = () => { const m = document.cookie.match(new RegExp('(?:^|; )' + COOKIE + '=([^;]*)')); try { return m ? JSON.parse(decodeURIComponent(m[1])) : null; } catch { return null; } };
const setConsent = level => { document.cookie = `${COOKIE}=${encodeURIComponent(JSON.stringify({ level, at: Date.now() }))};path=/;max-age=${182 * 86400};SameSite=Lax`; };

function loadPixel() {
  if (window.fbq) return;
  /* eslint-disable */
  !function (f, b, e, v, n, t, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s); }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
  window.fbq('init', PIXEL_ID); window.fbq('track', 'PageView');
}

// consent withdrawn mid-visit: tell the loaded Pixel to stop sending; given again: resume
function apply(level) {
  if (level.includes('targeting')) { if (window.fbq) window.fbq('consent', 'grant'); else loadPixel(); }
  else if (window.fbq) window.fbq('consent', 'revoke');
}

export function consent() {
  const c = getConsent();
  if (c) apply(c.level || []);
  const root = document.createElement('div'); root.className = 'lcn-cc'; document.body.appendChild(root);
  const close = () => (root.innerHTML = btn());
  const save = level => { setConsent(level); apply(level); close(); };
  const btn = () => '<button class="lcn-cc-fab" aria-label="Cookie settings" title="Cookie settings"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.5A9 9 0 1 1 11.5 3a3 3 0 0 0 3.5 3.5 3 3 0 0 0 3.5 3.5 3 3 0 0 0 2.5 2.5z"/><circle cx="8.5" cy="10" r=".8" fill="currentColor"/><circle cx="9" cy="15" r=".8" fill="currentColor"/><circle cx="14" cy="15.5" r=".8" fill="currentColor"/></svg></button>';
  const banner = () => `<div class="lcn-cc-box" role="dialog" aria-label="Cookie consent"><b>Cookie Consent</b><p>Hi, we use cookies to ensure the website's proper operation, to analyze traffic and performance, and to provide social media features. <button class="lcn-cc-link" data-a="settings">Cookie Settings</button></p><div><button class="lcn-cc-b p" data-a="all">Accept all</button><button class="lcn-cc-b" data-a="necessary">Accept necessary</button></div></div>`;
  const settings = () => `<div class="lcn-cc-modal"><div class="lcn-cc-panel" role="dialog" aria-label="Cookie preferences"><h3>Cookie preferences</h3>
    <label><input type="checkbox" checked disabled> <b>Strictly necessary</b><small>Keep you signed in and the site working. Always on.</small></label>
    <label><input type="checkbox" id="cc-an" ${(getConsent()?.level || []).includes('analytics') ? 'checked' : ''}> <b>Performance &amp; analytics</b><small>Help us see which pages are used.</small></label>
    <label><input type="checkbox" id="cc-tg" ${(getConsent()?.level || []).includes('targeting') ? 'checked' : ''}> <b>Targeting &amp; social media</b><small>Meta (Facebook) Pixel, used to measure our adverts.</small></label>
    <div><button class="lcn-cc-b p" data-a="save">Save settings</button><button class="lcn-cc-b" data-a="all">Accept all</button><button class="lcn-cc-b" data-a="necessary">Reject all</button></div></div></div>`;
  root.innerHTML = c ? btn() : banner();
  root.addEventListener('click', e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (e.target.closest('.lcn-cc-fab')) { root.innerHTML = settings(); return; }
    if (!a) { if (e.target.classList.contains('lcn-cc-modal')) close(); return; }
    if (a === 'settings') root.innerHTML = settings();
    else if (a === 'all') save(['necessary', 'analytics', 'targeting']);
    else if (a === 'necessary') save(['necessary']);
    else if (a === 'save') save(['necessary', ...($('#cc-an', root).checked ? ['analytics'] : []), ...($('#cc-tg', root).checked ? ['targeting'] : [])]);
  });
}

/* ---- language switcher: fills the empty "shortcode" slots in header/footer (where GTranslate used to sit) ---- */
const LANGS = [['en', 'English'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['it', 'Italiano'], ['pt', 'Português'], ['nl', 'Nederlands'], ['pl', 'Polski'], ['ro', 'Română'], ['ru', 'Русский'], ['uk', 'Українська'], ['tr', 'Türkçe'], ['ar', 'العربية'], ['hi', 'हिन्दी'], ['zh-CN', '中文'], ['ja', '日本語'], ['ko', '한국어'], ['sv', 'Svenska'], ['da', 'Dansk'], ['cs', 'Čeština']];
const curLang = () => { const m = document.cookie.match(/(?:^|; )googtrans=\/en\/([\w-]+)/); return m ? m[1] : 'en'; };
function setLang(code) {
  const v = code === 'en' ? '' : `/en/${code}`;
  const host = location.hostname;
  for (const d of ['', `;domain=${host}`, `;domain=.${host.replace(/^www\./, '')}`]) document.cookie = `googtrans=${v};path=/${d}${v ? '' : ';expires=Thu, 01 Jan 1970 00:00:00 GMT'}`;
  location.reload();
}
export function languages() {
  const slots = [...document.querySelectorAll('.lcn-lang-slot, .elementor-widget-shortcode .elementor-shortcode')].filter(s => !s.textContent.trim() && !s.children.length);
  if (!slots.length) return;
  const cur = curLang();
  slots.forEach(s => {
    s.innerHTML = `<div class="lcn-lang notranslate"><button type="button" aria-haspopup="listbox"><img class="fl" alt="" src="${(window.LCN||{base:'/'}).base}a/flags/${cur}.svg" onerror="this.remove()"> <span class="t">${LANGS.find(l => l[0] === cur)?.[1] || 'English'}</span> <i>▾</i></button><ul role="listbox" hidden>${LANGS.map(([c, n]) => `<li role="option" tabindex="0" data-l="${c}"><img class="fl" alt="" src="${(window.LCN||{base:'/'}).base}a/flags/${c}.svg" onerror="this.remove()"> ${n}</li>`).join('')}</ul></div>`;
    const box = s.firstElementChild, b = $('button', box), ul = $('ul', box);
    b.onclick = e => { e.stopPropagation(); ul.hidden = !ul.hidden; };
    ul.onclick = e => { const l = e.target.closest('[data-l]')?.dataset.l; if (l) setLang(l); };
    ul.onkeydown = e => { const l = e.target.closest('[data-l]')?.dataset.l; if (l && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setLang(l); } else if (e.key === 'Escape') { ul.hidden = true; b.focus(); } };
  });
  document.addEventListener('click', () => document.querySelectorAll('.lcn-lang ul').forEach(u => (u.hidden = true)));
  if (cur !== 'en') {
    window.googleTranslateElementInit = () => new window.google.translate.TranslateElement({ pageLanguage: 'en', autoDisplay: false }, 'lcn-gt');
    const d = document.createElement('div'); d.id = 'lcn-gt'; d.style.display = 'none'; document.body.appendChild(d);
    const sc = document.createElement('script'); sc.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit'; document.head.appendChild(sc);
  }
}

/* ---- Membership page: the Free card button (was added by a script on the old site) ---- */
export function freeButton() {
  if (!/\/membership\/?$/.test(location.pathname)) return;
  const box = document.querySelector('[data-id="ac5ffdc"]'); if (!box || box.querySelector('.lcn-free-btn')) return;
  const a = document.createElement('a'); a.className = 'lcn-free-btn'; a.href = (window.LCN || { base: '/' }).base + 'live-cam'; a.textContent = 'Watch free'; box.appendChild(a);
}

/* ---- client request: no right-click menu and no "inspect" / "view source" shortcuts anywhere on the website ----
   Typing fields keep their menu (paste etc.). This stops casual copying of the video links; it cannot stop someone
   who opens the browser's developer tools from the browser's own menu. */
export function noInspect() {
  const typing = t => t && t.closest && t.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
  document.addEventListener('contextmenu', e => { if (!typing(e.target)) e.preventDefault(); }, true);
  document.addEventListener('keydown', e => {
    const k = (e.key || '').toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
    const devtools = k === 'f12'
      || (ctrl && e.shiftKey && ['i', 'j', 'c', 'k'].includes(k))   // Windows / Linux / Firefox
      || (e.metaKey && e.altKey && ['i', 'j', 'c', 'u'].includes(k)) // Mac
      || (ctrl && !e.shiftKey && !e.altKey && k === 'u');            // view source
    if (devtools) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  // pictures and videos can't be dragged out to a new tab
  document.addEventListener('dragstart', e => { if (e.target.closest && e.target.closest('img, video, iframe, .lcn-player')) e.preventDefault(); }, true);
}
