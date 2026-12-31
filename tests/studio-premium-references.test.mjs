// Contenu des références ajoutées : présence, sections clés, renvois.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const lire = f => readFileSync(join(ROOT, f), 'utf8');
const ref = f => lire(`skills/studio-premium/references/${f}`);
const contient = (texte, attendus) => { for (const a of attendus) assert.ok(texte.includes(a), `absent : ${a}`); };

test('tells.md : sections, forme signe → correction et crédit', () => {
  contient(ref('tells.md'), ['## Couleurs et surfaces', '## Typographie', '## Mise en page', '## Visuels', '## Mouvement',
    '| Signe observable | Correction |', 'inspiré de unslop, @heydamir, CC BY 4.0']);
  contient(lire('NOTICE'), ['inspiré de unslop, @heydamir, CC BY 4.0']);
});

test('copy.md : tics, titres et alternative positive', () => {
  contient(ref('copy.md'), ['## Tics', '## Formes de titre', '## Micro-textes', '| À éviter | À faire |']);
});

test('tells et copy sont listés et obligatoires (home, audit, check-list)', () => {
  const skill = lire('skills/studio-premium/SKILL.md');
  contient(skill, ['- `references/tells.md`', '- `references/copy.md`', '**Avant de demander la validation**']);
  for (const f of ['audit.md', 'checklist-mise-en-ligne.md']) contient(ref(f), ['tells.md', 'copy.md']);
});
