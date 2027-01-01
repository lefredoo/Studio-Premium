#!/usr/bin/env node
// serve.mjs: local static server to check a page (film included). No dependency, nothing is written.
//   node serve.mjs [folder] [--port 4173]
// Listens on 127.0.0.1 and ::1 only; Range requests (206, 416); no directory listing.
// Refused: "..", hidden files and folders, links leading out of the folder, non-local Host header.
import { createServer } from 'node:http';
import { createReadStream, realpathSync, statSync } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { extname, join, relative, resolve, sep, isAbsolute } from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';

const USAGE = 'usage: serve.mjs [folder] [--port 4173]';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.otf': 'font/otf', '.wasm': 'application/wasm', '.pdf': 'application/pdf', '.glb': 'model/gltf-binary', '.webmanifest': 'application/manifest+json',
};
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

// Range "bytes=a-b", "a-" or "-n". null: header ignored (full response); false: outside the file (416).
export function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!m || (!m[1] && !m[2])) return null;
  if (!m[1]) return Number(m[2]) && size ? { start: Math.max(0, size - Number(m[2])), end: size - 1 } : false;
  const start = Number(m[1]), end = m[2] ? Number(m[2]) : size - 1;
  if (m[2] && end < start) return null;
  return start < size ? { start, end: Math.min(end, size - 1) } : false;
}

const hidden = parts => parts.some(p => p.startsWith('.'));
const send = (res, status, headers = {}) => { res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...headers }); res.end(`${status}\n`); };

async function handle(root, req, res) {
  if (!LOCAL_HOST.test(req.headers.host ?? '')) return send(res, 403);
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { Allow: 'GET, HEAD' });
  // The raw path is checked before any normalization, which would erase "..".
  const raw = req.url.split(/[?#]/)[0];
  let path;
  try { path = decodeURIComponent(raw); } catch { return send(res, 400); }
  if (!path.startsWith('/') || path.includes('\0')) return send(res, 400);
  const parts = path.split(/[/\\]/).filter(Boolean);
  if (parts.includes('..')) return send(res, 403);
  // ":" denotes a stream or a drive on Windows.
  if (hidden(parts) || parts.some(p => p.includes(':'))) return send(res, 404);
  // Real file, links resolved: it must stay inside the served folder and outside hidden folders.
  const inside = async candidate => {
    const real = await realpath(candidate);
    const rel = relative(root, real);
    return !isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`) && !hidden(rel.split(sep)) ? real : null;
  };
  let file = await inside(join(root, ...parts));
  if (!file) return send(res, 404);
  let info = await stat(file);
  if (info.isDirectory()) {
    // Without the trailing slash, the page's relative links would be wrong. The target is rebuilt: never "//host".
    if (!raw.endsWith('/')) return send(res, 301, { Location: `/${parts.map(encodeURIComponent).join('/')}/` });
    file = await inside(join(file, 'index.html'));
    if (!file) return send(res, 404);
    info = await stat(file);
  }
  if (!info.isFile()) return send(res, 404);
  const headers = { 'Content-Type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  const range = req.method === 'GET' ? parseRange(req.headers.range, info.size) : null;
  if (range === false) return send(res, 416, { 'Content-Range': `bytes */${info.size}` });
  if (range) headers['Content-Range'] = `bytes ${range.start}-${range.end}/${info.size}`;
  headers['Content-Length'] = range ? range.end - range.start + 1 : info.size;
  res.writeHead(range ? 206 : 200, headers);
  if (req.method === 'HEAD') return res.end();
  // Browsers often abort a video request: pipeline closes the file without bringing the server down.
  pipeline(createReadStream(file, range ?? {}), res, () => {});
}

const listen = (handler, port, host) => new Promise((done, failed) => {
  const server = createServer(handler);
  server.once('error', failed);
  server.listen(port, host, () => { server.off('error', failed); done(server); });
});

export async function serve(dir = '.', port = 0) {
  const root = await realpath(resolve(dir));
  const handler = (req, res) => { handle(root, req, res).catch(() => { if (res.headersSent) res.destroy(); else send(res, 404); }); };
  const servers = [await listen(handler, port, '127.0.0.1')];
  const actual = servers[0].address().port;
  const warnings = [];
  try { servers.push(await listen(handler, actual, '::1')); }
  catch (e) {
    // Machine without IPv6: carry on with IPv4. A port already taken on ::1 is still an error.
    if (e.code !== 'EADDRNOTAVAIL' && e.code !== 'EAFNOSUPPORT') { servers[0].close(); throw e; }
    warnings.push('::1 unavailable on this machine: listening on 127.0.0.1 only');
  }
  const close = () => Promise.all(servers.map(s => new Promise(done => { s.close(done); s.closeAllConnections(); })));
  return { port: actual, root, warnings, close };
}

export async function main(argv = process.argv.slice(2)) {
  let dir, port = 4173;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--port') port = Number(argv[++i]);
    else if (!argv[i].startsWith('-') && dir === undefined) dir = argv[i];
    else { console.error(`unknown argument: ${argv[i]}\n${USAGE}`); return 2; }
  }
  if (!Number.isInteger(port) || port < 0 || port > 65535) { console.error(`--port: from 0 to 65535\n${USAGE}`); return 2; }
  try { if (!statSync(dir ?? '.').isDirectory()) throw new Error(); } catch { console.error(`folder not found: ${dir}\n${USAGE}`); return 2; }
  const server = await serve(dir ?? '.', port);
  for (const w of server.warnings) console.error(w);
  console.log(`serving ${server.root} on http://127.0.0.1:${server.port}/ (Ctrl+C to stop)`);
  return 0;
}

// Real paths on both sides: the script may be run through a junction or a link.
const isMain = () => {
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
};
if (isMain()) {
  main().then(code => { process.exitCode = code; }, e => { console.error(`serve: ${String(e.message ?? e).split('\n')[0]}`); process.exitCode = 1; });
}
