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
  tt: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3v11.5a3.5 3.5 0 1 1-3-3.46M14 3c.5 2.6 2.4 4.4 5 4.6"/></svg>',
  yt: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="m10 9.5 5 2.5-5 2.5z" fill="currentColor"/></svg>',
};
export const icons = I;

const SHOP = [['Men’s', 'shop/#/shop?category=Men'], ['Women’s', 'shop/#/shop?category=Women'], ['Kid’s', 'shop/#/shop?category=Kids'], ['Accessories', 'shop/#/shop?category=Accessories'], ['Everything', 'shop/']];
const MORE = [['About us', 'about'], ['Membership plans', 'membership'], ['Contact us', 'contact-new'], ['Help & FAQ', 'faq']];

const sub = (label, items, key) => `<li class="has-sub" data-k="${key}"><button type="button" class="nl" aria-expanded="false">${label}${I.chev}</button><ul class="sub">${items.map(([t, h]) => `<li><a href="%BASE%${h}">${t}</a></li>`).join('')}</ul></li>`;

export const header = `<header class="hdr" id="lcnHdr">
<div class="hdr-in">
  <a class="hdr-logo" href="%BASE%" aria-label="Little Chick Nest home"><img src="%BASE%a/e7cf27e4f9dc65.webp" alt="Little Chick Nest" width="120" height="74"></a>
  <nav class="hdr-nav" aria-label="Main"><ul>
    <li><a class="nl" href="%BASE%">Home</a></li>
    <li><a class="nl" href="%BASE%our-hens">Hens <span class="cnt" data-count="hens">10</span></a></li>
    <li><a class="nl" href="%BASE%our-chicks">Chicks <span class="cnt" data-count="chicks">10</span></a></li>
    <li><a class="nl" href="%BASE%live-cam">${I.live}Live cam</a></li>
    <li><a class="nl" href="%BASE%kids-corner">Kids corner</a></li>
    ${sub('Shop', SHOP, 'shop')}
    ${sub('More', MORE, 'more')}
  </ul></nav>
  <div class="hdr-act">
    <div class="lcn-lang-slot"></div>
    <a class="hdr-login" href="%BASE%login">${I.user}<span>Log in</span></a>
    <a class="hdr-prem" href="%BASE%premium">${I.star}<span>Premium</span></a>
    <a class="hdr-app" href="#get-app">${I.phone}<span>Get the app</span></a>
    <button type="button" class="hdr-burger" aria-label="Open menu" aria-expanded="false" aria-controls="lcnDrawer">${I.menu}</button>
  </div>
</div>
</header>
<div class="drawer" id="lcnDrawer" hidden>
  <div class="drawer-bg" data-close></div>
  <aside class="drawer-p" aria-label="Menu">
    <div class="drawer-top"><img src="%BASE%a/e7cf27e4f9dc65.webp" alt="Little Chick Nest" width="96" height="59"><button type="button" class="drawer-x" data-close aria-label="Close menu">${I.x}</button></div>
    <nav><ul>
      <li><a href="%BASE%">Home</a></li>
      <li><a href="%BASE%our-hens">Our hens <span class="cnt" data-count="hens">10</span></a></li>
      <li><a href="%BASE%our-chicks">Chicks <span class="cnt" data-count="chicks">10</span></a></li>
      <li><a href="%BASE%live-cam">${I.live}Live cam</a></li>
      <li><a href="%BASE%kids-corner">Kids corner</a></li>
      <li><a href="%BASE%premium">Premium</a></li>
      <li><details><summary>Shop ${I.chev}</summary><ul>${SHOP.map(([t, h]) => `<li><a href="%BASE%${h}">${t}</a></li>`).join('')}</ul></details></li>
      ${MORE.map(([t, h]) => `<li><a href="%BASE%${h}">${t}</a></li>`).join('')}
    </ul></nav>
    <div class="drawer-cta">
      <a class="pbtn" href="%BASE%login" data-auth="login">Log in</a>
      <a class="pbtn ghost" href="#get-app">${I.phone} Get the app</a>
      <div class="lcn-lang-slot"></div>
    </div>
  </aside>
</div>`;

export const footer = `<footer class="ftr">
<div class="ftr-in">
  <div class="ftr-brand">
    <img src="%BASE%a/e7cf27e4f9dc65.webp" alt="Little Chick Nest" width="120" height="74" loading="lazy">
    <p>A small flock of happy hens, filmed live every day. Pull up a chair and say hello.</p>
    <div class="ftr-soc">
      <a href="https://www.instagram.com/littlechicknest" target="_blank" rel="noopener" aria-label="Instagram">${I.ig}</a>
      <a href="https://www.tiktok.com/@little.chicknest" target="_blank" rel="noopener" aria-label="TikTok">${I.tt}</a>
      <a href="https://www.youtube.com/@littlechicknest" target="_blank" rel="noopener" aria-label="YouTube">${I.yt}</a>
    </div>
  </div>
  <div class="ftr-col"><h4>The flock</h4><a href="%BASE%our-hens">Our hens</a><a href="%BASE%our-chicks">Our chicks</a><a href="%BASE%live-cam">Live cam</a><a href="%BASE%kids-corner">Kids corner</a></div>
  <div class="ftr-col"><h4>Members</h4><a href="%BASE%membership">Plans</a><a href="%BASE%premium">Premium</a><a href="%BASE%login">Log in</a><a href="#get-app">Get the app</a></div>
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
