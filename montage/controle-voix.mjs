// Contrôle de la transcription de Montage (OPT-1722, Alexis le 07/12 : « il faudrait vraiment que ça capte bien tout
// ce que je dis […] et que je puisse corriger les mots »). Dans Google Chrome, sur une vraie analyse :
//   1. l'écoute par le Mac (?mac=<adresse du service>, outils/voix dans Paperclip) : les mots arrivent, minutés, avec
//      les douteux soulignés, et la page dit qui a écouté ;
//   2. un mot touché ouvre sa case et fait repartir la vidéo juste avant lui ; réécrit, il passe dans les sous-titres,
//      et ses mots rejoignent « Tes mots à bien entendre » ; vidé, il disparaît ;
//   3. un Mac injoignable : la page revient d'elle-même au téléphone et le dit.
// À lancer après un changement de commun/sous-titres.js, du service outils/voix ou de l'éditeur de mots :
//   PLAYWRIGHT_CORE=<chemin de playwright-core> node montage/controle-voix.mjs <analyse.mp4> [adresse du service]
// L'adresse par défaut est https://hub.eoki.app/voix (le Mac par Tailscale). Sort en code 1 au premier écart.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [analyse, service = 'https://hub.eoki.app/voix'] = process.argv.slice(2);
if (!analyse || !existsSync(analyse)) { console.error('usage : node montage/controle-voix.mjs <analyse.mp4> [adresse du service]'); process.exit(2); }

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const srv = createServer((req, res) => {
  const f = path.join(racine, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(racine) || !existsSync(f)) { res.writeHead(404); return res.end(); }
  const g = f.endsWith('/') ? path.join(f, 'index.html') : f;
  res.writeHead(200, { 'content-type': TYPES[path.extname(g)] || 'application/octet-stream' }); res.end(readFileSync(g));
}).listen(0, '127.0.0.1');
await new Promise(r => srv.once('listening', r));
const base = `http://127.0.0.1:${srv.address().port}`;

let ecarts = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  ÉCART ') + m); if (!c) ecarts++; };
const nav = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--lang=fr-FR'] });
// Un seul contexte : les pages partagent le stockage de l'appareil (mots appris, corrections retenues)
const ctx = await nav.newContext({ viewport: { width: 430, height: 932 }, locale: 'fr-FR' });
const erreurs = [];

async function ouvrir(mac) {
  const page = await ctx.newPage();
  page.on('pageerror', e => erreurs.push(e.message));
  await page.goto(`${base}/montage/?mac=${encodeURIComponent(mac)}`);
  await page.setInputFiles('#f-video', analyse);
  return page;
}

