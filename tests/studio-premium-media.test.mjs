// studio-premium-media.test.mjs : media.mjs du skill studio-premium. Faux proxy local, faux binaires Kaggle et Modal : aucun appel réseau réel.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';

const SKILL = resolve('skills/studio-premium/scripts');
const MEDIA = join(SKILL, 'media.mjs');
const core = await import(pathToFileURL(join(SKILL, 'lib/media-core.mjs')).href);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const KEY = 'sk-' + 'FAKEvirtual'.repeat(3);

// PNG 2x2 : color 6 (RGBA), 4 (gris + alpha) ou 2 (RGB) ; alpha donne la valeur du dernier pixel.
function png({ color = 6, alpha = 255, filter = 0, interlace = 0 } = {}) {
  const n = { 2: 3, 4: 2, 6: 4 }[color];
  const px = a => { const p = Buffer.alloc(n, 255); if (color !== 2) p[n - 1] = a; return p; };
  const line = pixels => { const raw = Buffer.concat(pixels), out = Buffer.from(raw); if (filter === 1) for (let i = n; i < raw.length; i++) out[i] = (raw[i] - raw[i - n]) & 255; return Buffer.concat([Buffer.from([filter]), out]); };
  // Adam7 sur 2x2 : passes 1, 6 et 7.
  const lines = interlace ? [line([px(255)]), line([px(255)]), line([px(255), px(alpha)])] : [line([px(255), px(255)]), line([px(255), px(alpha)])];
  const chunk = (name, data) => { const body = Buffer.concat([Buffer.from(name), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(body) >>> 0); return Buffer.concat([len, body, crc]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(2, 0); head.writeUInt32BE(2, 4); head[8] = 8; head[9] = color; head[12] = interlace;
  return Buffer.concat([PNG.subarray(0, 8), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(lines))), chunk('IEND', Buffer.alloc(0))]);
}

test('PNG détouré : canal alpha et au moins un pixel non opaque', () => {
  for (const o of [{ alpha: 0 }, { alpha: 254, filter: 1 }, { color: 4, alpha: 10 }, { alpha: 0, interlace: 1 }]) assert.equal(core.hasTransparency(png(o)), true, JSON.stringify(o));
  for (const o of [{}, { filter: 1 }, { color: 4 }, { color: 2 }, { interlace: 1 }]) assert.equal(core.hasTransparency(png(o)), false, JSON.stringify(o));
  assert.equal(core.hasTransparency(png({ alpha: 0 }).subarray(0, 45)), false, 'tronqué');
});

test('téléchargement au mauvais type : le fichier existant reste intact', async () => {
  const w = world();
  try {
    const out = join(w.dir, 'f.png'); writeFileSync(out, 'ancien');
    const opts = { allowHosts: ['ok.example'], maxBytes: 1000, expect: ['png', 'jpeg'], pathFor: type => core.withExtension(out, type) };
    await assert.rejects(core.safeDownload('https://ok.example/a', out, { ...opts, fetchImpl: async () => new Response('<html>pas une image</html>') }), /inattendu/);
    assert.equal(readFileSync(out, 'utf8'), 'ancien'); assert.deepEqual(readdirSync(w.dir), ['f.png']);
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(16)]);
    const r = await core.safeDownload('https://ok.example/a', out, { ...opts, fetchImpl: async () => new Response(jpeg) });
    assert.equal(r.path, join(w.dir, 'f.jpg')); assert.equal(readFileSync(out, 'utf8'), 'ancien'); assert.deepEqual(readdirSync(w.dir).sort(), ['f.jpg', 'f.png']);
  } finally { w.cleanup(); }
});

