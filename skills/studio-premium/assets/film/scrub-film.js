// scrub-film.js: scroll-driven film, no dependency. The page always scrolls freely: the script reads the position, it never holds it.
//
// initFilm(root, { src, srcMobile, poster, speedmap, chapters: [{ from, to, label, text }], reveal: { untilFrame, duration } }) -> { destroy() }
//   root     : section holding the static content ([data-film-static]: headings, text, keyframes), readable without JavaScript.
//   speedmap : { fps, frames, u } object from media.mjs film, or its address. Chapter from and to are in seconds.
// Without the film (reduced motion, data saver, 2G network, no source, playback error): the static content stays, no video request.

const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));

// Scroll progress (0 to 1) at time t (seconds): interpolation of the speed map.
export function scrollAtTime(t, { fps, u }) {
  const at = clamp(t * fps, 0, u.length - 1), i = Math.floor(at), j = Math.min(i + 1, u.length - 1);
  return u[i] + (u[j] - u[i]) * (at - i);
}

// Time (seconds) matching progress s: the inverse of scrollAtTime.
export function timeAtScroll(s, { fps, u }) {
  const v = clamp(s);
  if (v >= u[u.length - 1]) return (u.length - 1) / fps;
  let lo = 0, hi = u.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (u[mid] <= v) lo = mid; else hi = mid; }
  const span = u[hi] - u[lo];
  return (lo + (span > 0 ? clamp((v - u[lo]) / span) : 0)) / fps;
}

// Chapter at time t: [from, to), and the last chapter includes its end.
export function chapterAt(t, chapters) {
  return chapters.find((c, i) => t >= c.from && (t < c.to || (i === chapters.length - 1 && t <= c.to))) ?? null;
}

// Reveal position (0 to 1) at time x (0 to 1): ramp-up, plateau, braking.
export function revealPos(x) {
  const up = 0.2, down = 0.35, top = 1 / (1 - up / 2 - down / 2), v = clamp(x);
  if (v < up) return (top * v * v) / (2 * up);
  if (v <= 1 - down) return top * (v - up / 2);
  return 1 - (top * (1 - v) * (1 - v)) / (2 * down);
}

export function shouldLoadVideo({ reducedMotion, saveData, effectiveType } = {}) {
  return !reducedMotion && !saveData && !/(^|-)2g$/.test(effectiveType ?? '');
}

