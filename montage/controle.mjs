// Contrôle de l'outil Montage (OPT-1645, v2 : le montage part de l'analyse brute du coach ; v4 du 06/12 : temps forts,
// frise zoomée, micro seul, modèle de voix plus juste). Dans Google Chrome, comme
// un coach, deux parcours :
//   A. une analyse choisie à la main : les moments suivent le son, le Reel sort plus court que l'analyse ;
//   B. de bout en bout : Analyse POV enregistre (caméra et micro simulés, le micro dit des phrases), on dessine, puis
//      « En faire un Reel » ouvre Montage avec l'enregistrement et son journal, sans rien redemander.
// Chaque Reel est vérifié : MP4 H.264 1080 × 1920, une piste son AAC qui s'entend, la durée des moments gardés (plus de
// carte de fin depuis le 06/12), les sous-titres écrits depuis la voix, un blanc gardé d'un toucher sur la frise, aucune
// erreur dans la page ; et les temps forts, la frise zoomée (Montage et Analyse POV), le micro seul. Le profil de Chrome
// reste dans <dossier-sortie>/profil : le modèle de la voix (250 à 560 Mo) ne se télécharge qu'au premier passage. À lancer après chaque changement de montage/, pov/ ou commun/ :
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

/* L'analyse d'essai : une salutation et des hésitations (à écarter), cinq corrections, des blancs courts et longs, sur
   une image verticale qui bouge. Assez longue (≈ 45 s) pour que les temps forts de 20 s doivent choisir. */
