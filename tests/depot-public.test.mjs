// The repository is public: no personal path, real e-mail address or private network address may enter it.
// Your own patterns (names, domains): STUDIO_PREMIUM_PRIVATE_PATTERNS variable (comma-separated)
// or untracked .private-patterns file (commas or line breaks). They are compared as is, case-insensitively.
// An intended private network address (fixture, blocked range) carries the "ip-voulue" marker on its line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const LOCAL = join(ROOT, '.private-patterns');
const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.name === '.git' || e.name === 'node_modules' || e.name === '__pycache__' ? [] : e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);

const OCTET = String.raw`\.\d{1,3}`;
const GENERIQUES = {
  'personal Windows path': /[a-z]:[\\/]+Users[\\/]/i,
  'Unix home folder': /\/home\/[a-z_][\w.-]*/i,
  // Accepted: noreply addresses and domains reserved for examples.
  'e-mail address': /(?<![\w.+-])(?![\w.+-]*noreply@)[\w.+-]+@(?![\w.-]*(?:noreply\.github\.com|example\.(?:com|org|net)|\.(?:example|test|invalid))(?![\w.-]))(?:[a-z0-9-]+\.)+[a-z]{2,}/i,
};
// 10/8, 172.16/12, 192.168/16, 100.64/10 (tailnet) and MagicDNS names.
const RESEAU = new RegExp(String.raw`(?<![\d.])(?:10${OCTET}|172\.(?:1[6-9]|2\d|3[01])|192\.168|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))${OCTET}${OCTET}(?![\d.])|[a-z0-9-]+\.ts\.net\b`, 'i');

const prives = () => [process.env.STUDIO_PREMIUM_PRIVATE_PATTERNS ?? '', existsSync(LOCAL) ? readFileSync(LOCAL, 'utf8') : '']
  .flatMap(s => s.split(/[,\r\n]/)).map(s => s.trim().toLowerCase()).filter(Boolean);

test('public repository: no private pattern in the files', () => {
  const files = walk(ROOT).filter(f => f !== LOCAL);
  assert.ok(files.length > 20);
  const motifs = prives(), trouves = [];
  for (const f of files) {
    const nom = relative(ROOT, f), texte = `${nom}\n${readFileSync(f, 'utf8')}`;
    for (const [type, motif] of Object.entries(GENERIQUES)) if (motif.test(texte)) trouves.push(`${nom}: ${type}`);
    texte.split('\n').forEach((ligne, i) => { if (RESEAU.test(ligne) && !ligne.includes('ip-voulue')) trouves.push(`${nom}:${i}: private network address`); });
    // The matched pattern is not echoed: the output of a public CI would expose it.
    motifs.forEach((m, i) => { if (texte.toLowerCase().includes(m)) trouves.push(`${nom}: private pattern #${i + 1}`); });
  }
  assert.deepEqual(trouves, []);
});
