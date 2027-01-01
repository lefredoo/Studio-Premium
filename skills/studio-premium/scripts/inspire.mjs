#!/usr/bin/env node
// inspire.mjs: targeted screenshots of public galleries and precise references, and skeleton of the studio-premium inspiration report.
//   node inspire.mjs --kind vitrine|dashboard --topic "<subject>" [--out <report.md>] [--shots .audit/inspiration] [--max 8] [--source <id>]… [--ref <url>]… [--dry-run]
// Galleries: only the sources in sources.json are visited; "mcp" and "manual" ones are listed without being opened.
// --ref: precise page over public https (no IP, no local host, no credentials, no Mobbin), re-checked after redirection.
// Network: every request, and every redirect hop, is re-checked before being made: public https, not Mobbin,
//         and no local, private, link-local or CGNAT/tailnet DNS address. WebSockets and service workers are blocked.
//         Not covered: DNS rebinding (the name changes address between our resolution and the browser's request).
//         With --ref and without --source, no gallery is added.
// --out: defaults to docs/design/inspiration-YYYY-MM-DD-<kind>[-refs].md (-refs if --ref without --source).
// Screenshots require playwright in the current project (this script installs nothing). --kind vitrine = showcase site.
// Exit codes: 0 success (warning if some screenshots fail), 1 all screenshots failed, 2 usage or refused source, 3 Playwright missing.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { lookup } from 'node:dns/promises';
import { BlockList, isIPv6 } from 'node:net';
import { pathToFileURL } from 'node:url';

const MAX_SHOTS = 8;
const USAGE = 'usage: inspire.mjs --kind vitrine|dashboard --topic "<subject>" [--out <report.md>] [--shots .audit/inspiration] [--max 8] [--source <id>]… [--ref <url>]… [--dry-run]';
const INSTALL = 'Playwright not found in the project. Install: npm i -D playwright then npx playwright install chromium';
// Without --source: only a few galleries. Dribbble and Behance stay on explicit request.
const DEFAULTS = { vitrine: ['godly', 'awwwards', 'kombai'], dashboard: ['shadcn-blocks', 'kombai', 'saasframe'] };
const SOURCES = JSON.parse(readFileSync(new URL('./sources.json', import.meta.url), 'utf8'));
const hostOf = s => new URL(s.url).hostname.replace(/^www\./, '');
const BLOCKED_HOSTS = SOURCES.filter(s => s.blocked).map(hostOf);
const isBlocked = url => { const h = new URL(url).hostname.replace(/\.+$/, ''); return BLOCKED_HOSTS.some(b => h === b || h.endsWith(`.${b}`)); };
const today = () => new Date().toISOString().slice(0, 10);

function fail(message, code = 2) { process.stderr.write(message + '\n'); process.exit(code); }

// Precise reference: public https only. The message never repeats the URL (it may carry a secret).
function checkRef(raw) {
  let u;
  try { u = new URL(raw); } catch { return { error: 'invalid URL' }; }
  if (u.protocol !== 'https:') return { error: 'https only' };
  if (u.username || u.password) return { error: 'credentials in the URL' };
  const host = u.hostname.replace(/\.+$/, '');
  if (host.startsWith('[') || /^\d+(\.\d+){3}$/.test(host)) return { error: 'IP address' };
  if (!host.includes('.') || /\.(localhost|local|internal|lan|home\.arpa)$/.test(host)) return { error: 'local host' };
  u.hostname = host;
  if (isBlocked(u.href)) return { error: 'Mobbin (terms of use)' };
  return { url: u.href, host };
}

// Addresses never contacted. BlockList also applies the IPv4 ranges to "::ffff:a.b.c.d" addresses.
const PRIVATE = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3]]) PRIVATE.addSubnet(net, bits, 'ipv4'); // ip-voulue (intended IP): standard reserved ranges
for (const [net, bits] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) PRIVATE.addSubnet(net, bits, 'ipv6');