const voix = path.join(sortie, 'voix.wav');
const phrases = [['Salut ! Bon, alors, euh, aujourd\'hui on va regarder ta vidéo ensemble.', 2.5], ['Regarde bien son épaule droite.', 0.4],
  ['Elle monte avant le tour.', 3.5], ['Euh, bon, voilà, euh, du coup, voilà.', 3], ['Là, tu vois, le bassin part trop tard.', 0.3],
  ['Garde le poids sur la jambe d\'appui.', 4], ['Euh, alors, bon, en fait, euh, je sais pas trop.', 2.5], ['Voilà, c\'est beaucoup mieux.', 1.5],
  ['Plie un peu plus le genou avant le tour, et garde la tête haute.', 1.5], ['Merci, à bientôt, salut !', 0.5]];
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
const contexte = await chromium.launchPersistentContext(path.join(sortie, 'profil'), { channel: 'chrome', headless: true,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${voix}`,
    '--autoplay-policy=no-user-gesture-required'],
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['camera', 'microphone'] });
const page = contexte.pages()[0] || await contexte.newPage();
const erreurs = [];
page.on('pageerror', e => erreurs.push(String(e)));
// Chrome écrit cet avertissement de son propre enregistreur (MediaRecorder, dans Analyse POV) avec la caméra simulée ;
// l'enregistrement reste lisible (parcours B). Ce n'est pas une erreur de nos pages.
const CONNU = /codec description is not supposed to change/;
page.on('console', m => { if (m.type() === 'error' && !CONNU.test(m.text())) erreurs.push(m.text()); });

const attendreMoments = () => page.waitForFunction(() => window.__montage && window.__montage.S.moments.length > 0
  && !document.querySelector('#reglages').classList.contains('hidden'), null, { timeout: 120000 });
// Les mots, puis les temps forts (les phrases notées et choisies) ; renvoie le texte entendu et le modèle qui a écouté
const attendreMots = () => page.waitForFunction(() => window.__montage.S.plansMode === 'phrases' || /pas pu|could not|Aucun mot|No words/.test(document.querySelector('#st-etat').textContent),
  null, { timeout: 1200000 }).then(() => page.evaluate(() => ({ texte: (window.__montage.S.mots || []).map(w => w.m).join(' '), modele: window.__montage.S.modeleVoix })));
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
  verifier(Math.abs(d - garde) < 0.4, `${nom} : durée = moments gardés, sans carte de fin (${d.toFixed(2)} s pour ${garde.toFixed(2)} s)`);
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
const t0 = Date.now(), { texte: motsA, modele: modeleA } = await attendreMots();
console.log(`       mots entendus (modèle ${modeleA}, ${((Date.now() - t0) / 1000).toFixed(0)} s) : ` + motsA);
verifier(/épaule/i.test(motsA) && /tour/i.test(motsA), 'A : les sous-titres s\'écrivent depuis la voix (« épaule », « tour »)');
verifier(/\bd'appui\b/.test(motsA) && /\bc'est\b/.test(motsA), 'A : les mots avec apostrophe restent entiers (« d\'appui », « c\'est »)');
verifier(/bassin part/i.test(motsA), 'A : « le bassin part » est bien entendu (le modèle de la v3 entendait « basse-en-par »)');
// Les temps forts : 20 s visées, les corrections gardées, la salutation et les hésitations écartées
await page.click('#cibles button[data-cible="20"]');
const tf = await page.evaluate(() => { const { S } = window.__montage, t = m => S.mots.filter(w => w.t >= m.debut - 0.05 && w.t <= m.fin + 0.05).map(w => w.m).join(' ');
  return S.moments.map((m, i) => ({ texte: t(m), garde: S.choisis[i], note: m.note, elan: m.elan })); });
console.log('       temps forts : ' + tf.map(p => `${p.garde ? '✓' : '·'} ${p.note} « ${p.texte} »`).join('\n                     '));
const tfGarde = await gardees();
verifier(tf.length >= 6, `A : l'analyse est coupée en phrases (${tf.length})`);
verifier(tfGarde <= 22 && tfGarde >= 8, `A : les temps forts tiennent dans la durée visée (${tfGarde.toFixed(1)} s pour 20 s)`);
verifier(tf.some(p => p.garde && /épaule|bassin|genou|appui/i.test(p.texte)), 'A : une correction est gardée');
verifier(!tf.some(p => p.garde && /salut|merci/i.test(p.texte)), 'A : la salutation et le au revoir sont écartés');
verifier(!tf.some(p => p.garde && /^(euh|bon|voilà|alors)[\s,.]*((euh|bon|voilà|alors|du coup|en fait)[\s,.]*)*$/i.test(p.texte.trim())), 'A : une phrase faite d\'hésitations est écartée');
// Depuis le 08/12 (OPT-1722), chaque phrase, gardée ou non, montre ses mots un par un, chacun touchable
const nTextes = await page.$$eval('#moments .mots', t => t.length);
verifier(nTextes >= 1 && nTextes === tf.length, `A : les mots se corrigent dans chaque phrase (${nTextes} phrases)`);
// Corriger un mot au toucher : « épaule » devient « ÉPAULE », le minutage reste (le détail : montage/controle-voix.mjs)
const cibleMot = page.locator('#moments .mot', { hasText: /^(épaule|bassin|genou)/i }).first();
let corrige = false;
if (await cibleMot.count()) {
  const ancienMot = await cibleMot.textContent();
  await cibleMot.click(); await page.fill('.mot-edit', ancienMot.replace(/épaule|bassin|genou/i, m => m.toUpperCase())); await page.keyboard.press('Enter');
  corrige = true;
}
verifier(corrige && await page.evaluate(() => window.__montage.S.mots.some(w => /^(ÉPAULE|BASSIN|GENOU)/.test(w.m))), 'A : un mot corrigé passe dans les sous-titres');
if (await page.$eval('#toi', d => !d.open)) await page.click('#toi summary');
await page.fill('#discipline', 'Salsa'); await page.fill('#ville', 'Paris');
// La frise zoomée : doigt immobile 0,7 s, puis 10 % de la largeur ne font plus que ≈ 0,8 s (au lieu de 10 % de l'analyse)
await page.evaluate(() => document.querySelector('#frise').scrollIntoView({ block: 'center' }));
let fr = await page.locator('#frise').boundingBox(); const duree = await page.evaluate(() => window.__montage.S.duree);
await page.mouse.move(fr.x + fr.width * 0.5, fr.y + fr.height / 2); await page.mouse.down();
await page.waitForTimeout(700);
const zoom = await page.evaluate(() => window.__montage.frise.zoom()), tz0 = await page.evaluate(() => document.querySelector('#lecteur').currentTime);
for (let i = 1; i <= 5; i++) { await page.mouse.move(fr.x + fr.width * (0.5 + i * 0.02), fr.y + fr.height / 2); await page.waitForTimeout(30); }
const tz1 = await page.evaluate(() => document.querySelector('#lecteur').currentTime);
await page.mouse.up();
verifier(zoom && Math.abs(tz1 - tz0 - 0.8) < 0.25, `A : la frise se zoome sous le doigt immobile (10 % de la largeur = ${(tz1 - tz0).toFixed(2)} s, au lieu de ${(duree / 10).toFixed(1)} s)`);
await page.screenshot({ path: path.join(sortie, 'A-page-temps-forts.png'), fullPage: true });
// « Tout » : toutes les phrases ; puis garder un blanc d'un toucher sur la frise : le Reel s'allonge de ce blanc
await page.click('#cibles button[data-cible="0"]');
const tout = await gardees();
verifier(tout > tfGarde + 5, `A : « Tout » garde toutes les phrases (${tout.toFixed(1)} s)`);
const bl = await page.evaluate(() => window.__montage.blancs()[0]);
const avantBlanc = await gardees();
// Le bouton « Tout » a fait défiler la page : la frise se remesure
await page.evaluate(() => document.querySelector('#frise').scrollIntoView({ block: 'center' }));
fr = await page.locator('#frise').boundingBox();
await page.mouse.click(fr.x + fr.width * ((bl[0] + bl[1]) / 2) / duree, fr.y + fr.height - 6);
const apresBlanc = await gardees();
verifier(Math.abs(apresBlanc - avantBlanc - (bl[1] - bl[0])) < 0.05, `A : un blanc touché sur la frise est gardé (+${(apresBlanc - avantBlanc).toFixed(2)} s pour un blanc de ${(bl[1] - bl[0]).toFixed(2)} s)`);
verifier(!(await page.isHidden('#b-voir')), 'A : « Lire le montage » est sous la vidéo');
// Décocher la dernière phrase : elle ne doit plus compter
const nA = await page.evaluate(() => window.__montage.S.moments.length);
await page.click(`.moment[data-i="${nA - 1}"] .bascule input`, { force: true });
const a2 = await gardees();
verifier(a2 < apresBlanc, `A : une phrase décochée sort du Reel (${a2.toFixed(1)} s au lieu de ${apresBlanc.toFixed(1)} s)`);
await page.click('#cibles button[data-cible="20"]');
await fabriquerEtVerifier('A-fichier');

/* B. De bout en bout : Analyse POV, puis « En faire un Reel » */
await page.goto(base + '/pov/');
await page.setInputFiles('#fichier', analyse);
await page.waitForSelector('#studio:not(.hidden)', { timeout: 30000 });
await page.waitForTimeout(1500);
// La frise d'Analyse POV : la même, zoomée sous le doigt immobile
const pv = await page.locator('#piste').boundingBox();
await page.mouse.move(pv.x + pv.width * 0.5, pv.y + pv.height / 2); await page.mouse.down();
await page.waitForTimeout(700);
const pt0 = await page.evaluate(() => document.querySelector('#video').currentTime);
for (let i = 1; i <= 5; i++) { await page.mouse.move(pv.x + pv.width * (0.5 + i * 0.02), pv.y + pv.height / 2); await page.waitForTimeout(30); }
const pt1 = await page.evaluate(() => document.querySelector('#video').currentTime);
await page.mouse.up();
verifier(Math.abs(pt1 - pt0 - 0.8) < 0.25, `B : la frise d'Analyse POV se zoome aussi (10 % de la largeur = ${(pt1 - pt0).toFixed(2)} s)`);
await page.evaluate(() => { document.querySelector('#video').currentTime = 0; });
await page.click('#rec');
await page.waitForTimeout(2600);          // le décompte
await page.click('#lecture');
await page.waitForTimeout(12000);
const r = await page.locator('#toile').boundingBox();
await page.mouse.move(r.x + r.width * 0.4, r.y + r.height * 0.4); await page.mouse.down();
for (let i = 0; i < 15; i++) { await page.mouse.move(r.x + r.width * (0.4 + i * 0.01), r.y + r.height * (0.4 + Math.sin(i / 3) * 0.05)); await page.waitForTimeout(60); }
await page.mouse.up();
await page.waitForTimeout(12000);
await page.click('#rec');
await page.waitForSelector('#resultat:not(.hidden)', { timeout: 30000 });
await page.screenshot({ path: path.join(sortie, 'B-pov-resultat.png') });
await page.click('#monter');
await page.waitForURL(/montage\/\?depuis=pov/, { timeout: 15000 });
await attendreMoments();
const b = await page.evaluate(() => ({ n: window.__montage.S.moments.length, depuis: window.__montage.S.depuis, duree: window.__montage.S.duree,
  journal: window.__montage.S.journal && window.__montage.S.journal.voix.length, dessin: window.__montage.S.moments.some(m => m.dessin),
  micro: !!window.__montage.S.voixMono }));
verifier(b.depuis === 'pov' && b.journal > 50, `B : l'enregistrement et son journal arrivent d'Analyse POV (${b.journal} mesures, ${b.duree.toFixed(1)} s)`);
verifier(b.n >= 1, `B : moments trouvés depuis le micro (${b.n})`);
verifier(b.dessin, 'B : le moment où le coach dessine est marqué');
verifier(b.micro, 'B : le micro seul arrive d\'Analyse POV, calé sur l\'analyse');
const { texte: motsB } = await attendreMots();
verifier(motsB.length > 10, `B : les sous-titres s'écrivent depuis le micro seul d'Analyse POV (« ${motsB.slice(0, 60)}… »)`);
const tfB = await page.evaluate(() => { const { S } = window.__montage; return { n: S.moments.length, gardes: S.choisis.filter(Boolean).length,
  elan: S.moments.some(m => m.elan), dessin: S.moments.some((m, i) => m.dessin) }; });
verifier(tfB.n >= 2 && tfB.elan, `B : les phrases ont leur élan, le mouvement de la vidéo commentée qui les précède (${tfB.n} phrases, ${tfB.gardes} gardées)`);
await page.screenshot({ path: path.join(sortie, 'B-page.png'), fullPage: true });
await fabriquerEtVerifier('B-pov');

verifier(!erreurs.length, 'aucune erreur dans la console' + (erreurs.length ? ' : ' + erreurs.join(' | ') : ''));
await contexte.close(); serveur.close();
process.exit(echecs.length ? 1 : 0);
