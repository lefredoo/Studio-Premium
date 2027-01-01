// studio-premium-media.test.mjs: media.mjs of the studio-premium skill. Fake local proxy, fake Kaggle and Modal binaries: no real network call.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync, mkdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';

const SKILL = resolve('skills/studio-premium/scripts');
const MEDIA = join(SKILL, 'media.mjs');
const core = await import(pathToFileURL(join(SKILL, 'lib/media-core.mjs')).href);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const KEY = 'sk-' + 'FAKEvirtual'.repeat(3);

// 2x2 PNG: color 6 (RGBA), 4 (grey + alpha) or 2 (RGB); alpha gives the value of the last pixel.
function png({ color = 6, alpha = 255, filter = 0, interlace = 0 } = {}) {
  const n = { 2: 3, 4: 2, 6: 4 }[color];
  const px = a => { const p = Buffer.alloc(n, 255); if (color !== 2) p[n - 1] = a; return p; };
  const line = pixels => { const raw = Buffer.concat(pixels), out = Buffer.from(raw); if (filter === 1) for (let i = n; i < raw.length; i++) out[i] = (raw[i] - raw[i - n]) & 255; return Buffer.concat([Buffer.from([filter]), out]); };
  // Adam7 on 2x2: passes 1, 6 and 7.
  const lines = interlace ? [line([px(255)]), line([px(255)]), line([px(255), px(alpha)])] : [line([px(255), px(255)]), line([px(255), px(alpha)])];
  const chunk = (name, data) => { const body = Buffer.concat([Buffer.from(name), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(body) >>> 0); return Buffer.concat([len, body, crc]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(2, 0); head.writeUInt32BE(2, 4); head[8] = 8; head[9] = color; head[12] = interlace;
  return Buffer.concat([PNG.subarray(0, 8), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(lines))), chunk('IEND', Buffer.alloc(0))]);
}

test('cut-out PNG: alpha channel and at least one non-opaque pixel', () => {
  for (const o of [{ alpha: 0 }, { alpha: 254, filter: 1 }, { color: 4, alpha: 10 }, { alpha: 0, interlace: 1 }]) assert.equal(core.hasTransparency(png(o)), true, JSON.stringify(o));
  for (const o of [{}, { filter: 1 }, { color: 4 }, { color: 2 }, { interlace: 1 }]) assert.equal(core.hasTransparency(png(o)), false, JSON.stringify(o));
  assert.equal(core.hasTransparency(png({ alpha: 0 }).subarray(0, 45)), false, 'truncated');
});

test('download of the wrong type: the existing file stays intact', async () => {
  const w = world();
  try {
    const out = join(w.dir, 'f.png'); writeFileSync(out, 'old');
    const opts = { allowHosts: ['ok.example'], maxBytes: 1000, expect: ['png', 'jpeg'], pathFor: type => core.withExtension(out, type) };
    await assert.rejects(core.safeDownload('https://ok.example/a', out, { ...opts, fetchImpl: async () => new Response('<html>not an image</html>') }), /unexpected/);
    assert.equal(readFileSync(out, 'utf8'), 'old'); assert.deepEqual(readdirSync(w.dir), ['f.png']);
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(16)]);
    const r = await core.safeDownload('https://ok.example/a', out, { ...opts, fetchImpl: async () => new Response(jpeg) });
    assert.equal(r.path, join(w.dir, 'f.jpg')); assert.equal(readFileSync(out, 'utf8'), 'old'); assert.deepEqual(readdirSync(w.dir).sort(), ['f.jpg', 'f.png']);
  } finally { w.cleanup(); }
});

