// media-core.mjs: shared rules of media.mjs (allowed models, manifest, download, file type, ledger). No external dependency.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { execFile } from 'node:child_process';

export const ALLOWED_MODELS = Object.freeze({
  still: Object.freeze(['flux-1-schnell', 'z-image-turbo']),
  shot: Object.freeze(['wan2.2-ti2v-5b']),
  mesh: Object.freeze(['trellis.2-4b']),
  edit: Object.freeze(['qwen-image-edit-2511']),
  film: Object.freeze(['wan2.2-flf2v-14b']),
});
export const LICENSES = { 'flux-1-schnell': 'Apache-2.0', 'z-image-turbo': 'Apache-2.0', 'wan2.2-ti2v-5b': 'Apache-2.0', 'trellis.2-4b': 'MIT', 'qwen-image-edit-2511': 'Apache-2.0', 'wan2.2-flf2v-14b': 'Apache-2.0' };
export const SIZES = { '1:1': '1024x1024', '16:9': '1344x768', '9:16': '768x1344', '4:3': '1152x864' };
export const MAX_BYTES = { still: 20 * 1024 * 1024, shot: 200 * 1024 * 1024, mesh: 100 * 1024 * 1024, edit: 20 * 1024 * 1024, film: 200 * 1024 * 1024 };
export const EXPECT = { still: ['png', 'jpeg', 'webp'], shot: ['mp4'], mesh: ['glb'], edit: ['png'], film: ['mp4'] };
export const MAX_REFS = 4;

// code: 1 failure, 2 usage, 3 missing agreement or configuration. Messages are fixed: never a response body or a provider's output.
export class MediaError extends Error {
  constructor(message, code = 1, { quota = false } = {}) { super(message); this.name = 'MediaError'; this.code = code; this.quota = quota; }
}

export function assertModel(kind, model) {
  if (!ALLOWED_MODELS[kind]) throw new MediaError('unknown visual kind (still, shot, mesh, edit or film)', 2);
  if (!ALLOWED_MODELS[kind].includes(model)) throw new MediaError(`model not allowed for "${kind}" (allowed: ${ALLOWED_MODELS[kind].join(', ')})`, 2);
  return model;
}

const DESTINATIONS = { litellm: 'LiteLLM proxy (Cloudflare Workers AI)', kaggle: 'Kaggle (GPU T4)', modal: 'Modal (GPU)' };
export const KAGGLE_NOTE = 'Kaggle: the head image (private dataset) and the private kernel stay on the Kaggle account; the dataset is deleted after a successful retrieval if the CLI allows it, the kernel stays.';
export const providerOf = (kind, provider) => kind === 'still' ? 'litellm' : kind === 'shot' ? (provider || 'kaggle') : 'modal';

