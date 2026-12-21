// Site header + footer. Replaces the captured Elementor header/footer on every page at build time.
const I = {
  chev: '<svg class="i chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  menu: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  x: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  user: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  phone: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>',
  star: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>',
  live: '<span class="dot" aria-hidden="true"></span>',
  ig: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".6" fill="currentColor"/></svg>',
  fb: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 21v-7.5h2.7l.5-3.2H14V8.4c0-1 .4-1.8 1.8-1.8h1.5V3.8c-.4-.1-1.2-.2-2.1-.2-2.6 0-4.2 1.5-4.2 4.3v2.4H8.2v3.2H11V21"/></svg>',
  tt: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3v11.5a3.5 3.5 0 1 1-3-3.46M14 3c.5 2.6 2.4 4.4 5 4.6"/></svg>',
  yt: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="m10 9.5 5 2.5-5 2.5z" fill="currentColor"/></svg>',
  home: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/></svg>',
  hen: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 4.2c.2-1.1 1.4-1.6 2.2-.9.7-.6 1.9-.1 1.8 1"/><path d="M8 6.2 5.8 7.3l2.4.5"/><path d="M8.4 9.2c-.1.9.4 1.5 1 1.4"/><path d="M8.1 7.6A3 3 0 1 1 13.4 6.9c.4 1.8 1.6 3.1 3.6 3.1l3-3.4c.9 3.2.8 5.7-.4 7.6A6.5 6.5 0 0 1 14 17.5h-2.5A5.5 5.5 0 0 1 6 12c0-1.7.8-3.2 2.1-4.4z"/><path d="M10.5 13.2c1.6 1.4 3.9 1.4 5.4-.2"/><path d="M11 17.5V21m3-3.5V21m-4 0h2m1 0h2"/><circle cx="10.4" cy="6.3" r=".6" fill="currentColor" stroke="none"/></svg>',
  chick: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.2 6.6 5.8 7.6l2.5.6"/><path d="M8.4 8.6A3.3 3.3 0 1 1 14.6 7.6c2.6.5 4.9 2.7 4.9 5.9a5.5 5.5 0 0 1-5.5 5.5h-3.5A4.5 4.5 0 0 1 6 14.5c0-2.4 1-4.4 2.4-5.9z"/><path d="M12.5 13c1 1.4 3 1.6 4.4.4"/><path d="M11 19v2.2m3.2-2.2v2.2"/><circle cx="11" cy="6.8" r=".6" fill="currentColor" stroke="none"/><path d="M11.8 3.6c.3-.8 1-1.1 1.6-.9"/></svg>',
  info: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r=".7" fill="currentColor" stroke="none"/></svg>',
  kids: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="11" rx="5"/><path d="M8 11v3M6.5 12.5h3"/><circle cx="15.5" cy="11.5" r=".8" fill="currentColor"/><circle cx="17.5" cy="13.5" r=".8" fill="currentColor"/></svg>',
  bag: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
  mail: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  card: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18"/></svg>',
  help: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.4"/><circle cx="12" cy="17" r=".6" fill="currentColor"/></svg>',
  cam: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="12" height="12" rx="2"/><path d="m15 10.5 6-3.5v10l-6-3.5"/></svg>',
};
export const icons = I;

const SHOP = [['Men’s', 'shop/#/shop?category=Men'], ['Women’s', 'shop/#/shop?category=Women'], ['Kid’s', 'shop/#/shop?category=Kids'], ['Accessories', 'shop/#/shop?category=Accessories']];
const MEMBER = [['Free access', 'free-access'], ['Premium', 'premium']];
const item = (h, label, icon, extra = '') => `<li><a class="sl" href="%BASE%${h}">${icon}<span>${label}</span>${extra}</a></li>`;
const group = (h, label, icon, items) => `<li class="sg"><div class="sg-h"><a class="sl" href="%BASE%${h}">${icon}<span>${label}</span></a><button type="button" class="sg-t" aria-expanded="false" aria-label="Show ${label} links">${I.chev}</button></div><ul class="sg-l">${items.map(([t, u]) => `<li><a href="%BASE%${u}">${t}</a></li>`).join('')}</ul></li>`;