// The behaviour of the fake proxy is chosen by the prompt.
async function proxy() {
  const address = '127.0.0.1';
  const calls = [];
  const server = http.createServer((req, res) => {
    let raw = ''; req.on('data', d => { raw += d; }); req.on('end', () => {
      const body = JSON.parse(raw); calls.push({ url: req.url, body, auth: req.headers.authorization });
      const send = (status, obj, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(typeof obj === 'string' ? obj : JSON.stringify(obj)); };
      if (body.prompt.includes('[401]')) return send(401, { error: `invalid key ${req.headers.authorization}` });
      if (body.prompt.includes('[429]')) return send(429, { error: 'rate' }, { 'retry-after': '3600' });
      if (body.prompt.includes('[500]')) return send(500, { error: 'boom' });
      if (body.prompt.includes('[text]')) return send(200, { data: [{ b64_json: Buffer.from('not an image at all').toString('base64') }] });
      if (body.prompt.includes('[empty]')) return send(200, { data: [{ b64_json: '' }] });
      if (body.prompt.includes('[huge]')) return send(200, { data: [{ b64_json: Buffer.concat([PNG, Buffer.alloc(20 * 1024 * 1024)]).toString('base64') }] });
      send(200, { data: [{ b64_json: PNG.toString('base64') }] });
    });
  });
  await new Promise(r => server.listen(0, address, r));
  return { calls, env: { MEDIA_LLM_BASE_URL: `http://${address}:${server.address().port}/v1`, MEDIA_LLM_KEY: KEY }, close: () => new Promise(r => server.close(r)) };
}
// realpath: on macOS the temporary folder is a symlink, and the child process reports the resolved path.
const world = () => { const dir = realpathSync(mkdtempSync(join(tmpdir(), 'spm-'))); return { dir, log: join(dir, 'docs/design/medias.md'), cleanup: () => rmSync(dir, { recursive: true, force: true }) }; };
// A made-up host name resolved to the loopback inside the child process: same behaviour on every OS, no real DNS.
const FAKE_HOST = 'llm.test';
const RESOLVER = 'data:text/javascript,' + encodeURIComponent(`import dns from 'node:dns'; const real = dns.lookup;
dns.lookup = (host, options, done) => real(host === '${FAKE_HOST}' ? '127.0.0.1' : host, options, done);`);
const run = (args, { cwd, env = {} }) => new Promise(done => {
  const base = { ...process.env }; for (const k of Object.keys(base)) if (/^(MEDIA_|KAGGLE_|MODAL_)/.test(k)) delete base[k];
  const c = spawn(process.execPath, ['--import', RESOLVER, MEDIA, ...args], { cwd, env: { ...base, HOME: cwd, USERPROFILE: cwd, ...env } });
  let stdout = '', stderr = ''; c.stdout.on('data', d => { stdout += d; }); c.stderr.on('data', d => { stderr += d; });
  c.on('close', status => done({ status, stdout, stderr }));
});
const logRows = f => readFileSync(f, 'utf8').split('\n').filter(l => /^\| \d{4}-/.test(l));

test('images: without --yes, model off the list, success, paths with space, ’ and accents, plan', async () => {
  const p = await proxy(), w = world();
  try {
    let r = await run(['still', 'a lighthouse', 'a.png'], { cwd: w.dir, env: p.env });
    assert.equal(r.status, 3, r.stderr); assert.equal(p.calls.length, 0); assert.match(r.stderr, /Manifest/);
    for (const model of ['flux-1-dev', 'flux-2-dev', 'hunyuan']) {
      r = await run(['still', 'x', 'a.png', '--model', model, '--yes'], { cwd: w.dir, env: p.env });
      assert.equal(r.status, 2); assert.match(r.stderr, /model not allowed/);
    }
    assert.equal(p.calls.length, 0);
    r = await run(['still', 'a lighthouse | night', 'a.png', '--ar', '16:9', '--seed', '7', '--yes'], { cwd: w.dir, env: p.env });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), join(w.dir, 'a.png')); assert.equal(core.sniff(readFileSync(join(w.dir, 'a.png'))), 'png');
    // "seed" is not sent for FLUX: Cloudflare refuses it.
    assert.deepEqual(p.calls[0].body, { model: 'flux-1-schnell', prompt: 'a lighthouse | night', n: 1, size: '1344x768' });
    assert.match(r.stderr, /--seed ignored/);
    assert.equal(p.calls[0].url, '/v1/images/generations');
    assert.equal(logRows(w.log).length, 1); assert.match(logRows(w.log)[0], /flux-1-schnell \| Apache-2\.0 \| a lighthouse \\\| night \| a\.png/);
    assert.ok(!(r.stdout + r.stderr).includes(KEY));
    r = await run(['still', 'x', 'my folder’s été/image 1.png', '--yes'], { cwd: w.dir, env: p.env });
    assert.equal(r.status, 0, r.stderr); assert.ok(existsSync(join(w.dir, 'my folder’s été', 'image 1.png')));
    writeFileSync(join(w.dir, 'batch.json'), JSON.stringify({ items: [{ kind: 'still', prompt: 'x', out: 'z.png' }] }));
    const before = p.calls.length;
    r = await run(['plan', 'batch.json'], { cwd: w.dir });
    assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /estimatedUsd: 0/); assert.match(r.stdout, /flux-1-schnell/); assert.equal(p.calls.length, before); assert.ok(!existsSync(join(w.dir, 'z.png')));
    r = await run(['still', 'x', 'a.png', '--yes'], { cwd: w.dir });
    assert.equal(r.status, 3); assert.match(r.stderr, /MEDIA_LLM_BASE_URL/);
  } finally { await p.close(); w.cleanup(); }
});