console.log('1. Écoute par le Mac :', service);
const page = await ouvrir(service);
const t0 = Date.now();
await page.waitForFunction(() => document.querySelectorAll('.mot').length > 0 || /pas pu|n'a pas répondu|Aucun mot/.test(document.getElementById('st-etat').textContent), null, { timeout: 300000 });
const etat = await page.textContent('#st-etat');
ok(/Écouté par ton Mac/.test(etat), `la page dit que le Mac a écouté (${Math.round((Date.now() - t0) / 1000)} s) : « ${etat.trim()} »`);
const mots = await page.$$eval('.mot', es => es.map(e => ({ m: e.textContent, douteux: e.classList.contains('douteux') })));
ok(mots.length >= 20, `${mots.length} mots dans les phrases, dont ${mots.filter(m => m.douteux).length} douteux`);
console.log('     « ' + mots.slice(0, 40).map(m => m.m + (m.douteux ? '?' : '')).join(' ') + ' … »');
ok(await page.isVisible('#vocab'), 'la liste « Tes mots à bien entendre » est là');

console.log('2. Corriger un mot au toucher');
const avantT = await page.evaluate(() => document.getElementById('lecteur').currentTime);
const cible = page.locator('.mot').nth(3);
const ancien = await cible.textContent();
await cible.click();
ok(await page.locator('.mot-edit').count() === 1, `le mot « ${ancien} » s'ouvre dans sa case`);
await page.waitForTimeout(400);
const joue = await page.evaluate(() => !document.getElementById('lecteur').paused);
const apresT = await page.evaluate(() => document.getElementById('lecteur').currentTime);
ok(joue && apresT !== avantT, `la vidéo repart juste avant le mot (${apresT.toFixed(1)} s) pour l'entendre`);
await page.fill('.mot-edit', 'omoplates');
await page.keyboard.press('Enter');
ok(await page.locator('.mot.corrige', { hasText: 'omoplates' }).count() === 1, 'le mot corrigé est écrit, en couleur');
const vocab = await page.evaluate(() => localStorage.getItem('eoki-voix-vocab') || '');
ok(/omoplates/.test(vocab), `il rejoint les mots à bien entendre : « ${vocab} »`);
ok(/omoplates/.test(await page.inputValue('#vocab')), 'et la liste affichée');
const n0 = await page.locator('.mot').count();
await page.locator('.mot').nth(5).click();
await page.fill('.mot-edit', '');
await page.keyboard.press('Enter');
ok(await page.locator('.mot').count() === n0 - 1, 'un mot vidé disparaît');
// Les sous-titres de l'aperçu suivent la correction : on lit le mot corrigé à son instant
const vu = await page.evaluate(async () => {
  const l = document.getElementById('lecteur'), m = [...document.querySelectorAll('.mot.corrige')][0];
  return new Promise(r => {
    // le mot corrigé : retrouver son instant en relisant la phrase depuis son début
    m.closest('.moment').querySelector('button.rond').click();
    const fin = Date.now() + 15000;
    (function regarde() { const t = document.getElementById('st-apercu').textContent; if (/omoplates/.test(t)) return r(t); if (Date.now() > fin) return r(''); requestAnimationFrame(regarde); })();
  });
});
ok(/omoplates/.test(vu), `l'aperçu écrit le mot corrigé en sous-titre (« ${vu} »)`);
// Un homophone (« tirage d'eau » pour « tirage dos ») : corrigé une fois, il se refait tout seul à l'écoute suivante
const eau = page.locator('.mot', { hasText: /^d'eau/ }).first();
let homophone = false;
if (await eau.count()) {
  homophone = true;
  await eau.click(); await page.fill('.mot-edit', 'dos'); await page.keyboard.press('Enter');
  const rs = await page.evaluate(() => JSON.parse(localStorage.getItem('eoki-voix-corrections') || '[]'));
  ok(rs.some(r => /d'eau$/.test(r.de) && /dos$/.test(r.vers)), `la correction est retenue avec son contexte : ${JSON.stringify(rs[0])}`);
  ok(await page.isVisible('#regles'), 'elle apparaît dans « Mes corrections retenues »');
}
await page.close();
if (homophone) {
  console.log('2b. Écoute suivante : la correction se refait toute seule');
  const p3 = await ouvrir(service);
  await p3.waitForFunction(() => document.querySelectorAll('.mot').length > 0, null, { timeout: 300000 });
  const auto = await p3.$$eval('.mot.auto', es => es.map(e => e.textContent));
  ok(auto.some(m => /^dos/.test(m)), `refaite d'office, en tirets : ${auto.join(', ')}`);
  ok(/refaite/.test(await p3.textContent('#st-etat')), 'la page le dit : « ' + (await p3.textContent('#st-etat')).trim() + ' »');
  await p3.close();
}

console.log('2c. Sous-titres en anglais (OPT-1724) : traduits par le Mac, corrigeables');
const p4 = await ouvrir(service);
await p4.waitForFunction(() => document.querySelectorAll('.mot').length > 0, null, { timeout: 300000 });
ok(await p4.isVisible('#stVers'), 'le choix « Sous-titres en » est là');
const tt = Date.now();
await p4.selectOption('#stVers', 'en');
await p4.waitForFunction(() => /Traduit|pas abouti/.test(document.getElementById('trad-etat').textContent), null, { timeout: 240000 });
const trads = await p4.$$eval('#trad-liste .trad', ds => ds.map(d => [d.querySelector('small').textContent, d.querySelector('textarea').value]));
ok(/Traduit/.test(await p4.textContent('#trad-etat')) && trads.length && trads.every(([fr, en]) => en && en !== fr),
  `${trads.length} phrases traduites en ${Math.round((Date.now() - tt) / 1000)} s ; ex. « ${trads[0] && trads[0][0]} » → « ${trads[0] && trads[0][1]} »`);
await p4.locator('#trad-liste textarea').first().fill('Zebra check one two');
const vuEn = await p4.evaluate(async () => {
  document.querySelector('.moment button.rond').click();
  const fin = Date.now() + 15000;
  return new Promise(r => (function regarde() { const t = document.getElementById('st-apercu').textContent; if (/Zebra|check/.test(t)) return r(t); if (Date.now() > fin) return r(''); requestAnimationFrame(regarde); })());
});
ok(/Zebra|check/.test(vuEn), `une phrase corrigée à la main passe dans les sous-titres de l'aperçu (« ${vuEn} »)`);
await p4.selectOption('#stVers', '');
await p4.close();

console.log('3. Mac injoignable');
const p2 = await ouvrir('http://127.0.0.1:9');
await p2.waitForFunction(() => /téléchargement|J'écoute ta voix|n'a pas répondu|Écouté dans ton téléphone/.test(document.getElementById('st-etat').textContent), null, { timeout: 60000 });
ok(true, `la page revient au téléphone : « ${(await p2.textContent('#st-etat')).trim()} »`);
await p2.close();

ok(!erreurs.length, 'aucune erreur dans la page' + (erreurs.length ? ' : ' + erreurs.join(' | ') : ''));
await nav.close(); srv.close();
console.log(ecarts ? `${ecarts} écart(s)` : 'Tout est bon.');
process.exit(ecarts ? 1 : 0);
