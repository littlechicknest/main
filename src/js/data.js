// Content from Supabase: notice board, hens, forms. Falls back to the baked-in page if Supabase is unreachable.
import { createClient } from '@supabase/supabase-js';
import { carousels } from './ui.js';

const L = window.LCN || { base: '/', url: '', key: '' };
export const sb = createClient(L.url, L.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
export const img = u => (!u ? '' : /^(https?:)?\/\//.test(u) || u.startsWith('data:') ? u : L.base + u.replace(/^\//, ''));

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => { const d = document.createElement('div'); d.textContent = s ?? ''; return d.innerHTML; };

/* ---------- notice board (home) ---------- */
export async function noticeBoard() {
  const box = document.getElementById('lcnSb'); if (!box) return;
  const { data } = await sb.from('web_stories').select('title,text,image_url,story_date').eq('published', true).order('story_date', { ascending: false }).order('created_at', { ascending: false }).limit(3);
  if (!data?.length) return;
  $('.lcn-sb-list', box).innerHTML = data.map(s => {
    const [y, m, d] = s.story_date.split('-').map(Number);
    const dt = new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    return `<article class="lcn-sb-card">${s.image_url ? `<img decoding="async" loading="lazy" src="${esc(img(s.image_url))}" alt="">` : ''}<div><time>${dt}</time><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></div></article>`;
  }).join('');
  box.hidden = false;
}

/* ---------- hens ---------- */
let hensCache;
export const loadHens = () => hensCache ||= sb.from('web_hens').select('*').eq('published', true).order('sort').then(r => r.data || []);

const henHref = h => L.base + 'archives/hens/' + h.slug;

function fillCard(tpl, h) {
  const el = tpl.cloneNode(true);
  el.className = el.className.replace(/\be-loop-item-\d+\b/g, '').replace(/\bpost-\d+\b/g, '');
  $$('a', el).forEach(a => { if (a.getAttribute('href')?.includes('archives/hens')) a.href = henHref(h); });
  const im = $('img', el); if (im) { im.src = img(h.image_url || h.hero_url); im.removeAttribute('srcset'); im.removeAttribute('sizes'); im.alt = h.name; }
  const t = $('h2', el); if (t) { const a = $('a', t); (a || t).textContent = h.name; }
  const p = $('p', el); if (p) p.textContent = h.title;
  return el;
}

export async function hensLists() {
  const hens = await loadHens(); if (!hens.length) return;
  // "Hens: 10" in the top menu
  $$('a.elementor-item').forEach(a => { if (/Hens:\s*\d+/.test(a.textContent)) a.innerHTML = a.innerHTML.replace(/Hens:\s*\d+/, 'Hens: ' + hens.length); });
  // home slider
  $$('.elementor-widget-loop-carousel').forEach(w => {
    const wrap = $('.swiper-wrapper', w); const tpl = $('.swiper-slide', wrap); if (!tpl) return;
    const keep = $$(':scope > style', wrap);
    wrap.innerHTML = ''; keep.forEach(k => wrap.appendChild(k));
    hens.forEach(h => wrap.appendChild(fillCard(tpl, h)));
    const sw = $('.swiper', w); if (sw?.swiper) sw.swiper.destroy(true, true);
    carousels(w.parentElement);
  });
  // our-hens grid (all hens on one page, no paging)
  $$('.elementor-widget-loop-grid').forEach(w => {
    const box = $('.elementor-loop-container', w); const tpl = $('[data-elementor-type=loop-item]', box); if (!box || !tpl) return;
    const keep = $$(':scope > style', box);
    box.innerHTML = ''; keep.forEach(k => box.appendChild(k));
    hens.forEach(h => { const wrap = document.createElement('div'); wrap.className = 'e-loop-item'; wrap.appendChild(fillCard(tpl, h)); box.appendChild(wrap); });
    $$('.elementor-pagination, nav.elementor-pagination', w).forEach(n => n.remove());
  });
}

/* hen profile: /archives/hens/<slug> (also the 404 fallback for hens added later) */
const notFound = () => { const c = $('#content'); if (c) c.innerHTML = '<div style="padding:90px 20px;text-align:center;font-family:Georgia,serif"><h1>Page not found</h1><p><a href="' + L.base + '">Back to the home page</a></p></div>'; document.title = 'Page not found – Little Chick Nest'; };
export async function henPage() {
  const is404 = !!$('meta[name=lcn-404]');
  const m = location.pathname.match(/\/archives\/hens\/([^/]+)\/?$/);
  if (!m) return is404 && notFound();
  const hens = await loadHens(); const h = hens.find(x => x.slug === decodeURIComponent(m[1]));
  if (!h) return is404 && notFound();
  const w = $$('#content [data-widget_type]');
  const set = (el, txt) => { if (el) { const t = $('.elementor-heading-title', el) || el; t.textContent = txt; } };
  set(w[0], h.name); set(w[1], h.tagline);
  const hero = $('img', w[2]); if (hero) { hero.src = img(h.hero_url || h.image_url); hero.removeAttribute('srcset'); hero.removeAttribute('sizes'); }
  const body = $('.elementor-widget-container', $('[data-widget_type="text-editor.default"]')); if (body) body.textContent = h.body_html;
  const car = $('.elementor-widget-nested-carousel'); const gal = h.gallery || [];
  if (car && gal.length) {
    const wrap = $('.swiper-wrapper', car); const slides = $$('.swiper-slide', wrap);
    if (slides.length) {
      while (slides.length < gal.length) { const c = slides[0].cloneNode(true); wrap.appendChild(c); slides.push(c); }
      slides.forEach((s, i) => { if (i >= gal.length) { s.remove(); return; } const im = $('img', s); if (im) { im.src = img(gal[i]); im.removeAttribute('srcset'); im.removeAttribute('sizes'); } });
      const sw = $('.swiper', car); if (sw?.swiper) sw.swiper.destroy(true, true);
      carousels(car.parentElement);
    }
  }
  document.title = `${h.title || h.name} – Little Chick Nest`;
}

/* ---------- forms ---------- */
export function forms() {
  $$('form.elementor-form').forEach(f => {
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const fields = Object.fromEntries([...new FormData(f)].filter(([k]) => k.startsWith('form_fields[')).map(([k, v]) => [k.slice(12, -1), String(v).trim()]));
      const btn = $('button[type=submit]', f); const label = $('.elementor-button-text', f); const old = label?.textContent;
      if (btn) btn.disabled = true;
      let ok = false;
      if (fields.message !== undefined || fields.name !== undefined) {
        const { error } = await sb.from('contact_messages').insert({ name: fields.name || '', email: fields.email || '', message: [fields.message, fields.phone && 'Phone: ' + fields.phone, fields.subject && 'Subject: ' + fields.subject].filter(Boolean).join('\n') || '(empty)' });
        ok = !error;
      } else if (fields.email) {
        const { error } = await sb.from('newsletter_subscribers').insert({ email: fields.email.toLowerCase() });
        ok = !error || error.code === '23505';
      }
      if (btn) btn.disabled = false;
      let msg = $('.lcn-form-msg', f); if (!msg) { msg = document.createElement('div'); msg.className = 'lcn-form-msg'; f.appendChild(msg); }
      msg.textContent = ok ? 'Thank you! We have got it.' : 'Sorry, that did not send. Please try again in a moment.';
      msg.style.color = ok ? '#0f3b13' : '#b00020';
      if (ok) f.reset();
      if (label && old) label.textContent = old;
    });
  });
}

/* "Chicks: N" in the top menu counts the chicks added in the admin (the item itself always stays) */
async function chicksCount() {
  const { count } = await sb.from('web_chicks').select('id', { count: 'exact', head: true }).eq('published', true);
  if (count) $$('a.elementor-item').forEach(a => { if (/Chicks:\s*\d+/.test(a.textContent)) a.innerHTML = a.innerHTML.replace(/Chicks:\s*\d+/, 'Chicks: ' + count); });
}

export async function loadContent() {
  noticeBoard(); hensLists().then(henPage); forms(); chicksCount();
}
