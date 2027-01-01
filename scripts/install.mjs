#!/usr/bin/env node
// install.mjs: copies the skills of this repository into ~/.kiro/skills and/or ~/.claude/skills (Windows, Linux, macOS). No dependency.
//   node scripts/install.mjs [--target kiro|claude|both] [--dest <dir>] [--dry-run] [--skill <name>]...
// A skill already installed is first moved to <skills folder>-backup/<timestamp>/ (outside the skills folder, so that no tool loads it).
// Exit codes: 0 success, 1 failure, 2 usage.
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE = fileURLToPath(new URL('../skills/', import.meta.url));
const SKILLS = readdirSync(SOURCE, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort();
const USAGE = 'usage: node scripts/install.mjs [--target kiro|claude|both] [--dest <dir>] [--dry-run] [--skill <name>]...';

function parseArgs(argv) {
  const o = { target: undefined, dest: undefined, dryRun: false, skills: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') { o.dryRun = true; continue; }
    if (a === '--help' || a === '-h') { o.help = true; continue; }
    if (!['--target', '--dest', '--skill'].includes(a)) return { error: `unknown argument: ${a}` };
    const value = argv[++i];
    if (!value || value.startsWith('--')) return { error: `${a}: missing value` };
    if (a === '--skill') o.skills.push(value); else o[a.slice(2)] = value;
  }
  if (o.target && !['kiro', 'claude', 'both'].includes(o.target)) return { error: '--target: kiro, claude or both' };
  if (o.target && o.dest) return { error: '--target and --dest cannot be combined' };
  const unknown = o.skills.find(s => !SKILLS.includes(s));
  if (unknown) return { error: `unknown skill: ${unknown} (available: ${SKILLS.join(', ')})` };
  o.skills = o.skills.length ? [...new Set(o.skills)] : SKILLS;
  return o;
}

const destinations = o => o.dest ? [resolve(o.dest)]
  : (o.target === 'kiro' ? ['.kiro'] : o.target === 'claude' ? ['.claude'] : ['.kiro', '.claude']).map(d => join(homedir(), d, 'skills'));

// Real path of a folder that may not exist yet: its closest existing parent is resolved.
const real = path => existsSync(path) ? realpathSync(path) : join(real(dirname(path)), basename(path));
const within = (parent, child) => { const r = relative(parent, child); return !isAbsolute(r) && r !== '..' && !r.startsWith(`..${sep}`); };
// lstat also sees a broken link, which existsSync does not.
const present = path => { try { lstatSync(path); return true; } catch { return false; } };

// Own recursive copy: fs.cpSync has had bugs with non-ASCII paths on Windows.
function copy(from, to) {
  mkdirSync(to, { recursive: true });
  for (const e of readdirSync(from, { withFileTypes: true })) {
    if (e.name === '__pycache__' || e.name === 'node_modules') continue;
    if (e.isDirectory()) copy(join(from, e.name), join(to, e.name));
    else copyFileSync(join(from, e.name), join(to, e.name));
  }
}

function install(o) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const targets = destinations(o);
  const source = realpathSync(SOURCE);
  for (const dir of targets) {
    const path = real(dir);
    if (within(source, path) || within(path, source)) { console.error(`refused: ${dir} overlaps the source folder ${SOURCE}`); return 2; }
  }
  const verb = o.dryRun ? 'would ' : '';
  for (const dir of targets) {
    let backups = join(dirname(dir), `${basename(dir)}-backup`, stamp);
    for (let n = 2; existsSync(backups); n++) backups = join(dirname(dir), `${basename(dir)}-backup`, `${stamp}-${n}`);
    for (const name of o.skills) {
      const to = join(dir, name);
      if (present(to)) {
        const saved = join(backups, name);
        console.log(`${verb}back up ${to} -> ${saved}`);
        if (!o.dryRun) { mkdirSync(backups, { recursive: true }); renameSync(to, saved); }
      }
      console.log(`${verb}write ${to}`);
      if (!o.dryRun) copy(join(SOURCE, name), to);
    }
  }
  console.log(o.dryRun ? 'Dry run: nothing written.' : `Installed: ${o.skills.join(', ')}.`);
  return 0;
}

const o = parseArgs(process.argv.slice(2));
if (o.error) { console.error(`${o.error}\n${USAGE}`); process.exitCode = 2; }
else if (o.help) console.log(`${USAGE}\nSkills: ${SKILLS.join(', ')}`);
else {
  try { process.exitCode = install(o); }
  catch (e) { console.error(`install: ${String(e.message ?? e).split('\n')[0]}`); process.exitCode = 1; }
}
