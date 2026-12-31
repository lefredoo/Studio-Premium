#!/usr/bin/env node
// shoot.mjs — captures d'écran multi-viewports + métriques DOM objectives pour l'audit design.
// Usage : node shoot.mjs --url http://localhost:3000 [--url http://localhost:3000/pricing] [--out .audit/screens] [--dark] [--wait 800]
// Prérequis : playwright (npm i -D playwright) et un navigateur (npx playwright install chromium). Lecture seule : ne remplit aucun formulaire.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const a = process.argv.slice(2);
const urls = []; let out = '.audit/screens', dark = false, wait = 800;
for (let i = 0; i < a.length; i++) {
  if (a[i] === '--url') urls.push(a[++i]);
  else if (a[i] === '--out') out = a[++i];
  else if (a[i] === '--dark') dark = true;
  else if (a[i] === '--wait') wait = Number(a[++i]);
}
if (!urls.length) { console.error('Usage : node shoot.mjs --url <url> [--url ...] [--out dir] [--dark]'); process.exit(2); }
for (const u of urls) if (!/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(u)) { console.error(`Refusé : ${u} n'est pas local. L'audit design ne touche que localhost.`); process.exit(2); }

let chromium;
try {
  // Résolution depuis le PROJET (cwd), pas depuis l'emplacement du script (installé dans ~/.kiro ou ~/.claude).
  const { createRequire } = await import('node:module'); const { pathToFileURL } = await import('node:url');
  const req = createRequire(join(process.cwd(), 'noop.js'));
  const pw = await import(pathToFileURL(req.resolve('playwright')).href);
  chromium = pw.chromium || pw.default?.chromium;
  if (!chromium) throw new Error('chromium absent');
} catch { console.error('Playwright introuvable. Installer : npm i -D playwright puis npx playwright install chromium'); process.exit(3); }

const VIEWS = [['mobile', 375, 812], ['tablette', 768, 1024], ['bureau', 1280, 800]];
const schemes = dark ? ['light', 'dark'] : ['light'];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const report = [];
for (const url of urls) {
  const slug = new URL(url).pathname.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home';
  for (const scheme of schemes) for (const [vn, w, h] of VIEWS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });
    page.on('pageerror', e => errors.push(String(e).slice(0, 160)));
    try { await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 }); } catch (e) { errors.push('navigation: ' + String(e).slice(0, 120)); }
    await page.waitForTimeout(wait);
    const file = join(out, `${slug}-${vn}-${scheme}.png`);
    await page.screenshot({ path: file, fullPage: true }).catch(e => errors.push('capture: ' + e.message.slice(0, 100)));
    const m = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const els = [...document.querySelectorAll('body *')];
      const overflow = els.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > vw + 1 || r.left < -1); }).length;
      const tiny = [...document.querySelectorAll('a,button,[role=button],input,select,textarea')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.width < 44 || r.height < 44); }).length;
      const fonts = new Set(els.slice(0, 600).map(e => getComputedStyle(e).fontFamily.split(',')[0].trim().replace(/["']/g, '')));
      const sizes = new Set(els.slice(0, 600).map(e => getComputedStyle(e).fontSize));
      return {
        pageWidthOverflow: document.documentElement.scrollWidth > vw + 1, overflowingElements: overflow,
        h1: document.querySelectorAll('h1').length, imagesWithoutAlt: [...document.images].filter(i => !i.hasAttribute('alt')).length,
        smallTapTargets: tiny, fontFamilies: [...fonts].slice(0, 6), distinctFontSizes: sizes.size,
        buttonsWithoutLabel: [...document.querySelectorAll('button')].filter(b => !(b.textContent || '').trim() && !b.getAttribute('aria-label')).length,
        pageHeight: document.documentElement.scrollHeight, lang: document.documentElement.lang || null,
      };
    }).catch(() => ({}));
    report.push({ url, view: vn, width: w, scheme, screenshot: file, consoleErrors: errors.slice(0, 5), ...m });
    await ctx.close();
  }
}
await browser.close();
writeFileSync(join(out, 'metrics.json'), JSON.stringify(report, null, 2));
console.log(`Captures : ${report.length} dans ${out}/ ; métriques : ${out}/metrics.json`);
for (const r of report) {
  const flags = [r.pageWidthOverflow && 'DÉBORDEMENT HORIZONTAL', r.imagesWithoutAlt && `${r.imagesWithoutAlt} img sans alt`, r.h1 !== 1 && `${r.h1} h1`, r.smallTapTargets && `${r.smallTapTargets} cibles <44px`, r.buttonsWithoutLabel && `${r.buttonsWithoutLabel} bouton(s) sans libellé`, r.consoleErrors?.length && `${r.consoleErrors.length} erreur(s) console`].filter(Boolean);
  console.log(`- ${r.url} ${r.view}/${r.scheme} : ${flags.join(' ; ') || 'rien à signaler'} ; polices : ${(r.fontFamilies || []).join(', ')}`);
}
