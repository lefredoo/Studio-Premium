#!/usr/bin/env node
// motion-check.mjs: measured checks of a motion video (black screen, text duration, format, margin, overflow).
//   node motion-check.mjs <video> [--format 16:9|9:16|1:1] [--texts texts.json] [--sheet <folder>] [--frames <folder>]
//                         [--out report.json] [--margin 0.05] [--black-threshold 40] [--black-max 0]
// --sheet: contact sheets; --frames: every frame as an image; --black-max: tolerated seconds of black.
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
  const o = { video: '', format: '', texts: '', sheet: '', frames: '', out: '', margin: 0.05, threshold: 40, blackMax: 0 };
  const keys = { '--format': 'format', '--texts': 'texts', '--sheet': 'sheet', '--frames': 'frames', '--out': 'out', '--margin': 'margin', '--black-threshold': 'threshold', '--black-max': 'blackMax' };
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
  if (!(o.margin >= 0 && o.margin < 0.5)) return { error: '--margin: from 0 to less than 0.5' };
  if (!(o.threshold >= 0 && o.threshold <= 255)) return { error: '--black-threshold: from 0 to 255' };
  if (!(o.blackMax >= 0)) return { error: '--black-max: seconds, 0 or more' };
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
    const name = `text ${i + 1}${t?.text ? ` "${String(t.text).slice(0, 40)}"` : ''}`;
    const { start, end, box } = t ?? {};
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) { out.push(`${name}: invalid timestamps`); return; }
    if (end > duration + tolerance) out.push(`${name}: ends after the video (${end} s)`);
    const seen = Math.min(end, duration) - start;
    if (seen < MIN_TEXT_SECONDS - e) out.push(`${name}: shown ${Math.max(0, seen).toFixed(2)} s, less than ${MIN_TEXT_SECONDS} s`);
    if (box === undefined) return;
    if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isFinite)) { out.push(`${name}: invalid box`); return; }
    const [x, y, w, h] = box;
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
  let texts = null;
  try {
    readFileSync(video, { flag: 'r', encoding: null });
    if (o.texts) texts = JSON.parse(readFileSync(resolve(o.texts), 'utf8'));
  } catch (e) { console.error(`motion-check: ${e.message}`); return 2; }

  const missing = ['ffmpeg', 'ffprobe'].filter(b => !has(b));
  const report = { video, failures: [], notes: [] };
  if (missing.length) {
    if (texts) report.failures.push(...checkTexts(texts, { margin: o.margin }));
    report.notes.push(`${missing.join(' and ')} not found in PATH: black screen, format and sheets not checked. Install nothing without agreement.`);
  } else {
    const info = probe(video);
    Object.assign(report, info, { format: formatOf(info.width, info.height) });
    report.failures.push(...checkFormat(info, o.format));
    const peaks = peaksOf(video);
    report.frames = peaks.length;
    for (const r of darkRuns(peaks, { fps: info.fps, threshold: o.threshold, maxSeconds: o.blackMax })) report.failures.push(`black screen of ${r.duration} s at ${r.from.toFixed(2)} s`);
    if (texts) report.failures.push(...checkTexts(texts, { duration: info.duration, margin: o.margin, tolerance: 1 / info.fps }));
    const name = parse(video).name;
    if (o.sheet) {
      // Two thumbnails per second, with a 4 px margin.
      extract(video, resolve(o.sheet), `fps=2,scale=320:-2,tile=5x${PER_SHEET / 5}:padding=4:color=gray`, `${name}-sheet-%02d.jpg`);
      report.notes.push(`sheets: ${resolve(o.sheet)}`);
    }
    if (o.frames) { extract(video, resolve(o.frames), 'null', `${name}-%05d.jpg`); report.notes.push(`frames: ${resolve(o.frames)}`); }
  }
  if (!texts) report.notes.push('--texts absent: on-screen duration of texts not checked.');
  else if (texts.some?.(t => t?.box === undefined)) report.notes.push('text(s) without a box: judge margin and overflow on the sheets.');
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
