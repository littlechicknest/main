// Applies admin-panel overrides (web_content table) to the tagged elements, and switches Log In -> My Account.
import { sb, img } from './data.js';

const L = window.LCN || { base: '/' };
const CACHE = 'lcn-overrides-v1';

const href = v => (/^\//.test(v) ? L.base + v.slice(1) : v);

function apply(rows) {
  for (const r of rows) {
    document.querySelectorAll(`[data-k="${CSS.escape(r.key)}"]`).forEach(el => {
      if (el.tagName === 'A') el.setAttribute('href', href(r.value));
      else if (el.tagName === 'IMG') { el.src = img(r.value); el.removeAttribute('srcset'); el.removeAttribute('sizes'); }
      else if (el.tagName === 'IFRAME') {
        const u = (el.dataset.ytUrl || 'https://www.youtube.com/embed/{id}').replace('{id}', r.value);
        el.setAttribute('data-lcn-src', u); if (el.getAttribute('src')) el.src = u;
      } else el.textContent = r.value;
    });
  }
}

// countdown + incubator texts set in the admin (web_content keys setting.countdown_*)
function countdownSettings(rows) {
  const v = k => rows.find(r => r.key === k)?.value;
  const cd = document.getElementById('lcnCd'); if (!cd) return;
  const to = v('setting.countdown_to'), title = v('setting.countdown_title'), done = v('setting.countdown_done');
  if (to && !isNaN(new Date(to))) {
    cd.dataset.to = new Date(to).toISOString();
    const day = cd.parentElement.querySelector('[data-k="home.text.741d8529"]');
    if (day) day.textContent = new Date(to).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  }
  if (title) { const h = cd.parentElement.querySelector('h2'); if (h) h.textContent = title; }
  if (done) { const d = cd.parentElement.querySelector('.lcn-cd-done'); if (d) d.textContent = done; }
}

export async function overrides() {
  try { const c = JSON.parse(localStorage.getItem(CACHE) || 'null'); if (c) { apply(c); countdownSettings(c); } } catch {}
  const { data, error } = await sb.from('web_content').select('key,value').neq('value', '');
  if (error || !data) return;
  apply(data); countdownSettings(data);
  try { localStorage.setItem(CACHE, JSON.stringify(data)); } catch {}
}

export async function headerAuth() {
  const { data: { session } } = await sb.auth.getSession();
  document.documentElement.classList.toggle('lcn-in', !!session);
  if (!session) { localStorage.removeItem('lcn-tier'); return; }
  // Premium members never see "buy Premium" cards (cached so the page does not flash them)
  if (localStorage.getItem('lcn-tier') === 'premium') document.documentElement.classList.add('lcn-premium');
  sb.rpc('web_tier').then(({ data, error }) => { if (error || !data) { localStorage.removeItem('lcn-tier'); document.documentElement.classList.remove('lcn-premium'); return; } localStorage.setItem('lcn-tier', data); document.documentElement.classList.toggle('lcn-premium', data === 'premium'); });
  document.querySelectorAll('a[href$="/login"], a[href$="/login/"]').forEach(a => {
    if (a.closest('[data-app]')) return;
    a.href = L.base + 'membership-account';
    const t = [...a.querySelectorAll('*')].find(n => !n.children.length && /log\s*in/i.test(n.textContent)) || a;
    if (/log\s*in/i.test(t.textContent)) t.textContent = 'My Account';
  });
}
