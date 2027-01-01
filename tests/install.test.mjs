// install.test.mjs: scripts/install.mjs, with a temporary home folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const INSTALL = resolve('scripts/install.mjs');
const SKILLS = ['audit-design', 'studio-premium', 'ui-stack'];
const world = () => {
  const dir = mkdtempSync(join(tmpdir(), 'ins-'));
  const run = (...args) => spawnSync(process.execPath, [INSTALL, ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, HOME: dir, USERPROFILE: dir } });
  return { dir, run, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
};

test('default: both tools, all skills, identical content; dry run writes nothing', () => {
  const w = world();
  try {
    const dry = w.run('--dry-run');
    assert.equal(dry.status, 0, dry.stderr); assert.match(dry.stdout, /would write /); assert.deepEqual(readdirSync(w.dir), []);
    const r = w.run();
    assert.equal(r.status, 0, r.stderr);
    for (const tool of ['.kiro', '.claude']) {
      assert.deepEqual(readdirSync(join(w.dir, tool, 'skills')).sort(), SKILLS);
      assert.deepEqual(readFileSync(join(w.dir, tool, 'skills/studio-premium/scripts/lib/media-core.mjs')), readFileSync('skills/studio-premium/scripts/lib/media-core.mjs'));
      assert.ok(!existsSync(join(w.dir, tool, 'skills-backup')));
    }
    assert.ok(r.stdout.includes(join(w.dir, '.kiro', 'skills', 'ui-stack')));
  } finally { w.cleanup(); }
});

test('--target and --skill limit what is written', () => {
  const w = world();
  try {
    const r = w.run('--target', 'claude', '--skill', 'ui-stack');
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(readdirSync(w.dir), ['.claude']); assert.deepEqual(readdirSync(join(w.dir, '.claude/skills')), ['ui-stack']);
  } finally { w.cleanup(); }
});

test('an existing skill is backed up outside the skills folder, never overwritten (--dest with spaces and accents)', () => {
  const w = world();
  try {
    const dest = join(w.dir, 'my skills été');
    mkdirSync(join(dest, 'ui-stack'), { recursive: true });
    writeFileSync(join(dest, 'ui-stack/SKILL.md'), 'mine');
    for (let i = 0; i < 2; i++) {
      const r = w.run('--dest', dest, '--skill', 'ui-stack');
      assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /back up /);
    }
    assert.deepEqual(readdirSync(dest), ['ui-stack']);
    const backups = readdirSync(`${dest}-backup`).sort();
    assert.equal(backups.length, 2);
    assert.equal(readFileSync(join(`${dest}-backup`, backups[0], 'ui-stack/SKILL.md'), 'utf8'), 'mine');
  } finally { w.cleanup(); }
});

test('refusals: unknown argument, missing value, bad target or skill, overlap with the source (code 2)', () => {
  const w = world();
  try {
    for (const args of [['--force'], ['extra'], ['--dest'], ['--target', 'vscode'], ['--skill', 'nope'], ['--target', 'kiro', '--dest', 'x'], ['--dest', resolve('skills')], ['--dest', resolve('.')]]) {
      const r = w.run(...args);
      assert.equal(r.status, 2, `${args.join(' ')}: ${r.stdout}`);
    }
    assert.deepEqual(readdirSync(w.dir), []);
  } finally { w.cleanup(); }
});