export function manifest(batch, { provider, estimates = {} } = {}) {
  if (!batch || !Array.isArray(batch.items) || !batch.items.length) throw new MediaError('invalid batch: "items" must be a non-empty array', 2);
  const items = batch.items.map((it, i) => {
    const n = `batch, item ${i + 1}`;
    if (!it || typeof it !== 'object') throw new MediaError(`${n}: object expected`, 2);
    const model = assertModel(it.kind, it.model ?? ALLOWED_MODELS[it.kind]?.[0]);
    if (typeof it.out !== 'string' || !it.out) throw new MediaError(`${n}: "out" missing`, 2);
    if (it.kind !== 'mesh' && (typeof it.prompt !== 'string' || !it.prompt.trim())) throw new MediaError(`${n}: "prompt" missing`, 2);
    const path = v => typeof v === 'string' && v !== '';
    if (it.kind === 'edit') { if (!Array.isArray(it.refs) || !it.refs.length || it.refs.length > MAX_REFS || !it.refs.every(path)) throw new MediaError(`${n}: "refs" must hold 1 to ${MAX_REFS} reference images`, 2); }
    else if (it.kind !== 'still' && !path(it.ref)) throw new MediaError(`${n}: "ref" (start image) missing`, 2);
    if (it.kind === 'film' && !path(it.end)) throw new MediaError(`${n}: "end" (end image) missing`, 2);
    if (it.ar !== undefined && !SIZES[it.ar]) throw new MediaError(`${n}: invalid "ar" (${Object.keys(SIZES).join(', ')})`, 2);
    if (it.seed !== undefined && !Number.isInteger(it.seed)) throw new MediaError(`${n}: "seed" must be an integer`, 2);
    const p = providerOf(it.kind, provider);
    if (it.kind === 'shot' && !['kaggle', 'modal'].includes(p)) throw new MediaError(`${n}: invalid "provider" (kaggle or modal)`, 2);
    if ((it.kind === 'shot' || it.kind === 'film') && it.dur !== undefined && !(Number.isInteger(it.dur) && it.dur >= 1 && it.dur <= 5)) throw new MediaError(`${n}: invalid "dur" (integer from 1 to 5 seconds)`, 2);
    if (it.kind === 'shot' && it.res !== undefined && it.res !== '480p') throw new MediaError(`${n}: invalid "res" (480p)`, 2);
    if (it.kind === 'film' && it.res !== undefined && it.res !== '720p') throw new MediaError(`${n}: invalid "res" (720p)`, 2);
    return { kind: it.kind, model, provider: p, prompt: it.prompt ?? '', out: it.out, ref: it.ref, refs: it.refs, end: it.end, ar: it.ar, seed: it.seed, dur: it.dur, res: it.res, license: LICENSES[model], destination: DESTINATIONS[p], estimatedUsd: p === 'modal' ? (estimates[it.kind] ?? 0) : 0 };
  });
  // What remains at the provider after the computation.
  const notes = items.some(i => i.provider === 'kaggle') ? [KAGGLE_NOTE] : [];
  if (items.some(i => i.model.startsWith('flux-') && i.ar && i.ar !== '1:1')) notes.push('FLUX on Cloudflare ignores the requested size (1024×1024): the ratio is done by CSS cropping; for an exact ratio, use "edit" on Modal.');
  const uploads = items.flatMap(i => [...(i.kind === 'still' ? [] : [i.ref, ...(i.refs ?? []), i.end].filter(Boolean)), ...(i.prompt ? [`prompt: ${i.prompt}`] : [])]);
  return { items, uploads, notes, destinations: [...new Set(items.map(i => i.destination))], estimatedUsd: Math.round(items.reduce((s, i) => s + i.estimatedUsd, 0) * 10000) / 10000 };
}

export function sniff(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (buf.toString('latin1', 4, 8) === 'ftyp') return 'mp4';
  if (buf.toString('latin1', 0, 4) === 'glTF') return 'glb';
  return null;
}

// Actual dimensions of a PNG or JPEG; null if they cannot be read.
export function imageSize(buf) {
  const type = sniff(buf);
  if (type === 'png' && buf.length >= 24) return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  if (type !== 'jpeg') return null;
  for (let at = 2; at + 9 < buf.length;) {
    if (buf[at] !== 0xff) return null;
    const marker = buf[at + 1];
    if (marker === 0xff) { at++; continue; }
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: buf.readUInt16BE(at + 7), height: buf.readUInt16BE(at + 5) };
    at += 2 + buf.readUInt16BE(at + 2);
  }
  return null;
}

// Note to write when the produced image lacks the requested ratio (Cloudflare ignores "size"); empty otherwise.
export function formatNote(buf, ar) {
  if (!ar || ar === '1:1') return '';
  const [w, h] = ar.split(':').map(Number), real = imageSize(buf);
  if (real && Math.abs(real.width / real.height - w / h) / (w / h) < 0.02) return '';
  return `actual size ${real ? `${real.width}×${real.height}` : 'not measured'}, not ${ar}; CSS cropping: aspect-ratio: ${w} / ${h}; object-fit: cover; object-position: center`;
}

// Speed map of a film: { fps, frames, u }, u increasing from 0 to 1, one value per frame.
export function checkSpeedmap(text) {
  let m; try { m = JSON.parse(text); } catch { m = null; }
  const u = m?.u;
  const ok = m && Number.isFinite(m.fps) && m.fps > 0 && Array.isArray(u) && u.length >= 2 && m.frames === u.length
    && u[0] === 0 && u[u.length - 1] === 1 && u.every((v, i) => Number.isFinite(v) && v >= 0 && v <= 1 && (i === 0 || v >= u[i - 1]));
  if (!ok) throw new MediaError('invalid speed map');
  return { fps: m.fps, frames: m.frames, u };
}