// Le comportement du faux proxy est choisi par le prompt.
async function proxy(address = '127.0.0.1') {
  const calls = [];
  const server = http.createServer((req, res) => {
    let raw = ''; req.on('data', d => { raw += d; }); req.on('end', () => {
      const body = JSON.parse(raw); calls.push({ url: req.url, body, auth: req.headers.authorization });
      const send = (status, obj, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(typeof obj === 'string' ? obj : JSON.stringify(obj)); };
      if (body.prompt.includes('[401]')) return send(401, { error: `invalid key ${req.headers.authorization}` });
      if (body.prompt.includes('[429]')) return send(429, { error: 'rate' }, { 'retry-after': '3600' });
      if (body.prompt.includes('[500]')) return send(500, { error: 'boom' });
      if (body.prompt.includes('[texte]')) return send(200, { data: [{ b64_json: Buffer.from('pas une image du tout').toString('base64') }] });
      if (body.prompt.includes('[vide]')) return send(200, { data: [{ b64_json: '' }] });
      if (body.prompt.includes('[énorme]')) return send(200, { data: [{ b64_json: Buffer.concat([PNG, Buffer.alloc(20 * 1024 * 1024)]).toString('base64') }] });
      send(200, { data: [{ b64_json: PNG.toString('base64') }] });
    });
  });
  await new Promise(r => server.listen(0, address, r));
  return { calls, env: { MEDIA_LLM_BASE_URL: `http://${address}:${server.address().port}/v1`, MEDIA_LLM_KEY: KEY }, close: () => new Promise(r => server.close(r)) };
}
const world = () => { const dir = mkdtempSync(join(tmpdir(), 'spm-')); return { dir, log: join(dir, 'docs/design/medias.md'), cleanup: () => rmSync(dir, { recursive: true, force: true }) }; };
const run = (args, { cwd, env = {} }) => new Promise(done => {
  const base = { ...process.env }; for (const k of Object.keys(base)) if (/^(MEDIA_|KAGGLE_|MODAL_)/.test(k)) delete base[k];
  const c = spawn(process.execPath, [MEDIA, ...args], { cwd, env: { ...base, HOME: cwd, USERPROFILE: cwd, ...env } });
  let stdout = '', stderr = ''; c.stdout.on('data', d => { stdout += d; }); c.stderr.on('data', d => { stderr += d; });
  c.on('close', status => done({ status, stdout, stderr }));
});
const logRows = f => readFileSync(f, 'utf8').split('\n').filter(l => /^\| \d{4}-/.test(l));

test('images : sans --yes, modèle hors liste, succès, chemins avec espace et ’, plan', async () => {
  const p = await proxy(), w = world();
  try {
    let r = await run(['still', 'un phare', 'a.png'], { cwd: w.dir, env: p.env });
    assert.equal(r.status, 3, r.stderr); assert.equal(p.calls.length, 0); assert.match(r.stderr, /Manifeste/);
    for (const model of ['flux-1-dev', 'flux-2-dev', 'hunyuan']) {
      r = await run(['still', 'x', 'a.png', '--model', model, '--yes'], { cwd: w.dir, env: p.env });
      assert.equal(r.status, 2); assert.match(r.stderr, /modèle non autorisé/);
    }
    assert.equal(p.calls.length, 0);
    r = await run(['still', 'un phare | nuit', 'a.png', '--ar', '16:9', '--seed', '7', '--yes'], { cwd: w.dir, env: p.env });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), join(w.dir, 'a.png')); assert.equal(core.sniff(readFileSync(join(w.dir, 'a.png'))), 'png');
    // « seed » n'est pas envoyée pour FLUX : Cloudflare la refuse.
    assert.deepEqual(p.calls[0].body, { model: 'flux-1-schnell', prompt: 'un phare | nuit', n: 1, size: '1344x768' });
    assert.match(r.stderr, /--seed ignoré/);
    assert.equal(p.calls[0].url, '/v1/images/generations');
    assert.equal(logRows(w.log).length, 1); assert.match(logRows(w.log)[0], /flux-1-schnell \| Apache-2\.0 \| un phare \\\| nuit \| a\.png/);
    assert.ok(!(r.stdout + r.stderr).includes(KEY));
    r = await run(['still', 'x', 'mon dossier l’été/image 1.png', '--yes'], { cwd: w.dir, env: p.env });
    assert.equal(r.status, 0, r.stderr); assert.ok(existsSync(join(w.dir, 'mon dossier l’été', 'image 1.png')));
    writeFileSync(join(w.dir, 'lot.json'), JSON.stringify({ items: [{ kind: 'still', prompt: 'x', out: 'z.png' }] }));
    const before = p.calls.length;
    r = await run(['plan', 'lot.json'], { cwd: w.dir });
    assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /estimatedUsd: 0/); assert.match(r.stdout, /flux-1-schnell/); assert.equal(p.calls.length, before); assert.ok(!existsSync(join(w.dir, 'z.png')));
    r = await run(['still', 'x', 'a.png', '--yes'], { cwd: w.dir });
    assert.equal(r.status, 3); assert.match(r.stderr, /MEDIA_LLM_BASE_URL/);
  } finally { await p.close(); w.cleanup(); }
});

test('images : MEDIA_LLM_HTTP_HOSTS, hôte non listé refusé, listé accepté, entrées mal formées', async () => {
  // 127.0.0.2 reste sur la machine sans faire partie des hôtes admis d'office.
  const p = await proxy('127.0.0.2'), w = world();
  try {
    const go = hosts => run(['still', 'x', 'a.png', '--yes'], { cwd: w.dir, env: { ...p.env, ...(hosts === undefined ? {} : { MEDIA_LLM_HTTP_HOSTS: hosts }) } });
    for (const hosts of [undefined, 'autre-hote']) {
      const r = await go(hosts);
      assert.equal(r.status, 3, r.stderr); assert.match(r.stderr, /doit être en HTTPS/);
    }
    for (const hosts of ['*', '*.interne', 'http://127.0.0.2', '127.0.0.2:4000', '127.0.0.2, autre', 'a b', '127.0.0.2,', '127.0.0.2/v1', 'u@hote']) {
      const r = await go(hosts);
      assert.equal(r.status, 3, hosts); assert.match(r.stderr, /MEDIA_LLM_HTTP_HOSTS : entrée n°\d+ invalide/);
    }
    assert.equal(p.calls.length, 0);
    const r = await go('autre-hote,127.0.0.2');
    assert.equal(r.status, 0, r.stderr); assert.equal(p.calls.length, 1);
  } finally { await p.close(); w.cleanup(); }
});

