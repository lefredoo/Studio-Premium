// Writes out/texts.json (on-screen windows of the texts) for motion-check.mjs.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { texts } from '../src/formats.mjs';

const data = JSON.parse(readFileSync(new URL('../src/scenes.json', import.meta.url), 'utf8'));
mkdirSync(new URL('../out/', import.meta.url), { recursive: true });
writeFileSync(new URL('../out/texts.json', import.meta.url), JSON.stringify(texts(data), null, 2) + '\n');
console.log('out/texts.json written');
