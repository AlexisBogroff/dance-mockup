// Contrôle d'Absurde (OPT-1700), de bout en bout dans Chrome, caméra simulée :
// la vidéo se charge seule, la demande n'est PAS à l'écran avant l'enregistrement, elle couvre l'image (bleu d'Eoki) dès
// qu'il démarre, disparaît quand la vidéo est lancée, et « Vidéo faite » la retire pour toujours.
//   PLAYWRIGHT_CORE=<chemin de playwright-core> node absurde/controle.mjs
// La banque est remplacée par une petite vidéo locale (le contrôle ne dépend pas du réseau).
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mp4 = path.join(os.tmpdir(), 'absurde-controle.mp4');
if (!existsSync(mp4)) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=540x960:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440',
  '-t', '4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', mp4]);

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.mp4': 'video/mp4', '.svg': 'image/svg+xml', '.css': 'text/css' };
const serveur = createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname.endsWith('/absurde/videos.json')) {
    res.setHeader('content-type', 'application/json');
    return res.end(JSON.stringify({ videos: [{ id: 'essai-1', animal: 'mire', page: 'https://example.org/essai', mp4: '/essai.mp4' }] }));
  }
  const f = u.pathname === '/essai.mp4' ? mp4 : path.join(racine, decodeURIComponent(u.pathname) + (u.pathname.endsWith('/') ? 'index.html' : ''));
  if (!f.startsWith(racine) && f !== mp4 || !existsSync(f)) { res.statusCode = 404; return res.end(); }
  res.setHeader('content-type', TYPES[path.extname(f)] || 'application/octet-stream');
  res.setHeader('access-control-allow-origin', '*');
  res.end(readFileSync(f));
});
await new Promise(r => serveur.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${serveur.address().port}`;

let fautes = 0;
const verifier = (ok, txt) => { console.log((ok ? '✓ ' : '✗ ') + txt); if (!ok) fautes++; };
const navigateur = await chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const page = await navigateur.newPage({ viewport: { width: 390, height: 844 } });
page.on('pageerror', e => { console.log('erreur de page :', e.message); fautes++; });
await page.goto(base + '/absurde/');
await page.waitForURL(/pov\/\?absurde=1/);
verifier(true, 'Absurde ouvre Analyse POV avec ?absurde=1');
await page.waitForFunction(() => !document.getElementById('studio').classList.contains('hidden'), null, { timeout: 15000 });
verifier(true, 'la vidéo tirée se charge seule et le studio s\'ouvre');
await page.waitForTimeout(500);
const centre = () => page.evaluate(() => { const c = document.getElementById('toile'); return [...c.getContext('2d').getImageData(c.width / 2, c.height * 0.3, 1, 1).data].slice(0, 3); });
const estBleu = p => Math.abs(p[0] - 0x3D) < 12 && Math.abs(p[1] - 0x5C) < 12 && Math.abs(p[2] - 0xFF) < 12;
verifier(!estBleu(await centre()), 'avant l\'enregistrement, la demande reste cachée (la surprise)');
const demande = await page.evaluate(() => ABS && ABS.question + ' — ' + ABS.nom);
verifier(!!demande, 'une demande et un prénom sont tirés : ' + demande);
await page.click('#rec');
await page.waitForFunction(() => S.rec, null, { timeout: 8000 });
await page.waitForTimeout(300);
verifier(estBleu(await centre()), 'l\'enregistrement démarre : la demande couvre l\'image, fond bleu d\'Eoki');
if (process.argv[2]) await page.locator('#toile').screenshot({ path: process.argv[2] });
await page.click('#lecture');
await page.waitForTimeout(500);
verifier(!estBleu(await centre()), 'la vidéo lancée : la demande disparaît');
await page.waitForTimeout(800);
await page.click('#rec');
await page.waitForFunction(() => !document.getElementById('resultat').classList.contains('hidden'), null, { timeout: 8000 });
verifier(await page.isVisible('#faite'), 'à la fin : le bouton « Vidéo faite » et la source à recopier');
const nom = await page.evaluate(() => S.fichierSortie.name);
verifier(/^eoki-absurde-/.test(nom), 'le fichier s\'appelle ' + nom);
await page.click('#faite');
await page.waitForLoadState('load');
await page.waitForFunction(() => /faites|done/.test(document.getElementById('erreur').textContent), null, { timeout: 15000 });
verifier(true, 'la vidéo faite ne revient plus (banque vide : « Toutes les vidéos sont faites »)');
const memo = await page.evaluate(() => [localStorage.getItem('absurde-noms'), localStorage.getItem('absurde-questions')]);
verifier(memo.every(Boolean), 'le prénom et la question sortis sont retenus, pour ne pas revenir trop tôt');
await navigateur.close(); serveur.close();
process.exit(fautes ? 1 : 0);
