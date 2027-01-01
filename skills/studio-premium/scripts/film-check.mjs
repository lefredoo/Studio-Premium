#!/usr/bin/env node
// film-check.mjs: measured checks of a scroll-driven film page, on desktop and mobile.
// Usage: node film-check.mjs --url http://127.0.0.1:<port>/ [--out .audit/film] [--dur 20] [--dry-run]
// Local pages only. Playwright is taken from the current project (npm i -D playwright; npx playwright install chromium).
// Writes <out>/report.json, <out>/sheet.png and the screenshots. Each console error carries its URL;
// a 404 on /favicon.ico goes into "warnings" and does not fail. Exit codes: 0 compliant, 1 gaps, 2 usage, 3 Playwright missing.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const VIEWS = [
  { view: 'desktop', width: 1440, height: 900, dpr: 1, mobile: false },
  { view: 'mobile', width: 390, height: 844, dpr: 2, mobile: true },
];
const FPS = 3;                 // screenshots per second while scrolling
const BLACK_LUMA = 8;          // mean luminance (0 to 255) below which the screen is black; a #0b0b0b background is 11
const BLACK_SECONDS = 0.5;     // duration beyond which black is a gap

export const isLocalUrl = u => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(u);
export const isVideoUrl = u => /\.(mp4|webm|mov|m4v|m3u8)(\?|#|$)/i.test(u);

export function parseArgs(argv) {
  const o = { url: '', out: '.audit/film', dur: 20, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--url') o.url = argv[++i] ?? '';
    else if (argv[i] === '--out') o.out = argv[++i] ?? '';
    else if (argv[i] === '--dur') o.dur = Number(argv[++i]);
    else if (argv[i] === '--dry-run') o.dryRun = true;
    else return { error: `unknown option: ${argv[i]}` };
  }
  if (!o.url) return { error: '--url is required' };
  if (!isLocalUrl(o.url)) return { error: `refused: ${o.url} is not local (localhost, 127.0.0.1 or [::1])` };
  if (!o.out) return { error: '--out: missing folder' };
  if (!(o.dur >= 1 && o.dur <= 300)) return { error: '--dur: from 1 to 300 seconds' };
  return o;
}

// Black passages: runs of dark screenshots lasting more than minDuration. One screenshot counts for one interval.
export function blackScreens(samples, { threshold = BLACK_LUMA, minDuration = BLACK_SECONDS, interval = 1 / FPS } = {}) {
  const runs = [];
  let run = null;
  const close = () => {
    if (run && run.to - run.from + interval > minDuration) runs.push({ from: run.from, to: run.to, duration: Math.round((run.to - run.from + interval) * 100) / 100 });
    run = null;
  };
  for (const { t, luma } of samples) {
    if (luma >= threshold) close();
    else if (run) run.to = t;
    else run = { from: t, to: t };
  }
  close();
  return runs;
}

// Console error message: { error } or, for a missing favicon, { warning }. The URL follows the message.
export function consoleEntry(text, url) {
  const entry = `${String(text).slice(0, 160)} (${url || 'unknown URL'})`;
  let path = '';
  try { path = new URL(url).pathname; } catch { /* no URL */ }
  return path === '/favicon.ico' && /\b404\b/.test(text) ? { warning: entry } : { error: entry };
}

export function buildReport({ url, dur }, views) {
  const failures = [], warnings = [];
  for (const v of views) {
    const fail = text => failures.push(`${v.view}: ${text}`);
    for (const w of v.warnings ?? []) warnings.push(`${v.view}: ${w}`);
    for (const e of v.errors) fail(e);
    if (v.overflow) fail('horizontal overflow (scrollWidth)');
    if (v.consoleErrors.length) fail(`${v.consoleErrors.length} console error(s)`);
    if (v.videoUnplayable) fail('film requested but unplayable (missing file, or Chromium without H.264: install Google Chrome)');
    if (v.masked) {
      if (!v.masked.h1 || !v.masked.textLength) fail('page without video: the page loses its heading or text');
      if (v.masked.hiddenStatic) fail('page without video: the static content stays invisible');
      if (v.masked.overflow) fail('page without video: horizontal overflow');
    }
    if (v.reducedMotion?.videoRequests.length) fail(`reduced motion: ${v.reducedMotion.videoRequests.length} video request(s)`);
    for (const b of v.autoscroll?.black ?? []) fail(`black screen for ${b.duration} s, from ${b.from} s`);
  }
  return { url, dur, fps: FPS, ok: failures.length === 0, failures, warnings, views };
}

async function loadChromium() {
  try {
    // Resolved from the PROJECT (cwd), not from the skill folder.
    const pw = await import(pathToFileURL(createRequire(join(process.cwd(), 'noop.js')).resolve('playwright')).href);
    return pw.chromium || pw.default?.chromium || null;
  } catch { return null; }
}

const overflows = page => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);

