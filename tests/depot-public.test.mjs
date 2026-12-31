// Le dépôt est public : aucun chemin personnel, adresse e-mail réelle ou adresse de réseau privé ne doit y entrer.
// Motifs propres à toi (noms, domaines) : variable STUDIO_PREMIUM_PRIVATE_PATTERNS (séparés par des virgules)
// ou fichier non suivi .private-patterns (virgules ou retours à la ligne). Ils sont comparés tels quels, sans casse.
// Une adresse de réseau privé voulue (fixture, plage bloquée) porte le marqueur « ip-voulue » sur sa ligne.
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
  'chemin Windows personnel': /[a-z]:[\\/]+Users[\\/]/i,
  'dossier personnel Unix': /\/home\/[a-z_][\w.-]*/i,
  // Admis : adresses noreply et domaines réservés aux exemples.
  'adresse e-mail': /(?<![\w.+-])(?![\w.+-]*noreply@)[\w.+-]+@(?![\w.-]*(?:noreply\.github\.com|example\.(?:com|org|net)|\.(?:example|test|invalid))(?![\w.-]))(?:[a-z0-9-]+\.)+[a-z]{2,}/i,
};
// 10/8, 172.16/12, 192.168/16, 100.64/10 (tailnet) et noms MagicDNS.
const RESEAU = new RegExp(String.raw`(?<![\d.])(?:10${OCTET}|172\.(?:1[6-9]|2\d|3[01])|192\.168|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))${OCTET}${OCTET}(?![\d.])|[a-z0-9-]+\.ts\.net\b`, 'i');

const prives = () => [process.env.STUDIO_PREMIUM_PRIVATE_PATTERNS ?? '', existsSync(LOCAL) ? readFileSync(LOCAL, 'utf8') : '']
  .flatMap(s => s.split(/[,\r\n]/)).map(s => s.trim().toLowerCase()).filter(Boolean);

test('dépôt public : aucun motif privé dans les fichiers', () => {
  const files = walk(ROOT).filter(f => f !== LOCAL);
  assert.ok(files.length > 20);
  const motifs = prives(), trouves = [];
  for (const f of files) {
    const nom = relative(ROOT, f), texte = `${nom}\n${readFileSync(f, 'utf8')}`;
    for (const [type, motif] of Object.entries(GENERIQUES)) if (motif.test(texte)) trouves.push(`${nom} : ${type}`);
    texte.split('\n').forEach((ligne, i) => { if (RESEAU.test(ligne) && !ligne.includes('ip-voulue')) trouves.push(`${nom}:${i} : adresse de réseau privé`); });
    // Le motif trouvé n'est pas recopié : la sortie d'une CI publique l'exposerait.
    motifs.forEach((m, i) => { if (texte.toLowerCase().includes(m)) trouves.push(`${nom} : motif privé n°${i + 1}`); });
  }
  assert.deepEqual(trouves, []);
});