// Left sidebar (all menu items) + slim top bar. On phones the sidebar slides in from the left.
export const header = `<aside class="side" id="lcnSide" aria-label="Main menu">
  <div class="side-top">
    <a class="side-logo" href="%BASE%" aria-label="Little Chick Nest home"><img src="%BASE%a/logo-mug.webp" alt="Little Chick Nest" width="640" height="520"></a>
    <button type="button" class="side-x" data-close aria-label="Close menu">${I.x}</button>
  </div>
  <nav><ul class="side-nav">
    ${item('', 'Home', I.home)}
    ${item('our-hens', 'Our hens', I.hen)}
    ${item('live-cam', 'Live cam', I.cam, '<span class="dot" aria-hidden="true"></span>')}
    ${item('kids-corner', 'Kids corner', I.kids)}
    <li><a class="sl prem" href="%BASE%premium">${I.star}<span>Premium</span></a></li>
    ${group('shop/', 'Shop', I.bag, SHOP)}
    ${item('contact-new', 'Contact us', I.mail)}
    ${group('membership', 'Membership', I.card, MEMBER)}
    ${item('faq', 'Help &amp; FAQ', I.help)}
  </ul></nav>
  <div class="side-more">
    <ul class="side-nav">
      ${item('watch-live', 'Watch live', I.cam)}
      ${item('about', 'About us', I.info)}
      ${item('our-chicks', 'Our chicks', I.chick, '<span class="cnt" data-count="chicks">10</span>')}
      <li><a class="sl" href="%BASE%login">${I.user}<span>Log in</span></a></li>
      <li><a class="sl" href="#get-app">${I.phone}<span>Get the app</span></a></li>
    </ul>
    <div class="lcn-lang-slot side-lang"></div>
    <p class="side-legal"><a href="%BASE%privacy-policy">Privacy</a><a href="%BASE%cookie-policy">Cookies</a><a href="%BASE%terms-conditions">Terms</a></p>
  </div>
  <a class="pbtn side-join" href="%BASE%live-cam">Watch free</a>
  <a class="side-mug" href="%BASE%shop/#/product/36f53d1e-e32a-42db-a8a5-fc1c08a85163?color=Ceramic%20Black" aria-label="Signature Ceramic Mug, £12, shop now">
    <span class="t">From our shop</span>
    <img loading="lazy" src="https://wsrv.nl/?url=https%3A%2F%2Fgroyltayfbxzsalzvsai.supabase.co%2Fstorage%2Fv1%2Fobject%2Fpublic%2Fproduct-images%2Fmockups%2F36f53d1e-e32a-42db-a8a5-fc1c08a85163%2F5b57c9ea00652fb4de3ef01a.webp&amp;w=640&amp;output=webp" alt="Little Chick Nest ceramic mug" width="182" height="118" decoding="async">
    <span class="n">Signature Ceramic Mug</span><span class="r"><span class="p">£12</span><span class="b">Shop now</span></span>
  </a>
</aside>
<div class="side-bg" data-close hidden></div>
<header class="hdr" id="lcnHdr">
<div class="hdr-in">
  <button type="button" class="hdr-burger" aria-label="Open menu" aria-expanded="false" aria-controls="lcnSide">${I.menu}</button>
  <a class="hdr-logo" href="%BASE%" aria-label="Little Chick Nest home"><img src="%BASE%a/logo-mug.webp" alt="Little Chick Nest" width="640" height="520"></a>
  <nav class="hdr-nav" aria-label="Quick links"><ul>
    <li><a class="nl" href="%BASE%watch-live">Watch live</a></li>
    <li><a class="nl" href="%BASE%about">About us</a></li>
    <li><a class="nl" href="%BASE%our-hens">Hens <span class="cnt" data-count="hens">10</span></a></li>
    <li><a class="nl" href="%BASE%our-chicks">Chicks <span class="cnt" data-count="chicks">10</span></a></li>
  </ul></nav>
  <div class="hdr-act">
    <div class="lcn-lang-slot"></div>
    <a class="hdr-login" href="%BASE%login">${I.user}<span>Log in</span></a>
    <a class="hdr-app" href="#get-app">${I.phone}<span>Get the app</span></a>
  </div>
</div>
</header>`;

export const footer = `<footer class="ftr">
<div class="ftr-in">
  <div class="ftr-brand">
    <a href="%BASE%" aria-label="Little Chick Nest home"><img src="%BASE%a/logo-mug.webp" alt="Little Chick Nest" width="640" height="520" loading="lazy"></a>
    <p>A small flock of happy hens, filmed live every day. Pull up a chair and say hello.</p>
    <address class="ftr-contact"><a href="mailto:littlechicknest@gmail.com">littlechicknest@gmail.com</a></address>
    <div class="ftr-soc">
      <a href="https://www.facebook.com/profile.php?id=61597530832028" target="_blank" rel="noopener" aria-label="Facebook">${I.fb}</a>
      <a href="https://www.instagram.com/littlechicknest" target="_blank" rel="noopener" aria-label="Instagram">${I.ig}</a>
      <a href="https://www.tiktok.com/@little.chicknest" target="_blank" rel="noopener" aria-label="TikTok">${I.tt}</a>
      <a href="https://www.youtube.com/@littlechicknest" target="_blank" rel="noopener" aria-label="YouTube">${I.yt}</a>
    </div>
  </div>
  <div class="ftr-col"><h4>The flock</h4><a href="%BASE%our-hens">Our hens</a><a href="%BASE%our-chicks">Our chicks</a><a href="%BASE%live-cam">Live cam</a><a href="%BASE%kids-corner">Kids corner</a></div>
  <div class="ftr-col"><h4>Members</h4><a href="%BASE%membership">Plans</a><a href="%BASE%premium">Premium</a><a href="%BASE%invite-friends/">Invite friends</a><a href="%BASE%login">Log in</a><a href="#get-app">Get the app</a></div>
  <div class="ftr-col"><h4>Help</h4><a href="%BASE%about">About us</a><a href="%BASE%faq">Help &amp; FAQ</a><a href="%BASE%contact-new">Contact us</a><a href="%BASE%shop/">Shop</a></div>
</div>
<div class="ftr-bot">
  <span>&copy; 2026 Little Chick Nest</span>
  <span class="ftr-legal"><a href="%BASE%terms-conditions">Terms</a><a href="%BASE%privacy-policy">Privacy</a><a href="%BASE%cookie-policy">Cookies</a></span>
  <div class="lcn-lang-slot up"></div>
</div>
</footer>
<div class="app-m" id="lcnApp" hidden role="dialog" aria-modal="true" aria-labelledby="lcnAppT">
  <div class="app-m-bg" data-close></div>
  <div class="app-m-p">
    <button type="button" class="app-m-x" data-close aria-label="Close">${I.x}</button>
    <img class="app-m-ic" src="%BASE%icons/icon-192.png" alt="" width="72" height="72">
    <h3 id="lcnAppT">Get the Little Chick Nest app</h3>
    <p class="app-m-s">The flock on your home screen. Opens full screen, no app store needed.</p>
    <div class="app-m-body"></div>
  </div>
</div>`;
