// Distribution formats: Claude Code plugin marketplace (also read by skills.sh) and SKILL.md frontmatter (Kiro rules).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const read = path => readFileSync(join(ROOT, path), 'utf8');
const json = path => JSON.parse(read(path));
const SKILLS = readdirSync(join(ROOT, 'skills'), { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort();
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

test('marketplace.json: required fields, local plugin source, names matching plugin.json', () => {
  const market = json('.claude-plugin/marketplace.json');
  assert.match(market.name, NAME);
  assert.doesNotMatch(market.name, /claude|anthropic|^agent-skills$/); // reserved names
  assert.ok(market.description && market.owner.name);
  assert.equal(market.plugins.length, 1);
  for (const entry of market.plugins) {
    assert.ok(entry.description);
    assert.ok(entry.source.startsWith('./') && !entry.source.includes('..'), entry.source);
    assert.equal(json(join(entry.source, '.claude-plugin/plugin.json')).name, entry.name);
    // The plugin loads the default skills/ folder of its root.
    for (const skill of SKILLS) assert.ok(existsSync(join(ROOT, entry.source, 'skills', skill, 'SKILL.md')), skill);
  }
});

test('plugin.json: name, description and the version of package.json and CHANGELOG', () => {
  const plugin = json('.claude-plugin/plugin.json');
  assert.match(plugin.name, NAME);
  assert.ok(plugin.description);
  assert.equal(plugin.version, json('package.json').version);
  assert.equal(read('CHANGELOG.md').match(/^## (\S+)/m)[1], plugin.version);
});

test('SKILL.md frontmatter: name = folder, lengths, valid YAML scalars', () => {
  assert.deepEqual(SKILLS, ['audit-design', 'studio-premium', 'ui-stack']);
  for (const skill of SKILLS) {
    const block = read(`skills/${skill}/SKILL.md`).match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
    assert.ok(block, `${skill}: no frontmatter`);
    const fields = {};
    for (const line of block[1].split(/\r?\n/)) {
      const [, key, value] = line.match(/^([a-z-]+): (.+)$/) ?? [];
      assert.ok(key, `${skill}: one "key: value" per line expected`);
      // An unquoted value holding ": " or " #" is invalid or truncated YAML: skills.sh then skips the skill.
      assert.doesNotMatch(value, /: | #|:$|^[[\]{}&*!|>'"%@`#,?-]/, `${skill}: ${key} is not a plain YAML scalar`);
      fields[key] = value;
    }
    assert.equal(fields.name, skill);
    assert.match(fields.name, NAME);
    assert.ok(fields.name.length <= 64, `${skill}: name too long`);
    assert.ok(fields.description.length <= 1024, `${skill}: description too long`);
  }
});

test('README: every install way is documented', () => {
  const readme = read('README.md');
  const market = json('.claude-plugin/marketplace.json');
  for (const text of ['npx skills add lefredoo/Studio-Premium', 'https://skills.sh/b/lefredoo/Studio-Premium',
    '/plugin marketplace add lefredoo/Studio-Premium', `/plugin install ${market.plugins[0].name}@${market.name}`, 'node scripts/install.mjs',
    ...SKILLS.map(s => `https://github.com/lefredoo/Studio-Premium/tree/main/skills/${s}\n`)]) {
    assert.ok(readme.replace(/\r/g, '').includes(text), text);
  }
});
