// node tools/build.mjs   (BASE=/lcn-site/ for a GitHub Pages project URL, default /)
import fs from 'fs';
import path from 'path';
import * as esbuild from 'esbuild';

const BASE = process.env.BASE || '/';
const DIST = 'dist';
const SUPABASE_URL = 'https://groyltayfbxzsalzvsai.supabase.co';
const SUPABASE_KEY = 'sb_publishable_l8GrNkF84zSRtN0OfKpSUQ_vMoGzkUt'; // publishable key: safe in the browser

for (const f of fs.existsSync(DIST) ? fs.readdirSync(DIST) : []) fs.rmSync(path.join(DIST, f), { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
fs.cpSync('public', DIST, { recursive: true });
fs.mkdirSync(path.join(DIST, 'js'), { recursive: true });
fs.mkdirSync(path.join(DIST, 'css'), { recursive: true });

// slug -> URL path (same URLs as WordPress so Google/links keep working)
export function urlOf(slug) {
  if (slug === 'home') return '';
  let m;
  if ((m = slug.match(/^hens-(.+)$/))) return `archives/hens/${m[1]}`;
  return slug.replace(/--/g, '/');
}

await esbuild.build({ entryPoints: ['src/js/main.js'], bundle: true, minify: true, format: 'iife', outfile: path.join(DIST, 'js/site.js'), target: 'es2019', logLevel: 'warning' });
fs.writeFileSync(path.join(DIST, 'css/site.css'), ['site.css', 'polish.css'].map(f => fs.readFileSync('src/css/' + f, 'utf8')).join('\n'));
fs.copyFileSync('node_modules/@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2', path.join(DIST, 'css/fraunces.woff2'));

const cfg = JSON.stringify({ base: BASE, url: SUPABASE_URL, key: SUPABASE_KEY });
const injectHead = `<link rel="preload" href="${BASE}css/fraunces.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="${BASE}js/site.css"><link rel="stylesheet" href="${BASE}css/site.css">`;
const injectBody = `<script>window.LCN=${cfg}</script><script src="${BASE}js/site.js" defer></script>`;

const skip = new Set(['site-under-maintenance', 'standard']);
let n = 0;
for (const f of fs.readdirSync('src/pages')) {
  const slug = f.replace(/\.html$/, '');
  if (skip.has(slug) || slug.startsWith('story-')) continue;
  let h = fs.readFileSync(path.join('src/pages', f), 'utf8').replaceAll('%BASE%', BASE);
  // preview address (not the real domain yet): shop links go to the live shop, and search engines are told to stay away
  if (BASE !== '/') h = h.replaceAll(BASE + 'shop/', 'https://littlechicknest.github.io/littlechicknest/').replace('</head>', '<meta name="robots" content="noindex"></head>');
  h = h.replace('</head>', injectHead + '</head>').replace('</body>', injectBody + '</body>');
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
console.log('built', n, 'pages, BASE', BASE);
