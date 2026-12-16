// Maintenance mode (Admin > Maintenance): covers every page of the website. The shop and the admin panels are separate and stay open.
// Built into the <head> of every page, so it decides before the page is drawn. If the database cannot be reached the site stays as it was.
const L = window.LCN, KEY = 'lcn-maintenance-v1', root = document.documentElement;
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const write = m => { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { if (!m.on) try { localStorage.removeItem(KEY); } catch { /* storage blocked */ } } }; // never leave an old "on" behind: the page would reload for ever

const css = document.createElement('style');
css.textContent = `html.lcn-off,html.lcn-off body{margin:0;background:#0f3b13;overflow:hidden}html.lcn-off body>*:not(#lcnOff){display:none!important}
#lcnOff{position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;padding:24px;overflow:auto;background:#0f3b13;color:#fff;text-align:center;font-family:Inter,system-ui,sans-serif}
#lcnOff .bg{position:fixed;inset:0;width:100%;height:100%;object-fit:cover}#lcnOff .sh{position:fixed;inset:0;background:rgba(10,30,12,.58)}
#lcnOff .in{position:relative;max-width:680px}#lcnOff .logo{width:150px;height:auto;margin-bottom:18px}
#lcnOff h1{font:600 clamp(32px,6vw,58px)/1.1 Fraunces,Georgia,serif;color:#fff;margin:0 0 16px;overflow-wrap:anywhere}#lcnOff p{font-size:clamp(17px,2.2vw,22px);line-height:1.5;color:#fff;margin:0;white-space:pre-line;overflow-wrap:anywhere}`;
document.head.appendChild(css);

let shown = null;
function draw(m) {
  const box = document.createElement('main'); box.id = 'lcnOff';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  if (/^https:\/\//.test(m.image || '')) { const i = el('img', 'bg'); i.alt = ''; i.src = m.image; box.append(i, el('div', 'sh')); }
  const inner = el('div', 'in'), logo = el('img', 'logo');
  logo.src = L.base + 'a/logo-mug.webp'; logo.alt = 'Little Chick Nest';
  inner.append(logo, el('h1', '', m.title || 'We will be back soon'));
  if (m.subtitle) inner.append(el('p', '', m.subtitle));
  box.append(inner);
  document.body.replaceChildren(box); // also stops every video
  document.title = `${m.title || 'We will be back soon'} – Little Chick Nest`;
}
function cover(m) {
  const now = JSON.stringify(m); if (shown === now) return;
  shown = now; L.off = true; root.classList.add('lcn-off');
  if (document.readyState !== 'loading') draw(m);
  else if (!cover.waiting) { cover.waiting = true; document.addEventListener('DOMContentLoaded', () => draw(JSON.parse(shown))); }
}

let asked = 0, answered = 0;
async function check() {
  const mine = ++asked; let m;
  try {
    const r = await fetch(`${L.url}/rest/v1/web_content?key=eq.setting.maintenance&select=value`, { headers: { apikey: L.key }, cache: 'no-store' });
    if (!r.ok) return;
    m = JSON.parse((await r.json())[0]?.value || '{}');
  } catch { return; }
  if (mine < answered) return; // a newer question was already answered: this answer may be out of date
  answered = mine;
  write(m);
  if (m.on) cover(m); else if (L.off) location.reload();
}

const saved = read();
if (saved?.on) cover(saved); // no flash of the site while asking again
check();
// pages left open follow the switch too
setInterval(() => { if (!document.hidden) check(); }, 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
