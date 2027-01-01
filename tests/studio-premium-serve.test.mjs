// studio-premium-serve.test.mjs: serve.mjs, on a free port of 127.0.0.1 and ::1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const SERVE = resolve('skills/studio-premium/scripts/serve.mjs');
const { serve, parseRange } = await import(pathToFileURL(SERVE).href);

// The path is sent as is: http.request does not normalize "..".
const get = (port, path, { headers = {}, method = 'GET', host = '127.0.0.1' } = {}) => new Promise((done, failed) => {
  const req = request({ host, port, path, method, headers, agent: false }, res => {
    const chunks = [];
    res.on('data', c => chunks.push(c));
    res.on('end', () => done({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
  });
  req.on('error', failed);
  req.end();
});

async function world(run) {
  const base = mkdtempSync(join(tmpdir(), 'srv-'));
  const site = join(base, 'site');
  mkdirSync(join(site, 'sub folder'), { recursive: true }); mkdirSync(join(site, 'empty')); mkdirSync(join(site, '.cache'));
  mkdirSync(join(base, 'outside'));
  writeFileSync(join(site, 'index.html'), '<h1>ok</h1>'); writeFileSync(join(site, 'sub folder', 'index.html'), 'sub');
  writeFileSync(join(site, 'film.mp4'), '0123456789'); writeFileSync(join(site, '.env'), 'secret'); writeFileSync(join(site, '.cache', 'x.txt'), 'secret');
  writeFileSync(join(base, 'outside', 'secret.txt'), 'secret');
  // A junction needs no special right on Windows; elsewhere the type is ignored and a symlink is made.
  symlinkSync(join(base, 'outside'), join(site, 'exit'), 'junction');
  symlinkSync(join(site, '.cache'), join(site, 'alias'), 'junction');
  const server = await serve(site, 0);
  try { await run(server, site); }
  finally { await server.close(); rmSync(base, { recursive: true, force: true }); }
}

test('127.0.0.1 and ::1, MIME types, index, HEAD, no listing', () => world(async ({ port, warnings }) => {
  const home = await get(port, '/?v=2');
  assert.equal(home.status, 200); assert.equal(home.body, '<h1>ok</h1>'); assert.equal(home.headers['content-type'], 'text/html; charset=utf-8');
  if (!warnings.length) assert.equal((await get(port, '/', { host: '::1', headers: { Host: `[::1]:${port}` } })).status, 200);
  const film = await get(port, '/film.mp4', { method: 'HEAD' });
  assert.equal(film.headers['content-type'], 'video/mp4'); assert.equal(film.headers['content-length'], '10'); assert.equal(film.headers['accept-ranges'], 'bytes'); assert.equal(film.body, '');
  const moved = await get(port, '/sub%20folder');
  assert.equal(moved.status, 301); assert.equal(moved.headers.location, '/sub%20folder/');
  assert.equal((await get(port, '/sub%20folder/')).body, 'sub');
  assert.equal((await get(port, '/empty/')).status, 404);
  assert.equal((await get(port, '/missing.txt')).status, 404);
  assert.equal((await get(port, '/', { method: 'POST' })).status, 405);
}));

test('Range: 206 on a range, an open start or the end of the file; 416 outside the file', () => world(async ({ port }) => {
  for (const [range, body, contentRange] of [['bytes=2-4', '234', 'bytes 2-4/10'], ['bytes=7-', '789', 'bytes 7-9/10'], ['bytes=-3', '789', 'bytes 7-9/10'], ['bytes=8-99', '89', 'bytes 8-9/10']]) {
    const r = await get(port, '/film.mp4', { headers: { Range: range } });
    assert.equal(r.status, 206, range); assert.equal(r.body, body); assert.equal(r.headers['content-range'], contentRange); assert.equal(r.headers['content-length'], String(body.length));
  }
  for (const range of ['bytes=10-', 'bytes=-0']) {
    const r = await get(port, '/film.mp4', { headers: { Range: range } });
    assert.equal(r.status, 416, range); assert.equal(r.headers['content-range'], 'bytes */10');
  }
  assert.equal((await get(port, '/film.mp4', { headers: { Range: 'bytes=4-2' } })).status, 200);
  assert.equal(parseRange('bytes=0-0,2-3', 10), null); assert.equal(parseRange('bytes=0-', 0), false);
}));

test('refusals: "..", hidden files, outgoing links, non-local Host', () => world(async ({ port }) => {
  for (const path of ['/../outside/secret.txt', '/%2e%2e/outside/secret.txt', '/sub%20folder/..%2f..%2foutside/secret.txt', '/..%5coutside%5csecret.txt', '/.env', '/.cache/x.txt', '/alias/x.txt', '/exit/secret.txt', '/exit/', '/film.mp4::$DATA', '/%ZZ', '/%00']) {
    const r = await get(port, path);
    assert.ok([400, 403, 404].includes(r.status), `${path} : ${r.status}`); assert.doesNotMatch(r.body, /secret/);
  }
  for (const host of ['example.com', `localhost.example.com:${port}`, `127.0.0.1.example.com`]) assert.equal((await get(port, '/', { headers: { Host: host } })).status, 403, host);
  assert.equal((await get(port, '/', { headers: { Host: `localhost:${port}` } })).status, 200);
}));

test('serve and film-check run through a junction: the program executes', () => {
  const base = mkdtempSync(join(tmpdir(), 'srv-'));
  try {
    const link = join(base, 'link');
    symlinkSync(dirname(SERVE), link, 'junction');
    for (const [script, message] of [['serve.mjs', /unknown argument/], ['film-check.mjs', /unknown option/]]) {
      const r = spawnSync(process.execPath, [join(link, script), '--bogus'], { encoding: 'utf8', timeout: 20000 });
      assert.equal(r.status, 2, script); assert.match(r.stderr, message);
    }
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test('command line: missing folder, invalid port or option, exit code 2', () => {
  for (const args of [['missing-folder-xyz'], ['--port', 'abc'], ['--port', '70000'], ['--bogus']]) {
    const r = spawnSync(process.execPath, [SERVE, ...args], { encoding: 'utf8', timeout: 20000 });
    assert.equal(r.status, 2, args.join(' '));
  }
});
