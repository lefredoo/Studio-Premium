#!/usr/bin/env node
// serve.mjs : serveur statique local pour vérifier une page (film compris). Aucune dépendance, rien n'est écrit.
//   node serve.mjs [dossier] [--port 4173]
// Écoute sur 127.0.0.1 et ::1 seulement ; requêtes Range (206, 416) ; pas de listing de dossier.
// Refusés : « .. », fichiers et dossiers cachés, liens qui sortent du dossier, en-tête Host non local.
import { createServer } from 'node:http';
import { createReadStream, realpathSync, statSync } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { extname, join, relative, resolve, sep, isAbsolute } from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';

const USAGE = 'usage : serve.mjs [dossier] [--port 4173]';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.otf': 'font/otf', '.wasm': 'application/wasm', '.pdf': 'application/pdf', '.glb': 'model/gltf-binary', '.webmanifest': 'application/manifest+json',
};
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

// Plage « bytes=a-b », « a- » ou « -n ». null : en-tête ignoré (réponse complète) ; false : hors du fichier (416).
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
  // Le chemin brut est contrôlé avant toute normalisation, qui effacerait les « .. ».
  const raw = req.url.split(/[?#]/)[0];
  let path;
  try { path = decodeURIComponent(raw); } catch { return send(res, 400); }
  if (!path.startsWith('/') || path.includes('\0')) return send(res, 400);
  const parts = path.split(/[/\\]/).filter(Boolean);
  if (parts.includes('..')) return send(res, 403);
  // « : » désigne un flux ou un lecteur sous Windows.
  if (hidden(parts) || parts.some(p => p.includes(':'))) return send(res, 404);
  // Fichier réel, liens résolus : il doit rester dans le dossier servi et hors des dossiers cachés.
  const inside = async candidate => {
    const real = await realpath(candidate);
    const rel = relative(root, real);
    return !isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`) && !hidden(rel.split(sep)) ? real : null;
  };
  let file = await inside(join(root, ...parts));
  if (!file) return send(res, 404);
  let info = await stat(file);
  if (info.isDirectory()) {
    // Sans la barre finale, les liens relatifs de la page seraient faux. La cible est reconstruite : jamais « //hôte ».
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
  // Le navigateur coupe souvent une requête vidéo : pipeline ferme le fichier sans faire tomber le serveur.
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
    // Machine sans IPv6 : on continue en IPv4. Un port déjà pris sur ::1 reste une erreur.
    if (e.code !== 'EADDRNOTAVAIL' && e.code !== 'EAFNOSUPPORT') { servers[0].close(); throw e; }
    warnings.push('::1 indisponible sur cette machine : écoute sur 127.0.0.1 seulement');
  }
  const close = () => Promise.all(servers.map(s => new Promise(done => { s.close(done); s.closeAllConnections(); })));
  return { port: actual, root, warnings, close };
}

export async function main(argv = process.argv.slice(2)) {
  let dir, port = 4173;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--port') port = Number(argv[++i]);
    else if (!argv[i].startsWith('-') && dir === undefined) dir = argv[i];
    else { console.error(`argument inconnu : ${argv[i]}\n${USAGE}`); return 2; }
  }
  if (!Number.isInteger(port) || port < 0 || port > 65535) { console.error(`--port : de 0 à 65535\n${USAGE}`); return 2; }
  try { if (!statSync(dir ?? '.').isDirectory()) throw new Error(); } catch { console.error(`dossier introuvable : ${dir}\n${USAGE}`); return 2; }
  const server = await serve(dir ?? '.', port);
  for (const w of server.warnings) console.error(w);
  console.log(`${server.root} servi sur http://127.0.0.1:${server.port}/ (Ctrl+C pour arrêter)`);
  return 0;
}

// Chemins réels des deux côtés : le script peut être lancé à travers une jonction ou un lien.
const isMain = () => {
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
};
if (isMain()) {
  main().then(code => { process.exitCode = code; }, e => { console.error(`serve : ${String(e.message ?? e).split('\n')[0]}`); process.exitCode = 1; });
}
