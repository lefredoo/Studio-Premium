// scrub-film.js : film piloté par le défilement, sans dépendance. La page défile toujours librement : le script lit la position, il ne la retient jamais.
//
// initFilm(root, { src, srcMobile, poster, speedmap, chapters: [{ from, to, label, text }], reveal: { untilFrame, duration } }) -> { destroy() }
//   root     : section qui contient le contenu statique ([data-film-static] : titres, textes, images clés), lisible sans JavaScript.
//   speedmap : objet { fps, frames, u } de media.mjs film, ou son adresse. from et to des chapitres sont en secondes.
// Sans film (mouvement réduit, économie de données, réseau 2G, pas de source, erreur de lecture) : le contenu statique reste, aucune requête vidéo.

const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));

// Avancement du défilement (0 à 1) au temps t (secondes) : interpolation de la carte de vitesse.
export function scrollAtTime(t, { fps, u }) {
  const at = clamp(t * fps, 0, u.length - 1), i = Math.floor(at), j = Math.min(i + 1, u.length - 1);
  return u[i] + (u[j] - u[i]) * (at - i);
}

// Temps (secondes) correspondant à l'avancement s : l'inverse de scrollAtTime.
export function timeAtScroll(s, { fps, u }) {
  const v = clamp(s);
  if (v >= u[u.length - 1]) return (u.length - 1) / fps;
  let lo = 0, hi = u.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (u[mid] <= v) lo = mid; else hi = mid; }
  const span = u[hi] - u[lo];
  return (lo + (span > 0 ? clamp((v - u[lo]) / span) : 0)) / fps;
}

// Chapitre au temps t : [from, to[, et le dernier chapitre comprend sa fin.
export function chapterAt(t, chapters) {
  return chapters.find((c, i) => t >= c.from && (t < c.to || (i === chapters.length - 1 && t <= c.to))) ?? null;
}

// Position (0 à 1) de la révélation au temps x (0 à 1) : montée, plateau, freinage.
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
  // Le texte des chapitres est déjà dans le contenu statique : la légende n'est pas relue par les lecteurs d'écran.
  caption.setAttribute('aria-hidden', 'true');
  caption.append(title, body);
  menu.setAttribute('aria-label', 'Chapitres du film');

  let map = null, start = 0, time = 0, revealAt = 1, frame = 0, last = 0, visible = true, alive = true, shown;
  const revealEnd = () => reveal ? reveal.untilFrame / map.fps : 0;
  // Avancement de la section (0 à 1), lu dans la page.
  const progress = () => {
    const r = root.getBoundingClientRect(), run = r.height - win.innerHeight;
    return run > 0 ? clamp(-r.top / run) : 0;
  };
  // Le haut de la section montre la fin de la révélation, le bas la fin du film.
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
    // Rien à montrer avant les métadonnées : « loadedmetadata » relance la boucle.
    if (video.readyState < 1) return stop();
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    let moving;
    if (revealAt < 1) {
      // Défiler pendant la révélation la termine cinq fois plus vite, sans saut.
      revealAt = clamp(revealAt + (dt * (progress() > 0 ? 5 : 1)) / reveal.duration);
      time = revealEnd() * revealPos(revealAt);
      moving = true;
    } else {
      const goal = target();
      time += (goal - time) * Math.min(1, dt * 10);
      moving = Math.abs(goal - time) > 0.5 / map.fps;
      if (!moving) time = goal;
    }
    // Pendant un saut en cours, « seeked » relance la boucle.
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
    // Page rouverte au milieu (position restaurée) : pas de révélation.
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
