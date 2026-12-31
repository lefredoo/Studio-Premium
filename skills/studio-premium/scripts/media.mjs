#!/usr/bin/env node
// media.mjs : visuels du skill studio-premium, avec des modèles open source à usage commercial seulement. Rien ne part sans --yes (accord donné après le manifeste).
//   node media.mjs plan <lot.json>                       affiche le manifeste, ne génère rien
//   node media.mjs still "<prompt>" <sortie.png> [--ar 1:1|16:9|9:16|4:3] [--seed N] [--model flux-1-schnell] --yes
//   node media.mjs shot "<prompt>" <image-tete.png> <sortie.mp4> [--dur 5] [--res 480p] [--provider kaggle|modal] --yes
//   node media.mjs mesh <image.png à fond transparent> <sortie.glb> [--seed N] --yes
//   node media.mjs edit "<prompt>" <sortie.png> --ref a.png [--ref b.png]… [--ar R] [--seed N] --yes       (4 références au plus)
//   node media.mjs film "<prompt>" <debut.png> <fin.png> <sortie.mp4> [--dur 5] [--res 720p] [--seed N] --yes  (écrit aussi <sortie>.speedmap.json)
//   node media.mjs run <lot.json> --yes
// Vidéo : KAGGLE_USERNAME et KAGGLE_KEY dans l'environnement.
// Modal (3D, edit, film, repli vidéo) : MODAL_TOKEN_ID et MODAL_TOKEN_SECRET dans l'environnement ; plafond MODAL_MONTHLY_CREDIT_USD (30 $), journal ~/.cache/studio-premium/modal-ledger.json.
// Images : MEDIA_LLM_BASE_URL (proxy compatible OpenAI, finit par /v1) et MEDIA_LLM_KEY (clé du proxy) ; MEDIA_LLM_HTTP_HOSTS (facultative) : hôtes admis en HTTP, séparés par des virgules.
// Sorties : chemins écrits sur stdout, erreurs sur stderr. Codes : 0 succès, 1 échec ou lot partiel, 2 usage, 3 accord ou configuration manquant.
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { resolve, relative, join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { MediaError, SIZES, MAX_BYTES, EXPECT, manifest, checkContent, writeAtomic, readCapped, safeDownload, appendMediaLog, sniff, MAX_REFS, formatNote, checkSpeedmap, kaggle, kaggleRun, pollMs, sleep, runCli, estimateUsd, assertBudget, chargeBudget, hasTransparency, withExtension } from './lib/media-core.mjs';

const USAGE = 'usage : media.mjs plan <lot.json> | still "<prompt>" <sortie.png> [--ar R] [--seed N] [--model M] --yes | shot "<prompt>" <image> <sortie.mp4> [--dur N] [--res 480p] [--provider kaggle|modal] --yes | mesh <image.png> <sortie.glb> [--seed N] --yes | edit "<prompt>" <sortie.png> --ref a.png… [--ar R] --yes | film "<prompt>" <début> <fin> <sortie.mp4> [--dur N] [--res 720p] --yes | run <lot.json> --yes';
const VALUE_FLAGS = ['ar', 'seed', 'model', 'dur', 'res', 'provider'];
function parseArgs(argv) {
  const pos = [], opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--yes') opts.yes = true;
    else if (a === '--ref') {
      if (i + 1 >= argv.length) throw new MediaError(`option inconnue ou sans valeur.\n${USAGE}`, 2);
      (opts.ref ??= []).push(argv[++i]);
    }
    else if (a.startsWith('--')) {
      const name = a.slice(2);
      if (!VALUE_FLAGS.includes(name) || i + 1 >= argv.length) throw new MediaError(`option inconnue ou sans valeur.\n${USAGE}`, 2);
      opts[name] = argv[++i];
    } else pos.push(a);
  }
  return { pos, opts };
}
const num = v => v === undefined ? undefined : /^-?\d+$/.test(v) ? Number(v) : v;

