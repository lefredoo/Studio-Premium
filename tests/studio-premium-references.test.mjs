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
    '| Signe observable | Correction |', 'inspiré de unslop, par Damir Sokolovsky (@heydamir), https://heydamir.design/unslop, CC BY 4.0']);
  contient(lire('NOTICE'), ['inspiré de unslop, par Damir Sokolovsky (@heydamir), https://heydamir.design/unslop, CC BY 4.0']);
});

test('copy.md : tics, titres et alternative positive', () => {
  contient(ref('copy.md'), ['## Tics', '## Formes de titre', '## Micro-textes', '| À éviter | À faire |']);
});

test('tells et copy sont listés et obligatoires (home, audit, check-list)', () => {
  const skill = lire('skills/studio-premium/SKILL.md');
  contient(skill, ['- `references/tells.md`', '- `references/copy.md`', '**Avant de demander la validation**']);
  for (const f of ['audit.md', 'checklist-mise-en-ligne.md']) contient(ref(f), ['tells.md', 'copy.md']);
});

test('motion.md : valeurs de départ sourcées et anti-patterns', () => {
  contient(ref('motion.md'), ['cubic-bezier(.2,.8,.2,1)', 'design-taste-frontend', 'fluid-functionalism',
    '## Anti-patterns de mouvement', 'transition: all', 'hover:scale', 'WCAG 2.2.2']);
});

test('gate : PASS admet les points hors gate, listés à part', () => {
  contient(ref('methode.md'), ["`PASS` : chaque point est conforme, sans objet, dérogé, « à faire par l'utilisateur » ou « à mesurer après la mise en ligne » (par exemple l'INP terrain)", 'ne comptent ni comme écart ni comme dérogation']);
  contient(ref('checklist-mise-en-ligne.md'), ["Note chaque point : fait (avec la preuve), à faire par l'utilisateur, à mesurer après la mise en ligne (par exemple l'INP terrain), ou sans objet (avec la raison).", "« à faire par l'utilisateur » et « à mesurer après la mise en ligne » sont listés à part", 'ne comptent ni comme écart ni comme dérogation']);
});

test('gate, budgets, surfaces, états, React et accessibilité', () => {
  contient(ref('methode.md'), ['docs/design/gate.md', '3 tours au plus', 'au moins 12 caractères', '5 au plus', '`PASS`', '`FAIL`', '`OPEN`']);
  contient(ref('vitrine.md'), ['FCP ≤ 1,8 s', 'TBT ≤ 200 ms', 'TTFB ≤ 0,8 s', 'web.dev', '## Détails de surface', '## États', 'premier champ en erreur']);
  contient(ref('dashboard.md'), ['rayon imbriqué', 'barrel', 'content-visibility', 'vercel-react-best-practices']);
  contient(ref('checklist-mise-en-ligne.md'), ['docs/design/gate.md', 'WCAG 2.4.7', 'WCAG 4.1.3', 'tabular-nums', 'text-wrap: balance']);
});
