// studio-premium-film.test.mjs : moteur de film du skill studio-premium (fonctions pures et DOM simulé minimal).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const DIR = resolve('skills/studio-premium/assets/film');
const film = await import(pathToFileURL(resolve(DIR, 'scrub-film.js')).href);
const { timeAtScroll, scrollAtTime, chapterAt, revealPos, shouldLoadVideo, initFilm } = film;
const MAP = { fps: 16, frames: 6, u: [0, 0.02, 0.3, 0.7, 0.72, 1] };

test('carte de vitesse : timeAtScroll et scrollAtTime sont inverses et bornés', () => {
  for (let i = 0; i <= 100; i++) {
    const s = i / 100, t = (i / 100) * 5 / 16;
    assert.ok(Math.abs(scrollAtTime(timeAtScroll(s, MAP), MAP) - s) < 1e-3, `s=${s}`);
    assert.ok(Math.abs(timeAtScroll(scrollAtTime(t, MAP), MAP) - t) < 1e-3, `t=${t}`);
  }
  assert.equal(timeAtScroll(-1, MAP), 0); assert.equal(timeAtScroll(2, MAP), 5 / 16);
  assert.equal(scrollAtTime(-1, MAP), 0); assert.equal(scrollAtTime(99, MAP), 1);
});

test('chapterAt : début inclus, fin exclue sauf pour le dernier', () => {
  const chapters = [{ from: 0, to: 2, label: 'a' }, { from: 2, to: 4, label: 'b' }, { from: 5, to: 6, label: 'c' }];
  for (const [t, label] of [[0, 'a'], [1.999, 'a'], [2, 'b'], [4, undefined], [4.5, undefined], [5, 'c'], [6, 'c'], [6.01, undefined], [-1, undefined]]) assert.equal(chapterAt(t, chapters)?.label, label, `t=${t}`);
  assert.equal(chapterAt(1, []), null);
});

test('revealPos : de 0 à 1, monotone, avec montée et freinage', () => {
  assert.equal(revealPos(0), 0); assert.equal(revealPos(1), 1); assert.equal(revealPos(-1), 0); assert.equal(revealPos(2), 1);
  let previous = 0;
  for (let i = 1; i <= 1000; i++) { const v = revealPos(i / 1000); assert.ok(v >= previous && v - previous < 0.002, `x=${i / 1000}`); previous = v; }
  const speed = x => revealPos(x + 0.01) - revealPos(x);
  assert.ok(speed(0) < speed(0.4) / 5); assert.ok(speed(0.99) < speed(0.4) / 5);
});

test('shouldLoadVideo : jamais en mouvement réduit, en économie de données ni en 2G', () => {
  assert.equal(shouldLoadVideo({ reducedMotion: true }), false);
  assert.equal(shouldLoadVideo({ saveData: true }), false);
  assert.equal(shouldLoadVideo({ effectiveType: '2g' }), false);
  assert.equal(shouldLoadVideo({ effectiveType: 'slow-2g' }), false);
  assert.equal(shouldLoadVideo({ effectiveType: '4g' }), true);
  assert.equal(shouldLoadVideo({}), true);
});

