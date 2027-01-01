#!/usr/bin/env node
// media.mjs: visuals of the studio-premium skill, with commercially usable open-source models only. Nothing is sent without --yes (agreement given after the manifest).
//   node media.mjs plan <batch.json>                     prints the manifest, generates nothing
//   node media.mjs still "<prompt>" <output.png> [--ar 1:1|16:9|9:16|4:3] [--seed N] [--model flux-1-schnell] --yes
//   node media.mjs shot "<prompt>" <head-image.png> <output.mp4> [--dur 5] [--res 480p] [--provider kaggle|modal] --yes
//   node media.mjs mesh <image.png with transparent background> <output.glb> [--seed N] --yes
//   node media.mjs edit "<prompt>" <output.png> --ref a.png [--ref b.png]… [--ar R] [--seed N] --yes      (at most 4 references)
//   node media.mjs film "<prompt>" <start.png> <end.png> <output.mp4> [--dur 5] [--res 720p] [--seed N] --yes  (also writes <output>.speedmap.json)
//   node media.mjs run <batch.json> --yes
// Video: KAGGLE_USERNAME and KAGGLE_KEY in the environment.
// Modal (3D, edit, film, video fallback): MODAL_TOKEN_ID and MODAL_TOKEN_SECRET in the environment; cap MODAL_MONTHLY_CREDIT_USD ($30), ledger ~/.cache/studio-premium/modal-ledger.json.
// Images: MEDIA_LLM_BASE_URL (OpenAI-compatible proxy, ends in /v1) and MEDIA_LLM_KEY (the proxy's key); MEDIA_LLM_HTTP_HOSTS (optional): hosts allowed over HTTP, comma-separated.
// Output: written paths on stdout, errors on stderr. Exit codes: 0 success, 1 failure or partial batch, 2 usage, 3 missing agreement or configuration.
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { resolve, relative, join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { MediaError, SIZES, MAX_BYTES, EXPECT, manifest, checkContent, writeAtomic, readCapped, safeDownload, appendMediaLog, sniff, MAX_REFS, formatNote, checkSpeedmap, kaggle, kaggleRun, pollMs, sleep, runCli, estimateUsd, assertBudget, chargeBudget, hasTransparency, withExtension } from './lib/media-core.mjs';

const USAGE = 'usage: media.mjs plan <batch.json> | still "<prompt>" <output.png> [--ar R] [--seed N] [--model M] --yes | shot "<prompt>" <image> <output.mp4> [--dur N] [--res 480p] [--provider kaggle|modal] --yes | mesh <image.png> <output.glb> [--seed N] --yes | edit "<prompt>" <output.png> --ref a.png... [--ar R] --yes | film "<prompt>" <start> <end> <output.mp4> [--dur N] [--res 720p] --yes | run <batch.json> --yes';
const VALUE_FLAGS = ['ar', 'seed', 'model', 'dur', 'res', 'provider'];
function parseArgs(argv) {
  const pos = [], opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--yes') opts.yes = true;
    else if (a === '--ref') {
      if (i + 1 >= argv.length) throw new MediaError(`unknown option or missing value.\n${USAGE}`, 2);
      (opts.ref ??= []).push(argv[++i]);
    }
    else if (a.startsWith('--')) {
      const name = a.slice(2);
      if (!VALUE_FLAGS.includes(name) || i + 1 >= argv.length) throw new MediaError(`unknown option or missing value.\n${USAGE}`, 2);
      opts[name] = argv[++i];
    } else pos.push(a);
  }
  return { pos, opts };
}
const num = v => v === undefined ? undefined : /^-?\d+$/.test(v) ? Number(v) : v;