test('images: MEDIA_LLM_HTTP_HOSTS, unlisted host refused, listed one accepted, malformed entries', async () => {
  // FAKE_HOST stays on this machine without being one of the hosts allowed by default.
  const p = await proxy(), w = world();
  p.env.MEDIA_LLM_BASE_URL = p.env.MEDIA_LLM_BASE_URL.replace('127.0.0.1', FAKE_HOST);
  try {
    const go = hosts => run(['still', 'x', 'a.png', '--yes'], { cwd: w.dir, env: { ...p.env, ...(hosts === undefined ? {} : { MEDIA_LLM_HTTP_HOSTS: hosts }) } });
    for (const hosts of [undefined, 'other-host']) {
      const r = await go(hosts);
      assert.equal(r.status, 3, r.stderr); assert.match(r.stderr, /must use HTTPS/);
    }
    for (const hosts of ['*', '*.internal', 'http://llm.test', 'llm.test:4000', 'llm.test, other', 'a b', 'llm.test,', 'llm.test/v1', 'u@host']) {
      const r = await go(hosts);
      assert.equal(r.status, 3, hosts); assert.match(r.stderr, /MEDIA_LLM_HTTP_HOSTS: entry #\d+ is invalid/);
    }
    assert.equal(p.calls.length, 0);
    const r = await go('other-host,llm.test');
    assert.equal(r.status, 0, r.stderr); assert.equal(p.calls.length, 1);
  } finally { await p.close(); w.cleanup(); }
});

test('images: 401 without key leak, invalid responses write no file, 429 without retry', async () => {
  const p = await proxy(), w = world();
  try {
    let r = await run(['still', '[401]', 'a.png', '--yes'], { cwd: w.dir, env: p.env });
    assert.equal(r.status, 1); assert.ok(!(r.stdout + r.stderr).includes(KEY)); assert.doesNotMatch(r.stdout + r.stderr, /Bearer|invalid key/); assert.match(r.stderr, /HTTP 401/);
    for (const [tag, msg] of [['[text]', /unexpected file type/], ['[empty]', /empty response/], ['[huge]', /too large/]]) {
      r = await run(['still', tag, 'a.png', '--yes'], { cwd: w.dir, env: p.env });
      assert.equal(r.status, 1, tag); assert.match(r.stderr, msg);
    }
    assert.deepEqual(readdirSync(w.dir), [], 'no file written');
    const before = p.calls.length;
    r = await run(['still', '[429]', 'a.png', '--yes'], { cwd: w.dir, env: p.env });
    assert.equal(r.status, 1); assert.match(r.stderr, /quota exhausted, retry after 3600 s/); assert.equal(p.calls.length, before + 1);
    writeFileSync(join(w.dir, 'batch.json'), JSON.stringify({ items: [{ kind: 'still', prompt: '[429]', out: 'a.png' }, { kind: 'still', prompt: 'ok', out: 'b.png' }] }));
    r = await run(['run', 'batch.json', '--yes'], { cwd: w.dir, env: p.env });
    assert.equal(r.status, 1); assert.equal(p.calls.length, before + 2); assert.match(r.stderr, /not attempted/);
  } finally { await p.close(); w.cleanup(); }
});

test('images: partial batch (2 successes out of 3)', async () => {
  const p = await proxy(), w = world();
  try {
    writeFileSync(join(w.dir, 'batch.json'), JSON.stringify({ items: ['one', '[500]', 'three'].map((prompt, i) => ({ kind: 'still', prompt, out: `out/${i}.png` })) }));
    const r = await run(['run', 'batch.json', '--yes'], { cwd: w.dir, env: p.env });
    assert.equal(r.status, 1); assert.deepEqual(readdirSync(join(w.dir, 'out')).sort(), ['0.png', '2.png']); assert.equal(logRows(w.log).length, 2);
    assert.equal(r.stdout.trim().split('\n').length, 2); assert.match(r.stderr, /item 2: /);
  } finally { await p.close(); w.cleanup(); }
});

test('safeDownload: HTTPS, allowlist, redirects, size and type', async () => {
  const w = world();
  try {
    const out = join(w.dir, 'f.png'), opts = { allowHosts: ['ok.example', '.storage.example'], maxBytes: 1000, expect: ['png'] };
    let calls = 0;
    const serve = (buf, headers) => async () => { calls++; return new Response(buf, { headers }); };
    await assert.rejects(core.safeDownload('http://ok.example/a', out, { ...opts, fetchImpl: serve(PNG) }), /HTTPS/);
    await assert.rejects(core.safeDownload('https://bad.example/a', out, { ...opts, fetchImpl: serve(PNG) }), /allowlist/);
    assert.equal(calls, 0);
    await assert.rejects(core.safeDownload('https://ok.example/a', out, { ...opts, fetchImpl: async () => new Response(null, { status: 302, headers: { location: 'https://bad.example/b' } }) }), /allowlist/);
    await assert.rejects(core.safeDownload('https://ok.example/a', out, { ...opts, fetchImpl: serve(Buffer.alloc(2000)) }), /too large/);
    await assert.rejects(core.safeDownload('https://ok.example/a', out, { ...opts, fetchImpl: serve(Buffer.from('<html>not an image</html>')) }), /unexpected/);
    assert.ok(!existsSync(out));
    await core.safeDownload('https://x.storage.example/a', out, { ...opts, fetchImpl: serve(PNG) });
    assert.equal(core.sniff(readFileSync(out)), 'png');
  } finally { w.cleanup(); }
});

// Fake Kaggle CLI: logs its arguments, follows FAKE_MODE (ok, error, quota).
const FAKE_KAGGLE = `import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const a = process.argv.slice(2), log = process.env.FAKE_LOG, mode = process.env.FAKE_MODE || 'ok';
const extra = {};
if (a[0] === 'kernels' && a[1] === 'push') { extra.meta = JSON.parse(readFileSync(join(a[3], 'kernel-metadata.json'), 'utf8')); extra.script = readFileSync(join(a[3], 'run.py'), 'utf8'); }
if (a[0] === 'datasets' && a[1] === 'create') extra.files = JSON.parse(readFileSync(join(a[3], 'dataset-metadata.json'), 'utf8'));
appendFileSync(log, JSON.stringify({ a, ...extra }) + '\\n');
if (a[0] === 'datasets' && a[1] !== 'delete') console.log(a[1] === 'status' ? 'ready' : 'Your private Dataset is being created.');
else if (a[1] === 'delete') { if (mode === 'no-delete') { console.error('invalid choice'); process.exit(2); } }
else if (a[1] === 'push') { if (mode === 'quota') console.log('Kernel push error: Maximum weekly GPU quota of 30.00 hours reached.'); else console.log('Kernel version 1 successfully pushed.'); }
else if (a[1] === 'status') { const n = readFileSync(log, 'utf8').split('\\n').filter(l => l.includes('"kernels","status"')).length;
  console.log(a[2] + ' has status "KernelWorkerStatus.' + (mode === 'error' ? 'ERROR' : n < 2 ? 'RUNNING' : 'COMPLETE') + '"'); if (mode === 'unstable' && n < 2) process.exit(1); }
else if (a[1] === 'output') writeFileSync(join(a[4], 'out.mp4'), Buffer.concat([Buffer.from([0,0,0,24]), Buffer.from('ftypisom0000isom')]));
`;
const FAKE_MODAL_SPY = `import { appendFileSync } from 'node:fs'; appendFileSync(process.env.FAKE_MODAL_LOG, 'call\\n');`;
function kaggleWorld() {
  const w = world();
  const bin = join(w.dir, 'fake-kaggle.mjs'); writeFileSync(bin, FAKE_KAGGLE);
  const modal = join(w.dir, 'fake-modal-spy.mjs'); writeFileSync(modal, FAKE_MODAL_SPY);
  writeFileSync(join(w.dir, 'héad.png'), PNG);
  mkdirSync(join(w.dir, 'my images’ été')); writeFileSync(join(w.dir, 'my images’ été', 'héad 1.png'), PNG);
  const log = join(w.dir, 'kaggle.log'), modalLog = join(w.dir, 'modal.log'); writeFileSync(log, ''); writeFileSync(modalLog, '');
  const vars = { KAGGLE_BIN: bin, KAGGLE_USERNAME: 'alice', KAGGLE_KEY: 'fake-' + 'token'.repeat(3), MODAL_BIN: modal, FAKE_LOG: log, FAKE_MODAL_LOG: modalLog, MEDIA_POLL_MS: '5' };
  return { ...w, vars, calls: () => readFileSync(log, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)), modalCalls: () => readFileSync(modalLog, 'utf8') };
}

