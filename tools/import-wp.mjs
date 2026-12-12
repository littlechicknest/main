// Turns the raw WordPress capture (_capture/) into clean static pages.
//   node tools/import-wp.mjs
// Output: public/a/* (css, images, fonts)  +  src/pages/<slug>.html
// Re-runnable. Never talks to the shop. Rewrites all littlechicknest.com asset URLs to local files.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import * as cheerio from 'cheerio';

const CAP = '_capture';
const ORIGIN = 'https://littlechicknest.com';
const manifest = JSON.parse(fs.readFileSync(`${CAP}/assets.json`, 'utf8')); // url -> file
fs.mkdirSync('public/a', { recursive: true });
fs.mkdirSync('src/pages', { recursive: true });

const strip = u => u.replace(/#.*$/, '');
const norm = u => strip(u).replace(/\?.*$/, '');
const byNoQuery = {};
for (const [u, f] of Object.entries(manifest)) byNoQuery[norm(u)] = f;
const missing = new Set();

async function fetchAsset(abs) {
  const key = norm(abs);
  if (byNoQuery[key]) return byNoQuery[key];
  if (!abs.startsWith(ORIGIN)) return null;
  try {
    const r = await fetch(key, { signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(r.status);
    const buf = Buffer.from(await r.arrayBuffer());
    const ext = path.extname(new URL(key).pathname).slice(0, 8);
    const name = crypto.createHash('sha1').update(key).digest('hex').slice(0, 14) + ext;
    fs.writeFileSync(`${CAP}/assets/${name}`, buf);
    byNoQuery[key] = name;
    manifest[key] = name;
    return name;
  } catch (e) { missing.add(key + ' ' + e.message); return null; }
}

const local = f => '%BASE%a/' + f;

// ---- 1. CSS: rewrite url() relative to each stylesheet's own origin URL
const cssFiles = {};
for (const [u, f] of Object.entries(manifest)) if (/\.css$/.test(f)) cssFiles[f] = u;
async function rewriteCss(css, baseUrl) {
  const re = /url\(\s*(['"]?)([^)'"]+)\1\s*\)/g;
  const jobs = [];
  css.replace(re, (m, q, u) => { jobs.push(u); return m; });
  const map = {};
  for (const u of new Set(jobs)) {
    if (u.startsWith('data:') || u.startsWith('#')) continue;
    let abs; try { abs = new URL(u, baseUrl).href; } catch { continue; }
    const f = await fetchAsset(abs);
    if (f) map[u] = f;
  }
  return css.replace(re, (m, q, u) => (map[u] ? `url(${q}${local(map[u])}${q})` : m));
}
for (const [f, u] of Object.entries(cssFiles)) {
  let css = fs.readFileSync(`${CAP}/assets/${f}`, 'utf8');
  css = await rewriteCss(css, u);
  css = css.replace(/@import\s+url\([^)]*\);?/g, '');
  fs.writeFileSync(`public/a/${f}`, css);
}

// ---- 2. HTML pages
const pages = JSON.parse(fs.readFileSync(`${CAP}/pages.json`, 'utf8'));
const urlAttr = /(\s(?:src|href|poster|data-src|data-bg|data-lazy-src|content)=)(["'])([^"']*)\2/g;

async function localise(url) {
  if (!url || url.startsWith('data:') || url.startsWith('#') || url.startsWith('mailto:') || url.startsWith('tel:')) return url;
  let abs; try { abs = new URL(url, ORIGIN).href; } catch { return url; }
  if (!abs.startsWith(ORIGIN)) return url;
  if (/\/wp-content\/themes\/Games\/[^/]+\.html$/.test(abs.replace(/[?#].*$/, ''))) { // the Kids Corner games: self-contained pages
    const f = await fetchAsset(abs);
    if (f) {
      const name = decodeURIComponent(new URL(abs).pathname.split('/').pop()).replace(/\s*\(\d+\)/, '').replace(/[^a-z0-9.]+/gi, '-').toLowerCase();
      const html = fs.readFileSync(CAP + '/assets/' + f, 'utf8').replace(/<script[^>]*cloudflareinsights[^>]*><\/script>/g, '');
      fs.mkdirSync('public/games', { recursive: true }); fs.writeFileSync('public/games/' + name, html);
      return '%BASE%games/' + name;
    }
  }
  if (/\/wp-content\/(uploads|cache|themes|plugins)\//.test(abs) || /wp-includes\/.*\.(png|jpg|svg|gif|webp|woff2?)/.test(abs)) {
    const f = await fetchAsset(abs);
    if (f) return local(f);
    return url;
  }
  return url;
}

for (const pg of pages) {
  const file = `${CAP}/raw/${pg.slug}.html`;
  if (!fs.existsSync(file) || fs.statSync(file).size < 5000) continue;
  let h = fs.readFileSync(file, 'utf8');
  // remove scripts / noscript / junk
  h = h.replace(/<script\b[\s\S]*?<\/script>/gi, '');
  h = h.replace(/<noscript\b[\s\S]*?<\/noscript>/gi, '');
  h = h.replace(/<link[^>]+rel=["'](?:preload|prefetch|dns-prefetch|preconnect|manifest|alternate|https:\/\/api\.w\.org\/|EditURI|shortlink|canonical|pingback|modulepreload)["'][^>]*>/gi, '');
  h = h.replace(/<link[^>]+rel=["']stylesheet["'][^>]*>/gi, m => m); // keep
  h = h.replace(/<meta name=["'](?:generator|msapplication[^"']*)["'][^>]*>/gi, '');
  { // DOM-aware removal of plugin widgets (cookie banner, translate popup, admin bar)
    const $ = cheerio.load(h, { decodeEntities: false });
    $('#wpadminbar, .gtranslate_wrapper, .gt_black_overlay, style.gtranslate_css, #pressidium-cc-styles, #pressidium-cookies-style-inline-css, :not(html):not(body)[class*="pressidium"]').remove();
    // WordPress swaps emoji characters for small SVG images (wp-emoji): do the same, self-hosted
    const emojiRe = /(?:\p{Regional_Indicator}{2}|[#*0-9]️?⃣|(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}️)(?:\p{Emoji_Modifier})?(?:‍(?:\p{Emoji_Presentation}|\p{Extended_Pictographic})️?(?:\p{Emoji_Modifier})?)*)/gu;
    const nodes = [];
    $('body *').not('script, style, textarea, title').each((i, el) => { for (const c of el.children) if (c.type === 'text' && emojiRe.test(c.data)) nodes.push(c); emojiRe.lastIndex = 0; });
    for (const t of nodes) {
      const parts = []; let last = 0;
      for (const m of t.data.matchAll(emojiRe)) {
        const cps = [...m[0]].map(c => c.codePointAt(0));
        const hex = (cps.includes(0x200d) ? cps : cps.filter(c => c !== 0xfe0f)).map(c => c.toString(16)).join('-');
        const dest = `public/a/emoji/${hex}.svg`;
        if (!fs.existsSync(dest)) {
          try { const r = await fetch(`https://s.w.org/images/core/emoji/17.0.2/svg/${hex}.svg`); if (!r.ok) throw 0; fs.mkdirSync('public/a/emoji', { recursive: true }); fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer())); } catch { continue; }
        }
        parts.push(t.data.slice(last, m.index), `<img draggable="false" role="img" class="emoji" alt="${m[0]}" src="%BASE%a/emoji/${hex}.svg">`);
        last = m.index + m[0].length;
      }
      parts.push(t.data.slice(last));
      $(t).replaceWith(parts.join(''));
    }
    h = $.html();
    for (const m of new Set([...h.matchAll(/https:\/\/s\.w\.org\/images\/core\/emoji\/[\d.]+\/svg\/([\w-]+\.svg)/g)].map(x => x[0] + '|' + x[1]))) {
      const [u, f] = m.split('|'); const dest = `public/a/emoji/${f}`;
      if (fs.existsSync(dest)) continue;
      try { const r = await fetch(u); if (!r.ok) throw 0; fs.mkdirSync('public/a/emoji', { recursive: true }); fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer())); } catch {}
    }
    h = h.replace(/https:\/\/s\.w\.org\/images\/core\/emoji\/[\d.]+\/svg\/([\w-]+\.svg)/g, (m, f) => {
      const dest = `public/a/emoji/${f}`;
      return fs.existsSync(dest) ? `%BASE%a/emoji/${f}` : m;
    });
  }
  // stylesheet links: use our rewritten file
  const links = [...h.matchAll(/<link\b[^>]*>/gi)];
  for (const m of links) {
    const tag = m[0];
    const hm = tag.match(/href=["']([^"']+)["']/i);
    if (!hm) continue;
    let nv = await localise(hm[1]);
    if (nv.startsWith('http') && !/fonts\.(googleapis|gstatic)/.test(nv) && /stylesheet/.test(tag)) { /* external css left alone */ }
    h = h.replace(tag, tag.replace(hm[1], nv));
  }
  // inline style blocks and style="" with url()
  const styles = [...h.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)];
  for (const m of styles) {
    const nc = await rewriteCss(m[1], ORIGIN + '/');
    if (nc !== m[1]) h = h.replace(m[0], m[0].replace(m[1], () => nc));
  }
  // attributes
  const found = [...h.matchAll(urlAttr)];
  const cache = {};
  for (const m of found) if (!(m[3] in cache)) cache[m[3]] = await localise(m[3]);
  h = h.replace(urlAttr, (m, a, q, u) => a + q + (cache[u] ?? u) + q);
  // srcset
  const srcsets = [...h.matchAll(/\ssrcset=(["'])([^"']*)\1/g)];
  for (const m of srcsets) {
    const parts = m[2].split(',').map(s => s.trim()).filter(Boolean);
    const out = [];
    for (const p of parts) { const [u, d] = p.split(/\s+/); out.push((await localise(u)) + (d ? ' ' + d : '')); }
    h = h.replace(m[0], ` srcset=${m[1]}${out.join(', ')}${m[1]}`);
  }
  // inline style="...url(...)"
  const inl = [...h.matchAll(/style=(["'])([^"']*url\([^"']*\)[^"']*)\1/g)];
  for (const m of inl) {
    const nc = await rewriteCss(m[2], ORIGIN + '/');
    if (nc !== m[2]) h = h.replace(m[0], `style=${m[1]}${nc}${m[1]}`);
  }
  // internal links -> root-relative
  h = h.replace(/(\shref=)(["'])https?:\/\/(?:www\.)?littlechicknest\.com(\/[^"']*)?\2/g, (m, a, q, p) => `${a}${q}%BASE%${(p || '/').replace(/^\//, '')}${q}`);
  // tidy
  h = h.replace(/<body([^>]*)\sclass=(["'])([^"']*)\2/, (m, a, q, c) => `<body${a} class=${q}${c.replace(/\b(pmpro[\w-]*|unselectable|woocommerce-no-js)\b/g, "").replace(/\s+/g, " ").trim()} woocommerce-js${q}`);
  fs.writeFileSync(`src/pages/${pg.slug}.html`, h);
  console.log('page', pg.slug, (h.length / 1024).toFixed(0) + 'KB');
}

// copy every referenced asset
for (const f of new Set(Object.values(manifest))) {
  const p = `${CAP}/assets/${f}`;
  if (!/\.(css|html)$/.test(f) && fs.existsSync(p)) fs.copyFileSync(p, `public/a/${f}`);
}
fs.writeFileSync(`${CAP}/assets.json`, JSON.stringify(manifest, null, 1));
fs.writeFileSync(`${CAP}/missing.txt`, [...missing].join('\n'));
console.log('missing', missing.size);
