#!/usr/bin/env node
// inspire.mjs : captures ciblées des galeries publiques et des références précises, et squelette du rapport d'inspiration du skill studio-premium.
//   node inspire.mjs --kind vitrine|dashboard --topic "<sujet>" [--out <rapport.md>] [--shots .audit/inspiration] [--max 8] [--source <id>]… [--ref <url>]… [--dry-run]
// Galeries : seules les sources de sources.json sont visitées ; « mcp » et « manual » sont listées sans être ouvertes.
// --ref : page précise en https public (ni IP, ni hôte local, ni identifiants, ni Mobbin), revérifiée après redirection.
// Réseau : chaque requête, et chaque saut de redirection, est revérifié avant d'être demandé : https public, pas Mobbin,
//         et aucune adresse DNS locale, privée, link-local ou CGNAT/tailnet. WebSockets et service workers sont bloqués.
//         Non couvert : le DNS rebinding (le nom change d'adresse entre notre résolution et la requête du navigateur).
//         Avec --ref et sans --source, aucune galerie n'est ajoutée.
// --out : par défaut docs/design/inspiration-AAAA-MM-JJ-<kind>[-refs].md (-refs si --ref sans --source).
// Prérequis des captures : playwright dans le projet courant (rien n'est installé par ce script).
// Codes : 0 succès (avertissement si une partie des captures échoue), 1 toutes les captures en échec, 2 usage ou source refusée, 3 Playwright absent.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { lookup } from 'node:dns/promises';
import { BlockList, isIPv6 } from 'node:net';
import { pathToFileURL } from 'node:url';

const MAX_SHOTS = 8;
const USAGE = 'usage : inspire.mjs --kind vitrine|dashboard --topic "<sujet>" [--out <rapport.md>] [--shots .audit/inspiration] [--max 8] [--source <id>]… [--ref <url>]… [--dry-run]';
const INSTALL = 'Playwright introuvable dans le projet. Installer : npm i -D playwright puis npx playwright install chromium';
// Sans --source : quelques galeries seulement. Dribbble et Behance restent sur demande explicite.
const DEFAULTS = { vitrine: ['godly', 'awwwards', 'kombai'], dashboard: ['shadcn-blocks', 'kombai', 'saasframe'] };
const SOURCES = JSON.parse(readFileSync(new URL('./sources.json', import.meta.url), 'utf8'));
const hostOf = s => new URL(s.url).hostname.replace(/^www\./, '');
const BLOCKED_HOSTS = SOURCES.filter(s => s.blocked).map(hostOf);
const isBlocked = url => { const h = new URL(url).hostname.replace(/\.+$/, ''); return BLOCKED_HOSTS.some(b => h === b || h.endsWith(`.${b}`)); };
const today = () => new Date().toISOString().slice(0, 10);

function fail(message, code = 2) { process.stderr.write(message + '\n'); process.exit(code); }

// Référence précise : https public seulement. Le message ne répète jamais l'URL (elle peut porter un secret).
function checkRef(raw) {
  let u;
  try { u = new URL(raw); } catch { return { error: 'URL invalide' }; }
  if (u.protocol !== 'https:') return { error: 'https seulement' };
  if (u.username || u.password) return { error: 'identifiants dans l\'URL' };
  const host = u.hostname.replace(/\.+$/, '');
  if (host.startsWith('[') || /^\d+(\.\d+){3}$/.test(host)) return { error: 'adresse IP' };
  if (!host.includes('.') || /\.(localhost|local|internal|lan|home\.arpa)$/.test(host)) return { error: 'hôte local' };
  u.hostname = host;
  if (isBlocked(u.href)) return { error: 'Mobbin (CGU)' };
  return { url: u.href, host };
}

// Adresses jamais jointes. BlockList applique aussi les plages IPv4 aux adresses « ::ffff:a.b.c.d ».
const PRIVATE = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3]]) PRIVATE.addSubnet(net, bits, 'ipv4'); // ip-voulue : plages publiques de la norme
for (const [net, bits] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) PRIVATE.addSubnet(net, bits, 'ipv6');

const resolved = new Map();
async function addressError(host) {
  try {
    const addresses = await lookup(host, { all: true });
    if (!addresses.length) return 'résolution DNS impossible';
    return addresses.some(({ address }) => PRIVATE.check(address.replace(/%.*$/, ''), isIPv6(address) ? 'ipv6' : 'ipv4')) ? 'adresse locale ou privée (DNS)' : null;
  } catch { return 'résolution DNS impossible'; }
}
// Motif de refus d'une URL à demander, ou null.
async function refusal(url) {
  const r = checkRef(url);
  if (r.error) return r.error;
  if (!resolved.has(r.host)) resolved.set(r.host, addressError(r.host));
  return resolved.get(r.host);
}

const REDIRECTS = [301, 302, 303, 307, 308];
const MAX_HOPS = 10;

