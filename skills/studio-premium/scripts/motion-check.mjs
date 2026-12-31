#!/usr/bin/env node
// motion-check.mjs : contrôles mesurés d'une vidéo de motion (écran noir, durée des textes, format, marge, débordement).
//   node motion-check.mjs <video> [--format 16:9|9:16|1:1] [--textes textes.json] [--planche <dossier>] [--images <dossier>]
//                         [--out rapport.json] [--marge 0.05] [--noir-seuil 40] [--noir-max 0]
// Codes : 0 conforme, 1 écarts, 2 usage, 3 contrôle incomplet (ffmpeg ou ffprobe absent). Aucun réseau.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, parse, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { blackScreens } from './film-check.mjs';

export const FORMATS = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1 };
export const MIN_TEXT_SECONDS = 1.5;
const W = 160, H = 90;          // taille d'analyse de chaque image
const PER_SHEET = 30;           // vignettes par planche

export function parseArgs(argv) {
  const o = { video: '', format: '', textes: '', planche: '', images: '', out: '', marge: 0.05, seuil: 40, noirMax: 0 };
  const keys = { '--format': 'format', '--textes': 'textes', '--planche': 'planche', '--images': 'images', '--out': 'out', '--marge': 'marge', '--noir-seuil': 'seuil', '--noir-max': 'noirMax' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (Object.hasOwn(keys, a)) {
      const v = argv[++i];
      if (v === undefined || v.startsWith('--')) return { error: `${a} : valeur manquante` };
      o[keys[a]] = typeof o[keys[a]] === 'number' ? Number(v) : v;
    } else if (a.startsWith('-') || o.video) return { error: `option inconnue : ${a}` };
    else o.video = a;
  }
  if (!o.video) return { error: 'vidéo manquante' };
  if (o.format && !Object.hasOwn(FORMATS, o.format)) return { error: '--format : 16:9, 9:16 ou 1:1' };
  if (!(o.marge >= 0 && o.marge < 0.5)) return { error: '--marge : de 0 à moins de 0,5' };
  if (!(o.seuil >= 0 && o.seuil <= 255)) return { error: '--noir-seuil : de 0 à 255' };
  if (!(o.noirMax >= 0)) return { error: '--noir-max : secondes, 0 ou plus' };
  return o;
}

// Format reconnu (à 0,5 % près) ou null.
export const formatOf = (width, height) => Object.keys(FORMATS).find(k => Math.abs(width / height / FORMATS[k] - 1) < 0.005) ?? null;

export function checkFormat({ width, height }, expected) {
  const found = formatOf(width, height);
  if (!found) return [`format ${width}×${height} : ni 16:9, ni 9:16, ni 1:1`];
  return expected && found !== expected ? [`format ${found} (${width}×${height}) au lieu de ${expected}`] : [];
}

// Une image est noire quand son pixel le plus clair reste sous le seuil.
export function darkRuns(peaks, { fps, threshold = 40, maxSeconds = 0 }) {
  return blackScreens(peaks.map((p, i) => ({ t: i / fps, luma: p })), { threshold, minDuration: maxSeconds, interval: 1 / fps });
}

export function checkTexts(list, { duration = Infinity, margin = 0.05, tolerance = 1 / 30 } = {}) {
  if (!Array.isArray(list) || !list.length) return ['textes : liste vide ou invalide'];
  const out = [], e = 1e-6;
  list.forEach((t, i) => {
    const name = `texte ${i + 1}${t?.texte ? ` « ${String(t.texte).slice(0, 40)} »` : ''}`;
    const { debut, fin, boite } = t ?? {};
    if (!Number.isFinite(debut) || !Number.isFinite(fin) || debut < 0 || fin <= debut) { out.push(`${name} : horodatage invalide`); return; }
    if (fin > duration + tolerance) out.push(`${name} : finit après la vidéo (${fin} s)`);
    const seen = Math.min(fin, duration) - debut;
    if (seen < MIN_TEXT_SECONDS - e) out.push(`${name} : affiché ${Math.max(0, seen).toFixed(2)} s, moins de ${MIN_TEXT_SECONDS} s`);
    if (boite === undefined) return;
    if (!Array.isArray(boite) || boite.length !== 4 || !boite.every(Number.isFinite)) { out.push(`${name} : boîte invalide`); return; }
    const [x, y, w, h] = boite;
    if (x < -e || y < -e || x + w > 1 + e || y + h > 1 + e) out.push(`${name} : débordement hors de l'image`);
    else if (x < margin - e || y < margin - e || x + w > 1 - margin + e || y + h > 1 - margin + e) out.push(`${name} : cadrage, à moins de ${Math.round(margin * 100)} % du bord`);
  });
  return out;
}