const resolved = new Map();
async function addressError(host) {
  try {
    const addresses = await lookup(host, { all: true });
    if (!addresses.length) return 'DNS resolution failed';
    return addresses.some(({ address }) => PRIVATE.check(address.replace(/%.*$/, ''), isIPv6(address) ? 'ipv6' : 'ipv4')) ? 'local or private address (DNS)' : null;
  } catch { return 'DNS resolution failed'; }
}
// Reason for refusing a URL to be requested, or null.
async function refusal(url) {
  const r = checkRef(url);
  if (r.error) return r.error;
  if (!resolved.has(r.host)) resolved.set(r.host, addressError(r.host));
  return resolved.get(r.host);
}

const REDIRECTS = [301, 302, 303, 307, 308];
const MAX_HOPS = 10;

// The browser follows redirects without going back through route(): they are read one by one (maxRedirects: 0).
// The main navigation is restarted by capture() (the displayed URL stays right); the rest is followed here.
async function guard(route, page, nav) {
  const request = route.request();
  let main = false;
  try { main = request.isNavigationRequest() && request.frame() === page?.mainFrame(); } catch { /* window without a frame */ }
  const refuse = reason => { if (main) nav.refused = reason; return route.abort(); };
  let url = request.url();
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    const reason = await refusal(url);
    if (reason) return refuse(reason);
    // A redirected subresource or iframe is rendered under its original URL: its relative paths may break in a --ref screenshot.
    const response = await route.fetch({ url, maxRedirects: 0 });
    const location = REDIRECTS.includes(response.status()) ? response.headers().location : undefined;
    if (!location) return route.fulfill({ response });
    if (!['GET', 'HEAD'].includes(request.method())) return refuse('redirect of a non-GET request');
    url = new URL(location, url).href;
    if (main) {
      const next = await refusal(url);
      if (next) return refuse(next);
      nav.redirect = url;
      return route.abort('aborted');
    }
  }
  return refuse('too many redirects');
}

function parseArgs(argv) {
  const o = { shots: '.audit/inspiration', max: MAX_SHOTS, source: [], ref: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') { o.dryRun = true; continue; }
    const name = a.startsWith('--') ? a.slice(2) : '';
    if (!['kind', 'topic', 'out', 'shots', 'max', 'source', 'ref'].includes(name) || i + 1 >= argv.length) fail(`unknown option or missing value.\n${USAGE}`);
    if (name === 'source' || name === 'ref') o[name].push(argv[++i]); else o[name] = argv[++i];
  }
  if (!['vitrine', 'dashboard'].includes(o.kind) || !o.topic?.trim() || o.out === '') fail(USAGE);
  const max = Number(o.max);
  if (!Number.isInteger(max) || max < 1) fail('--max must be a positive integer');
  o.max = Math.min(max, MAX_SHOTS);
  const refs = new Map();
  o.ref.forEach((raw, i) => {
    const r = checkRef(raw);
    if (r.error) fail(`--ref #${i + 1} refused: ${r.error}`);
    refs.set(r.url, r.host);
  });
  o.ref = [...refs].map(([url, host], i) => ({ id: `ref${i + 1}-${host.replace(/^www\./, '').replace(/[^a-z0-9]+/gi, '-')}`, name: `Reference: ${host.replace(/^www\./, '')}`, url, access: 'public', note: 'Precise reference given with --ref.', isRef: true }));
  o.out ??= `docs/design/inspiration-${today()}-${o.kind}${o.ref.length && !o.source.length ? '-refs' : ''}.md`;
  return o;
}

function select({ kind, source, ref }) {
  if (!source.length) return ref.length ? [] : DEFAULTS[kind].map(id => SOURCES.find(s => s.id === id));
  return [...new Set(source)].map(wanted => {
    const key = wanted.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '').replace(/\.+$/, '');
    const s = SOURCES.find(x => x.id === key || hostOf(x) === key);
    if (!s) fail(`unknown source: ${wanted} (known: ${SOURCES.filter(x => !x.blocked).map(x => x.id).join(', ')})`);
    if (s.blocked) fail(`source refused (terms of use): ${s.name}. ${s.note}`);
    if (!s.kinds.includes(kind)) fail(`source ${s.id}: not usable for "${kind}"`);
    return s;
  });
}

