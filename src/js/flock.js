// Hens + chicks: list pages, profile pages with a photo album, and a full-screen photo viewer.
import { sb, img } from './data.js';
import { trapTab } from './nav.js';

const L = window.LCN || { base: '/' };
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); // safe in text and attributes
const clean = s => String(s ?? '').replace(/[\p{Extended_Pictographic}♡♢♤♧️]/gu, '').trim();
const thumb = u => (/\/hens\/[^/]+\/\d+\.webp$/.test(u) ? u.replace(/\.webp$/, '-t.webp') : u);
const ARROW = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>';
const BACK = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m6 6-6-6 6-6"/></svg>';
const CAM = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h9A1.5 1.5 0 0 1 15 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 3 16.5z"/><path d="m15 10.5 6-3.5v10l-6-3.5"/></svg>';
const PICS = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/></svg>';

const KINDS = {
  hens: { table: 'web_hens', one: 'hen', title: 'Meet our hens', eyebrow: 'The flock', listUrl: 'our-hens', href: r => `${L.base}archives/hens/${r.slug}`,
    intro: 'Ten very different personalities share one cosy garden. Tap a hen to read her story and see every photo we have taken of her.' },
  chicks: { table: 'web_chicks', one: 'chick', title: 'Our chicks', eyebrow: 'New arrivals', listUrl: 'our-chicks', href: r => `${L.base}our-chicks/?c=${encodeURIComponent(r.slug)}`,
    intro: 'Every chick that hatches at Little Chick Nest gets its own page here, with photos as they grow.' },
};
const load = k => sb.from(KINDS[k].table).select('slug,name,title,tagline,image_url,hero_url,body_html,gallery').eq('published', true).order('sort').then(r => { if (r.error) throw r.error; return r.data || []; });
const photos = r => { const g = (r.gallery || []).filter(Boolean); return g.length ? g : [r.hero_url || r.image_url].filter(Boolean); };
const sub = r => clean(r.title || '').replace(new RegExp(`^meet\\s+${String(r.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[–—-]\\s*`, 'i'), '') || clean(r.tagline);
const loading = root => { root.innerHTML = '<div class="fl-skel"><div></div><div></div><div></div></div>'; };

/* ---------- list ---------- */
async function listPage(root, k) {
  const K = KINDS[k]; root.closest('.lcn-wrap')?.classList.add('fl-wide'); loading(root);
  const rows = await load(k);
  const total = rows.reduce((n, r) => n + photos(r).length, 0);
  const mosaic = rows.slice(0, 4).map(r => `<img src="${esc(img(photos(r)[0]))}" alt="" decoding="async">`).join('');
  root.innerHTML = `
  <section class="fl-hero">
    <div class="fl-hero-t">
      <p class="fl-eye">${K.eyebrow}</p>
      <h1>${K.title}</h1>
      <p class="fl-lead">${K.intro}</p>
      ${rows.length ? `<ul class="fl-stats"><li><b>${rows.length}</b> ${k === 'hens' ? 'hens' : 'chicks'}</li><li><b>${total}</b> photos</li><li><b>24/7</b> live cams</li></ul>` : ''}
    </div>
    ${rows.length ? `<div class="fl-mosaic n${Math.min(rows.length, 4)}">${mosaic}</div>` : ''}
  </section>
  ${rows.length ? `<section class="fl-grid">${rows.map((r, i) => `
    <a class="fl-card" href="${K.href(r)}" style="--d:${i * 40}ms">
      <span class="fl-card-img"><img src="${esc(img(thumb(photos(r)[0])))}" alt="${esc(r.name)}" loading="${i < 6 ? 'eager' : 'lazy'}" decoding="async"><span class="fl-pill">${PICS}${photos(r).length}</span></span>
      <span class="fl-card-b"><span class="fl-card-n">${esc(r.name)}</span><span class="fl-card-s">${esc(sub(r))}</span><span class="fl-card-go">Meet ${esc(r.name)} ${ARROW}</span></span>
    </a>`).join('')}</section>`
    : `<section class="fl-empty"><div class="fl-egg" aria-hidden="true"></div><h2>Still in their eggs</h2><p>The eggs are warm in the incubator right now. Watch them on the live camera, and each chick gets its own page here once it hatches.</p><div class="fl-row"><a class="pbtn" href="${L.base}">Watch the incubator</a><a class="pbtn ghost" href="${L.base}our-hens">Meet the hens</a></div></section>`}
  ${rows.length ? cta() : ''}`;
}

