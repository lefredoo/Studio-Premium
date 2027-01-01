// Writes out/textes.json (on-screen windows of the texts) for motion-check.mjs.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { textes } from '../src/formats.mjs';

const data = JSON.parse(readFileSync(new URL('../src/scenes.json', import.meta.url), 'utf8'));
mkdirSync(new URL('../out/', import.meta.url), { recursive: true });
writeFileSync(new URL('../out/textes.json', import.meta.url), JSON.stringify(textes(data), null, 2) + '\n');
console.log('out/textes.json written');