async function open(browser, url, spec, { reducedMotion = 'no-preference', blockVideo = false, errors }) {
  const ctx = await browser.newContext({ viewport: { width: spec.width, height: spec.height }, deviceScaleFactor: spec.dpr, isMobile: spec.mobile, hasTouch: spec.mobile, reducedMotion });
  const page = await ctx.newPage();
  const consoleErrors = [], warnings = [], videoRequests = [];
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const { error, warning } = consoleEntry(m.text(), m.location().url || page.url());
    if (error) consoleErrors.push(error); else warnings.push(warning);
  });
  page.on('pageerror', e => consoleErrors.push(consoleEntry(e, page.url()).error));
  page.on('request', r => { if (r.resourceType() === 'media' || isVideoUrl(r.url())) videoRequests.push(r.url()); });
  if (blockVideo) await page.route('**/*', route => (route.request().resourceType() === 'media' || isVideoUrl(route.request().url()) ? route.abort() : route.continue()));
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(500);
  } catch (e) { errors.push('navigation: ' + String(e.message ?? e).split('\n')[0].slice(0, 120)); }
  return { ctx, page, consoleErrors, warnings, videoRequests };
}

// Mean luminance of a screenshot, computed by the browser (64 × 64 canvas): no dependency.
const luminance = (lab, jpeg) => lab.evaluate(async data => {
  const image = new Image();
  image.src = 'data:image/jpeg;base64,' + data;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0, 64, 64);
  const px = context.getImageData(0, 0, 64, 64).data;
  let sum = 0;
  for (let i = 0; i < px.length; i += 4) sum += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
  return sum / (px.length / 4);
}, jpeg.toString('base64'));

async function measure(browser, lab, spec, { url, out, dur }) {
  const errors = [];
  const result = { view: spec.view, width: spec.width, height: spec.height, dpr: spec.dpr, errors, overflow: false, consoleErrors: [] };
  const shots = [];

  // 1. Normal page: overflow, console, automatic scrolling.
  const normal = await open(browser, url, spec, { errors });
  result.overflow = await overflows(normal.page);
  // A requested but unplayable video would let the check pass on the static content alone.
  const ready = await normal.page.evaluate(() => [...document.querySelectorAll('video')].some(v => v.readyState > 0));
  result.videoUnplayable = normal.videoRequests.length > 0 && !ready;
  const max = await normal.page.evaluate(() => Math.max(0, document.documentElement.scrollHeight - window.innerHeight));
  const samples = [], started = Date.now();
  for (let i = 0; i <= Math.ceil(dur * FPS); i++) {
    const wait = started + (i * 1000) / FPS - Date.now();
    if (wait > 0) await normal.page.waitForTimeout(wait);
    const t = Math.round((Date.now() - started) / 10) / 100;
    await normal.page.evaluate(y => window.scrollTo({ top: y, behavior: 'instant' }), max * Math.min(1, t / dur));
    const jpeg = await normal.page.screenshot({ type: 'jpeg', quality: 60, scale: 'css' });
    const file = `${spec.view}-${String(i).padStart(3, '0')}.jpg`;
    writeFileSync(join(out, file), jpeg);
    samples.push({ t, luma: Math.round((await luminance(lab, jpeg)) * 10) / 10 });
    shots.push({ file, t, jpeg });
    if (t >= dur) break;
  }
  result.autoscroll = { frames: samples.length, black: blackScreens(samples), samples };
  result.consoleErrors = normal.consoleErrors.slice(0, 10);
  result.warnings = normal.warnings.slice(0, 10);
  await normal.ctx.close();

  // 2. Page without video: video blocked and removed, the page must stay complete.
  const masked = await open(browser, url, spec, { blockVideo: true, errors });
  await masked.page.evaluate(() => document.querySelectorAll('video').forEach(v => v.remove()));
  result.masked = await masked.page.evaluate(() => ({
    h1: document.querySelectorAll('h1').length,
    textLength: document.body.innerText.trim().length,
    hiddenStatic: [...document.querySelectorAll('[data-film-static]')].some(n => { const r = n.getBoundingClientRect(); return r.width <= 1 || r.height <= 1; }),
  }));
  result.masked.overflow = await overflows(masked.page);
  result.masked.screenshot = `${spec.view}-masked.png`;
  await masked.page.screenshot({ path: join(out, result.masked.screenshot), fullPage: true });
  await masked.ctx.close();

  // 3. Reduced motion: no video request, even after scrolling to the bottom.
  const reduced = await open(browser, url, spec, { reducedMotion: 'reduce', errors });
  await reduced.page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await reduced.page.waitForTimeout(1000);
  result.reducedMotion = { videoRequests: reduced.videoRequests.slice(0, 10) };
  await reduced.ctx.close();

  return { result, shots };
}