const cta = () => `<section class="fl-cta"><div><h2>See them right now</h2><p>Our cameras run day and night. Pop in for a few minutes of calm.</p></div><a class="pbtn" href="${L.base}live-cam">${CAM} Watch live</a></section>`;

/* ---------- profile ---------- */
async function profilePage(root, k, slug) {
  const K = KINDS[k]; root.closest('.lcn-wrap')?.classList.add('fl-wide'); loading(root);
  const rows = await load(k); const r = rows.find(x => x.slug === slug);
  if (!r) { root.innerHTML = `<section class="fl-empty"><h2>We couldn't find that ${K.one}</h2><p><a class="pbtn" href="${L.base}${K.listUrl}">See all ${k}</a></p></section>`; document.title = 'Not found – Little Chick Nest'; return; }
  const pics = photos(r); const cover = r.hero_url || pics[0];
  const body = clean(r.body_html).replace(new RegExp('^' + clean(r.title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*'), '');
  const sentences = body.match(/[^.!?]+(?:[.!?]+["”’]?\s*|$)/g) || [body];
  const paras = []; for (let i = 0; i < sentences.length; i += 3) paras.push(sentences.slice(i, i + 3).join('').trim());
  const others = rows.filter(x => x !== r);
  document.title = `${r.name} – Little Chick Nest`;
  root.innerHTML = `
  <a class="fl-back" href="${L.base}${K.listUrl}">${BACK} All ${k}</a>
  <section class="fl-prof">
    <button type="button" class="fl-cover" data-i="${Math.max(0, pics.indexOf(cover))}" aria-label="Open photo of ${esc(r.name)}"><img src="${esc(img(cover))}" alt="${esc(r.name)}" decoding="async" fetchpriority="high"></button>
    <div class="fl-prof-t">
      <p class="fl-eye">Meet</p>
      <h1>${esc(r.name)}</h1>
      <p class="fl-tag">${esc(sub(r))}</p>
      <div class="fl-story">${paras.filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('')}</div>
      <div class="fl-row"><a class="pbtn" href="${L.base}live-cam">${CAM} Watch ${k === 'hens' ? 'her' : 'it'} live</a><a class="pbtn ghost" href="#album">${PICS} ${pics.length} photos</a></div>
    </div>
  </section>
  <section class="fl-album" id="album">
    <div class="fl-sec-h"><h2>Photo album</h2><span>${pics.length} photos. Tap any photo to see it big.</span></div>
    <div class="fl-masonry">${pics.map((p, i) => `<button type="button" class="fl-ph" data-i="${i}" aria-label="Photo ${i + 1} of ${pics.length}"><img src="${esc(img(thumb(p)))}" alt="${esc(r.name)}, photo ${i + 1}" loading="lazy" decoding="async"></button>`).join('')}</div>
  </section>
  ${others.length ? `<section class="fl-more"><div class="fl-sec-h"><h2>More of the flock</h2><a href="${L.base}${K.listUrl}">See all ${ARROW}</a></div>
    <div class="fl-strip">${others.map(o => `<a class="fl-mini" href="${K.href(o)}"><img src="${esc(img(thumb(photos(o)[0])))}" alt="" loading="lazy" decoding="async"><span>${esc(o.name)}</span></a>`).join('')}</div></section>` : ''}
  ${cta()}`;
  const open = i => lightbox(pics.map(p => img(p)), +i, r.name);
  $$('[data-i]', root).forEach(b => b.addEventListener('click', () => open(b.dataset.i)));
}

/* ---------- lightbox ---------- */
export function lightbox(list, start = 0, name = '') {
  if (!list?.length) return;
  let i = start; const prevFocus = document.activeElement;
  const el = document.createElement('div'); el.className = 'lb'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', `${name} photos`);
  el.innerHTML = `<div class="lb-top"><span class="lb-c"></span><button type="button" class="lb-x" aria-label="Close"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <div class="lb-stage"><img class="lb-img" alt=""><button type="button" class="lb-n lb-p" aria-label="Previous photo"><svg class="i" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg></button><button type="button" class="lb-n lb-nx" aria-label="Next photo"><svg class="i" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg></button></div>
    <div class="lb-th">${list.map((u, k) => `<button type="button" data-k="${k}" aria-label="Photo ${k + 1}"><img src="${thumb(u)}" alt="" loading="lazy"></button>`).join('')}</div>`;
  document.body.appendChild(el); document.documentElement.classList.add('lcn-lock');
  const im = $('.lb-img', el), c = $('.lb-c', el), ths = $$('.lb-th button', el);
  const show = n => {
    i = (n + list.length) % list.length; im.classList.remove('in'); im.src = list[i];
    im.alt = `${name}, photo ${i + 1}`; c.textContent = `${i + 1} / ${list.length}`;
    ths.forEach((t, k) => t.toggleAttribute('aria-current', k === i)); ths[i]?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    [i + 1, i - 1].forEach(k => { const p = new Image(); p.src = list[(k + list.length) % list.length]; });
  };
  im.onload = () => im.classList.add('in');
  const close = () => { el.classList.remove('on'); document.documentElement.classList.remove('lcn-lock'); removeEventListener('keydown', key); setTimeout(() => el.remove(), 200); prevFocus?.focus?.(); };
  const key = e => { if (e.key === 'Tab') trapTab(e, el); else if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') show(i + 1); else if (e.key === 'ArrowLeft') show(i - 1); };
  addEventListener('keydown', key);
  $('.lb-x', el).onclick = close; $('.lb-p', el).onclick = () => show(i - 1); $('.lb-nx', el).onclick = () => show(i + 1);
  ths.forEach(t => (t.onclick = () => show(+t.dataset.k)));
  $('.lb-stage', el).addEventListener('click', e => { if (e.target.classList.contains('lb-stage')) close(); });
  let x0 = null; const st = $('.lb-stage', el);
  st.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
  st.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 40) show(i + (dx < 0 ? 1 : -1)); x0 = null; });
  if (list.length < 2) $$('.lb-n, .lb-th', el).forEach(n => (n.hidden = true));
  show(i); requestAnimationFrame(() => el.classList.add('on')); $('.lb-x', el).focus();
}

export const FLOCK_APPS = {
  hens: r => listPage(r, 'hens'),
  hen: r => { const m = location.pathname.match(/\/archives\/hens\/([^/]+)\/?$/); return profilePage(r, 'hens', m ? decodeURIComponent(m[1]) : ''); },
  chicks: r => { const c = new URLSearchParams(location.search).get('c'); return c ? profilePage(r, 'chicks', c) : listPage(r, 'chicks'); },
};

/* ---------- kids corner: chick photo gallery (photos added in the website admin) ---------- */
export async function kidsGallery() {
  if (!/\/kids-corner\/?$/.test(location.pathname)) return;
  const page = $('[data-elementor-type="wp-page"]'); if (!page || $('.kg')) return;
  const { data, error } = await sb.from('web_gallery').select('image_url,caption').eq('published', true).order('sort').order('created_at');
  if (error) return;
  const list = (data || []).filter(p => p.image_url);
  const sec = document.createElement('section'); sec.className = 'kg'; sec.setAttribute('aria-labelledby', 'kgT');
  sec.innerHTML = `<h2 id="kgT">Chick photo gallery</h2>` + (list.length
    ? `<p class="kg-sub">Tap a picture to see it big.</p><div class="kg-grid">${list.map((p, i) => `<button type="button" class="kg-item" data-i="${i}" aria-label="${esc(p.caption || `Chick photo ${i + 1}`)}"><img src="${esc(img(p.image_url))}" alt="${esc(p.caption)}" loading="lazy" decoding="async">${p.caption ? `<span>${esc(p.caption)}</span>` : ''}</button>`).join('')}</div>`
    : '<p class="kg-sub">Coming soon: pictures of our chicks as they hatch and grow.</p>');
  page.after(sec);
  sec.addEventListener('click', e => { const b = e.target.closest('.kg-item'); if (b) lightbox(list.map(p => img(p.image_url)), +b.dataset.i, 'Chick'); });
}
