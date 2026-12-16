// node tools/build.mjs   (BASE=/lcn-site/ for a GitHub Pages project URL, default /)
import fs from 'fs';
import path from 'path';
import * as esbuild from 'esbuild';
import * as cheerio from 'cheerio';
import { header, footer } from './chrome.mjs';

const BASE = process.env.BASE || '/';
const DIST = 'dist';
const SUPABASE_URL = 'https://groyltayfbxzsalzvsai.supabase.co';
const SUPABASE_KEY = 'sb_publishable_l8GrNkF84zSRtN0OfKpSUQ_vMoGzkUt'; // publishable key: safe in the browser

for (const f of fs.existsSync(DIST) ? fs.readdirSync(DIST) : []) fs.rmSync(path.join(DIST, f), { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
fs.cpSync('public', DIST, { recursive: true });
fs.mkdirSync(path.join(DIST, 'js'), { recursive: true });
fs.mkdirSync(path.join(DIST, 'css'), { recursive: true });

// new header/footer on every page; no emojis anywhere
const EMOJI = /(?![\u00a9\u00ae\u2122])[\p{Extended_Pictographic}\u2600-\u2604\u2606-\u2712\u2717-\u27BF\u2661\u2665\u2764\u{1F1E6}-\u{1F1FF}]\uFE0F?(\u200D[\p{Extended_Pictographic}]\uFE0F?)*/gu;
function chrome(html) {
  html = html.replace(/padding:(\d+px) 0px (\d+px) 250px/g, 'padding:$1 0px $2 0px'); // old left sidebar gap
  const $ = cheerio.load(html, { decodeEntities: false });
  $('[data-elementor-type=header]').first().replaceWith(header.replaceAll('%BASE%', BASE));
  $('[data-elementor-type=header]').remove();
  $('[data-elementor-type=footer]').first().replaceWith(footer.replaceAll('%BASE%', BASE));
  $('#lcn-install').remove();
  $('img[src*="/a/emoji/"], img.emoji').remove();
  const walk = n => { for (const c of n.children || []) { if (c.type === 'text') c.data = c.data.replace(EMOJI, '').replace(/\uFE0F/g, ''); else if (c.type === 'tag' && !['script', 'style'].includes(c.name)) walk(c); } };
  walk($.root()[0]);
  $('span.ic, .lcn-ic').filter((i, e) => !$(e).text().trim() && !$(e).children().length).remove();
  $('[alt],[title],[aria-label]').each((i, e) => { for (const a of ['alt', 'title', 'aria-label']) { const v = $(e).attr(a); if (v) $(e).attr(a, v.replace(EMOJI, '').trim()); } });
  $('title').each((i, e) => $(e).text($(e).text().replace(EMOJI, '').trim()));
  return $.html();
}

// slug -> URL path (same URLs as WordPress so Google/links keep working)
export function urlOf(slug) {
  if (slug === 'home') return '';
  let m;
  if ((m = slug.match(/^hens-(.+)$/))) return `archives/hens/${m[1]}`;
  return slug.replace(/--/g, '/');
}

await esbuild.build({ entryPoints: ['src/js/main.js'], bundle: true, minify: true, format: 'iife', outfile: path.join(DIST, 'js/site.js'), target: 'es2019', logLevel: 'warning' });
fs.writeFileSync(path.join(DIST, 'css/site.css'), ['site.css', 'polish.css', 'chrome.css', 'flock.css'].map(f => fs.readFileSync('src/css/' + f, 'utf8')).join('\n'));
fs.copyFileSync('node_modules/@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2', path.join(DIST, 'css/fraunces.woff2'));

const maintenance = (await esbuild.build({ entryPoints: ['src/js/maintenance.js'], bundle: true, minify: true, format: 'iife', write: false, target: 'es2019', logLevel: 'warning' })).outputFiles[0].text.trim();
const cfg = JSON.stringify({ base: BASE, url: SUPABASE_URL, key: SUPABASE_KEY });
const injectHead = `<script>window.LCN=${cfg};${maintenance}</script><link rel="manifest" href="${BASE}manifest.webmanifest"><meta name="theme-color" content="#fff8ed"><link rel="apple-touch-icon" href="${BASE}icons/icon-192.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Little Chick Nest"><link rel="preload" href="${BASE}css/fraunces.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="${BASE}js/site.css"><link rel="stylesheet" href="${BASE}css/site.css">`;
const injectBody = `<script src="${BASE}js/site.js" defer></script>`;

const skip = new Set(['site-under-maintenance', 'standard']);
let n = 0;
for (const f of fs.readdirSync('src/pages')) {
  const slug = f.replace(/\.html$/, '');
  if (skip.has(slug) || slug.startsWith('story-')) continue;
  let h = fs.readFileSync(path.join('src/pages', f), 'utf8').replaceAll('%BASE%', BASE);
  h = chrome(h);
  // preview address (not the real domain yet): shop links go to the live shop, and search engines are told to stay away
  if (BASE !== '/') h = h.replaceAll(BASE + 'shop/', 'https://littlechicknest.com/shop/').replace('</head>', '<meta name="robots" content="noindex"></head>');
  h = h.replace('</head>', () => injectHead + '</head>').replace('</body>', () => injectBody + '</body>');
  const dir = path.join(DIST, urlOf(slug));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), h);
  n++;
}

// 404 page: also serves hens added later in the admin (same template as a hen page, filled from the database)
if (fs.existsSync(path.join(DIST, 'archives/hens/christine/index.html'))) fs.writeFileSync(path.join(DIST, '404.html'), fs.readFileSync(path.join(DIST, 'archives/hens/christine/index.html'), 'utf8').replace('</head>', '<meta name="lcn-404" content="1"><meta name="robots" content="noindex"></head>'));

// CSS files carry %BASE% too (fonts, background images)
for (const f of fs.readdirSync(path.join(DIST, 'a'))) {
  if (!f.endsWith('.css')) continue;
  const p = path.join(DIST, 'a', f);
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replaceAll('%BASE%', BASE));
}
// installable app (PWA)
fs.writeFileSync(path.join(DIST, 'manifest.webmanifest'), JSON.stringify({ id: BASE, name: 'Little Chick Nest', short_name: 'Chick Nest', description: 'Watch our happy hens live.', start_url: BASE, scope: BASE, display: 'standalone', background_color: '#fff8ed', theme_color: '#fff8ed', icons: [192, 512].flatMap(n => [{ src: `${BASE}icons/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any' }, { src: `${BASE}icons/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'maskable' }]) }));
fs.writeFileSync(path.join(DIST, 'sw.js'), fs.readFileSync('src/sw.js', 'utf8').replaceAll('%BASE%', BASE));
console.log('built', n, 'pages, BASE', BASE);