// ------------------------------------------------------------------ images (LiteLLM)
// Each entry is a bare host name. The faulty value is not echoed: it may contain credentials.
const HOSTNAME = /^[a-z0-9_]([a-z0-9_-]*[a-z0-9_])?(\.[a-z0-9_]([a-z0-9_-]*[a-z0-9_])?)*$/i;
function httpHosts() {
  const raw = process.env.MEDIA_LLM_HTTP_HOSTS;
  if (!raw) return [];
  return raw.split(',').map((h, i) => {
    if (!HOSTNAME.test(h)) throw new MediaError(`MEDIA_LLM_HTTP_HOSTS: entry #${i + 1} is invalid (bare host name expected, no scheme, port, wildcard or space)`, 3);
    return h.toLowerCase();
  });
}
function llmConfig() {
  const base = process.env.MEDIA_LLM_BASE_URL, key = process.env.MEDIA_LLM_KEY;
  if (!base || !key) throw new MediaError('missing configuration: MEDIA_LLM_BASE_URL and MEDIA_LLM_KEY', 3);
  let u; try { u = new URL(base); } catch { throw new MediaError('invalid MEDIA_LLM_BASE_URL', 3); }
  // HTTP only on the loopback and the hosts named by MEDIA_LLM_HTTP_HOSTS (private network, Docker).
  const listed = httpHosts();
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]', ...listed].includes(u.hostname))) throw new MediaError('MEDIA_LLM_BASE_URL must use HTTPS', 3);
  return { base: base.replace(/\/+$/, ''), key, host: u.hostname };
}

async function still(item) {
  const { base, key, host } = llmConfig();
  // Cloudflare refuses "seed" for FLUX (HTTP 400, real test): it is not sent.
  const seeded = item.seed !== undefined && item.model !== 'flux-1-schnell';
  if (item.seed !== undefined && !seeded) process.stderr.write('--seed ignored: Cloudflare does not accept it for FLUX\n');
  const max = MAX_BYTES.still, body = { model: item.model, prompt: item.prompt, n: 1, size: SIZES[item.ar ?? '1:1'], ...(seeded ? { seed: item.seed } : {}) };
  let json;
  try {
    const r = await fetch(`${base}/images/generations`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(120000), headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify(body) });
    if (r.status === 429) {
      await r.body?.cancel();
      const s = Number(r.headers.get('retry-after'));
      throw new MediaError(`quota exhausted, retry after ${s > 0 ? `${Math.ceil(s)} s` : 'the daily reset (00:00 UTC)'}`, 1, { quota: true });
    }
    if (!r.ok) { await r.body?.cancel(); throw new MediaError(`the LiteLLM proxy refused the request (HTTP ${r.status})`); }
    const raw = await readCapped(r, Math.ceil(max * 4 / 3) + 65536);
    try { json = JSON.parse(raw.toString('utf8')); } catch { throw new MediaError('unreadable response from the LiteLLM proxy'); }
  } catch (e) {
    if (e instanceof MediaError) throw e;
    throw new MediaError(e?.name === 'TimeoutError' ? 'LiteLLM proxy: timed out' : 'LiteLLM proxy unreachable');
  }
  const d = json?.data?.[0];
  const out = resolve(item.out);
  if (typeof d?.b64_json === 'string') {
    const buf = Buffer.from(d.b64_json, 'base64');
    const type = checkContent(buf, { maxBytes: max, expect: EXPECT.still });
    const path = withExtension(out, type);
    writeAtomic(path, buf);
    return path;
  }
  if (typeof d?.url === 'string') {
    // The type is only known after the download: nothing is written before it is checked, and only the real type's path is touched.
    const { path } = await safeDownload(d.url, out, { allowHosts: [host], maxBytes: max, expect: EXPECT.still, pathFor: type => withExtension(out, type) });
    return path;
  }
  throw new MediaError('response without an image');
}

// ------------------------------------------------------------------ input files and outputs of the remote computations
const HERE = fileURLToPath(new URL('.', import.meta.url));
function readRef(path, types = ['png', 'jpeg', 'webp']) {
  let buf;
  try { if (statSync(path).size > MAX_BYTES.still) throw new MediaError(`start image too large: ${path}`, 2); buf = readFileSync(path); }
  catch (e) { if (e instanceof MediaError) throw e; throw new MediaError(`start image not found: ${path}`, 2); }
  if (!types.includes(sniff(buf))) throw new MediaError(`start image in the wrong format (${types.join(', ')}): ${path}`, 2);
  return buf;
}
// Checks the file returned by the CLI (size, signature) then writes it in place.
function deliver(source, item) {
  let size;
  try { size = statSync(source).size; } catch { throw new MediaError('no file produced by the provider'); }
  if (size > MAX_BYTES[item.kind]) throw new MediaError(`file too large (more than ${MAX_BYTES[item.kind] / 1048576} MB)`);
  const buf = readFileSync(source);
  checkContent(buf, { maxBytes: MAX_BYTES[item.kind], expect: EXPECT[item.kind] });
  const out = resolve(item.out);
  writeAtomic(out, buf);
  return out;
}
const lockedLines = path => readFileSync(path, 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));

