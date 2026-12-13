// Gives every editable link / image / text / YouTube id in src/pages/*.html a stable key (data-k="...").
// Writes supabase/content-seed.sql so the admin panel can list and override them (web_content table).
//   node tools/tag.mjs      (run after tools/import-wp.mjs)
import fs from 'fs';
import crypto from 'crypto';
import * as cheerio from 'cheerio';

const SKIP_PAGES = /^(site-under-maintenance|story-)/;
const clean = s => s.replace(/\s+/g, ' ').trim();
const h8 = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 8);
const q = s => "'" + String(s ?? '').replace(/'/g, "''") + "'";
const rows = new Map(); // key -> {page,kind,label,value,sort}
let sort = 0;
const PAGE_NAMES = { home: 'Home', about: 'About Us', faq: 'Help & FAQ', 'our-hens': 'Our Hens', 'live-cam': 'Live Cam', 'watch-live': 'Watch Live', 'kids-corner': 'Kids Corner', 'contact-new': 'Contact Us', 'privacy-policy': 'Privacy Policy', 'terms-conditions': 'Terms & Conditions', 'cookie-policy': 'Cookie Policy', membership: 'Membership', premium: 'Premium', 'free-access': 'Free Access' };

for (const f of fs.readdirSync('src/pages')) {
  const slug = f.replace(/\.html$/, '');
  if (SKIP_PAGES.test(slug) || slug.startsWith('hens-')) continue;
  const $ = cheerio.load(fs.readFileSync(`src/pages/${f}`, 'utf8'), { decodeEntities: false });
  const pageName = PAGE_NAMES[slug] || slug;
  const seen = new Map(); // dedupe identical items inside one page
  const add = (el, kind, area, label, value) => {
    if (area !== 'page') return; // header + footer come from tools/chrome.mjs, not the captured pages
    const chrome = false;
    const id = chrome ? `site.${kind}.${h8(label + '|' + value)}` : `${slug}.${kind}.${h8(label + '|' + value)}`;
    let key = id, n = 1;
    // same key for identical items in the same area (e.g. menu repeated for mobile)
    if (rows.has(key) && rows.get(key).value !== value) key = `${id}-${n++}`;
    el.attr('data-k', key);
    if (!rows.has(key)) rows.set(key, { page: chrome ? 'Every page (header / menu / footer)' : pageName, kind, label: label.slice(0, 110), value, sort: sort++ });
  };
  const area = el => ($(el).closest('[data-elementor-type=header]').length ? 'header' : $(el).closest('[data-elementor-type=footer]').length ? 'footer' : 'page');
  const root = $('body');

  // links (skip anchors, javascript, empty)
  root.find('a[href]').each((i, el) => {
    const a = $(el); const href = a.attr('href') || '';
    if (!href || href.startsWith('#') || href.startsWith('javascript') || /^%BASE%a\//.test(href)) return;
    if (a.closest('#lcn-install, .swiper-slide, .e-loop-item, [data-elementor-type=loop-item]').length) return; // hens come from the database
    const label = clean(a.text()) || a.attr('aria-label') || a.find('img').attr('alt') || href;
    add(a, 'link', area(el), label, href);
  });
  // images
  root.find('img').each((i, el) => {
    const im = $(el); const src = im.attr('src') || '';
    if (!src || im.hasClass('emoji') || im.closest('.swiper-slide, [data-elementor-type=loop-item], #lcnSb, .lcn-sb-list').length) return;
    if (/^data:/.test(src)) return;
    add(im, 'image', area(el), im.attr('alt') || src.split('/').pop(), src);
  });
  // youtube players
  root.find('iframe[data-lcn-src], iframe[src*="youtube"]').each((i, el) => {
    const fr = $(el); const u = fr.attr('data-lcn-src') || fr.attr('src') || '';
    const m = u.match(/embed\/([\w-]{11})/); if (!m) return;
    add(fr, 'video', area(el), (fr.attr('title') || 'YouTube video') + ' (YouTube id)', m[1]);
    fr.attr('data-yt-url', u.replace(m[1], '{id}'));
  });
  // text: leaf headings / buttons / paragraphs
  const textSel = '.elementor-heading-title, .elementor-button-text, .elementor-icon-list-text, .elementor-widget-text-editor p, .elementor-widget-text-editor h1, .elementor-widget-text-editor h2, .elementor-widget-text-editor h3, .elementor-widget-text-editor li, .elementor-tab-title, .e-n-accordion-item-title-text, .elementor-icon-box-title, .elementor-icon-box-description, .elementor-widget-html h1, .elementor-widget-html h2, .elementor-widget-html h3, .elementor-widget-html p, .elementor-widget-html li, .elementor-widget-html span, .elementor-widget-html b';
  root.find(textSel).each((i, el) => {
    const t = $(el);
    if (t.children().length) return; // only plain-text leaves
    if (t.closest('.swiper-slide, [data-elementor-type=loop-item], #lcnSb, #lcnCd, nav, .elementor-nav-menu').length) return;
    const txt = clean(t.text()); if (!txt || txt.length < 2 || /^\d+$/.test(txt)) return;
    add(t, 'text', area(el), txt.slice(0, 60), txt);
  });
  // free-text (html) widgets with mixed content are NOT tagged: edit those in the code / page editor
  fs.writeFileSync(`src/pages/${f}`, $.html());
}

const manifest = [...rows.entries()].map(([key, r]) => ({ key, ...r }));
fs.mkdirSync('supabase', { recursive: true });
fs.writeFileSync('supabase/content-manifest.json', JSON.stringify(manifest, null, 1));
const chunks = [];
for (let i = 0; i < manifest.length; i += 150) {
  const part = manifest.slice(i, i + 150).map(r => `(${q(r.key)},${q(r.page)},${q(r.kind)},${q(r.label)},${q(r.value.replace('%BASE%', '/'))},${r.sort})`).join(',\n');
  chunks.push(`insert into public.web_content (key,page,kind,label,default_value,sort) values\n${part}\non conflict (key) do update set page=excluded.page,kind=excluded.kind,label=excluded.label,default_value=excluded.default_value,sort=excluded.sort;`);
}
fs.writeFileSync('supabase/content-seed.sql', chunks.join('\n\n'));
const byKind = {}; for (const r of manifest) byKind[r.kind] = (byKind[r.kind] || 0) + 1;
console.log('editable items', manifest.length, byKind);
