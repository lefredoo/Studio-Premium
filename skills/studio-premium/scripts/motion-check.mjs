#!/usr/bin/env node
// motion-check.mjs: measured checks of a motion video (black screen, text duration, format, margin, overflow).
//   node motion-check.mjs <video> [--format 16:9|9:16|1:1] [--textes textes.json] [--planche <folder>] [--images <folder>]
//                         [--out report.json] [--marge 0.05] [--noir-seuil 40] [--noir-max 0]
// --textes = texts, --planche = contact sheets, --marge = margin, --noir-seuil / --noir-max = black threshold / tolerated seconds.
// Exit codes: 0 compliant, 1 gaps, 2 usage, 3 incomplete check (ffmpeg or ffprobe missing). No network.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, parse, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { blackScreens } from './film-check.mjs';

export const FORMATS = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1 };
export const MIN_TEXT_SECONDS = 1.5;
const W = 160, H = 90;          // analysis size of each frame
const PER_SHEET = 30;           // thumbnails per sheet

export function parseArgs(argv) {
  const o = { video: '', format: '', textes: '', planche: '', images: '', out: '', marge: 0.05, seuil: 40, noirMax: 0 };
  const keys = { '--format': 'format', '--textes': 'textes', '--planche': 'planche', '--images': 'images', '--out': 'out', '--marge': 'marge', '--noir-seuil': 'seuil', '--noir-max': 'noirMax' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (Object.hasOwn(keys, a)) {
      const v = argv[++i];
      if (v === undefined || v.startsWith('--')) return { error: `${a}: missing value` };
      o[keys[a]] = typeof o[keys[a]] === 'number' ? Number(v) : v;
    } else if (a.startsWith('-') || o.video) return { error: `unknown option: ${a}` };
    else o.video = a;
  }
  if (!o.video) return { error: 'missing video' };
  if (o.format && !Object.hasOwn(FORMATS, o.format)) return { error: '--format: 16:9, 9:16 or 1:1' };
  if (!(o.marge >= 0 && o.marge < 0.5)) return { error: '--marge: from 0 to less than 0.5' };
  if (!(o.seuil >= 0 && o.seuil <= 255)) return { error: '--noir-seuil: from 0 to 255' };
  if (!(o.noirMax >= 0)) return { error: '--noir-max: seconds, 0 or more' };
  return o;
}

// Recognized format (within 0.5%) or null.
export const formatOf = (width, height) => Object.keys(FORMATS).find(k => Math.abs(width / height / FORMATS[k] - 1) < 0.005) ?? null;

export function checkFormat({ width, height }, expected) {
  const found = formatOf(width, height);
  if (!found) return [`format ${width}×${height}: neither 16:9, 9:16 nor 1:1`];
  return expected && found !== expected ? [`format ${found} (${width}×${height}) instead of ${expected}`] : [];
}

// A frame is black when its brightest pixel stays below the threshold.
export function darkRuns(peaks, { fps, threshold = 40, maxSeconds = 0 }) {
  return blackScreens(peaks.map((p, i) => ({ t: i / fps, luma: p })), { threshold, minDuration: maxSeconds, interval: 1 / fps });
}

export function checkTexts(list, { duration = Infinity, margin = 0.05, tolerance = 1 / 30 } = {}) {
  if (!Array.isArray(list) || !list.length) return ['texts: empty or invalid list'];
  const out = [], e = 1e-6;
  list.forEach((t, i) => {
    const name = `text ${i + 1}${t?.texte ? ` "${String(t.texte).slice(0, 40)}"` : ''}`;
    const { debut, fin, boite } = t ?? {};
    if (!Number.isFinite(debut) || !Number.isFinite(fin) || debut < 0 || fin <= debut) { out.push(`${name}: invalid timestamps`); return; }
    if (fin > duration + tolerance) out.push(`${name}: ends after the video (${fin} s)`);
    const seen = Math.min(fin, duration) - debut;
    if (seen < MIN_TEXT_SECONDS - e) out.push(`${name}: shown ${Math.max(0, seen).toFixed(2)} s, less than ${MIN_TEXT_SECONDS} s`);
    if (boite === undefined) return;
    if (!Array.isArray(boite) || boite.length !== 4 || !boite.every(Number.isFinite)) { out.push(`${name}: invalid box`); return; }
    const [x, y, w, h] = boite;
    if (x < -e || y < -e || x + w > 1 + e || y + h > 1 + e) out.push(`${name}: overflows the image`);
    else if (x < margin - e || y < margin - e || x + w > 1 - margin + e || y + h > 1 - margin + e) out.push(`${name}: framing, closer than ${Math.round(margin * 100)}% to the edge`);
  });
  return out;
}

