// studio-premium-inspire.test.mjs: inspire.mjs and the studio-premium skill content. No network: --dry-run or a fake playwright module.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const SKILL = resolve('skills/studio-premium');
const INSPIRE = join(SKILL, 'scripts/inspire.mjs');
const SOURCES = JSON.parse(readFileSync(join(SKILL, 'scripts/sources.json'), 'utf8'));
const world = () => { const dir = mkdtempSync(join(tmpdir(), 'spi-')); return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) }; };
// Resolver injected into the tested process: no real DNS. A host absent from the table gets a public address.
const DNS = {
  'loop.example.com': ['127.0.0.1'], 'ten.example.com': ['10.1.2.3'], 'twelve.example.com': ['172.31.0.1'], 'home.example.com': ['192.168.1.1'], // intended-ip
  'link.example.com': ['169.254.169.254'], 'tailnet.example.com': ['100.100.1.1'], 'v6.example.com': ['::1'], 'ula.example.com': ['fd00::1'], // intended-ip
  'fe80.example.com': ['fe80::1'], 'mapped.example.com': ['::ffff:127.0.0.1'], 'mixed.example.com': ['93.184.216.34', '10.0.0.1'], 'absent.example.com': [], // intended-ip
};
const RESOLVER = 'data:text/javascript,' + encodeURIComponent(`import dns from 'node:dns'; import { syncBuiltinESMExports } from 'node:module';
const table = ${JSON.stringify(DNS)};
dns.promises.lookup = async host => (table[host] ?? ['93.184.216.34']).map(address => ({ address, family: address.includes(':') ? 6 : 4 }));
syncBuiltinESMExports();`);
const run = (args, cwd) => {
  const env = { ...process.env, HOME: cwd, USERPROFILE: cwd }; delete env.NODE_PATH;
  return spawnSync(process.execPath, ['--import', RESOLVER, INSPIRE, ...args], { cwd, env, encoding: 'utf8' });
};
const BASE = ['--kind', 'showcase', '--topic', 'organic bakery', '--out', 'r.md'];
const titles = md => [...md.matchAll(/^### (?!Direction)(.+)$/gm)].map(m => m[1]);

test('sources.json: designed sources, Mobbin blocked, Refero by hand', () => {
  assert.deepEqual(SOURCES.map(s => s.id).sort(), ['awwwards', 'behance', 'dribbble', 'godly', 'kombai', 'land-book', 'lazyweb', 'mobbin', 'refero-styles', 'saasframe', 'shadcn-blocks']);
  for (const s of SOURCES) { assert.match(s.url, /^https:\/\//); assert.ok(['public', 'mcp', 'manual'].includes(s.access)); assert.ok(s.name && s.note && s.kinds.length); }
  assert.equal(SOURCES.find(s => s.id === 'mobbin').blocked, true); assert.equal(SOURCES.find(s => s.id === 'refero-styles').access, 'manual');
});

const DEFAULTS = { showcase: ['godly', 'awwwards', 'kombai'], dashboard: ['shadcn-blocks', 'kombai', 'saasframe'] };
test('dry-run: sections, default selection, URLs from sources.json only', () => {
  for (const kind of ['showcase', 'dashboard']) {
    const w = world();
    try {
      const r = run(['--kind', kind, '--topic', 'organic bakery', '--out', 'r.md', '--dry-run'], w.dir);
      assert.equal(r.status, 0, r.stderr); assert.deepEqual(readdirSync(w.dir), ['r.md'], 'no screenshot');
      const md = readFileSync(join(w.dir, 'r.md'), 'utf8');
      for (const h of ['# Inspiration: organic bakery', '- Date: ', '- Type: ' + kind, '## References', '## Proposed directions (2 or 3)', 'Keep (', 'Avoid:', '<!-- to fill in -->']) assert.ok(md.includes(h), h);
      const expected = DEFAULTS[kind].map(id => SOURCES.find(s => s.id === id));
      assert.deepEqual(titles(md), expected.map(s => s.name));
      assert.doesNotMatch(md, /mobbin|dribbble|behance/i);
      const prefixes = expected.flatMap(s => [s.url, ...Object.values(s.urlByKind ?? {}), ...(s.searchUrl ? [s.searchUrl.split('{topic}')[0]] : [])]);
      const urls = md.match(/https?:\/\/[^\s>)]+/g);
      assert.equal(urls.length, expected.length);
      for (const u of urls) assert.ok(prefixes.some(p => u.startsWith(p)), u);
      if (kind === 'dashboard') assert.ok(urls.includes('https://kombai.com/gallery/web/dashboard/'));
    } finally { w.cleanup(); }
  }
});

test('explicit --source: Dribbble, Behance, MCP and by-hand source', () => {
  const w = world();
  try {
    const r = run([...BASE, ...['dribbble', 'behance', 'lazyweb', 'refero-styles'].flatMap(s => ['--source', s]), '--dry-run'], w.dir);
    assert.equal(r.status, 0, r.stderr);
    const md = readFileSync(join(w.dir, 'r.md'), 'utf8');
    assert.deepEqual(titles(md), ['Dribbble', 'Behance', 'Lazyweb (MCP)', 'Refero Styles']);
    assert.match(md, /### Refero Styles[\s\S]*?consult by hand/); assert.match(md, /https:\/\/dribbble\.com\/search\/organic%20bakery/);
  } finally { w.cleanup(); }
});

test('refusals: Mobbin (identifier or domain), unknown or wrong-kind source, usage, existing report', () => {
  const w = world();
  try {
    for (const source of ['mobbin', 'https://www.mobbin.com/flows']) {
      const r = run([...BASE, '--source', source, '--dry-run'], w.dir);
      assert.equal(r.status, 2, source); assert.match(r.stderr, /source refused \(terms of use\)/);
    }
    for (const extra of [['--source', 'unknown'], ['--source', 'shadcn-blocks'], ['--max', '0'], ['--url', 'https://x.example']]) assert.equal(run([...BASE, ...extra, '--dry-run'], w.dir).status, 2, extra.join(' '));
    assert.equal(run(['--kind', 'blog', '--topic', 'x', '--out', 'r.md'], w.dir).status, 2);
    assert.ok(!existsSync(join(w.dir, 'r.md')));
    writeFileSync(join(w.dir, 'r.md'), 'notes');
    assert.equal(run([...BASE, '--dry-run'], w.dir).status, 2); assert.equal(readFileSync(join(w.dir, 'r.md'), 'utf8'), 'notes');
  } finally { w.cleanup(); }
});

test('Playwright missing: code 3, command shown, nothing written or installed', () => {
  const w = world();
  try {
    const r = run(BASE, w.dir);
    assert.equal(r.status, 3, r.stderr); assert.match(r.stderr, /npm i -D playwright/); assert.deepEqual(readdirSync(w.dir), []);
  } finally { w.cleanup(); }
});

// Fake playwright: a page that scrolls forever, to check the screenshot cap.
const FAKE_PLAYWRIGHT = `const { writeFileSync } = require('node:fs');
let y = 0;
const page = { goto: async () => { y = 0; return { ok: () => true }; }, waitForFunction: async () => {}, waitForTimeout: async () => {}, screenshot: async ({ path }) => writeFileSync(path, 'png'),
  evaluate: async f => { if (String(f).includes('scrollBy')) { y += 800; return; } return y; } };
exports.chromium = { launch: async () => ({ newContext: async () => ({ route: async () => {}, newPage: async () => page, close: async () => {} }), close: async () => {} }) };
`;
test('screenshots: --max 20 capped to 8 per gallery, folders with a space, ’ and accents, relative links', () => {
  const w = world();
  try {
    mkdirSync(join(w.dir, 'node_modules/playwright'), { recursive: true });
    writeFileSync(join(w.dir, 'node_modules/playwright/index.js'), FAKE_PLAYWRIGHT);
    const r = run(['--kind', 'showcase', '--topic', 'x', '--out', 'my notes’ été/report 1.md', '--shots', 'my shots’ été', '--max', '20', '--source', 'godly', '--source', 'refero-styles'], w.dir);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(readdirSync(join(w.dir, 'my shots’ été')).sort(), Array.from({ length: 8 }, (_, i) => `showcase-godly-${i + 1}.png`));
    const md = readFileSync(join(w.dir, 'my notes’ été', 'report 1.md'), 'utf8');
    assert.ok(md.includes('![godly](<../my shots’ été/showcase-godly-1.png>)')); assert.deepEqual(titles(md), ['Godly', 'Refero Styles']);
  } finally { w.cleanup(); }
});

test('optional --out: dated name per kind, -refs suffix if --ref without --source', () => {
  const w = world();
  try {
    const base = ['--kind', 'showcase', '--topic', 'x', '--dry-run'];
    const date = new Date().toISOString().slice(0, 10);
    for (const extra of [[], ['--ref', 'https://example.com/a']]) assert.equal(run([...base, ...extra], w.dir).status, 0);
    assert.equal(run(['--kind', 'dashboard', '--topic', 'x', '--dry-run', '--source', 'kombai', '--ref', 'https://example.com/a'], w.dir).status, 0);
    assert.deepEqual(readdirSync(join(w.dir, 'docs/design')).sort(), [`inspiration-${date}-dashboard.md`, `inspiration-${date}-showcase-refs.md`, `inspiration-${date}-showcase.md`]);
    assert.deepEqual(titles(readFileSync(join(w.dir, `docs/design/inspiration-${date}-showcase-refs.md`), 'utf8')), ['Reference: example.com']);
    assert.deepEqual(titles(readFileSync(join(w.dir, `docs/design/inspiration-${date}-dashboard.md`), 'utf8')), ['Kombai', 'Reference: example.com']);
  } finally { w.cleanup(); }
});

test('land-book: by hand, not a default; Godly note repeated in inspiration.md', () => {
  assert.equal(SOURCES.find(s => s.id === 'land-book').access, 'manual');
  const note = '/terms returns 404';
  assert.ok(SOURCES.find(s => s.id === 'godly').note.includes(note));
  assert.ok(readFileSync(join(SKILL, 'references/inspiration.md'), 'utf8').includes(note));
});

test('--ref: public https only, Mobbin refused even with a trailing dot, secrets not repeated', () => {
  const w = world();
  try {
    for (const url of ['http://example.com/', 'file:///etc/hosts', 'not-a-url', 'https://127.0.0.1/', 'https://2130706433/', 'https://8.8.8.8/', 'https://[::1]/', 'https://localhost/', 'https://localhost./', 'https://a.localhost/', 'https://nas.local/', 'https://intranet/', 'https://me:s3cretword@example.com/', 'https://me@example.com/', 'https://mobbin.com/', 'https://www.mobbin.com./flows', 'https://MOBBIN.COM../x']) {
      const r = run([...BASE, '--ref', url, '--dry-run'], w.dir);
      assert.equal(r.status, 2, url); assert.match(r.stderr, /--ref #1 refused/); assert.doesNotMatch(r.stderr, /s3cretword/);
    }
    assert.equal(run([...BASE, '--source', 'mobbin.com.', '--dry-run'], w.dir).status, 2);
    assert.deepEqual(readdirSync(w.dir), []);
  } finally { w.cleanup(); }
});

// Fake playwright: videos. The log records the wait (options) then each screenshot; the "expire" file makes the wait fail with a TimeoutError.
const FAKE_VIDEO = `const { writeFileSync, appendFileSync, existsSync } = require('node:fs');
const page = { goto: async () => ({ ok: () => true }), evaluate: async () => 0, waitForTimeout: async () => {},
  waitForFunction: async (fn, arg, options) => {
    appendFileSync('journal.log', 'wait ' + JSON.stringify(options) + '\\n');
    if (existsSync('expire')) { const e = new Error('Timeout 8000ms exceeded.'); e.name = 'TimeoutError'; throw e; }
  },
  screenshot: async ({ path }) => { appendFileSync('journal.log', 'capture\\n'); writeFileSync(path, 'png'); } };
exports.chromium = { launch: async () => ({ newContext: async () => ({ route: async () => {}, newPage: async () => page, close: async () => {} }), close: async () => {} }) };
`;
test('videos: wait for readyState before the first screenshot, 8 s timeout ignored', () => {
  const w = world();
  try {
    mkdirSync(join(w.dir, 'node_modules/playwright'), { recursive: true });
    writeFileSync(join(w.dir, 'node_modules/playwright/index.js'), FAKE_VIDEO);
    const args = out => ['--kind', 'showcase', '--topic', 'organic bakery', '--out', out, '--source', 'godly'];
    const r = run(args('r.md'), w.dir);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(join(w.dir, 'journal.log'), 'utf8'), 'wait {"timeout":8000}\ncapture\n');
    rmSync(join(w.dir, 'journal.log'));
    writeFileSync(join(w.dir, 'expire'), '');
    const late = run(args('r2.md'), w.dir);
    assert.equal(late.status, 0, late.stderr); assert.doesNotMatch(late.stderr, /warning/);
    assert.equal(readFileSync(join(w.dir, 'journal.log'), 'utf8'), 'wait {"timeout":8000}\ncapture\n');
    assert.ok(existsSync(join(w.dir, '.audit/inspiration/showcase-godly-1.png')));
  } finally { w.cleanup(); }
});

// Fake playwright: a one-screen page. The path of the requested URL picks the redirect or the failure.
const FAKE_REFS = `const { writeFileSync } = require('node:fs');
let current = '';
const page = { goto: async u => { if (u.includes('broken')) throw new Error('net::ERR'); current = u.includes('to-local') ? 'https://127.0.0.1/' : u.includes('to-mobbin') ? 'https://mobbin.com./x' : u.includes('to-http') ? 'http://example.com/' : u.includes('moved') ? 'https://elsewhere.example.com/' : u; return { ok: () => true }; },
  url: () => current, waitForFunction: async () => {}, waitForTimeout: async () => {}, screenshot: async ({ path }) => writeFileSync(path, 'png'), evaluate: async () => 0 };
exports.chromium = { launch: async () => ({ newContext: async () => ({ route: async () => {}, newPage: async () => page, close: async () => {} }), close: async () => {} }) };
`;
const fakeRefs = dir => { mkdirSync(join(dir, 'node_modules/playwright'), { recursive: true }); writeFileSync(join(dir, 'node_modules/playwright/index.js'), FAKE_REFS); };

test('repeatable --ref: final URL re-checked, partial failure = code 0 and warning', () => {
  const w = world();
  try {
    fakeRefs(w.dir);
    const refs = ['moved', 'to-local', 'to-mobbin', 'to-http'].flatMap(p => ['--ref', `https://example.com/${p}`]);
    const r = run([...BASE, ...refs], w.dir);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr.match(/warning: screenshot failed/g).length, 3); assert.match(r.stderr, /final URL refused/);
    assert.deepEqual(readdirSync(join(w.dir, '.audit/inspiration')), ['showcase-ref1-example-com-1.png']);
    assert.match(readFileSync(join(w.dir, 'r.md'), 'utf8'), /- Final URL: <https:\/\/elsewhere\.example\.com\/>/);
  } finally { w.cleanup(); }
});

test('all screenshots failed: code 1, report written', () => {
  const w = world();
  try {
    fakeRefs(w.dir);
    const r = run([...BASE, '--ref', 'https://example.com/broken', '--ref', 'https://example.com/to-local'], w.dir);
    assert.equal(r.status, 1, r.stderr); assert.ok(existsSync(join(w.dir, 'r.md')));
  } finally { w.cleanup(); }
});

test('--ref: a name resolving to a local, private, link-local or CGNAT address = refused without being opened', () => {
  const w = world();
  try {
    fakeRefs(w.dir);
    const hosts = Object.keys(DNS);
    const r = run([...BASE, ...hosts.flatMap(h => ['--ref', `https://${h}/`])], w.dir);
    assert.equal(r.status, 1, r.stderr);
    assert.equal(r.stderr.match(/URL refused: local or private address \(DNS\)/g).length, hosts.length - 1);
    assert.equal(r.stderr.match(/URL refused: DNS resolution failed/g).length, 1);
    assert.deepEqual(readdirSync(join(w.dir, '.audit/inspiration')), []);
  } finally { w.cleanup(); }
});

// Fake playwright: goto goes through the route() handler. route.fetch records the requested address and returns the redirects of the table.
const FAKE_REDIRECTS = `const { writeFileSync, appendFileSync } = require('node:fs');
const TO = { '/to-local': 'https://127.0.0.1/x', '/to-mobbin': 'https://mobbin.com/x', '/to-http': 'http://example.com/x', '/to-private': 'https://loop.example.com/x',
  '/chain': '/hop', '/hop': 'https://elsewhere.example.com/end', '/loop': '/loop', '/img-local': 'https://127.0.0.1/i', '/img-mobbin': 'https://mobbin.com/i', '/img-ok': '/img-end' };
let handler, current = '';
const frame = {};
async function ask(url, navigation) {
  let done = false;
  await handler({
    request: () => ({ url: () => url, method: () => 'GET', isNavigationRequest: () => navigation, frame: () => frame }),
    fetch: async (o) => {
      if (o.maxRedirects !== 0) throw new Error('redirects followed by Playwright');
      appendFileSync('requests.log', o.url + '\\n');
      const to = TO[new URL(o.url).pathname];
      return { status: () => (to ? 302 : 200), headers: () => (to ? { location: to } : {}) };
    },
    fulfill: async () => { done = true; }, abort: async () => {}, continue: async () => { throw new Error('continue forbidden'); },
  });
  return done;
}
const page = { mainFrame: () => frame, url: () => current, waitForFunction: async () => {}, waitForTimeout: async () => {}, screenshot: async ({ path }) => writeFileSync(path, 'png'), evaluate: async () => 0,
  goto: async url => {
    if (!await ask(url, true)) throw new Error('net::ERR_ABORTED');
    current = url;
    for (const p of ['/img-local', '/img-mobbin', '/img-ok']) await ask(new URL(p, url).href, false);
    return { ok: () => true };
  } };
exports.chromium = { launch: async () => ({ newContext: async () => ({ route: async (_, h) => { handler = h; }, newPage: async () => page, close: async () => {} }), close: async () => {} }) };
`;

test('redirects: followed by hand, each hop re-checked before being requested', () => {
  const w = world();
  try {
    mkdirSync(join(w.dir, 'node_modules/playwright'), { recursive: true });
    writeFileSync(join(w.dir, 'node_modules/playwright/index.js'), FAKE_REDIRECTS);
    const refs = ['to-local', 'to-mobbin', 'to-http', 'to-private', 'loop', 'chain'].flatMap(p => ['--ref', `https://example.com/${p}`]);
    const r = run([...BASE, ...refs], w.dir);
    assert.equal(r.status, 0, r.stderr);
    for (const reason of [/IP address/, /Mobbin/, /https only/, /local or private address/, /too many redirects/]) assert.match(r.stderr, reason);
    assert.equal(r.stderr.match(/warning: screenshot failed/g).length, 5);
    const asked = readFileSync(join(w.dir, 'requests.log'), 'utf8').trim().split('\n');
    for (const url of asked) assert.doesNotMatch(url, /^http:|\/\/(127\.0\.0\.1|mobbin\.com|loop\.example)/);
    for (const url of ['https://example.com/hop', 'https://elsewhere.example.com/end', 'https://elsewhere.example.com/img-end']) assert.ok(asked.includes(url), url);
    assert.match(readFileSync(join(w.dir, 'r.md'), 'utf8'), /- Final URL: <https:\/\/elsewhere\.example\.com\/end>/);
  } finally { w.cleanup(); }
});

test('skill content: frontmatter, 6 modes, key rules, references present', () => {
  const md = readFileSync(join(SKILL, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
  const front = md.match(/^---\n([\s\S]*?)\n---\n/)?.[1];
  assert.ok(front, 'frontmatter'); assert.match(front, /^name: studio-premium$/m); assert.match(front, /^description: .{80,1024}$/m);
  for (const trigger of ['showcase website', 'user or admin dashboard', 'audit a site', 'premium site']) assert.ok(front.includes(trigger), trigger);
  for (const mode of ['Create', 'Rebuild', 'Dashboard', 'Audit', '3D film', 'Motion']) assert.ok(md.includes(`- **${mode}**:`), mode);
  for (const phrase of [/mandatory inspiration/i, /home page only/i, /media\.mjs replaces scroll-craft's media generator/, /Mobbin\*{0,2} is excluded/, /hand back to the main agent/, /No script run without saying so/]) assert.match(md, phrase);
  const cited = [...new Set(md.match(/references\/[\w-]+\.md/g))].sort();
  assert.deepEqual(cited, readdirSync(join(SKILL, 'references')).map(f => `references/${f}`).sort());
  assert.equal(cited.length, 13);
  const media = readFileSync(join(SKILL, 'references/media.md'), 'utf8');
  for (const phrase of [/Cut-out image required/, /vertex colors, \*\*without PBR textures/, /RMBG-2\.0/, /nvdiffrast/, /DINOv3/, /spending limit in the Modal dashboard/]) assert.match(media, phrase);
});

test('3D film mode: key rules, reference present, tools cited', () => {
  const md = readFileSync(join(SKILL, 'SKILL.md'), 'utf8');
  const ref = readFileSync(join(SKILL, 'references/film-3d.md'), 'utf8');
  assert.match(md, /- \*\*3D film\*\*: optional/);
  for (const phrase of [/free scrolling/i, /page usable without the video/i, /priced agreement/i]) { assert.match(md, phrase); assert.match(ref, phrase); }
  for (const tool of ['media.mjs film', 'media.mjs edit', 'scrub-film.js', 'film-check.mjs']) assert.ok(md.includes(tool), tool);
});