test('images : 401 sans fuite de clé, réponses invalides sans fichier, 429 sans nouvelle tentative', async () => {
  const p = await proxy(), w = world();
  try {
    let r = await run(['still', '[401]', 'a.png', '--yes'], { cwd: w.dir, env: p.env });
    assert.equal(r.status, 1); assert.ok(!(r.stdout + r.stderr).includes(KEY)); assert.doesNotMatch(r.stdout + r.stderr, /Bearer|invalid key/); assert.match(r.stderr, /HTTP 401/);
    for (const [tag, msg] of [['[texte]', /type de fichier inattendu/], ['[vide]', /réponse vide/], ['[énorme]', /trop volumineu/]]) {
      r = await run(['still', tag, 'a.png', '--yes'], { cwd: w.dir, env: p.env });
      assert.equal(r.status, 1, tag); assert.match(r.stderr, msg);
    }
    assert.deepEqual(readdirSync(w.dir), [], 'aucun fichier écrit');
    const before = p.calls.length;
    r = await run(['still', '[429]', 'a.png', '--yes'], { cwd: w.dir, env: p.env });
    assert.equal(r.status, 1); assert.match(r.stderr, /quota épuisé, réessayer après 3600 s/); assert.equal(p.calls.length, before + 1);
    writeFileSync(join(w.dir, 'lot.json'), JSON.stringify({ items: [{ kind: 'still', prompt: '[429]', out: 'a.png' }, { kind: 'still', prompt: 'ok', out: 'b.png' }] }));
    r = await run(['run', 'lot.json', '--yes'], { cwd: w.dir, env: p.env });
    assert.equal(r.status, 1); assert.equal(p.calls.length, before + 2); assert.match(r.stderr, /non tenté/);
  } finally { await p.close(); w.cleanup(); }
});

test('images : lot partiel (2 réussites sur 3)', async () => {
  const p = await proxy(), w = world();
  try {
    writeFileSync(join(w.dir, 'lot.json'), JSON.stringify({ items: ['un', '[500]', 'trois'].map((prompt, i) => ({ kind: 'still', prompt, out: `out/${i}.png` })) }));
    const r = await run(['run', 'lot.json', '--yes'], { cwd: w.dir, env: p.env });
    assert.equal(r.status, 1); assert.deepEqual(readdirSync(join(w.dir, 'out')).sort(), ['0.png', '2.png']); assert.equal(logRows(w.log).length, 2);
    assert.equal(r.stdout.trim().split('\n').length, 2); assert.match(r.stderr, /élément 2 : /);
  } finally { await p.close(); w.cleanup(); }
});

test('safeDownload : HTTPS, liste blanche, redirections, taille et type', async () => {
  const w = world();
  try {
    const out = join(w.dir, 'f.png'), opts = { allowHosts: ['ok.example', '.stockage.example'], maxBytes: 1000, expect: ['png'] };
    let calls = 0;
    const serve = (buf, headers) => async () => { calls++; return new Response(buf, { headers }); };
    await assert.rejects(core.safeDownload('http://ok.example/a', out, { ...opts, fetchImpl: serve(PNG) }), /HTTPS/);
    await assert.rejects(core.safeDownload('https://mal.example/a', out, { ...opts, fetchImpl: serve(PNG) }), /liste blanche/);
    assert.equal(calls, 0);
    await assert.rejects(core.safeDownload('https://ok.example/a', out, { ...opts, fetchImpl: async () => new Response(null, { status: 302, headers: { location: 'https://mal.example/b' } }) }), /liste blanche/);
    await assert.rejects(core.safeDownload('https://ok.example/a', out, { ...opts, fetchImpl: serve(Buffer.alloc(2000)) }), /trop volumineuse/);
    await assert.rejects(core.safeDownload('https://ok.example/a', out, { ...opts, fetchImpl: serve(Buffer.from('<html>pas une image</html>')) }), /inattendu/);
    assert.ok(!existsSync(out));
    await core.safeDownload('https://x.stockage.example/a', out, { ...opts, fetchImpl: serve(PNG) });
    assert.equal(core.sniff(readFileSync(out)), 'png');
  } finally { w.cleanup(); }
});

