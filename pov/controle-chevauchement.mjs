// Contrôle : aucun bouton de l'outil POV ne se chevauche ni ne sort de l'écran, du petit iPhone à l'ordinateur
// (Alexis, 04/12, OPT-1604 : « sur portable les boutons se chevauchent »). À lancer après chaque changement de pov/index.html :
//   PLAYWRIGHT_CORE=<chemin de playwright-core> node pov/controle-chevauchement.mjs [dossier-captures]
// Sort en code 1 au premier chevauchement, avec la largeur et les deux éléments en cause.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const html = readFileSync(process.env.POV_HTML || path.join(path.dirname(fileURLToPath(import.meta.url)), 'index.html'));
const captures = process.argv[2];

const serveur = createServer((_, res) => { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(html); });
await new Promise(r => serveur.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${serveur.address().port}/`;

const ECRANS = [[360, 740], [375, 667], [390, 844], [430, 932], [600, 900], [768, 1024], [820, 1180], [1024, 768], [1280, 800], [1440, 900]];
const navigateur = await chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
let fautes = 0;
for (const [w, h] of ECRANS) {
  for (const zoome of [false, true]) {
    const page = await navigateur.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: w < 1100 });
    await page.goto(url);
    await page.evaluate(z => { S.mode = 'fichier'; ouvrirStudio(); if (z) zoomer(2); }, zoome);
    await page.waitForTimeout(400);
    const res = await page.evaluate(() => {
      const vus = [...document.querySelectorAll('#haut button, #haut .marque, #commandes button, #frise > *')]
        .filter(e => e.offsetParent && !e.closest('#palette'))
        .map(e => ({ nom: e.id || e.className || e.tagName, r: e.getBoundingClientRect() }))
        .filter(x => x.r.width && x.r.height);
      const out = [], W = innerWidth;
      for (const a of vus) if (a.r.left < 0 || a.r.right > W + 0.5) out.push(`${a.nom} sort de l'écran`);
      for (let i = 0; i < vus.length; i++) for (let j = i + 1; j < vus.length; j++) {
        const a = vus[i].r, b = vus[j].r;
        if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) out.push(`${vus[i].nom} chevauche ${vus[j].nom}`);
      }
      return out;
    });
    if (res.length) { fautes++; console.log(`✗ ${w}×${h}${zoome ? ' zoomé' : ''} : ${res.join(' ; ')}`); }
    else console.log(`✓ ${w}×${h}${zoome ? ' zoomé' : ''}`);
    if (captures && !zoome) await page.screenshot({ path: path.join(captures, `pov-${w}x${h}.png`) });
    await page.close();
  }
}
await navigateur.close(); serveur.close();
process.exit(fautes ? 1 : 0);