const run = (bin, args) => spawnSync(bin, args, { maxBuffer: 1024 * 1024 * 1024 });
const available = bin => !run(bin, ['-version']).error;
const must = (r, what) => {
  if (r.error || r.status !== 0) throw new Error(`${what} : ${String(r.error?.message ?? r.stderr).trim().split('\n').pop()}`);
  return r.stdout;
};

export function probe(video) {
  const json = JSON.parse(must(run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,avg_frame_rate:format=duration', '-of', 'json', video]), 'ffprobe'));
  const s = json.streams?.[0];
  if (!s) throw new Error('ffprobe : aucun flux vidéo');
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
  if (o.error) { console.error(`motion-check : ${o.error}`); return 2; }
  const video = resolve(o.video);
  let textes = null;
  try {
    readFileSync(video, { flag: 'r', encoding: null });
    if (o.textes) textes = JSON.parse(readFileSync(resolve(o.textes), 'utf8'));
  } catch (e) { console.error(`motion-check : ${e.message}`); return 2; }

  const missing = ['ffmpeg', 'ffprobe'].filter(b => !has(b));
  const report = { video, failures: [], notes: [] };
  if (missing.length) {
    if (textes) report.failures.push(...checkTexts(textes, { margin: o.marge }));
    report.notes.push(`${missing.join(' et ')} introuvable(s) dans le PATH : écran noir, format et planche non contrôlés. N'installe rien sans accord.`);
  } else {
    const info = probe(video);
    Object.assign(report, info, { format: formatOf(info.width, info.height) });
    report.failures.push(...checkFormat(info, o.format));
    const peaks = peaksOf(video);
    report.frames = peaks.length;
    for (const r of darkRuns(peaks, { fps: info.fps, threshold: o.seuil, maxSeconds: o.noirMax })) report.failures.push(`écran noir de ${r.duration} s à ${r.from.toFixed(2)} s`);
    if (textes) report.failures.push(...checkTexts(textes, { duration: info.duration, margin: o.marge, tolerance: 1 / info.fps }));
    const name = parse(video).name;
    if (o.planche) {
      // Deux vignettes par seconde, avec marge de 4 px.
      extract(video, resolve(o.planche), `fps=2,scale=320:-2,tile=5x${PER_SHEET / 5}:padding=4:color=gray`, `${name}-planche-%02d.jpg`);
      report.notes.push(`planches : ${resolve(o.planche)}`);
    }
    if (o.images) { extract(video, resolve(o.images), 'null', `${name}-%05d.jpg`); report.notes.push(`images : ${resolve(o.images)}`); }
  }
  if (!textes) report.notes.push('--textes absent : durée d\'affichage des textes non contrôlée.');
  else if (textes.some?.(t => t?.boite === undefined)) report.notes.push('texte(s) sans boîte : marge et débordement à juger sur les planches.');
  report.ok = !report.failures.length && !missing.length;

  if (o.out) { mkdirSync(dirname(resolve(o.out)), { recursive: true }); writeFileSync(resolve(o.out), JSON.stringify(report, null, 2) + '\n'); }
  for (const f of report.failures) console.log(`✗ ${f}`);
  for (const n of report.notes) console.log(`- ${n}`);
  console.log(report.failures.length ? `${report.failures.length} écart(s).` : missing.length ? 'Contrôle incomplet.' : 'Conforme.');
  return report.failures.length ? 1 : missing.length ? 3 : 0;
}

// Chemins réels des deux côtés : le script peut être lancé à travers une jonction ou un lien.
const isMain = () => {
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
};
if (isMain()) {
  main().then(code => { process.exitCode = code; }, e => { console.error(`motion-check : ${String(e.message ?? e).split('\n')[0]}`); process.exitCode = 1; });
}