// ------------------------------------------------------------------ video (Kaggle)
function kaggleConfig(items) {
  if (!process.env.KAGGLE_USERNAME || !process.env.KAGGLE_KEY) throw new MediaError('missing configuration: KAGGLE_USERNAME and KAGGLE_KEY', 3);
  for (const i of items) readRef(i.ref);
}

async function shotKaggle(item) {
  const owner = process.env.KAGGLE_USERNAME, slug = `studio-premium-${randomBytes(4).toString('hex')}`;
  const template = join(HERE, 'kaggle', 'wan22');
  const tmp = mkdtempSync(join(tmpdir(), 'spm-kaggle-'));
  let sent = false;
  try {
    const data = join(tmp, 'data'), kernel = join(tmp, 'kernel'), dataset = `${owner}/${slug}-in`;
    mkdirSync(data); mkdirSync(kernel);
    // The start image goes into a private dataset specific to this call.
    writeFileSync(join(data, 'input.png'), readRef(item.ref));
    writeFileSync(join(data, 'dataset-metadata.json'), JSON.stringify({ title: `${slug}-in`, id: dataset, licenses: [{ name: 'other' }] }));
    process.stderr.write(`Kaggle: private kernel ${slug} and private dataset ${slug}-in (stay on the Kaggle account)\n`);
    sent = true; // even a failed upload may have created the dataset
    await kaggle(['datasets', 'create', '-p', data], 'image upload');
    for (let i = 0; !/\bready\b/i.test(await kaggle(['datasets', 'status', dataset], 'image preparation')); i++) {
      if (i >= 40) throw new MediaError('Kaggle: the dataset is not ready');
      await sleep(Math.min(pollMs(), 15000));
    }
    const b64 = v => Buffer.from(v, 'utf8').toString('base64');
    const script = readFileSync(join(template, 'run.py'), 'utf8')
      .replace('__PARAMS_B64__', b64(JSON.stringify({ prompt: item.prompt, dur: item.dur ?? 5, seed: item.seed ?? 0 })))
      .replace('__REQUIREMENTS_B64__', b64(lockedLines(join(template, 'requirements.lock.txt')).join('\n')));
    writeFileSync(join(kernel, 'run.py'), script);
    const meta = JSON.parse(readFileSync(join(template, 'kernel-metadata.template.json'), 'utf8'));
    Object.assign(meta, { id: `${owner}/${slug}`, title: slug, dataset_sources: [dataset] });
    writeFileSync(join(kernel, 'kernel-metadata.json'), JSON.stringify(meta, null, 2));
    const { outputs } = await kaggleRun({ dir: kernel, kernelId: `${owner}/${slug}`, timeoutMin: 120 }); // Kaggle queue observed up to 50 min
    const video = outputs.find(p => p.endsWith('out.mp4'));
    if (!video) throw new MediaError('Kaggle: no out.mp4 in the outputs');
    const path = deliver(video, item);
    // Retrieval succeeded: the uploaded image has no reason to stay at Kaggle.
    try { await kaggle(['datasets', 'delete', dataset, '-y'], 'dataset deletion'); process.stderr.write(`Kaggle: dataset ${slug}-in deleted (kernel ${slug} stays)\n`); }
    catch { process.stderr.write(`Kaggle: cannot delete dataset ${slug}-in with this CLI; delete it by hand on kaggle.com\n`); }
    return path;
  } catch (e) {
    if (sent) process.stderr.write(`Kaggle: dataset ${slug}-in may remain on the account: delete it by hand on kaggle.com\n`);
    throw e;
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

// ------------------------------------------------------------------ 3D and video fallback (Modal)
function modalConfig(items) {
  if (!process.env.MODAL_TOKEN_ID || !process.env.MODAL_TOKEN_SECRET) throw new MediaError('missing configuration: MODAL_TOKEN_ID and MODAL_TOKEN_SECRET', 3);
  for (const i of items) {
    if (i.kind === 'edit') { for (const r of i.refs) readRef(r); continue; }
    if (i.kind === 'film') readRef(i.end);
    const buf = readRef(i.ref);
    if (i.kind === 'mesh' && !hasTransparency(buf)) throw new MediaError(`cut out the image first: 3D needs a PNG with a transparent background (alpha channel with non-opaque pixels): ${i.ref}. TRELLIS.2's background removal (RMBG-2.0) is not free for commercial use`, 2);
  }
  // The whole batch must fit in the remaining credit.
  assertBudget(Math.round(items.reduce((s, i) => s + i.estimatedUsd, 0) * 10000) / 10000);
}

const MODAL_APPS = {
  mesh: { app: 'trellis_app.py', out: 'out.glb', args: i => ['--image', resolve(i.ref)] },
  shot: { app: 'wan_app.py', out: 'out.mp4', args: i => ['--image', resolve(i.ref), '--prompt', i.prompt, '--dur', String(i.dur ?? 5)] },
  edit: { app: 'qwen_edit_app.py', out: 'out.png', args: i => { const [width, height] = SIZES[i.ar ?? '1:1'].split('x'); return ['--images', JSON.stringify(i.refs.map(r => resolve(r))), '--prompt', i.prompt, '--width', width, '--height', height]; } },
  film: { app: 'wan_flf2v_app.py', out: 'out.mp4', args: (i, tmp) => ['--start', resolve(i.ref), '--end', resolve(i.end), '--speedmap', join(tmp, 'out.speedmap.json'), '--prompt', i.prompt, '--dur', String(i.dur ?? 5)] },
};
const speedmapPath = out => `${out.slice(0, out.length - extname(out).length)}.speedmap.json`;

async function modal(item) {
  const spec = MODAL_APPS[item.kind];
  const tmp = mkdtempSync(join(tmpdir(), 'spm-modal-'));
  try {
    const source = join(tmp, spec.out);
    const args = ['run', `${join(HERE, 'modal', spec.app)}::main`, ...spec.args(item, tmp), '--out', source, '--seed', String(item.seed ?? (item.kind === 'mesh' ? 42 : 0))];
    chargeBudget(item.estimatedUsd, item.kind);
    let result;
    // The first image build (compilation) can take a long time.
    try { result = await runCli(process.env.MODAL_BIN || 'modal', args, { label: 'modal', timeoutMs: 90 * 60000 }); }
    catch (e) { if (e.code === 3) chargeBudget(-item.estimatedUsd, `${item.kind} (cancelled: CLI missing)`); throw e; }
    if (!result.ok) {
      if (/spend(ing)? limit|quota|billing cycle/i.test(result.text)) throw new MediaError('Modal quota exhausted, retry after the monthly reset', 1, { quota: true });
      throw new MediaError('Modal: the computation failed (see its log on modal.com)');
    }
    if (item.kind !== 'film') return deliver(source, item);
    // The map is checked before any write: a film is never delivered without it.
    let map;
    try { map = readFileSync(join(tmp, 'out.speedmap.json'), 'utf8'); } catch { throw new MediaError('no speed map produced by the provider'); }
    const checked = checkSpeedmap(map);
    const path = deliver(source, item);
    writeAtomic(speedmapPath(path), Buffer.from(JSON.stringify(checked)));
    process.stderr.write(`speed map: ${speedmapPath(path)}\n`);
    return path;
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

// ------------------------------------------------------------------ execution
const HANDLERS = { litellm: still, kaggle: shotKaggle, modal };
const PREFLIGHT = { litellm: llmConfig, kaggle: kaggleConfig, modal: modalConfig };
const ESTIMATED = Object.fromEntries(['mesh', 'shot', 'edit', 'film'].map(k => [k, estimateUsd(k)]));

function printManifest(m, stream) {
  const lines = ['Manifest (nothing is sent without --yes):'];
  for (const [i, it] of m.items.entries()) lines.push(`${i + 1}. ${it.kind} | model ${it.model} (${it.license}) | destination: ${it.destination} | estimated cost: $${it.estimatedUsd} | output: ${it.out}`);
  lines.push('Sent:', ...m.uploads.map(u => `- ${u}`), ...m.notes, `Destinations: ${m.destinations.join(', ')}`, `estimatedUsd: ${m.estimatedUsd}`);
  stream.write(lines.join('\n') + '\n');
}

async function execute(m) {
  for (const p of new Set(m.items.map(i => i.provider))) {
    if (!HANDLERS[p]) throw new MediaError(`unsupported provider: ${p}`, 2);
    PREFLIGHT[p]?.(m.items.filter(i => i.provider === p));
  }
  const exhausted = new Set(); let failed = 0, last = 1;
  for (const [i, item] of m.items.entries()) {
    const label = m.items.length > 1 ? `item ${i + 1}: ` : '';
    // Quota exhausted: no other call to this provider, and no switch to another one.
    if (exhausted.has(item.provider)) { failed++; process.stderr.write(`${label}not attempted (quota exhausted)\n`); continue; }
    try {
      const path = await HANDLERS[item.provider](item);
      const note = item.kind === 'still' ? formatNote(readFileSync(path), item.ar) : '';
      if (note) process.stderr.write(`${label}${note}. Exact ratio: "edit --ref <image> --ar ${item.ar}" (Modal)\n`);
      appendMediaLog(resolve('docs/design/media.md'), { model: item.model, prompt: item.prompt, out: relative(process.cwd(), path).replace(/\\/g, '/') + (note ? ` (${note})` : '') });
      process.stdout.write(path + '\n');
    } catch (e) {
      failed++; if (e.quota) exhausted.add(item.provider);
      last = e instanceof MediaError ? e.code : 1;
      process.stderr.write(`${label}${e instanceof MediaError ? e.message : `unexpected failure (${e?.code || e?.name || 'error'})`}\n`);
    }
  }
  return failed === 0 ? 0 : m.items.length === 1 ? last : 1;
}

function readBatch(path) {
  if (!path) throw new MediaError(USAGE, 2);
  try { return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')); } catch { throw new MediaError(`unreadable batch or invalid JSON: ${path}`, 2); }
}

async function main(argv) {
  const [command, ...rest] = argv;
  const { pos, opts } = parseArgs(rest);
  let m;
  if (command === 'plan' || command === 'run') m = manifest(readBatch(pos[0]), { provider: opts.provider, estimates: ESTIMATED });
  else if (command === 'still') {
    if (pos.length !== 2) throw new MediaError(USAGE, 2);
    m = manifest({ items: [{ kind: 'still', prompt: pos[0], out: pos[1], ar: opts.ar, seed: num(opts.seed), model: opts.model }] });
  } else if (command === 'shot') {
    if (pos.length !== 3) throw new MediaError(USAGE, 2);
    m = manifest({ items: [{ kind: 'shot', prompt: pos[0], ref: pos[1], out: pos[2], seed: num(opts.seed), dur: num(opts.dur), res: opts.res, model: opts.model }] }, { provider: opts.provider, estimates: ESTIMATED });
  } else if (command === 'mesh') {
    if (pos.length !== 2) throw new MediaError(USAGE, 2);
    m = manifest({ items: [{ kind: 'mesh', ref: pos[0], out: pos[1], seed: num(opts.seed), model: opts.model }] }, { estimates: ESTIMATED });
  } else if (command === 'edit') {
    if (pos.length !== 2 || !opts.ref || opts.ref.length > MAX_REFS) throw new MediaError(`edit needs 1 to ${MAX_REFS} --ref images.\n${USAGE}`, 2);
    m = manifest({ items: [{ kind: 'edit', prompt: pos[0], out: pos[1], refs: opts.ref, ar: opts.ar, seed: num(opts.seed), model: opts.model }] }, { estimates: ESTIMATED });
  } else if (command === 'film') {
    if (pos.length !== 4) throw new MediaError(USAGE, 2);
    m = manifest({ items: [{ kind: 'film', prompt: pos[0], ref: pos[1], end: pos[2], out: pos[3], seed: num(opts.seed), dur: num(opts.dur), res: opts.res, model: opts.model }] }, { estimates: ESTIMATED });
  } else throw new MediaError(USAGE, 2);
  if (opts.ref && command !== 'edit') throw new MediaError(`--ref only applies to edit.\n${USAGE}`, 2);
  if (command === 'plan') { printManifest(m, process.stdout); return 0; }
  if (!opts.yes) {
    printManifest(m, process.stderr);
    throw new MediaError('missing agreement: run again with --yes after the user\'s explicit agreement', 3);
  }
  return execute(m);
}

main(process.argv.slice(2)).then(code => { process.exitCode = code; }, e => {
  process.stderr.write(`${e instanceof MediaError ? e.message : `unexpected failure (${e?.code || e?.name || 'error'})`}\n`);
  process.exitCode = e instanceof MediaError ? e.code : 1;
});