// Le navigateur suit les redirections sans repasser par route() : elles sont lues une à une (maxRedirects: 0).
// La navigation principale est relancée par capture() (l'URL affichée reste juste) ; le reste est suivi ici.
async function guard(route, page, nav) {
  const request = route.request();
  let main = false;
  try { main = request.isNavigationRequest() && request.frame() === page?.mainFrame(); } catch { /* fenêtre sans cadre */ }
  const refuse = reason => { if (main) nav.refused = reason; return route.abort(); };
  let url = request.url();
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    const reason = await refusal(url);
    if (reason) return refuse(reason);
    // Une sous-ressource ou une iframe redirigée est rendue sous son URL d'origine : ses chemins relatifs peuvent casser dans une capture --ref.
    const response = await route.fetch({ url, maxRedirects: 0 });
    const location = REDIRECTS.includes(response.status()) ? response.headers().location : undefined;
    if (!location) return route.fulfill({ response });
    if (!['GET', 'HEAD'].includes(request.method())) return refuse('redirection d\'une requête autre que GET');
    url = new URL(location, url).href;
    if (main) {
      const next = await refusal(url);
      if (next) return refuse(next);
      nav.redirect = url;
      return route.abort('aborted');
    }
  }
  return refuse('trop de redirections');
}

function parseArgs(argv) {
  const o = { shots: '.audit/inspiration', max: MAX_SHOTS, source: [], ref: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') { o.dryRun = true; continue; }
    const name = a.startsWith('--') ? a.slice(2) : '';
    if (!['kind', 'topic', 'out', 'shots', 'max', 'source', 'ref'].includes(name) || i + 1 >= argv.length) fail(`option inconnue ou sans valeur.\n${USAGE}`);
    if (name === 'source' || name === 'ref') o[name].push(argv[++i]); else o[name] = argv[++i];
  }
  if (!['vitrine', 'dashboard'].includes(o.kind) || !o.topic?.trim() || o.out === '') fail(USAGE);
  const max = Number(o.max);
  if (!Number.isInteger(max) || max < 1) fail('--max doit être un entier positif');
  o.max = Math.min(max, MAX_SHOTS);
  const refs = new Map();
  o.ref.forEach((raw, i) => {
    const r = checkRef(raw);
    if (r.error) fail(`--ref n° ${i + 1} refusée : ${r.error}`);
    refs.set(r.url, r.host);
  });
  o.ref = [...refs].map(([url, host], i) => ({ id: `ref${i + 1}-${host.replace(/^www\./, '').replace(/[^a-z0-9]+/gi, '-')}`, name: `Référence : ${host.replace(/^www\./, '')}`, url, access: 'public', note: 'Référence précise donnée par --ref.', isRef: true }));
  o.out ??= `docs/design/inspiration-${today()}-${o.kind}${o.ref.length && !o.source.length ? '-refs' : ''}.md`;
  return o;
}

function select({ kind, source, ref }) {
  if (!source.length) return ref.length ? [] : DEFAULTS[kind].map(id => SOURCES.find(s => s.id === id));
  return [...new Set(source)].map(wanted => {
    const key = wanted.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '').replace(/\.+$/, '');
    const s = SOURCES.find(x => x.id === key || hostOf(x) === key);
    if (!s) fail(`source inconnue : ${wanted} (connues : ${SOURCES.filter(x => !x.blocked).map(x => x.id).join(', ')})`);
    if (s.blocked) fail(`source refusée (CGU) : ${s.name}. ${s.note}`);
    if (!s.kinds.includes(kind)) fail(`source ${s.id} : pas utilisable pour « ${kind} »`);
    return s;
  });
}

const target = (s, o) => s.searchUrl ? s.searchUrl.replace('{topic}', encodeURIComponent(o.topic.trim())) : (s.urlByKind?.[o.kind] ?? s.url);

async function loadChromium() {
  try {
    // Résolution depuis le PROJET (cwd), pas depuis l'emplacement du script (installé dans ~/.kiro).
    const req = createRequire(join(process.cwd(), 'noop.js'));
    const pw = await import(pathToFileURL(req.resolve('playwright')).href);
    const chromium = pw.chromium || pw.default?.chromium;
    if (!chromium) throw new Error('chromium absent');
    return chromium;
  } catch { fail(INSTALL, 3); }
}

