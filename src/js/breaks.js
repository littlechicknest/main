// Camera rest times (Admin > Cameras > Timer): at set times every day, in UTC, a camera shows a picture, words and a countdown instead of its video.
import { sb } from './data.js';

const DAY = 864e5, WAIT = 2500, AGAIN = 60_000;
const known = {}, keys = new Set();
let offset = 0, batch = null, last = null, asked = 0, answered = 0, timer = 0;

/** The server's clock, so a wrong clock on the viewer's phone does not matter. */
const now = () => Date.now() + offset;

async function ask() {
  const mine = ++asked, list = [...keys], sent = Date.now();
  const { data, error } = await sb.rpc('web_cam_breaks', { p_keys: list });
  if (error || !data || mine < answered) return; // not reachable, or a newer answer is already here: keep what we have
  answered = mine;
  offset = Math.round(Date.parse(data.now) - (sent + Date.now()) / 2) || 0;
  for (const k of list) known[k] = Array.isArray(data.cams?.[k]) ? data.cams[k] : [];
}

/** Ready once the times of these cameras are known. Never holds the video up for long: no answer means no rest time. */
export function learn(list) {
  const fresh = list.filter(k => k && !keys.has(k)); fresh.forEach(k => keys.add(k));
  if (!timer) {
    timer = setInterval(() => { if (!document.hidden) ask(); }, AGAIN); // changes in the admin reach open pages too
    document.addEventListener('visibilitychange', () => { if (!document.hidden) ask(); });
  }
  if (fresh.length && !batch) last = batch = Promise.resolve().then(() => { batch = null; return ask(); }).catch(() => {}); // one question for all cameras on the page
  if (list.every(k => !k || known[k])) return Promise.resolve();
  return Promise.race([last, new Promise(r => setTimeout(r, WAIT))]);
}

const ms = t => (/^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? (+t.slice(0, 2) * 60 + +t.slice(3)) * 6e4 : NaN);
/** How long this rest still lasts at moment t; 0 when it is not on. Works past midnight too. */
function left(b, t) {
  if (!b?.on) return 0;
  const from = ms(b.from), length = (ms(b.to) - from + DAY) % DAY, gone = (t % DAY - from + DAY) % DAY;
  return gone < length ? length - gone : 0;
}
/** The rest a camera is in at this moment, with the moment its video really comes back; null when it is live. */
export function resting(key) {
  const list = known[key]; if (!list?.length) return null;
  const t = now(), b = list.find(x => left(x, t)); if (!b) return null;
  let end = t + left(b, t);
  for (let i = 0; i < list.length; i++) { const more = Math.max(...list.map(x => left(x, end))); if (!more) break; end += more; } // the next rest starts straight after this one
  return { ...b, end, left: Math.max(0, Math.ceil((end - t) / 1000)) };
}

const el = (tag, cls, text) => { const n = document.createElement(tag); n.className = cls; if (text) n.textContent = text; return n; };
/** The picture with the words and the countdown. Returns the box; box.count(rest) moves the countdown on. */
export function restCard(b) {
  const box = el('div', 'lcn-rest');
  if (/^https:\/\//.test(b.image || '')) { const i = el('img', 'lcn-rest-bg'); i.alt = ''; i.src = b.image; i.onerror = () => i.remove(); box.append(i, el('div', 'lcn-rest-sh')); }
  const inner = el('div', 'lcn-rest-in'); box.append(inner);
  inner.append(el('p', 'lcn-rest-t', b.title || 'This camera is resting'));
  if (b.text) inner.append(el('p', 'lcn-rest-p', b.text));
  const nums = {};
  let back;
  if (b.timer !== false) {
    const cd = el('div', 'lcn-rest-cd'); cd.setAttribute('role', 'timer');
    for (const [k, name] of [['h', 'hours'], ['m', 'min'], ['s', 'sec']]) { const c = el('span', ''); nums[k] = el('b', ''); c.append(nums[k], el('small', '', name)); cd.append(c); }
    back = el('p', 'lcn-rest-b'); inner.append(cd, back);
  }
  box.count = r => {
    if (!back) return;
    const two = n => String(n).padStart(2, '0');
    nums.h.textContent = two(Math.floor(r.left / 3600)); nums.m.textContent = two(Math.floor(r.left % 3600 / 60)); nums.s.textContent = two(r.left % 60);
    back.textContent = `Live again at ${new Date(Math.round(r.end / 6e4) * 6e4).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} your time`;
  };
  return box;
}
