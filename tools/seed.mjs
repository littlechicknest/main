// Builds supabase/seed.sql from the imported pages + WordPress story data. Run after tools/import-wp.mjs.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import * as cheerio from 'cheerio';

const q = s => "'" + String(s ?? '').replace(/'/g, "''") + "'";
const clean = s => s.replace(/\s+/g, ' ').trim();
const rel = u => (u || '').replace('%BASE%', '');

// ---- hens
const list = cheerio.load(fs.readFileSync('src/pages/our-hens.html', 'utf8'));
const hens = [];
list('[data-elementor-type=loop-item]').each((i, el) => {
  const $el = list(el);
  const href = $el.find('a').first().attr('href') || '';
  const slug = href.replace(/\/$/, '').split('/').pop();
  if (!slug || hens.find(h => h.slug === slug)) return;
  hens.push({ slug, name: clean($el.find('h2').text()), title: clean($el.find('p').first().text()), image: rel($el.find('img').first().attr('src')) });
});
for (const f of fs.readdirSync('src/pages').filter(f => f.startsWith('hens-'))) {
  const slug = f.slice(5, -5);
  if (hens.find(h => h.slug === slug)) continue;
  const $ = cheerio.load(fs.readFileSync('src/pages/' + f, 'utf8'));
  const w = $('#content [data-widget_type]');
  hens.push({ slug, name: clean(w.eq(0).text()), title: clean($('title').text().replace(/ – Little Chick Nest.*/, '')), image: rel(w.eq(2).find('img').attr('src')) });
}
let sort = 0;
const rows = [];
for (const h of hens) {
  const f = `src/pages/hens-${h.slug}.html`;
  if (!fs.existsSync(f)) { console.log('no page for', h.slug); continue; }
  const $ = cheerio.load(fs.readFileSync(f, 'utf8'));
  const w = $('#content [data-widget_type]');
  const tagline = clean(w.filter((i, e) => i === 1).text());
  const hero = rel(w.eq(2).find('img').attr('src'));
  const bodyEl = w.filter('[data-widget_type="text-editor.default"]').first().find('.elementor-widget-container').first();
  const body = bodyEl.html()?.trim() || '';
  const gallery = [];
  w.filter('[data-widget_type="image.default"]').each((i, e) => { const s = rel($(e).find('img').attr('src')); if (s && s !== hero && !gallery.includes(s)) gallery.push(s); });
  rows.push(`(${q(h.slug)},${q(h.name)},${q(h.title)},${q(tagline)},${q(h.image)},${q(hero)},${q(body)},${q(JSON.stringify(gallery))}::jsonb,${(sort += 10)})`);
}
let sql = `insert into public.web_hens (slug,name,title,tagline,image_url,hero_url,body_html,gallery,sort) values\n${rows.join(',\n')}\non conflict (slug) do update set name=excluded.name,title=excluded.title,tagline=excluded.tagline,image_url=excluded.image_url,hero_url=excluded.hero_url,body_html=excluded.body_html,gallery=excluded.gallery,sort=excluded.sort;\n\n`;

// ---- stories (notice board)
const stories = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const srows = [];
for (const s of stories) {
  const a = s.acf || {};
  const ds = a.story_date ? `${a.story_date.slice(0, 4)}-${a.story_date.slice(4, 6)}-${a.story_date.slice(6, 8)}` : s.date.slice(0, 10);
  let img = '';
  const url = a.story_image?.sizes?.medium_large || a.story_image?.url;
  if (url) {
    const name = crypto.createHash('sha1').update(url).digest('hex').slice(0, 14) + path.extname(new URL(url).pathname);
    const dest = `public/a/${name}`;
    if (!fs.existsSync(dest)) fs.writeFileSync(dest, Buffer.from(await (await fetch(url)).arrayBuffer()));
    img = 'a/' + name;
  }
  const title = cheerio.load(`<i>${s.title.rendered}</i>`).text();
  srows.push(`(${q(title)},${q(a.story_text || '')},${q(img)},${q(ds)})`);
}
sql += `delete from public.web_stories;\ninsert into public.web_stories (title,text,image_url,story_date) values\n${srows.join(',\n')};\n\n`;

// ---- cameras (YouTube live ids from the WordPress pages)
const cams = [
  ['multi', 'Multi camera', 'rC2i9RB6pPw', 'public', 10],
  ['zmulti', 'zMulti for you', 'jQ8zkFAqlFU', 'free', 20],
  ['incubator', 'Incubator', 'mNg_NBOtyFE', 'premium', 30],
  ['hens-coop', 'Hens Coop', 'wx7-cSDmXRg', 'premium', 40],
  ['chick-side', '1 Chick Side', '4l2G4rUUX6M', 'premium', 50],
  ['chicks-top', '1 Chicks Top', 'fDX9Kxfl_xo', 'premium', 60],
  ['hens-outdoor', 'Hens Outdoor', 'EOl7tUkBy8s', 'premium', 70],
  ['chicks-low', 'Chicks Low Level', 'Vopmjhmqh7Q', 'premium', 80],
  ['small-run', 'Small Run', 'iqLukTySq1Q', 'premium', 90],
];
sql += `insert into public.web_cams (slug,title,youtube_id,tier,sort) values\n${cams.map(c => `(${c.slice(0, 4).map(q).join(',')},${c[4]})`).join(',\n')}\non conflict (slug) do update set title=excluded.title,youtube_id=excluded.youtube_id,tier=excluded.tier,sort=excluded.sort;\n`;

fs.mkdirSync('supabase', { recursive: true });
fs.writeFileSync('supabase/seed.sql', sql);
console.log('hens', rows.length, 'stories', srows.length, 'cams', cams.length, 'bytes', sql.length);