const run = (bin, args) => spawnSync(bin, args, { maxBuffer: 1024 * 1024 * 1024 });
const available = bin => !run(bin, ['-version']).error;
const must = (r, what) => {
  if (r.error || r.status !== 0) throw new Error(`${what}: ${String(r.error?.message ?? r.stderr).trim().split('\n').pop()}`);
  return r.stdout;
};

export function probe(video) {
  const json = JSON.parse(must(run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,avg_frame_rate:format=duration', '-of', 'json', video]), 'ffprobe'));
  const s = json.streams?.[0];
  if (!s) throw new Error('ffprobe: no video stream');
  const [n, d] = s.avg_frame_rate.split('/').map(Number);
  return { width: s.width, height: s.height, fps: n / (d || 1), duration: Number(json.format.duration) };
}

function peaksOf(video) {
  const raw = must(run('ffmpeg', ['-v', 'error', '-i', video, '-map', '0:v:0', '-vf', `scale=${W}:${H}:out_range=pc,format=gray`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-']), 'ffmpeg');
  const peaks = [];
  for (let o = 0; o + W * H <= raw.length; o += W * H) {
    let max = 0;
    for (let i = o; i < o + W * H; i++) if (raw[i] > max) max = raw[i];
    peaks.push(max);
  }
  return peaks;
}

function extract(video, dir, filter, pattern) {
  mkdirSync(dir, { recursive: true });
  must(run('ffmpeg', ['-v', 'error', '-y', '-i', video, '-vf', filter, '-fps_mode', 'vfr', '-q:v', '3', join(dir, pattern)]), 'ffmpeg');
}

export async function main(argv = process.argv.slice(2), { has = available } = {}) {
  const o = parseArgs(argv);
  if (o.error) { console.error(`motion-check: ${o.error}`); return 2; }
  const video = resolve(o.video);
  let textes = null;
  try {
    readFileSync(video, { flag: 'r', encoding: null });
    if (o.textes) textes = JSON.parse(readFileSync(resolve(o.textes), 'utf8'));
  } catch (e) { console.error(`motion-check: ${e.message}`); return 2; }

  const missing = ['ffmpeg', 'ffprobe'].filter(b => !has(b));
  const report = { video, failures: [], notes: [] };
  if (missing.length) {
    if (textes) report.failures.push(...checkTexts(textes, { margin: o.marge }));
    report.notes.push(`${missing.join(' and ')} not found in PATH: black screen, format and sheets not checked. Install nothing without agreement.`);
  } else {
    const info = probe(video);
    Object.assign(report, info, { format: formatOf(info.width, info.height) });
    report.failures.push(...checkFormat(info, o.format));
    const peaks = peaksOf(video);
    report.frames = peaks.length;
    for (const r of darkRuns(peaks, { fps: info.fps, threshold: o.seuil, maxSeconds: o.noirMax })) report.failures.push(`black screen of ${r.duration} s at ${r.from.toFixed(2)} s`);
    if (textes) report.failures.push(...checkTexts(textes, { duration: info.duration, margin: o.marge, tolerance: 1 / info.fps }));
    const name = parse(video).name;
    if (o.planche) {
      // Two thumbnails per second, with a 4 px margin.
      extract(video, resolve(o.planche), `fps=2,scale=320:-2,tile=5x${PER_SHEET / 5}:padding=4:color=gray`, `${name}-sheet-%02d.jpg`);
      report.notes.push(`sheets: ${resolve(o.planche)}`);
    }
    if (o.images) { extract(video, resolve(o.images), 'null', `${name}-%05d.jpg`); report.notes.push(`images: ${resolve(o.images)}`); }
  }
  if (!textes) report.notes.push('--textes absent: on-screen duration of texts not checked.');
  else if (textes.some?.(t => t?.boite === undefined)) report.notes.push('text(s) without a box: judge margin and overflow on the sheets.');
  report.ok = !report.failures.length && !missing.length;

  if (o.out) { mkdirSync(dirname(resolve(o.out)), { recursive: true }); writeFileSync(resolve(o.out), JSON.stringify(report, null, 2) + '\n'); }
  for (const f of report.failures) console.log(`✗ ${f}`);
  for (const n of report.notes) console.log(`- ${n}`);
  console.log(report.failures.length ? `${report.failures.length} gap(s).` : missing.length ? 'Incomplete check.' : 'Compliant.');
  return report.failures.length ? 1 : missing.length ? 3 : 0;
}

// Real paths on both sides: the script may be run through a junction or a link.
const isMain = () => {
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
};
if (isMain()) {
  main().then(code => { process.exitCode = code; }, e => { console.error(`motion-check: ${String(e.message ?? e).split('\n')[0]}`); process.exitCode = 1; });
}