// Faux CLI Kaggle : journalise ses arguments, suit FAKE_MODE (ok, error, quota).
const FAKE_KAGGLE = `import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const a = process.argv.slice(2), log = process.env.FAKE_LOG, mode = process.env.FAKE_MODE || 'ok';
const extra = {};
if (a[0] === 'kernels' && a[1] === 'push') { extra.meta = JSON.parse(readFileSync(join(a[3], 'kernel-metadata.json'), 'utf8')); extra.script = readFileSync(join(a[3], 'run.py'), 'utf8'); }
if (a[0] === 'datasets' && a[1] === 'create') extra.files = JSON.parse(readFileSync(join(a[3], 'dataset-metadata.json'), 'utf8'));
appendFileSync(log, JSON.stringify({ a, ...extra }) + '\\n');
if (a[0] === 'datasets' && a[1] !== 'delete') console.log(a[1] === 'status' ? 'ready' : 'Your private Dataset is being created.');
else if (a[1] === 'delete') { if (mode === 'sans-delete') { console.error('invalid choice'); process.exit(2); } }
else if (a[1] === 'push') { if (mode === 'quota') console.log('Kernel push error: Maximum weekly GPU quota of 30.00 hours reached.'); else console.log('Kernel version 1 successfully pushed.'); }
else if (a[1] === 'status') { const n = readFileSync(log, 'utf8').split('\\n').filter(l => l.includes('"kernels","status"')).length;
  console.log(a[2] + ' has status "KernelWorkerStatus.' + (mode === 'error' ? 'ERROR' : n < 2 ? 'RUNNING' : 'COMPLETE') + '"'); if (mode === 'instable' && n < 2) process.exit(1); }
else if (a[1] === 'output') writeFileSync(join(a[4], 'out.mp4'), Buffer.concat([Buffer.from([0,0,0,24]), Buffer.from('ftypisom0000isom')]));
`;
const FAKE_MODAL_SPY = `import { appendFileSync } from 'node:fs'; appendFileSync(process.env.FAKE_MODAL_LOG, 'appel\\n');`;
function kaggleWorld() {
  const w = world();
  const bin = join(w.dir, 'fake-kaggle.mjs'); writeFileSync(bin, FAKE_KAGGLE);
  const modal = join(w.dir, 'fake-modal-spy.mjs'); writeFileSync(modal, FAKE_MODAL_SPY);
  writeFileSync(join(w.dir, 'tête.png'), PNG);
  mkdirSync(join(w.dir, 'mes images l’été')); writeFileSync(join(w.dir, 'mes images l’été', 'tête 1.png'), PNG);
  const log = join(w.dir, 'kaggle.log'), modalLog = join(w.dir, 'modal.log'); writeFileSync(log, ''); writeFileSync(modalLog, '');
  const vars = { KAGGLE_BIN: bin, KAGGLE_USERNAME: 'alice', KAGGLE_KEY: 'faux-' + 'jeton'.repeat(3), MODAL_BIN: modal, FAKE_LOG: log, FAKE_MODAL_LOG: modalLog, MEDIA_POLL_MS: '5' };
  return { ...w, vars, calls: () => readFileSync(log, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)), modalCalls: () => readFileSync(modalLog, 'utf8') };
}

