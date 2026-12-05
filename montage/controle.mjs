// Contrôle de l'outil Montage (OPT-1645, v2 : le montage part de l'analyse brute du coach). Dans Google Chrome, comme
// un coach, deux parcours :
//   A. une analyse choisie à la main : les moments suivent le son, le Reel sort plus court que l'analyse ;
//   B. de bout en bout : Analyse POV enregistre (caméra et micro simulés, le micro dit des phrases), on dessine, puis
//      « En faire un Reel » ouvre Montage avec l'enregistrement et son journal, sans rien redemander.
// Chaque Reel est vérifié : MP4 H.264 1080 × 1920, une piste son AAC qui s'entend, la durée des moments gardés plus
// la carte de fin, aucune erreur dans la page. À lancer après chaque changement de montage/, pov/ ou commun/ :
//   PLAYWRIGHT_CORE=<chemin de playwright-core> node montage/controle.mjs <dossier-sortie> [analyse.mp4]
// Sans analyse donnée, il en fabrique une (voix de macOS, `say`, et ffmpeg). Sort en code 1 au premier écart ; les
// fichiers restent dans <dossier-sortie> pour les regarder (planches d'images, captures).
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [sortieArg, analyseArg] = process.argv.slice(2);
if (!sortieArg) { console.error('usage : node montage/controle.mjs <dossier-sortie> [analyse.mp4]'); process.exit(2); }
const sortie = path.resolve(sortieArg);
mkdirSync(sortie, { recursive: true });
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);

/* L'analyse d'essai : cinq phrases, des blancs courts et longs, sur une image verticale qui bouge. */
const voix = path.join(sortie, 'voix.wav');
const phrases = [['Regarde bien son épaule droite.', 0.4], ['Elle monte avant le tour.', 3.5], ['Là, tu vois, le bassin part trop tard.', 0.3],
  ['Garde le poids sur la jambe d\'appui.', 4], ['Voilà, c\'est beaucoup mieux.', 1.5]];
if (!existsSync(voix)) {
  const morceaux = phrases.map(([p, blanc], i) => {
    const a = path.join(sortie, `p${i}.aiff`); execFileSync('say', ['-v', 'Thomas', '-o', a, p]);
    const w = path.join(sortie, `p${i}.wav`); ff('-i', a, '-af', `apad=pad_dur=${blanc}`, '-ar', '48000', '-ac', '1', w);
    return w;
  });
  const liste = path.join(sortie, 'liste.txt'); writeFileSync(liste, morceaux.map(m => `file '${m}'`).join('\n'));
  const brut = path.join(sortie, 'voix-brute.wav');
  ff('-f', 'concat', '-safe', '0', '-i', liste, brut);
  ff('-i', brut, '-af', 'adelay=1500,apad=pad_dur=1', voix); // 1,5 s de silence au début, 1 s à la fin
}
const analyse = analyseArg ? path.resolve(analyseArg) : path.join(sortie, 'analyse.mp4');
if (!analyseArg && !existsSync(analyse)) {
  ff('-f', 'lavfi', '-i', 'testsrc2=s=1080x1920:r=30', '-i', voix, '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', analyse);
}
const dureeDe = f => +JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'json', f])).format.duration;
console.log(`analyse : ${path.basename(analyse)}, ${dureeDe(analyse).toFixed(1)} s`);

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript' };
const serveur = createServer((req, res) => {
  let f = path.join(racine, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (f.endsWith('/')) f += 'index.html';
  if (!f.startsWith(racine) || !existsSync(f)) { res.statusCode = 404; return res.end(); }
  res.setHeader('content-type', TYPES[path.extname(f)] || 'application/octet-stream'); res.end(readFileSync(f));
});
await new Promise(r => serveur.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${serveur.address().port}`;

const echecs = [];
const verifier = (ok, msg) => { console.log((ok ? 'ok   ' : 'ÉCHEC') + ' ' + msg); if (!ok) echecs.push(msg); };
const navigateur = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${voix}`, '--autoplay-policy=no-user-gesture-required'] });
const contexte = await navigateur.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['camera', 'microphone'] });
const page = await contexte.newPage();
const erreurs = [];
page.on('pageerror', e => erreurs.push(String(e)));
// Chrome écrit cet avertissement de son propre enregistreur (MediaRecorder, dans Analyse POV) avec la caméra simulée ;
// l'enregistrement reste lisible (parcours B). Ce n'est pas une erreur de nos pages.
const CONNU = /codec description is not supposed to change/;
page.on('console', m => { if (m.type() === 'error' && !CONNU.test(m.text())) erreurs.push(m.text()); });

const attendreMoments = () => page.waitForFunction(() => window.__montage && window.__montage.S.moments.length > 0
  && !document.querySelector('#reglages').classList.contains('hidden'), null, { timeout: 120000 });
const gardees = () => page.evaluate(() => window.__montage.plagesChoisies().reduce((s, [a, b]) => s + b - a, 0));

