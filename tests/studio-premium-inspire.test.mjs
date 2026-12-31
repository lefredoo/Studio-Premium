// studio-premium-inspire.test.mjs : inspire.mjs et contenu du skill studio-premium. Aucun réseau : --dry-run ou faux module playwright.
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
// Résolveur injecté dans le processus testé : aucun DNS réel. Hôte absent de la table : adresse publique.
const DNS = {
  'boucle.example.com': ['127.0.0.1'], 'dix.example.com': ['10.1.2.3'], 'douze.example.com': ['172.31.0.1'], 'maison.example.com': ['192.168.1.1'], // ip-voulue
  'lien.example.com': ['169.254.169.254'], 'tailnet.example.com': ['100.100.1.1'], 'six.example.com': ['::1'], 'ula.example.com': ['fd00::1'], // ip-voulue
  'fe80.example.com': ['fe80::1'], 'mappee.example.com': ['::ffff:127.0.0.1'], 'mixte.example.com': ['93.184.216.34', '10.0.0.1'], 'absent.example.com': [], // ip-voulue
};
const RESOLVER = 'data:text/javascript,' + encodeURIComponent(`import dns from 'node:dns'; import { syncBuiltinESMExports } from 'node:module';
const table = ${JSON.stringify(DNS)};
dns.promises.lookup = async host => (table[host] ?? ['93.184.216.34']).map(address => ({ address, family: address.includes(':') ? 6 : 4 }));
syncBuiltinESMExports();`);
const run = (args, cwd) => {
  const env = { ...process.env, HOME: cwd, USERPROFILE: cwd }; delete env.NODE_PATH;
  return spawnSync(process.execPath, ['--import', RESOLVER, INSPIRE, ...args], { cwd, env, encoding: 'utf8' });
};
const BASE = ['--kind', 'vitrine', '--topic', 'boulangerie bio', '--out', 'r.md'];
const titles = md => [...md.matchAll(/^### (?!Direction)(.+)$/gm)].map(m => m[1]);

test('sources.json : sources de la conception, Mobbin bloqué, Refero à la main', () => {
  assert.deepEqual(SOURCES.map(s => s.id).sort(), ['awwwards', 'behance', 'dribbble', 'godly', 'kombai', 'land-book', 'lazyweb', 'mobbin', 'refero-styles', 'saasframe', 'shadcn-blocks']);
  for (const s of SOURCES) { assert.match(s.url, /^https:\/\//); assert.ok(['public', 'mcp', 'manual'].includes(s.access)); assert.ok(s.name && s.note && s.kinds.length); }
  assert.equal(SOURCES.find(s => s.id === 'mobbin').blocked, true); assert.equal(SOURCES.find(s => s.id === 'refero-styles').access, 'manual');
});

const DEFAULTS = { vitrine: ['godly', 'awwwards', 'kombai'], dashboard: ['shadcn-blocks', 'kombai', 'saasframe'] };
test('dry-run : sections, sélection par défaut, URL de sources.json seulement', () => {
  for (const kind of ['vitrine', 'dashboard']) {
    const w = world();
    try {
      const r = run(['--kind', kind, '--topic', 'boulangerie bio', '--out', 'r.md', '--dry-run'], w.dir);
      assert.equal(r.status, 0, r.stderr); assert.deepEqual(readdirSync(w.dir), ['r.md'], 'aucune capture');
      const md = readFileSync(join(w.dir, 'r.md'), 'utf8');
      for (const h of ['# Inspiration : boulangerie bio', '- Date : ', '- Type : ' + kind, '## Références', '## Directions proposées (2 ou 3)', 'À retenir', 'À éviter', '<!-- à remplir -->']) assert.ok(md.includes(h), h);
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

test('--source explicite : Dribbble, Behance, MCP et source à la main', () => {
  const w = world();
  try {
    const r = run([...BASE, ...['dribbble', 'behance', 'lazyweb', 'refero-styles'].flatMap(s => ['--source', s]), '--dry-run'], w.dir);
    assert.equal(r.status, 0, r.stderr);
    const md = readFileSync(join(w.dir, 'r.md'), 'utf8');
    assert.deepEqual(titles(md), ['Dribbble', 'Behance', 'Lazyweb (MCP)', 'Refero Styles']);
    assert.match(md, /### Refero Styles[\s\S]*?à consulter à la main/); assert.match(md, /https:\/\/dribbble\.com\/search\/boulangerie%20bio/);
  } finally { w.cleanup(); }
});

test('refus : Mobbin (identifiant ou domaine), source inconnue ou hors type, usage, rapport existant', () => {
  const w = world();
  try {
    for (const source of ['mobbin', 'https://www.mobbin.com/flows']) {
      const r = run([...BASE, '--source', source, '--dry-run'], w.dir);
      assert.equal(r.status, 2, source); assert.match(r.stderr, /source refusée \(CGU\)/);
    }
    for (const extra of [['--source', 'inconnue'], ['--source', 'shadcn-blocks'], ['--max', '0'], ['--url', 'https://x.example']]) assert.equal(run([...BASE, ...extra, '--dry-run'], w.dir).status, 2, extra.join(' '));
    assert.equal(run(['--kind', 'blog', '--topic', 'x', '--out', 'r.md'], w.dir).status, 2);
    assert.ok(!existsSync(join(w.dir, 'r.md')));
    writeFileSync(join(w.dir, 'r.md'), 'notes');
    assert.equal(run([...BASE, '--dry-run'], w.dir).status, 2); assert.equal(readFileSync(join(w.dir, 'r.md'), 'utf8'), 'notes');
  } finally { w.cleanup(); }
});

test('Playwright absent : code 3, commande affichée, rien d\'écrit ni d\'installé', () => {
  const w = world();
  try {
    const r = run(BASE, w.dir);
    assert.equal(r.status, 3, r.stderr); assert.match(r.stderr, /npm i -D playwright/); assert.deepEqual(readdirSync(w.dir), []);
  } finally { w.cleanup(); }
});

// Faux playwright : une page qui défile sans fin, pour vérifier le plafond de captures.
const FAKE_PLAYWRIGHT = `const { writeFileSync } = require('node:fs');
let y = 0;
const page = { goto: async () => { y = 0; return { ok: () => true }; }, waitForFunction: async () => {}, waitForTimeout: async () => {}, screenshot: async ({ path }) => writeFileSync(path, 'png'),
  evaluate: async f => { if (String(f).includes('scrollBy')) { y += 800; return; } return y; } };
exports.chromium = { launch: async () => ({ newContext: async () => ({ route: async () => {}, newPage: async () => page, close: async () => {} }), close: async () => {} }) };
`;
test('captures : --max 20 ramené à 8 par galerie, dossiers avec espace et ’, liens relatifs', () => {
  const w = world();
  try {
    mkdirSync(join(w.dir, 'node_modules/playwright'), { recursive: true });
    writeFileSync(join(w.dir, 'node_modules/playwright/index.js'), FAKE_PLAYWRIGHT);
    const r = run(['--kind', 'vitrine', '--topic', 'x', '--out', 'mes notes l’été/rapport 1.md', '--shots', 'mes captures l’été', '--max', '20', '--source', 'godly', '--source', 'refero-styles'], w.dir);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(readdirSync(join(w.dir, 'mes captures l’été')).sort(), Array.from({ length: 8 }, (_, i) => `vitrine-godly-${i + 1}.png`));
    const md = readFileSync(join(w.dir, 'mes notes l’été', 'rapport 1.md'), 'utf8');
    assert.ok(md.includes('![godly](<../mes captures l’été/vitrine-godly-1.png>)')); assert.deepEqual(titles(md), ['Godly', 'Refero Styles']);
  } finally { w.cleanup(); }
});

test('--out facultatif : nom daté par type, suffixe -refs si --ref sans --source', () => {
  const w = world();
  try {
    const base = ['--kind', 'vitrine', '--topic', 'x', '--dry-run'];
    const date = new Date().toISOString().slice(0, 10);
    for (const extra of [[], ['--ref', 'https://exemple.com/a']]) assert.equal(run([...base, ...extra], w.dir).status, 0);
    assert.equal(run(['--kind', 'dashboard', '--topic', 'x', '--dry-run', '--source', 'kombai', '--ref', 'https://exemple.com/a'], w.dir).status, 0);
    assert.deepEqual(readdirSync(join(w.dir, 'docs/design')).sort(), [`inspiration-${date}-dashboard.md`, `inspiration-${date}-vitrine-refs.md`, `inspiration-${date}-vitrine.md`]);
    assert.deepEqual(titles(readFileSync(join(w.dir, `docs/design/inspiration-${date}-vitrine-refs.md`), 'utf8')), ['Référence : exemple.com']);
    assert.deepEqual(titles(readFileSync(join(w.dir, `docs/design/inspiration-${date}-dashboard.md`), 'utf8')), ['Kombai', 'Référence : exemple.com']);
  } finally { w.cleanup(); }
});

test('land-book : à la main, hors défauts ; note Godly reprise dans inspiration.md', () => {
  assert.equal(SOURCES.find(s => s.id === 'land-book').access, 'manual');
  const note = 'CGU introuvables (/terms en 404)';
  assert.ok(SOURCES.find(s => s.id === 'godly').note.includes(note));
  assert.ok(readFileSync(join(SKILL, 'references/inspiration.md'), 'utf8').includes(note));
});

test('--ref : https public seulement, Mobbin refusé même avec point final, secrets non répétés', () => {
  const w = world();
  try {
    for (const url of ['http://exemple.com/', 'file:///etc/hosts', 'pas-une-url', 'https://127.0.0.1/', 'https://2130706433/', 'https://8.8.8.8/', 'https://[::1]/', 'https://localhost/', 'https://localhost./', 'https://a.localhost/', 'https://nas.local/', 'https://intranet/', 'https://moi:motdepasse@example.com/', 'https://moi@example.com/', 'https://mobbin.com/', 'https://www.mobbin.com./flows', 'https://MOBBIN.COM../x']) {
      const r = run([...BASE, '--ref', url, '--dry-run'], w.dir);
      assert.equal(r.status, 2, url); assert.match(r.stderr, /--ref n° 1 refusée/); assert.doesNotMatch(r.stderr, /motdepasse/);
    }
    assert.equal(run([...BASE, '--source', 'mobbin.com.', '--dry-run'], w.dir).status, 2);
    assert.deepEqual(readdirSync(w.dir), []);
  } finally { w.cleanup(); }
});

// Faux playwright : vidéos. Le journal note l'attente (options) puis chaque capture ; le fichier « expire » fait échouer l'attente par un TimeoutError.
const FAKE_VIDEO = `const { writeFileSync, appendFileSync, existsSync } = require('node:fs');
const page = { goto: async () => ({ ok: () => true }), evaluate: async () => 0, waitForTimeout: async () => {},
  waitForFunction: async (fn, arg, options) => {
    appendFileSync('journal.log', 'attente ' + JSON.stringify(options) + '\\n');
    if (existsSync('expire')) { const e = new Error('Timeout 8000ms exceeded.'); e.name = 'TimeoutError'; throw e; }
  },
  screenshot: async ({ path }) => { appendFileSync('journal.log', 'capture\\n'); writeFileSync(path, 'png'); } };
exports.chromium = { launch: async () => ({ newContext: async () => ({ route: async () => {}, newPage: async () => page, close: async () => {} }), close: async () => {} }) };
`;
test('vidéos : attente readyState avant la première capture, dépassement de 8 s ignoré', () => {
  const w = world();
  try {
    mkdirSync(join(w.dir, 'node_modules/playwright'), { recursive: true });
    writeFileSync(join(w.dir, 'node_modules/playwright/index.js'), FAKE_VIDEO);
    const args = out => ['--kind', 'vitrine', '--topic', 'boulangerie bio', '--out', out, '--source', 'godly'];
    const r = run(args('r.md'), w.dir);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(join(w.dir, 'journal.log'), 'utf8'), 'attente {"timeout":8000}\ncapture\n');
    rmSync(join(w.dir, 'journal.log'));
    writeFileSync(join(w.dir, 'expire'), '');
    const late = run(args('r2.md'), w.dir);
    assert.equal(late.status, 0, late.stderr); assert.doesNotMatch(late.stderr, /avertissement/);
    assert.equal(readFileSync(join(w.dir, 'journal.log'), 'utf8'), 'attente {"timeout":8000}\ncapture\n');
    assert.ok(existsSync(join(w.dir, '.audit/inspiration/vitrine-godly-1.png')));
  } finally { w.cleanup(); }
});

// Faux playwright : une page d'un seul écran. Le chemin de l'URL demandée choisit la redirection ou l'échec.
const FAKE_REFS = `const { writeFileSync } = require('node:fs');
let current = '';
const page = { goto: async u => { if (u.includes('panne')) throw new Error('net::ERR'); current = u.includes('vers-local') ? 'https://127.0.0.1/' : u.includes('vers-mobbin') ? 'https://mobbin.com./x' : u.includes('vers-http') ? 'http://exemple.com/' : u.includes('deplacee') ? 'https://ailleurs.example.com/' : u; return { ok: () => true }; },
  url: () => current, waitForFunction: async () => {}, waitForTimeout: async () => {}, screenshot: async ({ path }) => writeFileSync(path, 'png'), evaluate: async () => 0 };
exports.chromium = { launch: async () => ({ newContext: async () => ({ route: async () => {}, newPage: async () => page, close: async () => {} }), close: async () => {} }) };
`;
const fakeRefs = dir => { mkdirSync(join(dir, 'node_modules/playwright'), { recursive: true }); writeFileSync(join(dir, 'node_modules/playwright/index.js'), FAKE_REFS); };

test('--ref répétable : URL finale revérifiée, échec partiel = code 0 et avertissement', () => {
  const w = world();
  try {
    fakeRefs(w.dir);
    const refs = ['deplacee', 'vers-local', 'vers-mobbin', 'vers-http'].flatMap(p => ['--ref', `https://exemple.com/${p}`]);
    const r = run([...BASE, ...refs], w.dir);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr.match(/avertissement : capture en échec/g).length, 3); assert.match(r.stderr, /URL finale refusée/);
    assert.deepEqual(readdirSync(join(w.dir, '.audit/inspiration')), ['vitrine-ref1-exemple-com-1.png']);
    assert.match(readFileSync(join(w.dir, 'r.md'), 'utf8'), /- URL finale : <https:\/\/ailleurs\.example\.com\/>/);
  } finally { w.cleanup(); }
});

test('toutes les captures en échec : code 1, rapport écrit', () => {
  const w = world();
  try {
    fakeRefs(w.dir);
    const r = run([...BASE, '--ref', 'https://exemple.com/panne', '--ref', 'https://exemple.com/vers-local'], w.dir);
    assert.equal(r.status, 1, r.stderr); assert.ok(existsSync(join(w.dir, 'r.md')));
  } finally { w.cleanup(); }
});

test('--ref : nom résolu vers une adresse locale, privée, link-local ou CGNAT = refusé sans être ouvert', () => {
  const w = world();
  try {
    fakeRefs(w.dir);
    const hosts = Object.keys(DNS);
    const r = run([...BASE, ...hosts.flatMap(h => ['--ref', `https://${h}/`])], w.dir);
    assert.equal(r.status, 1, r.stderr);
    assert.equal(r.stderr.match(/URL refusée : adresse locale ou privée \(DNS\)/g).length, hosts.length - 1);
    assert.equal(r.stderr.match(/URL refusée : résolution DNS impossible/g).length, 1);
    assert.deepEqual(readdirSync(join(w.dir, '.audit/inspiration')), []);
  } finally { w.cleanup(); }
});

// Faux playwright : goto passe par le gestionnaire de route(). route.fetch note l'adresse demandée et rend les redirections de la table.
const FAKE_REDIRECTS = `const { writeFileSync, appendFileSync } = require('node:fs');
const TO = { '/vers-local': 'https://127.0.0.1/x', '/vers-mobbin': 'https://mobbin.com/x', '/vers-http': 'http://exemple.com/x', '/vers-prive': 'https://boucle.example.com/x',
  '/chaine': '/saut', '/saut': 'https://ailleurs.example.com/fin', '/boucle': '/boucle', '/img-local': 'https://127.0.0.1/i', '/img-mobbin': 'https://mobbin.com/i', '/img-ok': '/img-fin' };
let handler, current = '';
const frame = {};
async function ask(url, navigation) {
  let done = false;
  await handler({
    request: () => ({ url: () => url, method: () => 'GET', isNavigationRequest: () => navigation, frame: () => frame }),
    fetch: async (o) => {
      if (o.maxRedirects !== 0) throw new Error('redirections suivies par Playwright');
      appendFileSync('demandes.log', o.url + '\\n');
      const to = TO[new URL(o.url).pathname];
      return { status: () => (to ? 302 : 200), headers: () => (to ? { location: to } : {}) };
    },
    fulfill: async () => { done = true; }, abort: async () => {}, continue: async () => { throw new Error('continue interdit'); },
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

test('redirections : suivies à la main, chaque saut revérifié avant d\'être demandé', () => {
  const w = world();
  try {
    mkdirSync(join(w.dir, 'node_modules/playwright'), { recursive: true });
    writeFileSync(join(w.dir, 'node_modules/playwright/index.js'), FAKE_REDIRECTS);
    const refs = ['vers-local', 'vers-mobbin', 'vers-http', 'vers-prive', 'boucle', 'chaine'].flatMap(p => ['--ref', `https://exemple.com/${p}`]);
    const r = run([...BASE, ...refs], w.dir);
    assert.equal(r.status, 0, r.stderr);
    for (const reason of [/adresse IP/, /Mobbin/, /https seulement/, /adresse locale ou privée/, /trop de redirections/]) assert.match(r.stderr, reason);
    assert.equal(r.stderr.match(/avertissement : capture en échec/g).length, 5);
    const asked = readFileSync(join(w.dir, 'demandes.log'), 'utf8').trim().split('\n');
    for (const url of asked) assert.doesNotMatch(url, /^http:|\/\/(127\.0\.0\.1|mobbin\.com|boucle\.example)/);
    for (const url of ['https://exemple.com/saut', 'https://ailleurs.example.com/fin', 'https://ailleurs.example.com/img-fin']) assert.ok(asked.includes(url), url);
    assert.match(readFileSync(join(w.dir, 'r.md'), 'utf8'), /- URL finale : <https:\/\/ailleurs\.example\.com\/fin>/);
  } finally { w.cleanup(); }
});

test('contenu du skill : frontmatter, 6 modes, règles clés, références présentes', () => {
  const md = readFileSync(join(SKILL, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
  const front = md.match(/^---\n([\s\S]*?)\n---\n/)?.[1];
  assert.ok(front, 'frontmatter'); assert.match(front, /^name: studio-premium$/m); assert.match(front, /^description: .{80,1024}$/m);
  for (const trigger of ['site vitrine', 'dashboard user ou admin', 'auditer un site', 'site premium']) assert.ok(front.includes(trigger), trigger);
  for (const mode of ['Créer', 'Refaire', 'Dashboard', 'Audit', 'Film 3D', 'Motion']) assert.ok(md.includes(`- **${mode}** :`), mode);
  for (const phrase of [/inspiration obligatoire/i, /home seule/i, /media\.mjs remplace le générateur de médias de scroll-craft/, /Mobbin\*{0,2} est exclu/, /rends la main à l'agent principal/, /Aucun script lancé sans le dire/]) assert.match(md, phrase);
  const cited = [...new Set(md.match(/references\/[\w-]+\.md/g))].sort();
  assert.deepEqual(cited, readdirSync(join(SKILL, 'references')).map(f => `references/${f}`).sort());
  assert.equal(cited.length, 13);
  const medias = readFileSync(join(SKILL, 'references/medias.md'), 'utf8');
  for (const phrase of [/Image détourée requise/, /couleurs par sommet, \*\*sans textures PBR/, /RMBG-2\.0/, /nvdiffrast/, /DINOv3/, /limite de dépense dans le tableau de bord Modal/]) assert.match(medias, phrase);
});

test('mode Film 3D : règles clés, référence présente, outils cités', () => {
  const md = readFileSync(join(SKILL, 'SKILL.md'), 'utf8');
  const ref = readFileSync(join(SKILL, 'references/film-3d.md'), 'utf8');
  assert.match(md, /- \*\*Film 3D\*\* : optionnel/);
  for (const phrase of [/défilement libre/i, /page utilisable sans la vidéo/i, /accord chiffré/i]) { assert.match(md, phrase); assert.match(ref, phrase); }
  for (const tool of ['media.mjs film', 'media.mjs edit', 'scrub-film.js', 'film-check.mjs']) assert.ok(md.includes(tool), tool);
});