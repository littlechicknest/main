// node appify.mjs page app  -> replaces the page body content with <div data-app=app>
import fs from 'fs'; import * as cheerio from 'cheerio';
const [page, app] = process.argv.slice(2); const p = `src/pages/${page}.html`;
const $ = cheerio.load(fs.readFileSync(p, 'utf8'), { decodeEntities: false });
const root = $(process.env.SEL || '[data-elementor-type="wp-page"]').first();
root.attr('class', 'elementor lcn-page').html(`<div class="lcn-wrap"><div class="lcn-app" data-app="${app}"><p class="lcn-sub">Loading…</p></div></div>`);
$('body').addClass('lcn-member-page');
fs.writeFileSync(p, $.html()); console.log('ok', page);