// ------------------------------------------------------------------ images (LiteLLM)
// Chaque entrée est un nom d'hôte seul. La valeur fautive n'est pas recopiée : elle peut contenir des identifiants.
const HOSTNAME = /^[a-z0-9_]([a-z0-9_-]*[a-z0-9_])?(\.[a-z0-9_]([a-z0-9_-]*[a-z0-9_])?)*$/i;
function httpHosts() {
  const raw = process.env.MEDIA_LLM_HTTP_HOSTS;
  if (!raw) return [];
  return raw.split(',').map((h, i) => {
    if (!HOSTNAME.test(h)) throw new MediaError(`MEDIA_LLM_HTTP_HOSTS : entrée n°${i + 1} invalide (nom d'hôte seul attendu, sans schéma, port, joker ni espace)`, 3);
    return h.toLowerCase();
  });
}
function llmConfig() {
  const base = process.env.MEDIA_LLM_BASE_URL, key = process.env.MEDIA_LLM_KEY;
  if (!base || !key) throw new MediaError('configuration manquante : MEDIA_LLM_BASE_URL et MEDIA_LLM_KEY', 3);
  let u; try { u = new URL(base); } catch { throw new MediaError('MEDIA_LLM_BASE_URL invalide', 3); }
  // HTTP seulement sur la boucle locale et les hôtes nommés par MEDIA_LLM_HTTP_HOSTS (réseau privé, Docker).
  const listed = httpHosts();
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]', ...listed].includes(u.hostname))) throw new MediaError('MEDIA_LLM_BASE_URL doit être en HTTPS', 3);
  return { base: base.replace(/\/+$/, ''), key, host: u.hostname };
}

async function still(item) {
  const { base, key, host } = llmConfig();
  // Cloudflare refuse « seed » pour FLUX (HTTP 400, essai réel) : elle n'est pas envoyée.
  const seeded = item.seed !== undefined && item.model !== 'flux-1-schnell';
  if (item.seed !== undefined && !seeded) process.stderr.write('--seed ignoré : Cloudflare ne l\'accepte pas pour FLUX\n');
  const max = MAX_BYTES.still, body = { model: item.model, prompt: item.prompt, n: 1, size: SIZES[item.ar ?? '1:1'], ...(seeded ? { seed: item.seed } : {}) };
  let json;
  try {
    const r = await fetch(`${base}/images/generations`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(120000), headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify(body) });
    if (r.status === 429) {
      await r.body?.cancel();
      const s = Number(r.headers.get('retry-after'));
      throw new MediaError(`quota épuisé, réessayer après ${s > 0 ? `${Math.ceil(s)} s` : 'la remise à zéro quotidienne (00:00 UTC)'}`, 1, { quota: true });
    }
    if (!r.ok) { await r.body?.cancel(); throw new MediaError(`le proxy LiteLLM a refusé la demande (HTTP ${r.status})`); }
    const raw = await readCapped(r, Math.ceil(max * 4 / 3) + 65536);
    try { json = JSON.parse(raw.toString('utf8')); } catch { throw new MediaError('réponse illisible du proxy LiteLLM'); }
  } catch (e) {
    if (e instanceof MediaError) throw e;
    throw new MediaError(e?.name === 'TimeoutError' ? 'proxy LiteLLM : délai dépassé' : 'proxy LiteLLM injoignable');
  }
  const d = json?.data?.[0];
  const out = resolve(item.out);
  if (typeof d?.b64_json === 'string') {
    const buf = Buffer.from(d.b64_json, 'base64');
    const type = checkContent(buf, { maxBytes: max, expect: EXPECT.still });
    const path = withExtension(out, type);
    writeAtomic(path, buf);
    return path;
  }
  if (typeof d?.url === 'string') {
    // Le type n'est connu qu'après le téléchargement : rien n'est écrit avant son contrôle, et seul le chemin du type réel est touché.
    const { path } = await safeDownload(d.url, out, { allowHosts: [host], maxBytes: max, expect: EXPECT.still, pathFor: type => withExtension(out, type) });
    return path;
  }
  throw new MediaError('réponse sans image');
}

// ------------------------------------------------------------------ fichiers d'entrée et sorties des calculs distants
const HERE = fileURLToPath(new URL('.', import.meta.url));
function readRef(path, types = ['png', 'jpeg', 'webp']) {
  let buf;
  try { if (statSync(path).size > MAX_BYTES.still) throw new MediaError(`image de départ trop volumineuse : ${path}`, 2); buf = readFileSync(path); }
  catch (e) { if (e instanceof MediaError) throw e; throw new MediaError(`image de départ introuvable : ${path}`, 2); }
  if (!types.includes(sniff(buf))) throw new MediaError(`image de départ au mauvais format (${types.join(', ')}) : ${path}`, 2);
  return buf;
}
// Contrôle le fichier rendu par la CLI (taille, signature) puis l'écrit à sa place.
function deliver(source, item) {
  let size;
  try { size = statSync(source).size; } catch { throw new MediaError('aucun fichier produit par le fournisseur'); }
  if (size > MAX_BYTES[item.kind]) throw new MediaError(`fichier trop volumineux (plus de ${MAX_BYTES[item.kind] / 1048576} Mo)`);
  const buf = readFileSync(source);
  checkContent(buf, { maxBytes: MAX_BYTES[item.kind], expect: EXPECT[item.kind] });
  const out = resolve(item.out);
  writeAtomic(out, buf);
  return out;
}
const lockedLines = path => readFileSync(path, 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));