export function checkContent(buf, { maxBytes, expect }) {
  if (!buf.length) throw new MediaError('empty response');
  if (buf.length > maxBytes) throw new MediaError(`file too large (more than ${Math.round(maxBytes / 1048576)} MB)`);
  const type = sniff(buf);
  if (!expect.includes(type)) throw new MediaError(`unexpected file type (expected: ${expect.join(', ')})`);
  return type;
}

// Write through a temporary file: no partial file on failure.
export function writeAtomic(out, buf) {
  mkdirSync(dirname(out), { recursive: true });
  const tmp = `${out}.${process.pid}.part`;
  try { writeFileSync(tmp, buf); renameSync(tmp, out); } finally { rmSync(tmp, { force: true }); }
}

export async function readCapped(response, maxBytes) {
  const tooBig = () => new MediaError(`response too large (more than ${Math.round(maxBytes / 1048576)} MB)`);
  if (Number(response.headers.get('content-length')) > maxBytes) { await response.body?.cancel(); throw tooBig(); }
  const chunks = []; let size = 0;
  for await (const c of response.body ?? []) { size += c.length; if (size > maxBytes) throw tooBig(); chunks.push(c); }
  return Buffer.concat(chunks);
}

// Cloudflare returns JPEG: the extension follows the real content, and the written path is the one printed on stdout.
export function withExtension(path, type) {
  const exts = { png: ['.png'], jpeg: ['.jpg', '.jpeg'], webp: ['.webp'] }[type];
  const ext = extname(path);
  if (exts.includes(ext.toLowerCase())) return path;
  const next = `${ext ? path.slice(0, -ext.length) : path}${exts[0]}`;
  process.stderr.write(`the provider returned ${type}: file written with extension ${exts[0]}\n`);
  return next;
}

// HTTPS only, listed hosts (exact, or subdomain if the entry starts with "."), redirects re-checked one by one.
export async function safeDownload(url, out, { allowHosts, maxBytes, timeoutMs = 60000, expect, fetchImpl = fetch, pathFor = () => out }) {
  const signal = AbortSignal.timeout(timeoutMs);
  const check = u => {
    let p; try { p = new URL(u); } catch { throw new MediaError('invalid download address'); }
    if (p.protocol !== 'https:') throw new MediaError('download refused: HTTPS required');
    if (!allowHosts.some(h => h.startsWith('.') ? p.hostname.endsWith(h) : p.hostname === h)) throw new MediaError('download refused: host not on the allowlist');
    return p;
  };
  let target = check(url);
  try {
    for (let hop = 0; hop < 4; hop++) {
      const r = await fetchImpl(target.href, { redirect: 'manual', signal });
      if (r.status >= 300 && r.status < 400) { target = check(new URL(r.headers.get('location') ?? '', target).href); continue; }
      if (!r.ok) throw new MediaError(`download failed (HTTP ${r.status})`);
      const buf = await readCapped(r, maxBytes);
      const type = checkContent(buf, { maxBytes, expect });
      // Checked before any write: temporary file, then rename to the path of the real type.
      const path = pathFor(type);
      writeAtomic(path, buf);
      return { type, bytes: buf.length, path };
    }
    throw new MediaError('download refused: too many redirects');
  } catch (e) {
    if (e instanceof MediaError) throw e;
    throw new MediaError(e?.name === 'TimeoutError' ? 'download: timed out' : 'download failed (network)');
  }
}