const target = (s, o) => s.searchUrl ? s.searchUrl.replace('{topic}', encodeURIComponent(o.topic.trim())) : (s.urlByKind?.[o.kind] ?? s.url);

async function loadChromium() {
  try {
    // Resolved from the PROJECT (cwd), not from the script location (installed in ~/.kiro).
    const req = createRequire(join(process.cwd(), 'noop.js'));
    const pw = await import(pathToFileURL(req.resolve('playwright')).href);
    const chromium = pw.chromium || pw.default?.chromium;
    if (!chromium) throw new Error('chromium missing');
    return chromium;
  } catch { fail(INSTALL, 3); }
}

// Successive screens of the same page, at most max: a few targeted screenshots, no link crawling.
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
    // A reference may redirect (HTTP, meta or script): the displayed address is re-checked before each screenshot.
    const verify = () => {
      if (!source.isRef) return;
      const r = checkRef(page.url());
      if (r.error) throw new Error(`final URL refused: ${r.error}`);
      final = r.url;
    };
    let response, url = target(source, o);
    for (let hop = 0; ; hop++) {
      const reason = await refusal(url);
      if (reason) throw new Error(`URL refused: ${reason}`);
      nav.redirect = nav.refused = undefined;
      try {
        response = await page.goto(url, { waitUntil: 'load', timeout: 30000 });
        await page.waitForTimeout(1500);
      } catch (e) {
        if (nav.refused) throw new Error(`URL refused: ${nav.refused}`);
        if (!nav.redirect) throw e;
      }
      if (!nav.redirect) break;
      if (hop >= MAX_HOPS) throw new Error('too many redirects');
      url = nav.redirect;
    }
    verify();
    if (response && !response.ok()) throw new Error(`HTTP ${response.status()}`);
    // Visible videos: wait for readyState >= 2 (at least the first frame), 8 s at most. A timeout is ignored: the screenshot is taken anyway.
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
const TODO = '<!-- to fill in -->';

function report(sources, o, results) {
  const out = [`# Inspiration: ${line(o.topic)}`, '', `- Date: ${today()}`, `- Subject: ${line(o.topic)}`, `- Type: ${o.kind}`, '',
    'At least 5 precise references are expected, each with the exact URL of the page. A gallery is not a reference. A reference inspires a register; it is not reproduced.', '', '## References', ''];
  for (const s of sources) {
    out.push(`### ${s.name}`, '', `- URL: <${target(s, o)}>`, `- Note: ${s.note}`);
    if (s.access === 'manual') out.push('- Access: consult by hand (no automatic screenshot)', `- Screenshot: ${TODO}`);
    else if (s.access === 'mcp') out.push('- Access: consult through its MCP server (no automatic screenshot)', `- References obtained (URL): ${TODO}`);
    else if (o.dryRun) out.push('- Screenshot: not taken (--dry-run)');
    else {
      const r = results.get(s.id);
      if (r.final && r.final !== s.url) out.push(`- Final URL: <${r.final}>`);
      for (const f of r.files) out.push(`- Screenshot: ![${s.id}](<${relative(dirname(resolve(o.out)), f).replace(/\\/g, '/')}>)`);
      if (r.error) out.push(`- Screenshot failed: ${line(r.error)}`);
    }
    out.push(`- Keep (type, grid, rhythm, signature element): ${TODO}`, `- Avoid: ${TODO}`, '');
  }
  out.push('## Proposed directions (2 or 3)', '', ...[1, 2, 3].flatMap(n => [`### Direction ${n}${n === 3 ? ' (optional)' : ''}`, '', TODO, '']));
  return out.join('\n');
}

const o = parseArgs(process.argv.slice(2));
const sources = [...select(o), ...o.ref];
if (existsSync(o.out)) fail(`the report already exists, it is not overwritten: ${o.out}`);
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
for (const [id, r] of results) if (r.error) process.stderr.write(`warning: screenshot failed: ${id} (${line(r.error)})\n`);
process.exitCode = results.size && [...results.values()].every(r => !r.files.length) ? 1 : 0;