test('Kaggle shot: push, wait, output copied, private kernel with GPU', async () => {
  const w = kaggleWorld();
  try {
    let r = await run(['shot', 'the sea', 'héad.png', 'v/hero.mp4'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 3); assert.equal(w.calls().length, 0);
    assert.match(r.stderr, /stay on the Kaggle account/);
    r = await run(['shot', 'the sea "rough"', 'my images’ été/héad 1.png', 'v/hero.mp4', '--dur', '2', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 0, r.stderr); assert.equal(core.sniff(readFileSync(join(w.dir, 'v/hero.mp4'))), 'mp4'); assert.equal(logRows(w.log).length, 1);
    const calls = w.calls();
    assert.deepEqual(calls.map(c => `${c.a[0]} ${c.a[1]}`), ['datasets create', 'datasets status', 'kernels push', 'kernels status', 'kernels status', 'kernels output', 'datasets delete']);
    assert.deepEqual(calls.at(-1).a.slice(2), [calls[0].files.id, '-y']);
    const push = calls[2];
    assert.equal(push.meta.enable_gpu, true); assert.equal(push.meta.is_private, true); assert.match(push.meta.id, /^alice\/studio-premium-/);
    assert.deepEqual(push.meta.dataset_sources, [calls[0].files.id]);
    assert.doesNotMatch(push.script, /__\w+_B64__/);
    const params = JSON.parse(Buffer.from(push.script.match(/PARAMS = json\.loads\(base64\.b64decode\("([^"]+)"/)[1], 'base64').toString());
    assert.deepEqual(params, { prompt: 'the sea "rough"', dur: 2, seed: 0 });
    assert.ok(!(r.stdout + r.stderr).includes(w.vars.KAGGLE_KEY)); assert.equal(w.modalCalls(), '');
  } finally { w.cleanup(); }
});

test('Kaggle shot: kernel failure and exhausted quota, no switch to Modal', async () => {
  const w = kaggleWorld();
  try {
    let r = await run(['shot', 'x', 'héad.png', 'h.mp4', '--yes'], { cwd: w.dir, env: { ...w.vars, FAKE_MODE: 'error' } });
    assert.equal(r.status, 1); assert.match(r.stderr, /the kernel failed/);
    const left = () => `${w.calls().filter(c => c.a[1] === 'create').at(-1).files.id.split('/')[1]} may remain on the account: delete it by hand`;
    assert.ok(r.stderr.includes(left()), r.stderr);
    r = await run(['shot', 'x', 'héad.png', 'h.mp4', '--yes'], { cwd: w.dir, env: { ...w.vars, FAKE_MODE: 'quota' } });
    assert.equal(r.status, 1); assert.match(r.stderr, /Kaggle quota exhausted/); assert.doesNotMatch(r.stderr, /30\.00/);
    assert.ok(r.stderr.includes(left()), r.stderr);
    assert.equal(w.modalCalls(), ''); assert.ok(!existsSync(join(w.dir, 'h.mp4')));
    r = await run(['shot', 'x', 'missing.png', 'h.mp4', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 2);
    r = await run(['shot', 'x', 'héad.png', 'h.mp4', '--yes'], { cwd: w.dir, env: { ...w.vars, KAGGLE_KEY: '' } });
    assert.equal(r.status, 3); assert.match(r.stderr, /KAGGLE_KEY/);
  } finally { w.cleanup(); }
});

test('Kaggle shot: dataset cannot be deleted, the video is still delivered and the message says so', async () => {
  const w = kaggleWorld();
  try {
    const r = await run(['shot', 'x', 'héad.png', 'h.mp4', '--yes'], { cwd: w.dir, env: { ...w.vars, FAKE_MODE: 'no-delete' } });
    assert.equal(r.status, 0, r.stderr); assert.ok(existsSync(join(w.dir, 'h.mp4'))); assert.match(r.stderr, /delete it by hand/);
  } finally { w.cleanup(); }
});

test('Kaggle shot: a failed status read does not abandon the kernel', async () => {
  const w = kaggleWorld();
  try {
    const r = await run(['shot', 'x', 'héad.png', 'h.mp4', '--yes'], { cwd: w.dir, env: { ...w.vars, FAKE_MODE: 'unstable' } });
    assert.equal(r.status, 0, r.stderr); assert.ok(existsSync(join(w.dir, 'h.mp4')));
  } finally { w.cleanup(); }
});
test('Kaggle run.py: pinned revision, safetensors, no remote code; locked dependencies', () => {
  const py = readFileSync(join(SKILL, 'kaggle/wan22/run.py'), 'utf8');
  // Real test on T4: tiled VAE broken, text encoder to remove, VAE to move off the GPU during denoising.
  assert.doesNotMatch(py, /enable_tiling\(\)/); assert.match(py, /pipe\.text_encoder = None/); assert.match(py, /register_forward_pre_hook\(free_vae\)/); assert.match(py, /torch\.no_grad\(\)/);
  assert.match(py, /REVISION = "[0-9a-f]{40}"/); assert.match(py, /revision=REVISION/); assert.match(py, /use_safetensors=True/); assert.doesNotMatch(py, /trust_remote_code\s*=\s*True/);
  const req = readFileSync(join(SKILL, 'kaggle/wan22/requirements.lock.txt'), 'utf8').split('\n').filter(l => l && !l.startsWith('#'));
  for (const l of req) assert.match(l, /^[\w.-]+==[\w.]+$/);
});

// Fake Modal CLI: writes a GLB (or MP4) at the --out location, or fails with FAKE_MODE=error.
const FAKE_MODAL = `import { appendFileSync, writeFileSync } from 'node:fs';
const a = process.argv.slice(2); appendFileSync(process.env.FAKE_MODAL_LOG, JSON.stringify(a) + '\\n');
if (process.env.FAKE_MODE === 'error') { console.error('boom secret-token'); process.exit(1); }
const out = a[a.indexOf('--out') + 1];
if (out.endsWith('.png')) { writeFileSync(out, Buffer.from('${PNG.toString('base64')}', 'base64')); process.exit(0); }
const map = a.indexOf('--speedmap');
if (map >= 0) writeFileSync(a[map + 1], process.env.FAKE_MODE === 'badmap' ? '{"fps":16,"frames":3,"u":[0,0.8,0.5]}' : '{"fps":16,"frames":3,"u":[0,0.25,1]}');
writeFileSync(out, out.endsWith('.glb') ? Buffer.concat([Buffer.from('glTF'), Buffer.alloc(16)]) : Buffer.concat([Buffer.from([0,0,0,24]), Buffer.from('ftypisom0000isom')]));
`;
function modalWorld() {
  const w = world();
  const bin = join(w.dir, 'fake-modal.mjs'); writeFileSync(bin, FAKE_MODAL);
  writeFileSync(join(w.dir, 'object.png'), PNG); // 1x1 RGBA PNG (colour type 6)
  const log = join(w.dir, 'modal.log'); writeFileSync(log, '');
  const ledger = join(w.dir, '.cache/studio-premium/modal-ledger.json');
  const vars = { MODAL_BIN: bin, MODAL_TOKEN_ID: 'ak-fake', MODAL_TOKEN_SECRET: 'as-fakemodaltoken', FAKE_MODAL_LOG: log };
  return { ...w, vars, ledger, calls: () => readFileSync(log, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)), spent: () => JSON.parse(readFileSync(ledger, 'utf8')) };
}

test('mesh: without --yes, verified success and spend ledger, opaque background refused', async () => {
  const w = modalWorld();
  try {
    let r = await run(['mesh', 'object.png', 'o.glb'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 3); assert.match(r.stderr, /estimatedUsd: 0\.5093/); assert.equal(w.calls().length, 0);
    r = await run(['mesh', 'object.png', 'o.glb', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 0, r.stderr); assert.equal(core.sniff(readFileSync(join(w.dir, 'o.glb'))), 'glb');
    assert.equal(w.spent().spentUsd, 0.5093); assert.equal(w.spent().month, new Date().toISOString().slice(0, 7));
    assert.match(w.calls()[0][1], /trellis_app\.py::main$/); assert.match(logRows(w.log)[0], /trellis\.2-4b \| MIT/);
    for (const color of [2, 6]) {
      writeFileSync(join(w.dir, 'opaque.png'), png({ color }));
      r = await run(['mesh', 'opaque.png', 'p.glb', '--yes'], { cwd: w.dir, env: w.vars });
      assert.equal(r.status, 2, `colour ${color}`); assert.match(r.stderr, /cut out the image first/); assert.equal(w.calls().length, 1);
    }
    mkdirSync(join(w.dir, 'my objects’ été')); writeFileSync(join(w.dir, 'my objects’ été', 'object 1.png'), png({ alpha: 0 }));
    r = await run(['mesh', 'my objects’ été/object 1.png', 'q.glb', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 0, r.stderr); const args = w.calls()[1]; assert.equal(args[args.indexOf('--image') + 1], join(w.dir, 'my objects’ été', 'object 1.png'));
  } finally { w.cleanup(); }
});

test('Modal cap: refusal without a call (alone or in a batch), failure charged, provider output hidden', async () => {
  const w = modalWorld();
  try {
    let r = await run(['mesh', 'object.png', 'o.glb', '--yes'], { cwd: w.dir, env: { ...w.vars, MODAL_MONTHLY_CREDIT_USD: '0.1' } });
    assert.equal(r.status, 3); assert.match(r.stderr, /Modal cap reached/); assert.equal(w.calls().length, 0);
    writeFileSync(join(w.dir, 'batch.json'), JSON.stringify({ items: [1, 2].map(i => ({ kind: 'mesh', ref: 'object.png', out: `${i}.glb` })) }));
    r = await run(['run', 'batch.json', '--yes'], { cwd: w.dir, env: { ...w.vars, MODAL_MONTHLY_CREDIT_USD: '0.6' } });
    assert.equal(r.status, 3); assert.equal(w.calls().length, 0, 'the whole batch exceeds: no call');
    r = await run(['mesh', 'object.png', 'o.glb', '--yes'], { cwd: w.dir, env: { ...w.vars, FAKE_MODE: 'error' } });
    assert.equal(r.status, 1); assert.doesNotMatch(r.stderr, /boom|secret-token/); assert.equal(w.spent().spentUsd, 0.5093);
  } finally { w.cleanup(); }
});

test('Modal ledger: reset on month change, unreadable ledger refused', async () => {
  const w = modalWorld();
  try {
    mkdirSync(join(w.dir, '.cache/studio-premium'), { recursive: true });
    writeFileSync(w.ledger, JSON.stringify({ month: '2000-01', spentUsd: 29.99, entries: [] }));
    assert.deepEqual(core.modalBudget({ ledger: w.ledger, creditUsd: 30 }), { spentUsd: 0, remainingUsd: 30 });
    let r = await run(['mesh', 'object.png', 'o.glb', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 0, r.stderr); assert.equal(w.spent().spentUsd, 0.5093);
    writeFileSync(w.ledger, '{broken');
    r = await run(['mesh', 'object.png', 'o.glb', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 3); assert.match(r.stderr, /unreadable/); assert.equal(w.calls().length, 1);
  } finally { w.cleanup(); }
});

test('shot --provider modal: calls wan_app.py and charges; pinned Modal apps, with a timeout equal to the estimate', async () => {
  const w = modalWorld();
  try {
    const r = await run(['shot', 'the sea', 'object.png', 'h.mp4', '--provider', 'modal', '--yes'], { cwd: w.dir, env: w.vars });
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

test('edit: references required (1 to 4), sent to Modal at the requested ratio', async () => {
  const w = modalWorld();
  try {
    for (const refs of [[], ['--ref', 'object.png', '--ref', 'object.png', '--ref', 'object.png', '--ref', 'object.png', '--ref', 'object.png']]) {
      const r = await run(['edit', 'x', 'e.png', ...refs, '--yes'], { cwd: w.dir, env: w.vars });
      assert.equal(r.status, 2, r.stderr); assert.match(r.stderr, /1 to 4/);
    }
    let r = await run(['edit', 'same subject', 'e.png', '--ref', 'missing.png', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 2, r.stderr); assert.equal(w.calls().length, 0);
    mkdirSync(join(w.dir, 'my refs’ été')); writeFileSync(join(w.dir, 'my refs’ été', 'b 2.png'), PNG);
    r = await run(['edit', 'same subject', 'e.png', '--ref', 'object.png', '--ref', 'my refs’ été/b 2.png'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 3); assert.match(r.stderr, /b 2\.png/); assert.match(r.stderr, new RegExp(`estimatedUsd: ${String(core.estimateUsd('edit')).replace('.', '\\.')}`));
    r = await run(['edit', 'same subject', 'e.png', '--ref', 'object.png', '--ref', 'my refs’ été/b 2.png', '--ar', '16:9', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 0, r.stderr); assert.equal(core.sniff(readFileSync(join(w.dir, 'e.png'))), 'png');
    const args = w.calls()[0], arg = n => args[args.indexOf(n) + 1];
    assert.match(args[1], /qwen_edit_app\.py::main$/);
    assert.deepEqual(JSON.parse(arg('--images')), [join(w.dir, 'object.png'), join(w.dir, 'my refs’ été', 'b 2.png')]);
    assert.equal(arg('--width'), '1344'); assert.equal(arg('--height'), '768');
    assert.equal(w.spent().spentUsd, core.estimateUsd('edit')); assert.match(logRows(w.log)[0], /qwen-image-edit-2511 \| Apache-2\.0/);
  } finally { w.cleanup(); }
});

test('film: end image required, cap, mp4 and speed map verified', async () => {
  const w = modalWorld();
  try {
    let r = await run(['film', 'x', 'object.png', 'f.mp4', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 2, r.stderr);
    r = await run(['film', 'x', 'object.png', 'missing.png', 'f.mp4', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 2, r.stderr); assert.match(r.stderr, /missing\.png/);
    r = await run(['film', 'x', 'object.png', 'object.png', 'f.mp4', '--res', '1080p', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 2);
    r = await run(['film', 'x', 'object.png', 'object.png', 'f.mp4', '--yes'], { cwd: w.dir, env: { ...w.vars, MODAL_MONTHLY_CREDIT_USD: '1' } });
    assert.equal(r.status, 3); assert.match(r.stderr, /Modal cap reached/); assert.equal(w.calls().length, 0);
    r = await run(['film', 'tracking shot', 'object.png', 'object.png', 'v/hero.mp4', '--dur', '5', '--res', '720p', '--yes'], { cwd: w.dir, env: w.vars });
    assert.equal(r.status, 0, r.stderr); assert.equal(core.sniff(readFileSync(join(w.dir, 'v/hero.mp4'))), 'mp4');
    const map = JSON.parse(readFileSync(join(w.dir, 'v/hero.speedmap.json'), 'utf8'));
    assert.equal(map.u.length, map.frames); assert.equal(map.u[0], 0); assert.equal(map.u.at(-1), 1);
    assert.ok(map.u.every((v, i) => v >= 0 && v <= 1 && (i === 0 || v >= map.u[i - 1])));
    assert.match(w.calls()[0][1], /wan_flf2v_app\.py::main$/); assert.equal(w.spent().spentUsd, core.estimateUsd('film'));
    r = await run(['film', 'x', 'object.png', 'object.png', 'g.mp4', '--yes'], { cwd: w.dir, env: { ...w.vars, FAKE_MODE: 'badmap' } });
    assert.equal(r.status, 1); assert.match(r.stderr, /invalid speed map/); assert.ok(!existsSync(join(w.dir, 'g.mp4')) && !existsSync(join(w.dir, 'g.speedmap.json')));
  } finally { w.cleanup(); }
});

test('edit and film apps: pinned revisions, safetensors, no remote code, GPU, memory and timeout equal to the estimate', () => {
  for (const [file, kind, repo] of [['qwen_edit_app.py', 'edit', 'Qwen/Qwen-Image-Edit-2511'], ['wan_flf2v_app.py', 'film', 'Wan-AI/Wan2.2-I2V-A14B-Diffusers']]) {
    const py = readFileSync(join(SKILL, 'modal', file), 'utf8'), e = core.ESTIMATES[kind];
    assert.ok(py.includes(`REPO = "${repo}"`), file); assert.match(py, /REVISION = "[0-9a-f]{40}"/); assert.match(py, /revision=REVISION/);
    assert.match(py, /use_safetensors=True/); assert.doesNotMatch(py, /trust_remote_code\s*=\s*True/); assert.match(py, /retries=0/);
    assert.ok(py.includes(`gpu="${e.gpu}", memory=${e.memoryGiB * 1024}, timeout=${e.seconds},`), file);
  }
  assert.match(readFileSync(join(SKILL, 'modal/wan_flf2v_app.py'), 'utf8'), /last_image=last/);
  assert.match(readFileSync(join(SKILL, 'modal/requirements.lock.txt'), 'utf8'), /^diffusers==0\.37\.0$/m);
});

test('FLUX with --ar 16:9: the log gives the actual size and the advised cropping', async () => {
  const head = Buffer.from(PNG); head.writeUInt32BE(1024, 16); head.writeUInt32BE(1024, 20);
  const server = http.createServer((req, res) => { req.resume(); req.on('end', () => res.end(JSON.stringify({ data: [{ b64_json: head.toString('base64') }] }))); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const w = world();
  const env = { MEDIA_LLM_BASE_URL: `http://127.0.0.1:${server.address().port}/v1`, MEDIA_LLM_KEY: KEY };
  try {
    let r = await run(['still', 'x', 'a.png', '--ar', '16:9', '--yes'], { cwd: w.dir, env });
    assert.equal(r.status, 0, r.stderr); assert.match(r.stderr, /edit --ref/);
    assert.match(logRows(w.log)[0], /a\.png \(actual size 1024×1024, not 16:9; CSS cropping: aspect-ratio: 16 \/ 9; object-fit: cover; object-position: center\)/);
    r = await run(['still', 'x', 'b.png', '--yes'], { cwd: w.dir, env });
    assert.equal(r.status, 0, r.stderr); assert.doesNotMatch(logRows(w.log)[1], /cropping/);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 3, 0, 5, 0x40, 3, 0, 0, 0, 0]);
    assert.deepEqual(core.imageSize(jpeg), { width: 1344, height: 768 }); assert.equal(core.formatNote(jpeg, '16:9'), '');
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)); w.cleanup(); }
});