test('shot Kaggle : push, attente, sortie copiée, noyau privé avec GPU', async () => {
  const w = kaggleWorld();
  try {
    let r = await run(['shot', 'la mer', 'tête.png', 'v/hero.mp4'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 3); assert.equal(w.calls().length, 0);
    assert.match(r.stderr, /restent sur le compte Kaggle/);
    r = await run(['shot', 'la mer "agitée"', 'mes images l’été/tête 1.png', 'v/hero.mp4', '--dur', '2', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 0, r.stderr); assert.equal(core.sniff(readFileSync(join(w.dir, 'v/hero.mp4'))), 'mp4'); assert.equal(logRows(w.log).length, 1);
    const calls = w.calls();
    assert.deepEqual(calls.map(c => `${c.a[0]} ${c.a[1]}`), ['datasets create', 'datasets status', 'kernels push', 'kernels status', 'kernels status', 'kernels output', 'datasets delete']);
    assert.deepEqual(calls.at(-1).a.slice(2), [calls[0].files.id, '-y']);
    const push = calls[2];
    assert.equal(push.meta.enable_gpu, true); assert.equal(push.meta.is_private, true); assert.match(push.meta.id, /^alice\/studio-premium-/);
    assert.deepEqual(push.meta.dataset_sources, [calls[0].files.id]);
    assert.doesNotMatch(push.script, /__\w+_B64__/);
    const params = JSON.parse(Buffer.from(push.script.match(/PARAMS = json\.loads\(base64\.b64decode\("([^"]+)"/)[1], 'base64').toString());
    assert.deepEqual(params, { prompt: 'la mer "agitée"', dur: 2, seed: 0 });
    assert.ok(!(r.stdout + r.stderr).includes(w.vars.KAGGLE_KEY)); assert.equal(w.modalCalls(), '');
  } finally { w.cleanup(); }
});

test('shot Kaggle : échec du noyau et quota épuisé, sans bascule vers Modal', async () => {
  const w = kaggleWorld();
  try {
    let r = await run(['shot', 'x', 'tête.png', 'h.mp4', '--yes'], { cwd: w.dir, env: { ...w.vars, FAKE_MODE: 'error' } });
    assert.equal(r.status, 1); assert.match(r.stderr, /le noyau a échoué/);
    const left = () => `${w.calls().filter(c => c.a[1] === 'create').at(-1).files.id.split('/')[1]} peut rester sur le compte : le supprimer à la main`;
    assert.ok(r.stderr.includes(left()), r.stderr);
    r = await run(['shot', 'x', 'tête.png', 'h.mp4', '--yes'], { cwd: w.dir, env: { ...w.vars, FAKE_MODE: 'quota' } });
    assert.equal(r.status, 1); assert.match(r.stderr, /quota Kaggle épuisé/); assert.doesNotMatch(r.stderr, /30\.00/);
    assert.ok(r.stderr.includes(left()), r.stderr);
    assert.equal(w.modalCalls(), ''); assert.ok(!existsSync(join(w.dir, 'h.mp4')));
    r = await run(['shot', 'x', 'absente.png', 'h.mp4', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 2);
    r = await run(['shot', 'x', 'tête.png', 'h.mp4', '--yes'], { cwd: w.dir, env: { ...w.vars, KAGGLE_KEY: '' } });
    assert.equal(r.status, 3); assert.match(r.stderr, /KAGGLE_KEY/);
  } finally { w.cleanup(); }
});

test('shot Kaggle : suppression du jeu de données impossible, la vidéo reste livrée et le message le dit', async () => {
  const w = kaggleWorld();
  try {
    const r = await run(['shot', 'x', 'tête.png', 'h.mp4', '--yes'], { cwd: w.dir, env: { ...w.vars, FAKE_MODE: 'sans-delete' } });
    assert.equal(r.status, 0, r.stderr); assert.ok(existsSync(join(w.dir, 'h.mp4'))); assert.match(r.stderr, /supprimer à la main|le supprimer à la main/);
  } finally { w.cleanup(); }
});

test('shot Kaggle : une lecture d\'état en échec ne fait pas abandonner le noyau', async () => {
  const w = kaggleWorld();
  try {
    const r = await run(['shot', 'x', 'tête.png', 'h.mp4', '--yes'], { cwd: w.dir, env: { ...w.vars, FAKE_MODE: 'instable' } });
    assert.equal(r.status, 0, r.stderr); assert.ok(existsSync(join(w.dir, 'h.mp4')));
  } finally { w.cleanup(); }
});
test('run.py Kaggle : révision épinglée, safetensors, pas de code distant ; dépendances figées', () => {
  const py = readFileSync(join(SKILL, 'kaggle/wan22/run.py'), 'utf8');
  // Essai réel sur T4 : VAE en tuiles cassé, encodeur de texte à retirer, VAE à sortir du GPU pendant le débruitage.
  assert.doesNotMatch(py, /enable_tiling\(\)/); assert.match(py, /pipe\.text_encoder = None/); assert.match(py, /register_forward_pre_hook\(free_vae\)/); assert.match(py, /torch\.no_grad\(\)/);
  assert.match(py, /REVISION = "[0-9a-f]{40}"/); assert.match(py, /revision=REVISION/); assert.match(py, /use_safetensors=True/); assert.doesNotMatch(py, /trust_remote_code\s*=\s*True/);
  const req = readFileSync(join(SKILL, 'kaggle/wan22/requirements.lock.txt'), 'utf8').split('\n').filter(l => l && !l.startsWith('#'));
  for (const l of req) assert.match(l, /^[\w.-]+==[\w.]+$/);
});

// Faux CLI Modal : écrit un GLB (ou un MP4) à l'emplacement --out, ou échoue avec FAKE_MODE=error.
const FAKE_MODAL = `import { appendFileSync, writeFileSync } from 'node:fs';
const a = process.argv.slice(2); appendFileSync(process.env.FAKE_MODAL_LOG, JSON.stringify(a) + '\\n');
if (process.env.FAKE_MODE === 'error') { console.error('boom jeton-secret'); process.exit(1); }
const out = a[a.indexOf('--out') + 1];
if (out.endsWith('.png')) { writeFileSync(out, Buffer.from('${PNG.toString('base64')}', 'base64')); process.exit(0); }
const map = a.indexOf('--speedmap');
if (map >= 0) writeFileSync(a[map + 1], process.env.FAKE_MODE === 'carte' ? '{"fps":16,"frames":3,"u":[0,0.8,0.5]}' : '{"fps":16,"frames":3,"u":[0,0.25,1]}');
writeFileSync(out, out.endsWith('.glb') ? Buffer.concat([Buffer.from('glTF'), Buffer.alloc(16)]) : Buffer.concat([Buffer.from([0,0,0,24]), Buffer.from('ftypisom0000isom')]));
`;
function modalWorld() {
  const w = world();
  const bin = join(w.dir, 'fake-modal.mjs'); writeFileSync(bin, FAKE_MODAL);
  writeFileSync(join(w.dir, 'objet.png'), PNG); // PNG RGBA 1x1 (type de couleur 6)
  const log = join(w.dir, 'modal.log'); writeFileSync(log, '');
  const ledger = join(w.dir, '.cache/studio-premium/modal-ledger.json');
  const vars = { MODAL_BIN: bin, MODAL_TOKEN_ID: 'ak-faux', MODAL_TOKEN_SECRET: 'as-fauxjetonmodal', FAKE_MODAL_LOG: log };
  return { ...w, vars, ledger, calls: () => readFileSync(log, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)), spent: () => JSON.parse(readFileSync(ledger, 'utf8')) };
}

test('mesh : sans --yes, succès vérifié et journal de dépense, fond opaque refusé', async () => {
  const w = modalWorld();
  try {
    let r = await run(['mesh', 'objet.png', 'o.glb'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 3); assert.match(r.stderr, /estimatedUsd: 0\.5093/); assert.equal(w.calls().length, 0);
    r = await run(['mesh', 'objet.png', 'o.glb', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 0, r.stderr); assert.equal(core.sniff(readFileSync(join(w.dir, 'o.glb'))), 'glb');
    assert.equal(w.spent().spentUsd, 0.5093); assert.equal(w.spent().month, new Date().toISOString().slice(0, 7));
    assert.match(w.calls()[0][1], /trellis_app\.py::main$/); assert.match(logRows(w.log)[0], /trellis\.2-4b \| MIT/);
    for (const color of [2, 6]) {
      writeFileSync(join(w.dir, 'opaque.png'), png({ color }));
      r = await run(['mesh', 'opaque.png', 'p.glb', '--yes'], { cwd: w.dir, env: w.vars });
      assert.equal(r.status, 2, `couleur ${color}`); assert.match(r.stderr, /détourer l'image d'abord/); assert.equal(w.calls().length, 1);
    }
    mkdirSync(join(w.dir, 'mes objets l’été')); writeFileSync(join(w.dir, 'mes objets l’été', 'objet 1.png'), png({ alpha: 0 }));
    r = await run(['mesh', 'mes objets l’été/objet 1.png', 'q.glb', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 0, r.stderr); const args = w.calls()[1]; assert.equal(args[args.indexOf('--image') + 1], join(w.dir, 'mes objets l’été', 'objet 1.png'));
  } finally { w.cleanup(); }
});

test('plafond Modal : refus sans appel (seul ou en lot), échec débité, sortie du fournisseur masquée', async () => {
  const w = modalWorld();
  try {
    let r = await run(['mesh', 'objet.png', 'o.glb', '--yes'], { cwd: w.dir, env: { ...w.vars, MODAL_MONTHLY_CREDIT_USD: '0.1' } });
    assert.equal(r.status, 3); assert.match(r.stderr, /plafond Modal atteint/); assert.equal(w.calls().length, 0);
    writeFileSync(join(w.dir, 'lot.json'), JSON.stringify({ items: [1, 2].map(i => ({ kind: 'mesh', ref: 'objet.png', out: `${i}.glb` })) }));
    r = await run(['run', 'lot.json', '--yes'], { cwd: w.dir, env: { ...w.vars, MODAL_MONTHLY_CREDIT_USD: '0.6' } });
    assert.equal(r.status, 3); assert.equal(w.calls().length, 0, 'le lot entier dépasse : aucun appel');
    r = await run(['mesh', 'objet.png', 'o.glb', '--yes'], { cwd: w.dir, env: { ...w.vars, FAKE_MODE: 'error' } });
    assert.equal(r.status, 1); assert.doesNotMatch(r.stderr, /boom|jeton-secret/); assert.equal(w.spent().spentUsd, 0.5093);
  } finally { w.cleanup(); }
});

test('journal Modal : remise à zéro au changement de mois, journal illisible refusé', async () => {
  const w = modalWorld();
  try {
    mkdirSync(join(w.dir, '.cache/studio-premium'), { recursive: true });
    writeFileSync(w.ledger, JSON.stringify({ month: '2000-01', spentUsd: 29.99, entries: [] }));
    assert.deepEqual(core.modalBudget({ ledger: w.ledger, creditUsd: 30 }), { spentUsd: 0, remainingUsd: 30 });
    let r = await run(['mesh', 'objet.png', 'o.glb', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 0, r.stderr); assert.equal(w.spent().spentUsd, 0.5093);
    writeFileSync(w.ledger, '{cassé');
    r = await run(['mesh', 'objet.png', 'o.glb', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 3); assert.match(r.stderr, /illisible/); assert.equal(w.calls().length, 1);
  } finally { w.cleanup(); }
});

test('shot --provider modal : appelle wan_app.py et débite ; applications Modal figées, avec timeout égal à l\'estimation', async () => {
  const w = modalWorld();
  try {
    const r = await run(['shot', 'la mer', 'objet.png', 'h.mp4', '--provider', 'modal', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 0, r.stderr); assert.match(w.calls()[0][1], /wan_app\.py::main$/); assert.equal(w.spent().spentUsd, core.estimateUsd('shot'));
  } finally { w.cleanup(); }
  const read = f => readFileSync(join(SKILL, 'modal', f), 'utf8');
  const trellis = read('trellis_app.py'), wan = read('wan_app.py');
  assert.match(trellis, /"microsoft\/TRELLIS\.2-4B"\nTRELLIS_REVISION = "[0-9a-f]{40}"/); assert.match(trellis, /revision=TRELLIS_REVISION/);
  assert.match(wan, /REVISION = "[0-9a-f]{40}"/); assert.match(wan, /revision=REVISION/); assert.match(wan, /use_safetensors=True/);
  for (const py of [trellis, wan]) { assert.doesNotMatch(py, /trust_remote_code\s*=\s*True/); assert.match(py, /retries=0/); }
  assert.match(wan, new RegExp(`timeout=${core.ESTIMATES.shot.seconds},`)); assert.match(trellis, new RegExp(`timeout=${core.ESTIMATES.mesh.seconds},`));
  assert.match(wan, new RegExp(`gpu="${core.ESTIMATES.shot.gpu}", memory=${core.ESTIMATES.shot.memoryGiB * 1024}, `)); assert.match(trellis, new RegExp(`gpu="${core.ESTIMATES.mesh.gpu}"`));
  assert.match(trellis, /rembg\.BiRefNet = _NoBackgroundRemoval/); assert.doesNotMatch(trellis, /pip install[^\n]*nvdiffrast/);
  for (const l of read('requirements.lock.txt').split('\n').filter(l => l && !l.startsWith('#'))) assert.match(l, /^[\w.-]+==[\w.]+$/);
});

test('edit : références obligatoires (1 à 4), envoyées à Modal au format demandé', async () => {
  const w = modalWorld();
  try {
    for (const refs of [[], ['--ref', 'objet.png', '--ref', 'objet.png', '--ref', 'objet.png', '--ref', 'objet.png', '--ref', 'objet.png']]) {
      const r = await run(['edit', 'x', 'e.png', ...refs, '--yes'], { cwd: w.dir, env: w.vars });
      assert.equal(r.status, 2, r.stderr); assert.match(r.stderr, /1 à 4/);
    }
    let r = await run(['edit', 'même sujet', 'e.png', '--ref', 'absente.png', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 2, r.stderr); assert.equal(w.calls().length, 0);
    mkdirSync(join(w.dir, 'mes refs l’été')); writeFileSync(join(w.dir, 'mes refs l’été', 'b 2.png'), PNG);
    r = await run(['edit', 'même sujet', 'e.png', '--ref', 'objet.png', '--ref', 'mes refs l’été/b 2.png'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 3); assert.match(r.stderr, /b 2\.png/); assert.match(r.stderr, new RegExp(`estimatedUsd: ${String(core.estimateUsd('edit')).replace('.', '\\.')}`));
    r = await run(['edit', 'même sujet', 'e.png', '--ref', 'objet.png', '--ref', 'mes refs l’été/b 2.png', '--ar', '16:9', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 0, r.stderr); assert.equal(core.sniff(readFileSync(join(w.dir, 'e.png'))), 'png');
    const args = w.calls()[0], arg = n => args[args.indexOf(n) + 1];
    assert.match(args[1], /qwen_edit_app\.py::main$/);
    assert.deepEqual(JSON.parse(arg('--images')), [join(w.dir, 'objet.png'), join(w.dir, 'mes refs l’été', 'b 2.png')]);
    assert.equal(arg('--width'), '1344'); assert.equal(arg('--height'), '768');
    assert.equal(w.spent().spentUsd, core.estimateUsd('edit')); assert.match(logRows(w.log)[0], /qwen-image-edit-2511 \| Apache-2\.0/);
  } finally { w.cleanup(); }
});

test('film : image de fin obligatoire, plafond, mp4 et carte de vitesse vérifiés', async () => {
  const w = modalWorld();
  try {
    let r = await run(['film', 'x', 'objet.png', 'f.mp4', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 2, r.stderr);
    r = await run(['film', 'x', 'objet.png', 'absente.png', 'f.mp4', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 2, r.stderr); assert.match(r.stderr, /absente\.png/);
    r = await run(['film', 'x', 'objet.png', 'objet.png', 'f.mp4', '--res', '1080p', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 2);
    r = await run(['film', 'x', 'objet.png', 'objet.png', 'f.mp4', '--yes'], { cwd: w.dir, env: { ...w.vars, MODAL_MONTHLY_CREDIT_USD: '1' } });
    assert.equal(r.status, 3); assert.match(r.stderr, /plafond Modal atteint/); assert.equal(w.calls().length, 0);
    r = await run(['film', 'travelling', 'objet.png', 'objet.png', 'v/hero.mp4', '--dur', '5', '--res', '720p', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 0, r.stderr); assert.equal(core.sniff(readFileSync(join(w.dir, 'v/hero.mp4'))), 'mp4');
    const map = JSON.parse(readFileSync(join(w.dir, 'v/hero.speedmap.json'), 'utf8'));
    assert.equal(map.u.length, map.frames); assert.equal(map.u[0], 0); assert.equal(map.u.at(-1), 1);
    assert.ok(map.u.every((v, i) => v >= 0 && v <= 1 && (i === 0 || v >= map.u[i - 1])));
    assert.match(w.calls()[0][1], /wan_flf2v_app\.py::main$/); assert.equal(w.spent().spentUsd, core.estimateUsd('film'));
    r = await run(['film', 'x', 'objet.png', 'objet.png', 'g.mp4', '--yes'], { cwd: w.dir, env: { ...w.vars, FAKE_MODE: 'carte' } });
    assert.equal(r.status, 1); assert.match(r.stderr, /carte de vitesse invalide/); assert.ok(!existsSync(join(w.dir, 'g.mp4')) && !existsSync(join(w.dir, 'g.speedmap.json')));
  } finally { w.cleanup(); }
});

test('applications edit et film : révisions figées, safetensors, pas de code distant, GPU, mémoire et timeout égaux à l\'estimation', () => {
  for (const [file, kind, repo] of [['qwen_edit_app.py', 'edit', 'Qwen/Qwen-Image-Edit-2511'], ['wan_flf2v_app.py', 'film', 'Wan-AI/Wan2.2-I2V-A14B-Diffusers']]) {
    const py = readFileSync(join(SKILL, 'modal', file), 'utf8'), e = core.ESTIMATES[kind];
    assert.ok(py.includes(`REPO = "${repo}"`), file); assert.match(py, /REVISION = "[0-9a-f]{40}"/); assert.match(py, /revision=REVISION/);
    assert.match(py, /use_safetensors=True/); assert.doesNotMatch(py, /trust_remote_code\s*=\s*True/); assert.match(py, /retries=0/);
    assert.ok(py.includes(`gpu="${e.gpu}", memory=${e.memoryGiB * 1024}, timeout=${e.seconds},`), file);
  }
  assert.match(readFileSync(join(SKILL, 'modal/wan_flf2v_app.py'), 'utf8'), /last_image=last/);
  assert.match(readFileSync(join(SKILL, 'modal/requirements.lock.txt'), 'utf8'), /^diffusers==0\.37\.0$/m);
});

test('FLUX avec --ar 16:9 : le journal donne la taille réelle et le cadrage conseillé', async () => {
  const head = Buffer.from(PNG); head.writeUInt32BE(1024, 16); head.writeUInt32BE(1024, 20);
  const server = http.createServer((req, res) => { req.resume(); req.on('end', () => res.end(JSON.stringify({ data: [{ b64_json: head.toString('base64') }] }))); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const w = world();
  const env = { MEDIA_LLM_BASE_URL: `http://127.0.0.1:${server.address().port}/v1`, MEDIA_LLM_KEY: KEY };
  try {
    let r = await run(['still', 'x', 'a.png', '--ar', '16:9', '--yes'], { cwd: w.dir, env });
    assert.equal(r.status, 0, r.stderr); assert.match(r.stderr, /edit --ref/);
    assert.match(logRows(w.log)[0], /a\.png \(taille réelle 1024×1024, pas 16:9 ; cadrage CSS : aspect-ratio: 16 \/ 9; object-fit: cover; object-position: center\)/);
    r = await run(['still', 'x', 'b.png', '--yes'], { cwd: w.dir, env });
    assert.equal(r.status, 0, r.stderr); assert.doesNotMatch(logRows(w.log)[1], /cadrage/);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 3, 0, 5, 0x40, 3, 0, 0, 0, 0]);
    assert.deepEqual(core.imageSize(jpeg), { width: 1344, height: 768 }); assert.equal(core.formatNote(jpeg, '16:9'), '');
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)); w.cleanup(); }
});
