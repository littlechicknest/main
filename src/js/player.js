// Our own video player around YouTube (or an embed code): play/pause, sound, full screen.
// YouTube's own controls and links are hidden behind a shield, so viewers stay on the site.
import { learn, resting, restCard } from './breaks.js';

let apiP;
const ytApi = () => apiP ||= new Promise(res => {
  if (window.YT?.Player) return res(window.YT);
  const prev = window.onYouTubeIframeAPIReady;
  window.onYouTubeIframeAPIReady = () => { prev?.(); res(window.YT); };
  const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s);
});

const ICON = {
  play: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg>',
  mute: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2" fill="none"/></svg>',
  sound: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="2" fill="none"/></svg>',
  full: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" stroke="currentColor" stroke-width="2" fill="none"/></svg>',
  exit: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" stroke="currentColor" stroke-width="2" fill="none"/></svg>',
};

const iframeSrc = html => (String(html).match(/<iframe[^>]+src=["']([^"']+)["']/i) || [])[1] || (/^https:\/\//.test(String(html).trim()) ? String(html).trim() : '');
const isFs = el => (document.fullscreenElement || document.webkitFullscreenElement) === el || el.classList.contains('lcn-fs');

/** box: empty element. cam: { slug?, youtube_id?, embed_html?, title } */
export function mountPlayer(box, cam, { autoplay = true } = {}) {
  box.classList.add('lcn-player');
  box.innerHTML = `<div class="lcn-player-media"></div><div class="lcn-player-shield" aria-hidden="true"></div>
    <div class="lcn-player-bar"><button type="button" data-a="play" aria-label="Pause">${ICON.pause}</button><button type="button" data-a="sound" aria-label="Turn sound on">${ICON.mute}</button>
    <span class="lcn-live">Live</span><span class="lcn-player-title"></span><button type="button" data-a="full" aria-label="Full screen">${ICON.full}</button></div>`;
  box.querySelector('.lcn-player-title').textContent = cam.title || '';
  box.addEventListener('contextmenu', e => e.preventDefault());
  const media = box.querySelector('.lcn-player-media'), bar = box.querySelector('.lcn-player-bar');
  const btn = a => bar.querySelector(`[data-a=${a}]`);
  const key = cam.slug || cam.youtube_id;
  let player = null, playing = autoplay, muted = true, rest = null, card = null, started = 0;

  const paint = () => {
    if (btn('play')) { btn('play').innerHTML = playing ? ICON.pause : ICON.play; btn('play').setAttribute('aria-label', playing ? 'Pause' : 'Play'); }
    if (btn('sound')) { btn('sound').innerHTML = muted ? ICON.mute : ICON.sound; btn('sound').setAttribute('aria-label', muted ? 'Turn sound on' : 'Turn sound off'); }
    btn('full').innerHTML = isFs(box) ? ICON.exit : ICON.full; box.classList.toggle('paused', !playing);
  };

  const stop = () => { started++; try { player?.destroy?.(); } catch { /* it was still loading */ } player = null; media.replaceChildren(); };
  const start = () => {
    const mine = ++started; playing = autoplay; muted = true; media.replaceChildren();
    if (cam.youtube_id) {
      const t = document.createElement('div'); media.appendChild(t);
      ytApi().then(YT => {
        if (mine !== started) return; // the camera went to rest while YouTube was loading
        player = new YT.Player(t, {
          host: 'https://www.youtube-nocookie.com', videoId: cam.youtube_id, width: '100%', height: '100%',
          playerVars: { autoplay: autoplay ? 1 : 0, mute: 1, controls: 0, disablekb: 1, fs: 0, playsinline: 1, rel: 0, modestbranding: 1, iv_load_policy: 3 },
          events: {
            onReady: e => { if (mine !== started) return; e.target.mute(); if (autoplay) e.target.playVideo(); },
            onStateChange: e => { if (mine !== started) return; if (e.data === 1) playing = true; else if (e.data === 2) playing = false; paint(); },
          },
        });
        const f = media.querySelector('iframe'); if (f) { f.title = cam.title || 'Live camera'; f.setAttribute('allow', 'autoplay; encrypted-media'); }
      });
    } else {
      // embed code from another provider: we can only frame it, its own buttons do the rest
      const src = iframeSrc(cam.embed_html);
      if (src) media.innerHTML = `<iframe src="${src.replace(/"/g, '&quot;')}" title="${(cam.title || 'Live camera').replace(/"/g, '&quot;')}" allow="autoplay; encrypted-media; fullscreen" referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    }
    paint();
  };
  if (!cam.youtube_id) { box.querySelector('.lcn-player-shield').remove(); btn('play').remove(); btn('sound').remove(); }

  // rest times: the video is taken away, not only covered, so it makes no sound and uses no data
  const look = () => {
    const r = resting(key), was = rest; rest = r && JSON.stringify([r.title, r.text, r.image, r.timer]);
    if (rest !== was) {
      card?.remove(); card = null; box.classList.toggle('lcn-resting', !!r);
      if (r) { if (!was) stop(); card = restCard(r); bar.before(card); } else start();
    }
    if (r) card.count(r);
  };
  learn([key]).then(() => {
    if (!box.isConnected) return;
    look(); if (!rest) start();
    const t = setInterval(() => { if (box.isConnected) look(); else clearInterval(t); }, 1000);
  });

  const toggle = () => { if (!player) return; playing ? player.pauseVideo() : player.playVideo(); playing = !playing; paint(); };
  box.querySelector('.lcn-player-shield')?.addEventListener('click', toggle);
  bar.addEventListener('click', e => {
    const a = e.target.closest('button')?.dataset.a; if (!a) return;
    if (a === 'play') toggle();
    if (a === 'sound' && player) { muted ? player.unMute() : player.mute(); muted = !muted; paint(); }
    if (a === 'full') {
      if (isFs(box)) { box.classList.remove('lcn-fs'); (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)?.catch?.(() => {}); }
      else { const r = box.requestFullscreen || box.webkitRequestFullscreen; r ? Promise.resolve(r.call(box)).catch(() => box.classList.add('lcn-fs')) : box.classList.add('lcn-fs'); }
      setTimeout(paint, 150);
    }
  });
  // one pair of document listeners per player; they remove themselves once the player is gone
  const onFs = () => { if (!box.isConnected) { document.removeEventListener('fullscreenchange', onFs); document.removeEventListener('webkitfullscreenchange', onFs); return; } paint(); };
  document.addEventListener('fullscreenchange', onFs); document.addEventListener('webkitfullscreenchange', onFs);
  paint();
  return box;
}

/** Turns the YouTube iframes baked into the pages (home hero, incubator) into our player, loading each when it scrolls into view. */
export function upgradeEmbeds() {
  const frames = [...document.querySelectorAll('iframe[data-lcn-src*="youtube"], iframe[src*="youtube.com/embed/"]')].filter(f => !f.closest('.lcn-player'));
  const io = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; io.unobserve(e.target); go(e.target); }), { rootMargin: '200px' });
  const go = f => {
    const id = ((f.getAttribute('data-lcn-src') || f.src).match(/embed\/([\w-]{11})/) || [])[1]; if (!id) return;
    const wrap = f.closest('.paid-stream-player') || f.parentElement;
    wrap.querySelectorAll('.stream-fullscreen-btn, .stream-click-shield').forEach(n => n.remove());
    const box = document.createElement('div'); box.className = 'lcn-player-fill'; f.replaceWith(box);
    mountPlayer(box, { youtube_id: id, title: f.title || '' });
  };
  frames.forEach(f => { if (!f.getAttribute('data-lcn-src')) f.setAttribute('data-lcn-src', f.src); f.removeAttribute('src'); io.observe(f); });
}