export function initFilm(root, { src, srcMobile, poster, speedmap, chapters = [], reveal } = {}) {
  const doc = root.ownerDocument, win = doc.defaultView;
  const query = q => Boolean(win.matchMedia?.(q).matches);
  const reducedMotion = query('(prefers-reduced-motion: reduce)');
  const net = win.navigator.connection ?? {};
  const source = srcMobile && query('(orientation: portrait) and (max-width: 900px)') ? srcMobile : src;
  if (!source || !speedmap || !shouldLoadVideo({ reducedMotion, saveData: net.saveData, effectiveType: net.effectiveType })) {
    root.dataset.film = 'static';
    return { destroy() { delete root.dataset.film; } };
  }

  const el = (tag, className, text) => { const n = doc.createElement(tag); if (className) n.className = className; if (text) n.textContent = text; return n; };
  const stage = el('div', 'film-stage'), video = el('video', 'film-video'), caption = el('div', 'film-caption'), menu = el('nav', 'film-menu');
  const title = el('p', 'film-caption-label'), body = el('p', 'film-caption-text');
  video.muted = true;
  video.playsInline = true;
  for (const [name, value] of [['muted', ''], ['playsinline', ''], ['preload', 'metadata'], ['aria-hidden', 'true'], ['tabindex', '-1']]) video.setAttribute(name, value);
  if (poster) video.setAttribute('poster', poster);
  video.setAttribute('src', source);
  // The chapter text is already in the static content: screen readers do not read the caption again.
  caption.setAttribute('aria-hidden', 'true');
  caption.append(title, body);
  menu.setAttribute('aria-label', 'Film chapters');

  let map = null, start = 0, time = 0, revealAt = 1, frame = 0, last = 0, visible = true, alive = true, shown;
  const revealEnd = () => reveal ? reveal.untilFrame / map.fps : 0;
  // Section progress (0 to 1), read from the page.
  const progress = () => {
    const r = root.getBoundingClientRect(), run = r.height - win.innerHeight;
    return run > 0 ? clamp(-r.top / run) : 0;
  };
  // The top of the section shows the end of the reveal, the bottom the end of the film.
  const target = () => timeAtScroll(start + progress() * (1 - start), map);

  const paint = () => {
    const r = root.getBoundingClientRect();
    root.dataset.filmState = r.top > 0 ? 'before' : r.bottom < win.innerHeight ? 'after' : 'during';
    const c = chapterAt(time, chapters);
    if (c === shown) return;
    shown = c;
    title.textContent = c?.label ?? '';
    body.textContent = c?.text ?? '';
    caption.hidden = !c;
    [...menu.children].forEach((b, i) => { if (chapters[i] === c) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
  };

  const stop = () => {
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    video.style.willChange = '';
  };
  const tick = now => {
    frame = 0;
    if (!alive) return;
    // Nothing to show before the metadata: "loadedmetadata" restarts the loop.
    if (video.readyState < 1) return stop();
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    let moving;
    if (revealAt < 1) {
      // Scrolling during the reveal finishes it five times faster, without a jump.
      revealAt = clamp(revealAt + (dt * (progress() > 0 ? 5 : 1)) / reveal.duration);
      time = revealEnd() * revealPos(revealAt);
      moving = true;
    } else {
      const goal = target();
      time += (goal - time) * Math.min(1, dt * 10);
      moving = Math.abs(goal - time) > 0.5 / map.fps;
      if (!moving) time = goal;
    }
    // While a seek is in progress, "seeked" restarts the loop.
    if (!video.seeking && Math.abs(video.currentTime - time) > 0.5 / map.fps) video.currentTime = time;
    paint();
    if (moving) frame = win.requestAnimationFrame(tick);
    else stop();
  };
  const wake = () => {
    if (!alive || !map) return;
    paint();
    if (!frame && visible && !doc.hidden) {
      video.style.willChange = 'transform';
      frame = win.requestAnimationFrame(tick);
    }
  };
  const onVisibility = () => { if (doc.hidden) stop(); else wake(); };

  const seen = win.IntersectionObserver ? new win.IntersectionObserver(entries => {
    visible = entries.some(e => e.isIntersecting);
    if (visible) wake();
    else { stop(); if (map) paint(); }
  }) : null;

  const destroy = () => {
    if (!alive) return;
    alive = false;
    stop();
    seen?.disconnect();
    win.removeEventListener('scroll', wake);
    win.removeEventListener('resize', wake);
    doc.removeEventListener('visibilitychange', onVisibility);
    video.removeAttribute('src');
    stage.remove();
    root.style.removeProperty('--film-screens');
    delete root.dataset.filmState;
    root.dataset.film = 'static';
  };

  const ready = data => {
    if (!alive) return;
    if (!data?.u?.length || !data.fps) return destroy();
    map = data;
    start = scrollAtTime(revealEnd(), map);
    for (const c of chapters) {
      const button = el('button', 'film-menu-item', c.label);
      button.type = 'button';
      button.addEventListener('click', () => {
        const run = root.getBoundingClientRect().height - win.innerHeight;
        const s = start < 1 ? clamp((scrollAtTime(c.from, map) - start) / (1 - start)) : 0;
        win.scrollTo({ top: root.getBoundingClientRect().top + win.scrollY + s * run + 1, behavior: 'smooth' });
      });
      menu.append(button);
    }
    // Page reopened in the middle (restored position): no reveal.
    revealAt = reveal && reveal.duration > 0 && progress() === 0 ? 0 : 1;
    time = revealAt < 1 ? 0 : target();
    wake();
  };

  stage.append(video, caption, menu);
  caption.hidden = true;
  root.style.setProperty('--film-screens', String(Math.max(3, chapters.length + 1)));
  root.dataset.film = 'playing';
  root.dataset.filmState = 'before';
  root.prepend(stage);
  video.addEventListener('error', destroy);
  video.addEventListener('loadedmetadata', wake);
  video.addEventListener('seeked', wake);
  win.addEventListener('scroll', wake, { passive: true });
  win.addEventListener('resize', wake, { passive: true });
  doc.addEventListener('visibilitychange', onVisibility);
  seen?.observe(root);
  if (typeof speedmap === 'string') win.fetch(speedmap).then(r => r.ok ? r.json() : null).then(ready, destroy);
  else ready(speedmap);
  return { destroy };
}