// ------------------------------------------------------------------ vidéo (Kaggle)
function kaggleConfig(items) {
  if (!process.env.KAGGLE_USERNAME || !process.env.KAGGLE_KEY) throw new MediaError('configuration manquante : KAGGLE_USERNAME et KAGGLE_KEY', 3);
  for (const i of items) readRef(i.ref);
}

async function shotKaggle(item) {
  const owner = process.env.KAGGLE_USERNAME, slug = `studio-premium-${randomBytes(4).toString('hex')}`;
  const template = join(HERE, 'kaggle', 'wan22');
  const tmp = mkdtempSync(join(tmpdir(), 'spm-kaggle-'));
  let sent = false;
  try {
    const data = join(tmp, 'data'), kernel = join(tmp, 'kernel'), dataset = `${owner}/${slug}-in`;
    mkdirSync(data); mkdirSync(kernel);
    // L'image de départ part dans un jeu de données privé, propre à cet appel.
    writeFileSync(join(data, 'input.png'), readRef(item.ref));
    writeFileSync(join(data, 'dataset-metadata.json'), JSON.stringify({ title: `${slug}-in`, id: dataset, licenses: [{ name: 'other' }] }));
    process.stderr.write(`Kaggle : noyau privé ${slug} et jeu de données privé ${slug}-in (restent sur le compte Kaggle)\n`);
    sent = true; // même un envoi en échec peut avoir créé le jeu de données
    await kaggle(['datasets', 'create', '-p', data], 'envoi de l\'image');
    for (let i = 0; !/\bready\b/i.test(await kaggle(['datasets', 'status', dataset], 'préparation de l\'image')); i++) {
      if (i >= 40) throw new MediaError('Kaggle : le jeu de données n\'est pas prêt');
      await sleep(Math.min(pollMs(), 15000));
    }
    const b64 = v => Buffer.from(v, 'utf8').toString('base64');
    const script = readFileSync(join(template, 'run.py'), 'utf8')
      .replace('__PARAMS_B64__', b64(JSON.stringify({ prompt: item.prompt, dur: item.dur ?? 5, seed: item.seed ?? 0 })))
      .replace('__REQUIREMENTS_B64__', b64(lockedLines(join(template, 'requirements.lock.txt')).join('\n')));
    writeFileSync(join(kernel, 'run.py'), script);
    const meta = JSON.parse(readFileSync(join(template, 'kernel-metadata.template.json'), 'utf8'));
    Object.assign(meta, { id: `${owner}/${slug}`, title: slug, dataset_sources: [dataset] });
    writeFileSync(join(kernel, 'kernel-metadata.json'), JSON.stringify(meta, null, 2));
    const { outputs } = await kaggleRun({ dir: kernel, kernelId: `${owner}/${slug}`, timeoutMin: 120 }); // file d'attente Kaggle observée jusqu'à 50 min
    const video = outputs.find(p => p.endsWith('out.mp4'));
    if (!video) throw new MediaError('Kaggle : pas de out.mp4 dans les sorties');
    const path = deliver(video, item);
    // Récupération réussie : l'image envoyée n'a plus de raison de rester chez Kaggle.
    try { await kaggle(['datasets', 'delete', dataset, '-y'], 'suppression du jeu de données'); process.stderr.write(`Kaggle : jeu de données ${slug}-in supprimé (le noyau ${slug} reste)\n`); }
    catch { process.stderr.write(`Kaggle : suppression du jeu de données ${slug}-in impossible avec cette CLI ; le supprimer à la main sur kaggle.com\n`); }
    return path;
  } catch (e) {
    if (sent) process.stderr.write(`Kaggle : le jeu de données ${slug}-in peut rester sur le compte : le supprimer à la main sur kaggle.com\n`);
    throw e;
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

// ------------------------------------------------------------------ 3D et repli vidéo (Modal)
function modalConfig(items) {
  if (!process.env.MODAL_TOKEN_ID || !process.env.MODAL_TOKEN_SECRET) throw new MediaError('configuration manquante : MODAL_TOKEN_ID et MODAL_TOKEN_SECRET', 3);
  for (const i of items) {
    if (i.kind === 'edit') { for (const r of i.refs) readRef(r); continue; }
    if (i.kind === 'film') readRef(i.end);
    const buf = readRef(i.ref);
    if (i.kind === 'mesh' && !hasTransparency(buf)) throw new MediaError(`détourer l'image d'abord : la 3D demande un PNG à fond transparent (canal alpha avec des pixels non opaques) : ${i.ref}. Le détourage de TRELLIS.2 (RMBG-2.0) n'est pas libre d'usage commercial`, 2);
  }
  // Le lot entier doit tenir dans le crédit restant.
  assertBudget(Math.round(items.reduce((s, i) => s + i.estimatedUsd, 0) * 10000) / 10000);
}

const MODAL_APPS = {
  mesh: { app: 'trellis_app.py', out: 'out.glb', args: i => ['--image', resolve(i.ref)] },
  shot: { app: 'wan_app.py', out: 'out.mp4', args: i => ['--image', resolve(i.ref), '--prompt', i.prompt, '--dur', String(i.dur ?? 5)] },
  edit: { app: 'qwen_edit_app.py', out: 'out.png', args: i => { const [width, height] = SIZES[i.ar ?? '1:1'].split('x'); return ['--images', JSON.stringify(i.refs.map(r => resolve(r))), '--prompt', i.prompt, '--width', width, '--height', height]; } },
  film: { app: 'wan_flf2v_app.py', out: 'out.mp4', args: (i, tmp) => ['--start', resolve(i.ref), '--end', resolve(i.end), '--speedmap', join(tmp, 'out.speedmap.json'), '--prompt', i.prompt, '--dur', String(i.dur ?? 5)] },
};
const speedmapPath = out => `${out.slice(0, out.length - extname(out).length)}.speedmap.json`;

async function modal(item) {
  const spec = MODAL_APPS[item.kind];
  const tmp = mkdtempSync(join(tmpdir(), 'spm-modal-'));
  try {
    const source = join(tmp, spec.out);
    const args = ['run', `${join(HERE, 'modal', spec.app)}::main`, ...spec.args(item, tmp), '--out', source, '--seed', String(item.seed ?? (item.kind === 'mesh' ? 42 : 0))];
    chargeBudget(item.estimatedUsd, item.kind);
    let result;
    // La première construction d'image (compilation) peut durer longtemps.
    try { result = await runCli(process.env.MODAL_BIN || 'modal', args, { label: 'modal', timeoutMs: 90 * 60000 }); }
    catch (e) { if (e.code === 3) chargeBudget(-item.estimatedUsd, `${item.kind} (annulé : CLI absente)`); throw e; }
    if (!result.ok) {
      if (/spend(ing)? limit|quota|billing cycle/i.test(result.text)) throw new MediaError('quota Modal épuisé, réessayer après la remise à zéro mensuelle', 1, { quota: true });
      throw new MediaError('Modal : le calcul a échoué (voir son journal sur modal.com)');
    }
    if (item.kind !== 'film') return deliver(source, item);
    // La carte est contrôlée avant toute écriture : jamais de film livré sans elle.
    let map;
    try { map = readFileSync(join(tmp, 'out.speedmap.json'), 'utf8'); } catch { throw new MediaError('aucune carte de vitesse produite par le fournisseur'); }
    const checked = checkSpeedmap(map);
    const path = deliver(source, item);
    writeAtomic(speedmapPath(path), Buffer.from(JSON.stringify(checked)));
    process.stderr.write(`carte de vitesse : ${speedmapPath(path)}\n`);
    return path;
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

// ------------------------------------------------------------------ exécution
const HANDLERS = { litellm: still, kaggle: shotKaggle, modal };
const PREFLIGHT = { litellm: llmConfig, kaggle: kaggleConfig, modal: modalConfig };
const ESTIMATED = Object.fromEntries(['mesh', 'shot', 'edit', 'film'].map(k => [k, estimateUsd(k)]));

function printManifest(m, stream) {
  const lines = ['Manifeste (rien n\'est envoyé sans --yes) :'];
  for (const [i, it] of m.items.entries()) lines.push(`${i + 1}. ${it.kind} | modèle ${it.model} (${it.license}) | destination : ${it.destination} | coût estimé : ${it.estimatedUsd} $ | sortie : ${it.out}`);
  lines.push('Envoyés :', ...m.uploads.map(u => `- ${u}`), ...m.notes, `Destinations : ${m.destinations.join(', ')}`, `estimatedUsd: ${m.estimatedUsd}`);
  stream.write(lines.join('\n') + '\n');
}

async function execute(m) {
  for (const p of new Set(m.items.map(i => i.provider))) {
    if (!HANDLERS[p]) throw new MediaError(`fournisseur non pris en charge : ${p}`, 2);
    PREFLIGHT[p]?.(m.items.filter(i => i.provider === p));
  }
  const exhausted = new Set(); let failed = 0, last = 1;
  for (const [i, item] of m.items.entries()) {
    const label = m.items.length > 1 ? `élément ${i + 1} : ` : '';
    // Quota épuisé : aucun autre appel à ce fournisseur, et aucune bascule vers un autre.
    if (exhausted.has(item.provider)) { failed++; process.stderr.write(`${label}non tenté (quota épuisé)\n`); continue; }
    try {
      const path = await HANDLERS[item.provider](item);
      const note = item.kind === 'still' ? formatNote(readFileSync(path), item.ar) : '';
      if (note) process.stderr.write(`${label}${note}. Format exact : « edit --ref <image> --ar ${item.ar} » (Modal)\n`);
      appendMediaLog(resolve('docs/design/medias.md'), { model: item.model, prompt: item.prompt, out: relative(process.cwd(), path).replace(/\\/g, '/') + (note ? ` (${note})` : '') });
      process.stdout.write(path + '\n');
    } catch (e) {
      failed++; if (e.quota) exhausted.add(item.provider);
      last = e instanceof MediaError ? e.code : 1;
      process.stderr.write(`${label}${e instanceof MediaError ? e.message : `échec inattendu (${e?.code || e?.name || 'erreur'})`}\n`);
    }
  }
  return failed === 0 ? 0 : m.items.length === 1 ? last : 1;
}

function readLot(path) {
  if (!path) throw new MediaError(USAGE, 2);
  try { return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')); } catch { throw new MediaError(`lot illisible ou JSON invalide : ${path}`, 2); }
}

async function main(argv) {
  const [command, ...rest] = argv;
  const { pos, opts } = parseArgs(rest);
  let m;
  if (command === 'plan' || command === 'run') m = manifest(readLot(pos[0]), { provider: opts.provider, estimates: ESTIMATED });
  else if (command === 'still') {
    if (pos.length !== 2) throw new MediaError(USAGE, 2);
    m = manifest({ items: [{ kind: 'still', prompt: pos[0], out: pos[1], ar: opts.ar, seed: num(opts.seed), model: opts.model }] });
  } else if (command === 'shot') {
    if (pos.length !== 3) throw new MediaError(USAGE, 2);
    m = manifest({ items: [{ kind: 'shot', prompt: pos[0], ref: pos[1], out: pos[2], seed: num(opts.seed), dur: num(opts.dur), res: opts.res, model: opts.model }] }, { provider: opts.provider, estimates: ESTIMATED });
  } else if (command === 'mesh') {
    if (pos.length !== 2) throw new MediaError(USAGE, 2);
    m = manifest({ items: [{ kind: 'mesh', ref: pos[0], out: pos[1], seed: num(opts.seed), model: opts.model }] }, { estimates: ESTIMATED });
  } else if (command === 'edit') {
    if (pos.length !== 2 || !opts.ref || opts.ref.length > MAX_REFS) throw new MediaError(`edit demande de 1 à ${MAX_REFS} images --ref.\n${USAGE}`, 2);
    m = manifest({ items: [{ kind: 'edit', prompt: pos[0], out: pos[1], refs: opts.ref, ar: opts.ar, seed: num(opts.seed), model: opts.model }] }, { estimates: ESTIMATED });
  } else if (command === 'film') {
    if (pos.length !== 4) throw new MediaError(USAGE, 2);
    m = manifest({ items: [{ kind: 'film', prompt: pos[0], ref: pos[1], end: pos[2], out: pos[3], seed: num(opts.seed), dur: num(opts.dur), res: opts.res, model: opts.model }] }, { estimates: ESTIMATED });
  } else throw new MediaError(USAGE, 2);
  if (opts.ref && command !== 'edit') throw new MediaError(`--ref ne vaut que pour edit.\n${USAGE}`, 2);
  if (command === 'plan') { printManifest(m, process.stdout); return 0; }
  if (!opts.yes) {
    printManifest(m, process.stderr);
    throw new MediaError('accord manquant : relancer avec --yes après accord explicite de l\'utilisateur', 3);
  }
  return execute(m);
}

main(process.argv.slice(2)).then(code => { process.exitCode = code; }, e => {
  process.stderr.write(`${e instanceof MediaError ? e.message : `échec inattendu (${e?.code || e?.name || 'erreur'})`}\n`);
  process.exitCode = e instanceof MediaError ? e.code : 1;
});