// DOM simulé : juste ce que initFilm utilise.
function dom({ media = [], connection, top = 0 } = {}) {
  const frames = [], listeners = {}, created = [];
  const node = tag => {
    const n = {
      tag, children: [], attrs: {}, listeners: {}, dataset: {}, style: { setProperty(k, v) { this[k] = v; }, removeProperty(k) { delete this[k]; } },
      setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; },
      addEventListener(k, f) { this.listeners[k] = f; },
      append(...c) { for (const x of c) { x.parent = this; this.children.push(x); } },
      prepend(c) { c.parent = this; this.children.unshift(c); },
      remove() { this.parent.children = this.parent.children.filter(c => c !== this); },
    };
    created.push(n);
    return n;
  };
  const win = {
    innerHeight: 800, scrollY: 0, navigator: { connection },
    matchMedia: q => ({ matches: media.some(m => q.includes(m)) }),
    requestAnimationFrame: f => frames.push(f), cancelAnimationFrame: () => { frames.length = 0; },
    addEventListener: (k, f, o) => { listeners[k] = { f, o }; }, removeEventListener: k => { delete listeners[k]; },
  };
  const doc = { defaultView: win, hidden: false, createElement: node, addEventListener() {}, removeEventListener() {} };
  const root = node('section'); root.ownerDocument = doc; root.box = { top, height: 4000 };
  root.getBoundingClientRect = () => ({ top: root.box.top, height: root.box.height, bottom: root.box.top + root.box.height });
  let now = 0;
  const flush = (n = 500) => { while (n-- > 0 && frames.length) frames.shift()(now += 16); };
  return { root, win, listeners, frames, flush, videos: () => created.filter(c => c.tag === 'video') };
}
const OPTIONS = { src: 'f.mp4', srcMobile: 'm.mp4', poster: 'p.jpg', speedmap: MAP, chapters: [{ from: 0, to: 0.2, label: 'a', text: 'A' }, { from: 0.2, to: 0.4, label: 'b', text: 'B' }] };

test('initFilm : sans film, aucune vidéo créée donc aucune requête', () => {
  for (const [env, options] of [[{ media: ['reduced-motion'] }, OPTIONS], [{ connection: { saveData: true } }, OPTIONS], [{ connection: { effectiveType: '2g' } }, OPTIONS], [{}, { ...OPTIONS, src: '', srcMobile: '' }]]) {
    const d = dom(env), f = initFilm(d.root, options);
    assert.equal(d.videos().length, 0); assert.equal(d.root.dataset.film, 'static'); assert.equal(d.frames.length, 0);
    f.destroy();
  }
});

test('initFilm : vidéo directe, source mobile en portrait, défilement jamais retenu, destroy remet le contenu statique', () => {
  const d = dom(), f = initFilm(d.root, OPTIONS);
  const [video] = d.videos();
  assert.equal(video.attrs.src, 'f.mp4'); assert.equal(video.attrs.preload, 'metadata'); assert.equal(video.attrs.poster, 'p.jpg');
  assert.ok('playsinline' in video.attrs && 'muted' in video.attrs); assert.equal(video.muted, true);
  assert.equal(d.root.dataset.film, 'playing'); assert.equal(d.listeners.scroll.o.passive, true);
  video.readyState = 1; video.currentTime = 0;
  d.root.box.top = -3200; d.listeners.scroll.f(); assert.equal(video.style.willChange, 'transform'); d.flush();
  assert.ok(Math.abs(video.currentTime - 5 / 16) < 1e-6, String(video.currentTime));
  assert.equal(video.style.willChange, '', 'will-change retiré à l\'arrêt'); assert.equal(d.frames.length, 0);
  assert.equal(d.root.dataset.filmState, 'during');
  f.destroy();
  assert.equal(d.root.dataset.film, 'static'); assert.equal(d.root.children.length, 0); assert.equal(d.listeners.scroll, undefined); assert.ok(!('src' in video.attrs));
  const mobile = dom({ media: ['portrait'] }); initFilm(mobile.root, OPTIONS); assert.equal(mobile.videos()[0].attrs.src, 'm.mp4');
});

test('initFilm : la révélation se joue seule et le défilement l\'accélère sans saut', () => {
  const steps = scrolled => {
    const d = dom(); initFilm(d.root, { ...OPTIONS, reveal: { untilFrame: 3, duration: 1 } });
    const [video] = d.videos(); video.readyState = 1; video.currentTime = 0;
    d.flush(10);
    if (scrolled) { d.root.box.top = -100; }
    let n = 0, jump = 0, previous = video.currentTime;
    while (video.currentTime < 3 / 16 - 0.5 / 16 && n++ < 200) { d.flush(1); jump = Math.max(jump, video.currentTime - previous); previous = video.currentTime; }
    return { n, jump };
  };
  const free = steps(false), fast = steps(true);
  assert.ok(free.n > 30, String(free.n)); assert.ok(fast.n < free.n / 2, `${fast.n} / ${free.n}`); assert.ok(fast.jump < 2 / 16, String(fast.jump));
});