const cell = s => String(s ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
export function appendMediaLog(file, { date = new Date().toISOString().slice(0, 10), model, license = LICENSES[model], prompt, out }) {
  mkdirSync(dirname(file), { recursive: true });
  if (!existsSync(file)) writeFileSync(file, '# Generated visuals\n\n| Date | Model | License | Prompt | File |\n|---|---|---|---|---|\n');
  appendFileSync(file, `| ${date} | ${cell(model)} | ${cell(license)} | ${cell(prompt)} | ${cell(out)} |\n`);
}

// CLI of a provider (kaggle, modal). KAGGLE_BIN / MODAL_BIN may point to a .mjs script (fake binary of the tests). The output is never echoed.
export function runCli(bin, args, { timeoutMs = 10 * 60000, label = bin } = {}) {
  const script = /\.[cm]?js$/.test(bin);
  return new Promise((done, fail) => {
    execFile(script ? process.execPath : bin, script ? [bin, ...args] : args, { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, windowsHide: true, env: { ...process.env, PYTHONUTF8: '1' } }, (err, stdout, stderr) => {
      if (err?.code === 'ENOENT') return fail(new MediaError(`${label} CLI not found`, 3));
      if (err?.killed) return fail(new MediaError(`${label} CLI: timed out`));
      done({ ok: !err, text: `${stdout}\n${stderr}` });
    });
  });
}

export async function kaggle(args, what) {
  const r = await runCli(process.env.KAGGLE_BIN || 'kaggle', args, { label: 'kaggle' });
  if (/quota/i.test(r.text) && (!r.ok || /error|maximum/i.test(r.text))) throw new MediaError('Kaggle quota exhausted, retry after the weekly reset', 1, { quota: true });
  // Some CLI versions exit with 0 after "Kernel push error".
  if (!r.ok || /push error|creation error/i.test(r.text)) throw new MediaError(`Kaggle: ${what} failed`);
  return r.text;
}

export const pollMs = () => Number(process.env.MEDIA_POLL_MS) || 30000;
export const sleep = ms => new Promise(r => setTimeout(r, ms));

// Pushes the kernel prepared in dir, waits for it to finish, downloads the outputs into dir/outputs.
export async function kaggleRun({ dir, kernelId, timeoutMin = 60 }) {
  await kaggle(['kernels', 'push', '-p', dir], 'kernel push');
  const end = Date.now() + timeoutMin * 60000;
  for (let misses = 0;;) {
    let text = '';
    // A status read can fail while the kernel is queued or running: only five failures in a row give up.
    try { text = await kaggle(['kernels', 'status', kernelId], 'status read'); misses = 0; }
    catch (e) { if (e.quota || e.code === 3 || ++misses >= 5) throw e; }
    const status = (text.match(/has status "(?:KernelWorkerStatus\.)?(\w+)"/i)?.[1] || '').toLowerCase();
    if (status === 'complete') break;
    if (status === 'error' || status.startsWith('cancel')) throw new MediaError('Kaggle: the kernel failed (see its log on kaggle.com)');
    if (Date.now() > end) throw new MediaError(`Kaggle: kernel not finished after ${timeoutMin} min`);
    await sleep(pollMs());
  }
  const out = join(dir, 'outputs');
  mkdirSync(out, { recursive: true });
  await kaggle(['kernels', 'output', kernelId, '-p', out], 'output download');
  return { status: 'complete', outputs: readdirSync(out).map(n => join(out, n)).filter(p => statSync(p).isFile()) };
}

// ------------------------------------------------------------------ Modal: hard cap on the free monthly credit
// GPU price per second read on modal.com/pricing on 2026-12-27; MARGIN covers CPU, memory and startup.
// "seconds" must stay equal to the timeout of the functions in scripts/modal/: it is what bounds the spend.
export const GPU_USD_PER_SECOND = { 'A100-40GB': 0.000608, 'A100-80GB': 0.000747, L40S: 0.000553 };
// Reserved memory (memoryGiB), billed on top: price per GiB per second, same source (2026-12-30).
export const MEMORY_USD_PER_GIB_SECOND = 0.00000222;
const MARGIN = 1.25;
export const ESTIMATES = { mesh: { gpu: 'A100-40GB', seconds: 600, memoryGiB: 32 }, shot: { gpu: 'L40S', seconds: 900, memoryGiB: 32 },
  edit: { gpu: 'A100-80GB', seconds: 450, memoryGiB: 64 }, film: { gpu: 'A100-80GB', seconds: 3000, memoryGiB: 96 } };
const round = v => Math.round(v * 10000) / 10000;
export const estimateUsd = kind => { const { gpu, seconds, memoryGiB = 0 } = ESTIMATES[kind]; return round((GPU_USD_PER_SECOND[gpu] + memoryGiB * MEMORY_USD_PER_GIB_SECOND) * seconds * MARGIN); };
export const ledgerPath = () => join(homedir(), '.cache', 'studio-premium', 'modal-ledger.json');
const monthNow = () => new Date().toISOString().slice(0, 7); // UTC

function creditFromEnv() {
  const v = process.env.MODAL_MONTHLY_CREDIT_USD;
  const n = v === undefined || v === '' ? 30 : Number(v);
  if (!Number.isFinite(n) || n < 0) throw new MediaError('invalid MODAL_MONTHLY_CREDIT_USD', 3);
  return n;
}
function readLedger(ledger) {
  const empty = { month: monthNow(), spentUsd: 0, entries: [] };
  if (!existsSync(ledger)) return empty;
  let data;
  try { data = JSON.parse(readFileSync(ledger, 'utf8')); } catch { data = null; }
  // Unreadable ledger: refuse, so that the spend is never underestimated.
  if (!data || typeof data.month !== 'string' || !Number.isFinite(data.spentUsd) || data.spentUsd < 0) throw new MediaError(`unreadable Modal spend ledger: ${ledger}`, 3);
  return data.month === empty.month ? data : empty;
}

export function modalBudget({ ledger = ledgerPath(), creditUsd = creditFromEnv() } = {}) {
  const { spentUsd } = readLedger(ledger);
  return { spentUsd, remainingUsd: Math.max(0, round(creditUsd - spentUsd)) };
}

export function assertBudget(usd, options) {
  const { remainingUsd } = modalBudget(options);
  if (usd > remainingUsd) throw new MediaError(`Modal cap reached: estimate $${usd}, $${remainingUsd} left this month (no call)`, 3);
}

// Charge written BEFORE the call (a failed computation is billed too); negative delta if the CLI could not start.
export function chargeBudget(usd, label, { ledger = ledgerPath(), creditUsd = creditFromEnv() } = {}) {
  mkdirSync(dirname(ledger), { recursive: true });
  const lock = `${ledger}.lock`;
  try { mkdirSync(lock); } catch { throw new MediaError(`Modal ledger locked by another run (otherwise delete ${lock})`, 3); }
  try {
    if (usd > 0) assertBudget(usd, { ledger, creditUsd });
    const data = readLedger(ledger);
    data.spentUsd = Math.max(0, round(data.spentUsd + usd));
    data.entries.push({ date: new Date().toISOString(), label, usd });
    writeAtomic(ledger, Buffer.from(JSON.stringify(data, null, 2) + '\n'));
  } finally { rmSync(lock, { recursive: true, force: true }); }
}

// ------------------------------------------------------------------ Cut-out PNG: alpha channel and at least one non-opaque pixel
const MAX_PIXELS = 40e6;
const ADAM7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];
const paeth = (a, b, c) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };

export function hasTransparency(png) {
  if (sniff(png) !== 'png' || png.length < 33 || png.toString('latin1', 12, 16) !== 'IHDR') return false;
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20), depth = png[24], color = png[25], interlace = png[28];
  if ((color !== 4 && color !== 6) || (depth !== 8 && depth !== 16) || interlace > 1 || !width || !height || width * height > MAX_PIXELS) return false;
  const sample = depth / 8, bpp = (color === 4 ? 2 : 4) * sample;
  const passes = (interlace ? ADAM7 : [[0, 0, 1, 1]])
    .map(([x, y, dx, dy]) => ({ w: Math.ceil((width - x) / dx), h: Math.ceil((height - y) / dy) })).filter(p => p.w > 0 && p.h > 0);
  const idat = [];
  for (let at = 8; at + 12 <= png.length;) {
    const size = png.readUInt32BE(at), name = png.toString('latin1', at + 4, at + 8);
    if (name === 'IDAT') idat.push(png.subarray(at + 8, at + 8 + size));
    if (name === 'IEND') break;
    at += size + 12;
  }
  const expected = passes.reduce((s, p) => s + p.h * (1 + p.w * bpp), 0);
  let data;
  try { data = inflateSync(Buffer.concat(idat), { maxOutputLength: expected }); } catch { return false; }
  if (data.length !== expected) return false;
  let at = 0;
  for (const { w, h } of passes) {
    const stride = w * bpp;
    let prev = Buffer.alloc(stride);
    for (let y = 0; y < h; y++) {
      const filter = data[at++], row = data.subarray(at, at += stride);
      if (filter > 4) return false;
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? row[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
        if (filter) row[i] = (row[i] + (filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : paeth(a, b, c))) & 255;
      }
      for (let i = bpp - sample; i < stride; i += bpp) if (row[i] !== 255 || row[i + sample - 1] !== 255) return true;
      prev = row;
    }
  }
  return false;
}