// Contact sheet: the scrolling screenshots, timestamped, per view.
async function sheet(lab, groups, out) {
  const html = groups.map(({ view, shots }) => `<h2>${view}</h2><div>${shots.map(s => `<figure><img src="data:image/jpeg;base64,${s.jpeg.toString('base64')}"><figcaption>${s.t} s</figcaption></figure>`).join('')}</div>`).join('');
  await lab.setViewportSize({ width: 1600, height: 900 });
  await lab.setContent(`<style>body{margin:16px;font:14px system-ui;background:#888}div{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}figure{margin:0}img{width:100%;display:block}</style>${html}`);
  await lab.screenshot({ path: join(out, 'sheet.png'), fullPage: true });
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.error) {
    console.error(`${options.error}\nUsage: node film-check.mjs --url http://127.0.0.1:<port>/ [--out .audit/film] [--dur 20] [--dry-run]`);
    return 2;
  }
  const { url, out, dur, dryRun } = options;
  if (dryRun) {
    console.log(`[dry-run] ${url}: ${VIEWS.map(v => `${v.view} ${v.width}×${v.height}@${v.dpr}`).join(', ')}; scroll ${dur} s; output in ${out}/`);
    return 0;
  }
  const chromium = await loadChromium();
  if (!chromium) { console.error('Playwright not found in the project. Install: npm i -D playwright then npx playwright install chromium'); return 3; }
  mkdirSync(out, { recursive: true });
  // Google Chrome plays H.264; Playwright's Chromium does not always.
  const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
  try {
    const lab = await browser.newPage();
    const measured = [];
    for (const spec of VIEWS) measured.push(await measure(browser, lab, spec, { url, out, dur }));
    await sheet(lab, measured.map(m => ({ view: m.result.view, shots: m.shots })), out);
    const report = buildReport({ url, dur }, measured.map(m => m.result));
    writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(`Report: ${join(out, 'report.json')}; contact sheet: ${join(out, 'sheet.png')}`);
    for (const f of report.failures) console.log(`- ${f}`);
    for (const v of report.views) for (const e of v.consoleErrors) console.log(`  console ${v.view}: ${e}`);
    for (const w of report.warnings) console.log(`warning: ${w}`);
    console.log(report.ok ? 'Compliant.' : `${report.failures.length} gap(s).`);
    return report.ok ? 0 : 1;
  } finally { await browser.close(); }
}

// Real paths on both sides: the script may be run through a junction or a link.
const isMain = () => {
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
};
if (isMain()) {
  main().then(code => { process.exitCode = code; }, e => { console.error(`film-check: ${String(e.message ?? e).split('\n')[0]}`); process.exitCode = 1; });
}