async function fabriquerEtVerifier(nom) {
  const garde = await gardees();
  await page.click('#fabriquer');
  await page.waitForFunction(() => !document.querySelector('#r-actions').classList.contains('hidden') || document.querySelector('#r-erreur').textContent, null, { timeout: 300000 });
  const err = await page.textContent('#r-erreur');
  verifier(!err, `${nom} : Reel fabriqué sans erreur ${err ? '(' + err + ')' : ''}`);
  if (err) return;
  verifier((await page.inputValue('#legende')).includes('retour annoté'), `${nom} : légende remplie`);
  const b64 = await page.evaluate(async () => {
    const b = await (await fetch(document.querySelector('#apercu').src)).blob();
    return await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(b); });
  });
  const f = path.join(sortie, `${nom}.mp4`); writeFileSync(f, Buffer.from(b64, 'base64'));
  const s = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height:format=duration', '-of', 'json', f]));
  const v = s.streams.find(x => x.codec_type === 'video'), a = s.streams.find(x => x.codec_type === 'audio'), d = +s.format.duration;
  verifier(v && v.codec_name === 'h264' && v.width === 1080 && v.height === 1920, `${nom} : vidéo H.264 1080 × 1920 (${v && v.codec_name} ${v && v.width} × ${v && v.height})`);
  verifier(a && a.codec_name === 'aac', `${nom} : son AAC (${a ? a.codec_name : 'aucun'})`);
  verifier(Math.abs(d - (garde + 3.2)) < 0.4, `${nom} : durée = moments gardés + carte de fin (${d.toFixed(2)} s pour ${(garde + 3.2).toFixed(2)} s)`);
  const vol = spawnSync('ffmpeg', ['-hide_banner', '-i', f, '-af', 'volumedetect', '-f', 'null', '-']).stderr.toString();
  const m = /mean_volume: (-?[\d.]+) dB[\s\S]*max_volume: (-?[\d.]+) dB/.exec(vol);
  verifier(m && +m[1] > -35 && +m[2] <= -0.5, `${nom} : la voix s'entend sans saturer (moyenne ${m && m[1]} dB, crête ${m && m[2]} dB)`);
  ff('-i', f, '-vf', 'fps=1,scale=180:-1,tile=8x3', '-frames:v', '1', path.join(sortie, `${nom}-planche.jpg`));
  await page.screenshot({ path: path.join(sortie, `${nom}-resultat.png`) });
  await page.click('#modifier');
}

/* A. Une analyse choisie à la main */
await page.goto(base + '/montage/');
await page.setInputFiles('#f-video', analyse);
await attendreMoments();
const a = await page.evaluate(() => ({ n: window.__montage.S.moments.length, depuis: window.__montage.S.depuis, duree: window.__montage.S.duree }));
const aGarde = await gardees();
verifier(a.n >= 2, `A : plusieurs moments trouvés (${a.n})`);
verifier(aGarde < a.duree - 4, `A : les blancs partent (${aGarde.toFixed(1)} s gardées sur ${a.duree.toFixed(1)} s)`);
if (await page.$eval('#toi', d => !d.open)) await page.click('#toi summary');
await page.fill('#nom', 'Mike Test'); await page.fill('#insta', '@mike.test'); await page.fill('#discipline', 'Salsa'); await page.fill('#ville', 'Paris');
await page.fill('#titre', "L'erreur que je vois sur presque tous les tours");
await page.screenshot({ path: path.join(sortie, 'A-page.png'), fullPage: true });
// Décocher le dernier moment : il ne doit plus compter
await page.click(`.moment[data-i="${a.n - 1}"] .bascule input`, { force: true });
const a2 = await gardees();
verifier(a2 < aGarde, `A : un moment décoché sort du Reel (${a2.toFixed(1)} s au lieu de ${aGarde.toFixed(1)} s)`);
await fabriquerEtVerifier('A-fichier');

/* B. De bout en bout : Analyse POV, puis « En faire un Reel » */
await page.goto(base + '/pov/');
await page.setInputFiles('#fichier', analyse);
await page.waitForSelector('#studio:not(.hidden)', { timeout: 30000 });
await page.waitForTimeout(1500);
await page.click('#rec');
await page.waitForTimeout(2600);          // le décompte
await page.click('#lecture');
await page.waitForTimeout(6000);
const r = await page.locator('#toile').boundingBox();
await page.mouse.move(r.x + r.width * 0.4, r.y + r.height * 0.4); await page.mouse.down();
for (let i = 0; i < 15; i++) { await page.mouse.move(r.x + r.width * (0.4 + i * 0.01), r.y + r.height * (0.4 + Math.sin(i / 3) * 0.05)); await page.waitForTimeout(60); }
await page.mouse.up();
await page.waitForTimeout(5000);
await page.click('#rec');
await page.waitForSelector('#resultat:not(.hidden)', { timeout: 30000 });
await page.screenshot({ path: path.join(sortie, 'B-pov-resultat.png') });
await page.click('#monter');
await page.waitForURL(/montage\/\?depuis=pov/, { timeout: 15000 });
await attendreMoments();
const b = await page.evaluate(() => ({ n: window.__montage.S.moments.length, depuis: window.__montage.S.depuis, duree: window.__montage.S.duree,
  journal: window.__montage.S.journal && window.__montage.S.journal.voix.length, dessin: window.__montage.S.moments.some(m => m.dessin) }));
verifier(b.depuis === 'pov' && b.journal > 50, `B : l'enregistrement et son journal arrivent d'Analyse POV (${b.journal} mesures, ${b.duree.toFixed(1)} s)`);
verifier(b.n >= 1, `B : moments trouvés depuis le micro (${b.n})`);
verifier(b.dessin, 'B : le moment où le coach dessine est marqué');
await page.screenshot({ path: path.join(sortie, 'B-page.png'), fullPage: true });
await fabriquerEtVerifier('B-pov');

verifier(!erreurs.length, 'aucune erreur dans la console' + (erreurs.length ? ' : ' + erreurs.join(' | ') : ''));
await navigateur.close(); serveur.close();
process.exit(echecs.length ? 1 : 0);
