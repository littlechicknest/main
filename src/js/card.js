// The announcement card on the home page (Admin > Home card): label, title, text, countdown, and pictures (a slideshow) or a live video.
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

/** The card's pictures: a list now, one picture in cards saved before. */
export function cardImages(c) {
  const list = Array.isArray(c?.images) ? c.images : c?.image ? [c.image] : [];
  return list.filter(u => typeof u === 'string' && u.trim());
}

/** More than one picture: they take turns, fading into each other. */
function slides(box, list, alt, every) {
  const pics = list.map((u, n) => { const i = new Image(); i.src = img(u); i.alt = n ? '' : alt; i.decoding = 'async'; if (n) i.loading = 'lazy'; i.className = n ? '' : 'on'; return i; });
  box.append(...pics);
  if (pics.length < 2) return;
  box.classList.add('lcn-slides');
  let at = 0;
  box._slides = setInterval(() => {
    if (document.hidden) return;
    const next = (at + 1) % pics.length, show = () => { pics[at].classList.remove('on'); pics[next].classList.add('on'); at = next; };
    if (pics[next].complete) show(); else pics[next].loading = 'eager'; // not loaded yet: try again next turn
  }, Math.min(30, Math.max(2, Number(every) || 5)) * 1000);
}

function media(box, c) {
  const list = cardImages(c);
  const want = c.media === 'image' && list.length ? 'image:' + list.join('|') + '@' + (c.every || 5) : c.media === 'video' && videoSrc(c.video) ? 'video:' + videoSrc(c.video) : 'none';
  box.hidden = want === 'none';
  if (box.dataset.now === want) return; // the saved copy and the fresh copy agree: leave a playing video alone
  box.dataset.now = want; clearInterval(box._slides); box.classList.remove('lcn-slides'); box.replaceChildren();
  if (want.startsWith('image:')) {
    slides(box, list, c.title || '', c.every);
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
