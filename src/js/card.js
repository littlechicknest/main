// The announcement card on the home page (Admin > Home card): label, title, text, countdown, and a picture or a live video.
import { img } from './data.js';

const card = () => document.getElementById('lcnCard');
const YT = /^(?:(?:https?:)?\/\/)?(?:[\w-]+\.)?(?:youtube(?:-nocookie)?\.com|youtu\.be)\/(?:.*?(?:[?&]v=|embed\/|live\/|shorts\/))?([\w-]{11})(?![\w-])/i;

/** A YouTube link or id, or any other https video link that may be shown in a frame. */
export function videoSrc(v) {
  const s = String(v || '').trim();
  const id = (s.match(YT) || s.match(/^([\w-]{11})$/) || [])[1];
  if (id) return `https://www.youtube.com/embed/${id}?autoplay=1&mute=1&playsinline=1&rel=0`;
  return /^https:\/\//.test(s) ? s : '';
}

function media(box, c) {
  const want = c.media === 'image' && c.image ? 'image:' + c.image : c.media === 'video' && videoSrc(c.video) ? 'video:' + videoSrc(c.video) : 'none';
  box.hidden = want === 'none';
  if (box.dataset.now === want) return; // the saved copy and the fresh copy agree: leave a playing video alone
  box.dataset.now = want; box.replaceChildren();
  if (want.startsWith('image:')) {
    const i = new Image(); i.src = img(c.image); i.alt = c.title || ''; i.decoding = 'async'; box.append(i);
  } else if (want.startsWith('video:')) {
    const f = document.createElement('iframe'); const src = videoSrc(c.video);
    f.title = c.title || 'Live video'; f.allow = 'autoplay; encrypted-media; fullscreen'; f.allowFullscreen = true; f.referrerPolicy = 'strict-origin-when-cross-origin';
    // YouTube is swapped for our own player by upgradeEmbeds(); anything else is shown as it is
    if (src.includes('youtube.com/embed/')) f.setAttribute('data-lcn-src', src); else f.src = src;
    box.append(f);
  }
}

export function homeCard(rows) {
  const el = card(); if (!el) return;
  let c = null;
  try { c = JSON.parse(rows.find(r => r.key === 'setting.home_card')?.value || 'null'); } catch { /* keep the built-in card */ }
  if (c) {
    const section = el.closest('[data-id="lcnx001"]') || el;
    section.hidden = c.show === false; section.style.display = c.show === false ? 'none' : '';
    const day = c.to && !isNaN(new Date(c.to)) ? new Date(c.to) : null, when = c.timer ? day : null; // {date} works with the countdown off too
    const date = day ? day.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) : '';
    const put = (s, text) => { const n = el.querySelector(s); n.textContent = String(text || '').replaceAll('{date}', date); n.hidden = !n.textContent.trim(); };
    put('.lcn-inc-tag', c.label); put('h2', c.title); put('.lcn-inc-p', c.text); put('.lcn-cd-done', c.done);
    el.querySelector('.lcn-cd').dataset.to = when ? when.toISOString() : '';
    media(el.querySelector('.lcn-inc-vid'), c);
    el.classList.toggle('solo', el.querySelector('.lcn-inc-vid').hidden);
    tick();
  }
  el.classList.remove('wait');
}

const UNIT = { d: s => Math.floor(s / 86400), h: s => Math.floor(s % 86400 / 3600), m: s => Math.floor(s % 3600 / 60), s: s => s % 60 };
function tick() {
  const el = card(); if (!el) return;
  const cd = el.querySelector('.lcn-cd'), done = el.querySelector('.lcn-cd-done');
  const to = cd.dataset.to ? new Date(cd.dataset.to).getTime() : NaN; // no date = the countdown is switched off
  const left = isNaN(to) ? 0 : Math.max(0, Math.floor((to - Date.now()) / 1000));
  cd.hidden = !left; done.hidden = isNaN(to) || left > 0 || !done.textContent.trim();
  if (left) cd.querySelectorAll('b').forEach(b => { b.textContent = UNIT[b.dataset.u](left); });
}
export function startCard() {
  if (!card()) return;
  tick(); setInterval(tick, 1000);
  setTimeout(() => card()?.classList.remove('wait'), 3000); // database not answering: show the built-in card
}
