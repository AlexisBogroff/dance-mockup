// Contrôle de l'outil Montage (OPT-1645) : fabrique les trois formats dans Google Chrome, comme un coach, et vérifie
// les fichiers (MP4 1080 × 1920 de la bonne durée, images 1080 × 1350, légende remplie, aucune erreur dans la page).
// À lancer après chaque changement de montage/index.html ou de commun/eoki-tools.js :
//   PLAYWRIGHT_CORE=<chemin de playwright-core> node montage/controle.mjs <dossier-sortie> <video1> [video2 …]
// Sort en code 1 au premier écart. Les fichiers fabriqués restent dans <dossier-sortie> pour les regarder.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [sortie, ...videos] = process.argv.slice(2);
if (!sortie || !videos.length) { console.error('usage : node montage/controle.mjs <dossier-sortie> <video1> [video2 …]'); process.exit(2); }
mkdirSync(sortie, { recursive: true });

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript' };
const serveur = createServer((req, res) => {
  let f = path.join(racine, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (f.endsWith('/')) f += 'index.html';
  if (!f.startsWith(racine) || !existsSync(f)) { res.statusCode = 404; return res.end(); }
  res.setHeader('content-type', TYPES[path.extname(f)] || 'application/octet-stream'); res.end(readFileSync(f));
});
await new Promise(r => serveur.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${serveur.address().port}/montage/`;

const echecs = [];
const verifier = (ok, msg) => { console.log((ok ? 'ok   ' : 'ÉCHEC') + ' ' + msg); if (!ok) echecs.push(msg); };
const navigateur = await chromium.launch({ channel: 'chrome', headless: true });
const page = await navigateur.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const erreurs = [];
page.on('pageerror', e => erreurs.push(String(e)));
page.on('console', m => { if (m.type() === 'error') erreurs.push(m.text()); });
await page.goto(url);
await page.fill('#nom', 'Mike Test'); await page.fill('#insta', '@mike.test'); await page.fill('#discipline', 'Salsa');
await page.fill('#ville', 'Paris'); await page.fill('#l1', '12 ans de scène'); await page.fill('#l2', 'Champion de France 2024');
await page.fill('#l3', 'Cours à Paris 11e');
await page.click('.format[data-f="detail"]');
await page.fill('#conseil', "Garde l'épaule basse : le tour part du bassin, pas des bras.");
await page.click('.format[data-f="presentation"]');
await page.setInputFiles('#f-videos', videos);
await page.waitForFunction(n => window.__montage.S.clips.length === n && window.__montage.S.clips.every(c => c.duree > 0), videos.length);
await page.screenshot({ path: path.join(sortie, 'page.png'), fullPage: true });

const sonde = f => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,codec_name:format=duration', '-of', 'json', f]));
async function fabriquer(format) {
  await page.click(`.format[data-f="${format}"]`);
  if (format === 'detail') await page.click('#cible', { position: { x: 60, y: 120 } });
  await page.click('#fabriquer');
  await page.waitForFunction(() => !document.querySelector('#r-actions').classList.contains('hidden') || document.querySelector('#r-erreur').textContent, null, { timeout: 180000 });
  const err = await page.textContent('#r-erreur');
  verifier(!err, `${format} : fabriqué sans erreur ${err ? '(' + err + ')' : ''}`);
  verifier((await page.inputValue('#legende')).length > 40, `${format} : légende remplie`);
  if (!err && format !== 'carrousel') {
    const b64 = await page.evaluate(async () => {
      const b = await (await fetch(document.querySelector('#apercu').src)).blob();
      return await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(b); });
    });
    const f = path.join(sortie, `${format}.mp4`); writeFileSync(f, Buffer.from(b64, 'base64'));
    const s = sonde(f), v = s.streams[0], d = +s.format.duration;
    verifier(v.codec_name === 'h264' && v.width === 1080 && v.height === 1920, `${format} : H.264 1080 × 1920 (${v.codec_name} ${v.width} × ${v.height})`);
    verifier(d > 9 && d < 16, `${format} : durée entre 9 et 16 s (${d.toFixed(1)} s)`);
    // Une planche : une image toutes les secondes, pour regarder le rendu.
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', f, '-vf', 'fps=1,scale=270:-1,tile=8x2', '-frames:v', '1', path.join(sortie, `${format}-planche.jpg`)]);
  }
  if (!err && format === 'carrousel') {
    const tailles = await page.$$eval('#images img', is => Promise.all(is.map(i => i.decode().then(() => [i.naturalWidth, i.naturalHeight]))));
    verifier(tailles.length >= 3 && tailles.length <= 5, `carrousel : 3 à 5 images (${tailles.length})`);
    verifier(tailles.every(([w, h]) => w === 1080 && h === 1350), 'carrousel : toutes en 1080 × 1350');
    const srcs = await page.$$eval('#images img', is => is.map(i => i.src));
    for (const [i, s] of srcs.entries()) {
      const b64 = await page.evaluate(async u => { const b = await (await fetch(u)).blob(); return await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(b); }); }, s);
      writeFileSync(path.join(sortie, `carrousel-${i + 1}.jpg`), Buffer.from(b64, 'base64'));
    }
  }
  await page.screenshot({ path: path.join(sortie, `resultat-${format}.png`) });
  await page.click('#modifier');
}
for (const f of ['presentation', 'detail', 'carrousel']) await fabriquer(f);
verifier(!erreurs.length, 'aucune erreur dans la console' + (erreurs.length ? ' : ' + erreurs.join(' | ') : ''));
await navigateur.close(); serveur.close();
process.exit(echecs.length ? 1 : 0);
