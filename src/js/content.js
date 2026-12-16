// Applies admin-panel overrides (web_content table) to the tagged elements, and switches Log In -> My Account.
import { sb, img } from './data.js';
import { homeCard } from './card.js';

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

export async function overrides() {
  try { const c = JSON.parse(localStorage.getItem(CACHE) || 'null'); if (c) { apply(c); homeCard(c); } } catch {}
  const { data, error } = await sb.from('web_content').select('key,value').neq('value', '');
  if (error || !data) return;
  apply(data); homeCard(data);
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