// Écrans successifs de la même page, au plus max : quelques captures ciblées, aucun parcours de liens.
async function capture(browser, source, o) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  const files = [];
  let final;
  const nav = {};
  let page;
  try {
    await context.route('**/*', route => guard(route, page, nav).catch(() => route.abort().catch(() => {})));
    await context.routeWebSocket?.(/.*/, ws => ws.close());
    page = await context.newPage();
    // Une référence peut rediriger (HTTP, meta ou script) : l'adresse affichée est revérifiée avant chaque capture.
    const verify = () => {
      if (!source.isRef) return;
      const r = checkRef(page.url());
      if (r.error) throw new Error(`URL finale refusée : ${r.error}`);
      final = r.url;
    };
    let response, url = target(source, o);
    for (let hop = 0; ; hop++) {
      const reason = await refusal(url);
      if (reason) throw new Error(`URL refusée : ${reason}`);
      nav.redirect = nav.refused = undefined;
      try {
        response = await page.goto(url, { waitUntil: 'load', timeout: 30000 });
        await page.waitForTimeout(1500);
      } catch (e) {
        if (nav.refused) throw new Error(`URL refusée : ${nav.refused}`);
        if (!nav.redirect) throw e;
      }
      if (!nav.redirect) break;
      if (hop >= MAX_HOPS) throw new Error('trop de redirections');
      url = nav.redirect;
    }
    verify();
    if (response && !response.ok()) throw new Error(`HTTP ${response.status()}`);
    // Vidéos visibles : attendre readyState >= 2 (au moins la première image), au plus 8 s. Le dépassement est ignoré : la capture part quand même.
    try {
      await page.waitForFunction(() => [...document.querySelectorAll('video')].every(v => {
        const r = v.getBoundingClientRect();
        const visible = r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth;
        return !visible || v.readyState >= 2;
      }), null, { timeout: 8000 });
    } catch (e) { if (e?.name !== 'TimeoutError') throw e; }
    let last = -1;
    for (let n = 1; n <= o.max; n++) {
      const y = await page.evaluate(() => window.scrollY);
      if (y === last) break;
      last = y;
      const file = join(resolve(o.shots), `${o.kind}-${source.id}-${n}.png`);
      verify();
      await page.screenshot({ path: file });
      files.push(file);
      await page.evaluate(() => window.scrollBy(0, window.innerHeight));
      await page.waitForTimeout(600);
    }
    return { files, final };
  } catch (e) {
    return { files, final, error: String(e?.message ?? e).split('\n')[0].slice(0, 160) };
  } finally { await context.close(); }
}

const line = s => String(s).replace(/\s+/g, ' ').replace(/<!--|-->/g, '').trim();
const TODO = '<!-- à remplir -->';

function report(sources, o, results) {
  const out = [`# Inspiration : ${line(o.topic)}`, '', `- Date : ${today()}`, `- Sujet : ${line(o.topic)}`, `- Type : ${o.kind}`, '',
    'Au moins 5 références précises sont attendues, chacune avec l\'URL exacte de la page. Une galerie n\'est pas une référence. Une référence inspire un registre ; elle ne se reproduit pas.', '', '## Références', ''];
  for (const s of sources) {
    out.push(`### ${s.name}`, '', `- URL : <${target(s, o)}>`, `- Note : ${s.note}`);
    if (s.access === 'manual') out.push('- Accès : à consulter à la main (aucune capture automatique)', `- Capture : ${TODO}`);
    else if (s.access === 'mcp') out.push('- Accès : à consulter par son serveur MCP (aucune capture automatique)', `- Références obtenues (URL) : ${TODO}`);
    else if (o.dryRun) out.push('- Capture : non prise (--dry-run)');
    else {
      const r = results.get(s.id);
      if (r.final && r.final !== s.url) out.push(`- URL finale : <${r.final}>`);
      for (const f of r.files) out.push(`- Capture : ![${s.id}](<${relative(dirname(resolve(o.out)), f).replace(/\\/g, '/')}>)`);
      if (r.error) out.push(`- Capture en échec : ${line(r.error)}`);
    }
    out.push(`- À retenir (typographie, grille, rythme, élément signature) : ${TODO}`, `- À éviter : ${TODO}`, '');
  }
  out.push('## Directions proposées (2 ou 3)', '', ...[1, 2, 3].flatMap(n => [`### Direction ${n}${n === 3 ? ' (facultative)' : ''}`, '', TODO, '']));
  return out.join('\n');
}

const o = parseArgs(process.argv.slice(2));
const sources = [...select(o), ...o.ref];
if (existsSync(o.out)) fail(`le rapport existe déjà, il n'est pas écrasé : ${o.out}`);
const results = new Map();
const captured = o.dryRun ? [] : sources.filter(s => s.access === 'public');
if (captured.length) {
  const chromium = await loadChromium();
  let browser;
  try { browser = await chromium.launch(); } catch { fail(INSTALL, 3); }
  mkdirSync(o.shots, { recursive: true });
  try { for (const s of captured) results.set(s.id, await capture(browser, s, o)); }
  finally { await browser.close(); }
}
mkdirSync(dirname(resolve(o.out)), { recursive: true });
writeFileSync(o.out, report(sources, o, results), { flag: 'wx' });
process.stdout.write(resolve(o.out) + '\n');
for (const [id, r] of results) if (r.error) process.stderr.write(`avertissement : capture en échec : ${id} (${line(r.error)})\n`);
process.exitCode = results.size && [...results.values()].every(r => !r.files.length) ? 1 : 0;
