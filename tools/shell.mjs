// Replaces the old PMPro/Elementor member pages with our own app shells (same header + footer as the rest of the site).
//   node tools/shell.mjs   (run after tools/import-wp.mjs, before tools/tag.mjs)
import fs from 'fs';
import * as cheerio from 'cheerio';

const PAGES = {
  'login': ['Log In', 'login'],
  'registration': ['Create your account', 'signup'],
  'password-recovery': ['Password Recovery', 'login'],
  'membership-account': ['My Account', 'account'],
  'membership-account--your-profile': ['My Account', 'account'],
  'membership-account--membership-billing': ['My Account', 'account'],
  'membership-account--membership-cancel': ['My Account', 'account'],
  'membership-account--membership-orders': ['My Account', 'account'],
  'membership-checkout': ['Checkout', 'checkout'],
  'membership-checkout--membership-confirmation': ['Thank you', 'confirm'],
  'premium': ['Premium', 'premium'],
  'free-access': ['Free Access', 'free'],
};

const base = fs.readFileSync('src/pages/about.html', 'utf8');
for (const [slug, [title, app]] of Object.entries(PAGES)) {
  const $ = cheerio.load(base, { decodeEntities: false });
  const page = $('[data-elementor-type="wp-page"]').first();
  page.attr('class', 'elementor lcn-page');
  page.html(`<div class="lcn-wrap"><div class="lcn-app" data-app="${app}"><p class="lcn-sub">Loading…</p></div></div>`);
  // the About page was only the template: nothing in the menu is the current page here
  $('.current-menu-item, .current_page_item').removeClass('current-menu-item current_page_item');
  $('a[aria-current]').removeAttr('aria-current');
  $('a.elementor-item-active').removeClass('elementor-item-active');
  $('title').text(`${title} – Little Chick Nest`);
  $('body').attr('class', ($('body').attr('class') || '').replace(/\bpage-id-\d+\b/g, '') + ' lcn-member-page');
  $('script[type="application/ld+json"]').remove();
  fs.writeFileSync(`src/pages/${slug}.html`, $.html());
  console.log('shell', slug, '->', app);
}
// /membership-levels is the same plans page as /membership
