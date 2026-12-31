// studio-premium-motion.test.mjs : mode Motion (motion-check en fonctions pures, contenu du skill, gabarit Remotion).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const SKILL = resolve('skills/studio-premium');
const read = p => readFileSync(join(SKILL, p), 'utf8').replace(/\r\n/g, '\n');
const load = p => import(pathToFileURL(join(SKILL, p)).href);
const walk = d => readdirSync(d).flatMap(n => statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]);

const { parseArgs, formatOf, checkFormat, darkRuns, checkTexts, main } = await load('scripts/motion-check.mjs');

test('formats : 16:9, 9:16, 1:1, et refus du reste', () => {
  assert.equal(formatOf(1920, 1080), '16:9'); assert.equal(formatOf(960, 540), '16:9');
  assert.equal(formatOf(1080, 1920), '9:16'); assert.equal(formatOf(1080, 1080), '1:1');
  assert.equal(formatOf(1440, 1080), null);
  assert.deepEqual(checkFormat({ width: 1920, height: 1080 }, '16:9'), []);
  assert.match(checkFormat({ width: 1080, height: 1080 }, '9:16')[0], /au lieu de 9:16/);
  assert.match(checkFormat({ width: 800, height: 600 })[0], /ni 16:9/);
});

test('écran noir : détecté dès une image, fondu toléré avec une durée', () => {
  const peaks = [200, 0, 200, 16, 16, 16, 200];
  assert.deepEqual(darkRuns(peaks, { fps: 10 }).map(r => [r.from, r.duration]), [[0.1, 0.1], [0.3, 0.3]]);
  assert.deepEqual(darkRuns(peaks, { fps: 10, maxSeconds: 0.2 }).map(r => r.from), [0.3]);
  assert.deepEqual(darkRuns([200, 41], { fps: 10 }), []);
});

test('textes : au moins 1,5 s d\'affichage d\'après les horodatages, marge et débordement', () => {
  const t = (debut, fin, boite) => ({ texte: 'x', debut, fin, ...(boite && { boite }) });
  assert.deepEqual(checkTexts([t(0.4, 1.9), t(2, 4, [0.1, 0.4, 0.8, 0.2])], { duration: 5 }), []);
  assert.match(checkTexts([t(1, 2.4)])[0], /affiché 1\.40 s, moins de 1\.5 s/);
  assert.match(checkTexts([t(4, 6)], { duration: 5 }).join('|'), /après la vidéo.*affiché 1\.00 s/);
  assert.match(checkTexts([t(0, 2, [0.5, 0.4, 0.6, 0.1])])[0], /débordement/);
  assert.match(checkTexts([t(0, 2, [0.01, 0.4, 0.5, 0.1])])[0], /cadrage/);
  assert.match(checkTexts([t(2, 2)])[0], /horodatage invalide/);
  assert.match(checkTexts([])[0], /liste vide/);
});

test('motion-check : usage (code 2) et message clair sans ffmpeg (code 3, ou 1 si un texte est trop court)', async () => {
  assert.ok(parseArgs([]).error); assert.ok(parseArgs(['v.mp4', '--format', '4:3']).error); assert.ok(parseArgs(['v.mp4', '--out']).error);
  const dir = mkdtempSync(join(tmpdir(), 'spm-'));
  const log = console.log, err = console.error; const lines = [];
  console.log = console.error = l => lines.push(String(l));
  try {
    const video = join(dir, 'v.mp4'), textes = join(dir, 't.json');
    writeFileSync(video, 'x'); writeFileSync(textes, JSON.stringify([{ texte: 'a', debut: 0, fin: 2 }]));
    const noTools = { has: () => false };
    assert.equal(await main([video, '--textes', textes], noTools), 3);
    assert.match(lines.join('\n'), /ffmpeg et ffprobe introuvable/);
    writeFileSync(textes, JSON.stringify([{ texte: 'a', debut: 0, fin: 1 }]));
    assert.equal(await main([video, '--textes', textes], noTools), 1);
    assert.equal(await main([join(dir, 'absente.mp4')], noTools), 2);
  } finally { console.log = log; console.error = err; rmSync(dir, { recursive: true, force: true }); }
});

test('contenu : mode Motion, 5 étapes, 3 validations, comparaison à la référence, licences, pas de @latest', () => {
  const skill = read('SKILL.md'), motion = read('references/motion.md');
  assert.match(skill, /^- \*\*Motion\*\*.*`references\/motion\.md`/m);
  for (const n of [1, 2, 3]) assert.ok(motion.includes(`(validation ${n})`), `validation ${n}`);
  assert.deepEqual([...motion.matchAll(/^### (\d)\. /gm)].map(m => m[1]), ['1', '2', '3', '4', '5']);
  for (const s of ['Relis le lot avant de le soumettre', 'remotion@<version> @remotion/cli@<version>', '4.0.553', 'https://www.remotion.dev/docs/license/pricing', '3 employés au plus', 'https://gsap.com/community/standard-license/', '@view-transition', 'un fondu à la place du déplacement', '../design-taste-frontend/references/motion.md']) assert.ok(motion.includes(s), s);
  assert.match(read('references/vitrine.md'), /GSAP.*gratuit.*usage commercial/i);
  for (const f of walk(SKILL).filter(f => /\.(md|json|mjs|jsx)$/.test(f))) assert.doesNotMatch(readFileSync(f, 'utf8'), /@latest/, f);
});

test('gabarit Remotion : versions exactes et égales, fichiers présents, aucune URL réseau', async () => {
  const dir = 'assets/motion/remotion';
  const pkg = JSON.parse(read(`${dir}/package.json`));
  for (const [n, v] of Object.entries(pkg.dependencies)) assert.match(v, /^\d+\.\d+\.\d+$/, n);
  assert.equal(pkg.dependencies.remotion, pkg.dependencies['@remotion/cli']);
  for (const f of walk(join(SKILL, 'assets/motion'))) assert.doesNotMatch(readFileSync(f, 'utf8').replaceAll('xmlns="http://www.w3.org/2000/svg"', ''), /https?:\/\/|(src|href|url\()\s*=?\s*["']?\/\//, f);
  const data = JSON.parse(read(`${dir}/src/scenes.json`));
  read(`${dir}/public/${data.logo}`);
  for (const f of walk(join(SKILL, dir, 'src')).filter(f => f.endsWith('.jsx'))) for (const [, rel] of readFileSync(f, 'utf8').matchAll(/from '(\.[^']+)'/g)) assert.ok(statSync(join(f, '..', rel)).isFile(), rel);
  const { FORMATS, textes, dureeTotale } = await load(`${dir}/src/formats.mjs`);
  assert.deepEqual(Object.values(FORMATS).map(s => formatOf(s.width, s.height)), ['16:9', '9:16', '1:1']);
  assert.deepEqual(checkTexts(textes(data), { duration: dureeTotale(data) / data.fps }), []);
});
