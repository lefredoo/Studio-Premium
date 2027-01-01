// Content of the reference files: presence, key sections, cross-references.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const read = f => readFileSync(join(ROOT, f), 'utf8');
const ref = f => read(`skills/studio-premium/references/${f}`);
const contains = (text, expected) => { for (const a of expected) assert.ok(text.includes(a), `missing: ${a}`); };

test('tells.md: sections, sign → fix form and credit', () => {
  contains(ref('tells.md'), ['## Colors and surfaces', '## Typography', '## Layout', '## Visuals', '## Motion',
    '| Observable sign | Fix |', 'inspired by unslop, by Damir Sokolovsky (@heydamir), https://heydamir.design/unslop, CC BY 4.0']);
  contains(read('NOTICE'), ['inspired by unslop, by Damir Sokolovsky (@heydamir), https://heydamir.design/unslop, CC BY 4.0']);
});

test('copy.md: tics, headlines and positive alternative', () => {
  contains(ref('copy.md'), ['## Tics', '## Headline patterns', '## Microcopy', '| Avoid | Do |']);
});

test('tells and copy are listed and mandatory (home page, audit, checklist)', () => {
  const skill = read('skills/studio-premium/SKILL.md');
  contains(skill, ['- `references/tells.md`', '- `references/copy.md`', '**Before asking for approval**']);
  for (const f of ['audit.md', 'launch-checklist.md']) contains(ref(f), ['tells.md', 'copy.md']);
});

test('motion.md: sourced starting values and anti-patterns', () => {
  contains(ref('motion.md'), ['cubic-bezier(.2,.8,.2,1)', 'design-taste-frontend', 'fluid-functionalism',
    '## Motion anti-patterns', 'transition: all', 'hover:scale', 'WCAG 2.2.2']);
});

test('gate: PASS accepts the out-of-gate items, listed separately', () => {
  contains(ref('method.md'), ['`PASS`: every item is compliant, not applicable, waived, "to be done by the user" or "to be measured after launch" (field INP, for example)', 'count neither as a gap nor as a waiver']);
  contains(ref('launch-checklist.md'), ['Mark each item: done (with the evidence), to be done by the user, to be measured after launch (field INP, for example), or not applicable (with the reason).', '"to be done by the user" and "to be measured after launch" are listed separately', 'count neither as a gap nor as a waiver']);
});

test('gate, budgets, surfaces, states, React and accessibility', () => {
  contains(ref('method.md'), ['docs/design/gate.md', 'At most 3 rounds', 'at least 12 characters', 'At most 5', '`PASS`', '`FAIL`', '`OPEN`']);
  contains(ref('showcase.md'), ['FCP ≤ 1.8 s', 'TBT ≤ 200 ms', 'TTFB ≤ 0.8 s', 'web.dev', '## Surface details', '## States', 'first field in error']);
  contains(ref('dashboard.md'), ['nested radius', 'barrel', 'content-visibility', 'vercel-react-best-practices']);
  contains(ref('launch-checklist.md'), ['docs/design/gate.md', 'WCAG 2.4.7', 'WCAG 4.1.3', 'tabular-nums', 'text-wrap: balance']);
});