test('source du moteur : rien qui retienne le défilement ni charge le film en mémoire ; page lisible sans JavaScript', () => {
  const js = readFileSync(resolve(DIR, 'scrub-film.js'), 'utf8');
  for (const banned of ['preventDefault', 'blob:', 'createObjectURL', 'lenis.stop']) assert.ok(!js.includes(banned), banned);
  assert.doesNotMatch(js, /overflow\s*=|'wheel'|'touchmove'|^import /m);
  const html = readFileSync(resolve(DIR, 'exemple.html'), 'utf8');
  assert.match(html, /data-film-static/); assert.match(html, /<img [^>]*alt="[^"]+"/); assert.doesNotMatch(html, /<video/);
  const css = readFileSync(resolve(DIR, 'film.css'), 'utf8');
  assert.match(css, /position: fixed/); assert.doesNotMatch(css, /position:\s*sticky/);
});

// Déclarations de la règle CSS dont le sélecteur est exactement celui donné.
const rule = selector => {
  const css = readFileSync(resolve(DIR, 'film.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(m => m[1].trim().replace(/\s+/g, ' ') === selector)?.[2] ?? '';
};

test('film.css : le contenu statique qui a le focus est réaffiché', () => {
  const shown = rule('[data-film="playing"] [data-film-static]:focus-within');
  for (const d of [/position: fixed/, /width: auto/, /height: auto/, /clip-path: none/, /overflow: auto/, /white-space: normal/]) assert.match(shown, d);
});

test('film.css : le menu des chapitres reste atteignable au clavier (jamais visibility ni display qui le retirent)', () => {
  const css = readFileSync(resolve(DIR, 'film.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/\.film-menu(?!-item)/.test(selector)) assert.doesNotMatch(body, /visibility\s*:|display\s*:\s*none/, selector);
  assert.match(rule('[data-film="playing"]:not([data-film-state="during"]) .film-menu:not(:focus-within)'), /opacity: 0; pointer-events: none/);
});

// film-check.mjs : fonctions pures et ligne de commande (sans navigateur).
const CHECK = resolve('skills/studio-premium/scripts/film-check.mjs');
const check = await import(pathToFileURL(CHECK).href);
const cli = (args, cwd) => spawnSync(process.execPath, [CHECK, ...args], { cwd, encoding: 'utf8' });

test('film-check : seule une URL locale est acceptée (code 2), --dry-run n\'écrit rien, sans Playwright code 3', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fc-'));
  try {
    for (const url of ['https://exemple.com/', 'http://localhost.exemple.com/', 'http://127.0.0.1:80@example.com/', 'file:///etc/hosts']) {
      const r = cli(['--url', url], dir);
      assert.equal(r.status, 2, url); assert.match(r.stderr, /n'est pas local/);
    }
    for (const args of [[], ['--url', 'http://localhost/', '--dur', '0'], ['--url', 'http://localhost/', '--nimporte']]) assert.equal(cli(args, dir).status, 2, args.join(' '));
    for (const url of ['http://127.0.0.1:4173/', 'http://localhost:3000/a', 'http://[::1]:8080/']) {
      const r = cli(['--url', url, '--dry-run'], dir);
      assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /bureau 1440×900@1, mobile 390×844@2/); assert.match(r.stdout, /\.audit\/film/);
    }
    const r = cli(['--url', 'http://localhost:1/'], dir);
    assert.equal(r.status, 3, r.stderr); assert.match(r.stderr, /Playwright introuvable/);
    assert.deepEqual(readdirSync(dir), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('film-check : écran noir seulement au-delà de 0,5 s', () => {
  const series = lumas => lumas.map((luma, i) => ({ t: i / 3, luma }));
  assert.deepEqual(check.blackScreens(series([120, 0, 120, 0, 120])), []);
  assert.deepEqual(check.blackScreens(series([11, 11, 11, 11])), [], 'un fond #0b0b0b n\'est pas un écran noir');
  const runs = check.blackScreens(series([90, 1, 2, 90, 90, 0, 0, 0]));
  assert.deepEqual(runs.map(r => [r.from, r.duration]), [[1 / 3, 0.67], [5 / 3, 1]]);
});

test('film-check : format du rapport', () => {
  const view = over => ({ view: 'bureau', errors: [], overflow: false, consoleErrors: [], masked: { h1: 1, textLength: 40, hiddenStatic: false, overflow: false }, reducedMotion: { videoRequests: [] }, autoscroll: { black: [] }, ...over });
  const good = check.buildReport({ url: 'http://localhost/', dur: 20 }, [view()]);
  assert.deepEqual(Object.keys(good), ['url', 'dur', 'fps', 'ok', 'failures', 'warnings', 'views']);
  assert.equal(good.ok, true); assert.equal(good.fps, 3); assert.deepEqual(good.failures, []); assert.deepEqual(good.warnings, []);
  const warned = check.buildReport({ url: 'http://localhost/', dur: 20 }, [view({ warnings: ['404 (http://localhost/favicon.ico)'] })]);
  assert.equal(warned.ok, true); assert.deepEqual(warned.warnings, ['bureau : 404 (http://localhost/favicon.ico)']);
  const bad = check.buildReport({ url: 'http://localhost/', dur: 20 }, [view({
    view: 'mobile', overflow: true, consoleErrors: ['x'], masked: { h1: 0, textLength: 0, hiddenStatic: true, overflow: true },
    reducedMotion: { videoRequests: ['http://localhost/f.mp4'] }, autoscroll: { black: [{ from: 2, to: 3, duration: 1.33 }] },
  })]);
  assert.equal(bad.ok, false); assert.equal(bad.failures.length, 7);
  assert.ok(bad.failures.every(f => f.startsWith('mobile : ')));
});

test('film-check : chaque erreur console porte son URL, la 404 de /favicon.ico est un avertissement', () => {
  const notFound = 'Failed to load resource: the server responded with a status of 404 (Not Found)';
  assert.deepEqual(check.consoleEntry(notFound, 'http://localhost:4173/favicon.ico'), { warning: `${notFound} (http://localhost:4173/favicon.ico)` });
  assert.deepEqual(check.consoleEntry(notFound, 'http://localhost:4173/film.mp4'), { error: `${notFound} (http://localhost:4173/film.mp4)` });
  assert.ok(check.consoleEntry('500', 'http://localhost/favicon.ico').error);
  assert.equal(check.consoleEntry('x'.repeat(300), 'http://localhost/').error, `${'x'.repeat(160)} (http://localhost/)`);
  assert.equal(check.consoleEntry('boom', '').error, 'boom (URL inconnue)');
});

test('film-3d.md : la commande de carte linéaire produit une carte valide', async () => {
  const ref = readFileSync(resolve('skills/studio-premium/references/film-3d.md'), 'utf8');
  for (const part of ['affiche.webp', 'ffmpeg -ss 2.5', '{fps:16, frames:N, u:i/(N-1)}']) assert.ok(ref.includes(part), part);
  const code = ref.match(/^node -e "([^"]+)" 81\r?$/m)?.[1];
  assert.ok(code, 'commande node -e');
  const { checkSpeedmap } = await import(pathToFileURL(resolve('skills/studio-premium/scripts/lib/media-core.mjs')).href);
  const dir = mkdtempSync(join(tmpdir(), 'sm-'));
  try {
    const r = spawnSync(process.execPath, ['-e', code, '81'], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const map = checkSpeedmap(readFileSync(join(dir, 'film.speedmap.json'), 'utf8'));
    assert.equal(map.fps, 16); assert.equal(map.frames, 81); assert.equal(map.u[40], 0.5);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
