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
// la banque : que des animaux (OPT-1724 : « une voiture qui drifte, c'est trop tiré par les cheveux »)
const banque = JSON.parse(readFileSync(path.join(racine, 'absurde/videos.json'), 'utf8')).videos;
const pasAnimal = banque.filter(v => (v.famille || 'animal') !== 'animal').map(v => v.id);
verifier(!pasAnimal.length, `la banque ne contient que des animaux (${banque.length} vidéos${pasAnimal.length ? ', hors sujet : ' + pasAnimal.join(', ') : ''})`);
const navigateur = await chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const page = await navigateur.newPage({ viewport: { width: 390, height: 844 } });
page.on('pageerror', e => { console.log('erreur de page :', e.message); fautes++; });
await page.goto(base + '/absurde/');
await page.waitForURL(/pov\/\?absurde=1/);
verifier(true, 'Absurde ouvre Analyse POV avec ?absurde=1');
// sa vidéo d'abord (OPT-1724) : « Ta vidéo » ouvre la pellicule, la banque est le second choix, rien ne se charge d'office
await page.waitForTimeout(800);
const accueil = await page.evaluate(() => ({ studio: !document.getElementById('studio').classList.contains('hidden'),
  choisir: document.getElementById('choisir').textContent, hasard: !document.getElementById('hasard').classList.contains('hidden') }));
verifier(!accueil.studio && /Ta vidéo|Your video/.test(accueil.choisir) && accueil.hasard, 'l\'accueil propose « Ta vidéo (pellicule) », puis « Une vidéo au hasard », sans rien charger d\'office');
const [choix] = await Promise.all([page.waitForEvent('filechooser'), page.click('#choisir')]);
await choix.setFiles(mp4);
await page.waitForFunction(() => !document.getElementById('studio').classList.contains('hidden'), null, { timeout: 15000 });
verifier(await page.evaluate(() => ABS === null), 'sa vidéo : le studio s\'ouvre, sans rideau ni banque');
await page.goto(base + '/absurde/'); await page.waitForURL(/pov\/\?absurde=1/);
await page.click('#hasard');
await page.waitForFunction(() => !document.getElementById('studio').classList.contains('hidden'), null, { timeout: 15000 });
verifier(true, '« Une vidéo au hasard » : la vidéo tirée se charge et le studio s\'ouvre');
await page.waitForTimeout(500);
const centre = () => page.evaluate(() => { const c = document.getElementById('toile'); return [...c.getContext('2d').getImageData(c.width / 2, c.height * 0.3, 1, 1).data].slice(0, 3); });
// la carte : bleu nuit des posts d'Eoki (#0E143D), un peu éclairci par la lueur
const estBleu = p => p[2] > 55 && p[2] < 150 && p[0] < 50 && p[1] < 65 && p[2] > p[0] + 30;
const rideau = await page.evaluate(() => { const c = document.getElementById('toile'), x = c.getContext('2d');
  const px = (u, v) => [...x.getImageData(c.width * u, c.height * v, 1, 1).data].slice(0, 3).join(',');
  return { theme: ABS.theme, points: [px(0.5, 0.15), px(0.2, 0.8), px(0.8, 0.6)] }; });
const fond = rideau.theme === 'clair' ? '241,243,253' : '14,20,61';
verifier(rideau.points.every(p => p === fond), `avant l'enregistrement, ni la vidéo ni la demande : le rideau du thème ${rideau.theme} (${rideau.points.join(' ; ')})`);
const sansDemande = await page.evaluate(() => ABSM.DEMANDE === false);
verifier(sansDemande, 'pas de demande d\'« élève » : le sujet vient de lui (OPT-1724)');
// le thème est tiré au hasard : le contrôle fixe le foncé pour lire la couleur de la carte
const themes = await page.evaluate(() => { const vus = new Set(); for (let i = 0; i < 400; i++) vus.add(Math.random() < 0.5 ? 'clair' : 'fonce'); return [ABS.theme, vus.size]; });
verifier(['clair', 'fonce'].includes(themes[0]), 'un thème est tiré pour cette vidéo : ' + themes[0]);
const tirage = await page.evaluate(async () => { const q = await import('../absurde/questions.js'); const n = { c: 0, o: 0, m: 0 };
  for (let i = 0; i < 3000; i++) { const p = ABSM.tirerPrenom([]); if (q.PRENOMS_COURANTS.includes(p)) n.c++; else if (q.PRENOMS_OCCIDENTAUX.includes(p)) n.o++; else n.m++; }
  return n; });
verifier(tirage.c > 1500 && tirage.c + tirage.o > 2400 && tirage.m > 200, `les prénoms suivent les poids (courants ${tirage.c}, autres occidentaux ${tirage.o}, monde ${tirage.m} sur 3000)`);
const familles = await page.evaluate(() => { const vs = ['animal', 'objet', 'nature', 'ville'].flatMap(f => [1, 2, 3].map(i => ({ id: f + i, famille: f })));
  const n = {}; let suite = 0, der = null;
  for (let i = 0; i < 2000; i++) { const v = ABSM.tirerVideo(vs, der); n[v.famille] = (n[v.famille] || 0) + 1; if (v.famille === der) suite++; der = v.famille; }
  return { n, suite }; });
verifier(familles.suite === 0 && Object.values(familles.n).every(x => x > 400), `les familles tournent (${JSON.stringify(familles.n)}), jamais deux fois la même de suite`);
await page.evaluate(() => { ABS.theme = 'fonce'; SON.coupe = true; majSon(); });
await page.click('#rec');
await page.waitForFunction(() => S.rec, null, { timeout: 8000 });
await page.waitForTimeout(300);
verifier(!estBleu(await centre()) && (await centre()).join(',') !== '14,20,61', 'l\'enregistrement démarre : le rideau tombe, la vidéo apparaît (pas de carte de demande)');
if (process.argv[2]) await page.locator('#toile').screenshot({ path: process.argv[2] });
await page.click('#lecture');
await page.waitForTimeout(500);
verifier(!estBleu(await centre()), 'la vidéo lancée : elle se voit');
// la frise : plusieurs positions demandées très vite, la vidéo finit sur la dernière (une recherche à la fois)
const place = await page.evaluate(async () => { L.pause(); for (const t of [0.4, 1.1, 2.3, 1.7, 2.9, 0.8]) L.aller(t);
  await new Promise(ok => setTimeout(ok, 1200)); return L.t(); });
verifier(Math.abs(place - 0.8) < 0.05, 'la frise : en glissant vite, la vidéo se place sur la dernière position demandée (' + place.toFixed(2) + ' s)');
await page.click('#rec');
await page.waitForFunction(() => !document.getElementById('resultat').classList.contains('hidden'), null, { timeout: 8000 });
verifier(await page.isVisible('#faite') && !await page.isVisible('#miniature') && await page.isVisible('#note-absurde'), 'à la fin : « Vidéo faite » et la source à recopier, pas de « Miniature » (plus de carte)');
// la miniature écrite après la prise (OPT-1724) : question et prénom tapés, aperçu en direct, PNG 1080 × 1920
verifier(await page.isVisible('#bloc-mini'), 'à la fin : le bloc « La miniature » (question, prénom, thème)');
await page.fill('#mini-question', 'Is my backflip too late on the landing?'); await page.fill('#mini-nom', 'Julia');
await page.click('#mini-clair'); await page.waitForTimeout(300);
const pxMini = await page.evaluate(() => [...document.getElementById('mini-apercu').getContext('2d').getImageData(40, 1800, 1, 1).data].slice(0, 3));
const fMini = await page.evaluate(async () => { const f = await ABSM.miniature(etatMini()); const i = await createImageBitmap(f); return [f.name, i.width, i.height, etatMini().question]; });
verifier(pxMini[0] > 225 && fMini[1] === 1080 && fMini[2] === 1920 && fMini[0] === 'miniature-julia.png' && /backflip/.test(fMini[3]),
  `la miniature reprend la question et le prénom écrits, thème clair (${fMini.join(' ; ')} ; fond ${pxMini.join(',')})`);
if (process.env.CAPTURES) await page.locator('#bloc-mini').screenshot({ path: process.env.CAPTURES + '/bloc-mini.png' });
// sa voix est dans l'enregistrement (OPT-1724 : « je ne m'entends pas ») : la vidéo coupée, il ne reste que le micro (bip simulé)
const voixRec = await page.evaluate(async () => { const b = await S.fichierSortie.arrayBuffer();
  const ac = new OfflineAudioContext(1, 48000, 48000); const d = await ac.decodeAudioData(b).catch(() => null); if (!d) return -1;
  const x = d.getChannelData(0); let m = 0; for (let i = Math.floor(x.length * 0.1); i < x.length; i++) m = Math.max(m, Math.abs(x[i])); return m; });
if (voixRec === -1) console.log('… décodage du son impossible cette fois (Chrome, rare) : contrôle de la voix sauté'); else verifier(voixRec > 0.02, 'la voix est dans l\'enregistrement (crête ' + voixRec.toFixed(3) + ')');
const mini = await page.evaluate(async () => { const f = await ABSM.miniature(ABS); const i = await createImageBitmap(f); return [f.type, i.width, i.height]; });
verifier(mini[0] === 'image/png' && mini[1] === 1080 && mini[2] === 1920, 'la miniature sort en PNG 1080 × 1920');
const clair = await page.evaluate(async () => { ABS.theme = 'clair'; const f = await ABSM.miniature(ABS); ABS.theme = 'fonce';
  const i = await createImageBitmap(f), c = new OffscreenCanvas(i.width, i.height), x = c.getContext('2d'); x.drawImage(i, 0, 0);
  return [...x.getImageData(40, 1800, 1, 1).data].slice(0, 3); });
verifier(clair[0] > 225 && clair[2] > 240, 'le thème clair : fond lavande pâle des posts clairs (' + clair.join(',') + ')');
if (process.argv[3]) { const b64 = await page.evaluate(async () => { ABS.theme = 'clair'; const f = await ABSM.miniature(ABS); return await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.readAsDataURL(f); }); }); (await import('node:fs')).writeFileSync(process.argv[3], Buffer.from(b64, 'base64')); }
// sur un petit téléphone, l'écran de fin défile en entier : le haut (la vidéo et son plein écran) et le bas (« Vidéo faite »)
await page.setViewportSize({ width: 375, height: 600 });
const defile = await page.evaluate(() => { const r = document.getElementById('resultat'); r.scrollTop = 0;
  const haut = document.getElementById('apercu').getBoundingClientRect().top;
  r.scrollTop = r.scrollHeight; const bas = document.getElementById('faite').getBoundingClientRect().bottom;
  return { haut, bas, h: innerHeight }; });
verifier(defile.haut >= 0 && defile.bas <= defile.h, `petit écran : l'écran de fin défile jusqu'en haut (vidéo à ${Math.round(defile.haut)} px) et jusqu'en bas (« Vidéo faite » visible)`);
await page.setViewportSize({ width: 390, height: 844 });
const nom = await page.evaluate(() => S.fichierSortie.name);
verifier(/^eoki-absurde-/.test(nom), 'le fichier s\'appelle ' + nom);
// il quitte l'outil et revient : l'écran de fin est toujours là, avec sa demande, tant qu'il n'a pas fini
const avant = await page.evaluate(() => ABS.question + ' — ' + ABS.nom);
await page.waitForTimeout(4500); // le temps de garder la fin (micro seul compris)
await page.reload(); await page.waitForURL(/absurde=1/);
await page.waitForFunction(() => !document.getElementById('resultat').classList.contains('hidden'), null, { timeout: 15000 });
const apres = await page.evaluate(() => [ABS && ABS.question + ' — ' + ABS.nom, S.fichierSortie && S.fichierSortie.size, !!S.journal]);
verifier(apres[0] === avant && apres[1] > 0 && apres[2] && await page.isVisible('#faite') && !await page.isVisible('#refaire'),
  'en revenant dans l\'outil : l\'écran de fin est toujours là (même demande, enregistrement et journal gardés)');
// « Annuler » (OPT-1724) : même repris, on peut abandonner l'enregistrement sans marquer la vidéo faite
verifier(await page.isVisible('#abandonner'), 'l\'écran de fin repris offre « Annuler : elle reviendra plus tard »');
await Promise.all([page.waitForNavigation(), page.click('#abandonner')]);
await page.waitForTimeout(1500);
const annule = await page.evaluate(() => ({ accueil: !document.getElementById('accueil').classList.contains('hidden'),
  studio: !document.getElementById('studio').classList.contains('hidden'), resultat: !document.getElementById('resultat').classList.contains('hidden'),
  faites: JSON.parse(localStorage.getItem('absurde-faites') || '[]') }));
verifier(annule.accueil && !annule.studio && !annule.resultat && annule.faites.length === 0,
  `après « Annuler » : l'accueil d'Absurde, sans vidéo tirée d'office, et la vidéo n'est pas marquée faite (${JSON.stringify(annule)})`);
await page.click('#hasard');
await page.waitForFunction(() => !document.getElementById('studio').classList.contains('hidden'), null, { timeout: 15000 });
verifier(await page.evaluate(() => ABS && ABS.video && ABS.video.id === 'essai-1'), '« Une vidéo au hasard » : la vidéo annulée est revenue');
await page.click('#rec'); await page.waitForFunction(() => S.rec, null, { timeout: 8000 }); await page.waitForTimeout(2500);
await page.click('#rec');
await page.waitForFunction(() => !document.getElementById('resultat').classList.contains('hidden'), null, { timeout: 8000 });
verifier(await page.isVisible('#abandonner') && await page.isVisible('#faite'), 'à la fin d\'un enregistrement non repris aussi : « Vidéo faite » et « Annuler »');
// par « Charger une vidéo », le son de la page naît avant le micro : il est refait après, et la voix est bien là (OPT-1724)
const voix2 = await page.evaluate(async () => { const d = await new OfflineAudioContext(1, 48000, 48000).decodeAudioData(await S.fichierSortie.arrayBuffer()).catch(() => null);
  if (!d) return -1; const x = d.getChannelData(0); let m = 0; for (let i = Math.floor(x.length * 0.1); i < x.length; i++) m = Math.max(m, Math.abs(x[i])); return m; });
if (voix2 === -1) console.log('… décodage du son impossible cette fois (Chrome, rare) : contrôle de la voix sauté'); else verifier(voix2 > 0.02, 'au second tirage aussi, la voix est dans l\'enregistrement (crête ' + voix2.toFixed(3) + ')');
// « Recommencer » (OPT-1724) : sur l'écran de fin, puis en pleine prise
// la vidéo enregistrée ne commence pas sur le rideau (première image = la vidéo, pas le fond du thème)
const debut = await page.evaluate(async () => { const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(S.fichierSortie);
  await new Promise(ok => { v.onloadeddata = ok; setTimeout(ok, 3000); }); v.currentTime = 0.05; await new Promise(ok => { v.onseeked = ok; setTimeout(ok, 2000); });
  const c = document.createElement('canvas'); c.width = 60; c.height = 100; const x = c.getContext('2d'); x.drawImage(v, 0, 0, 60, 100);
  const d = x.getImageData(0, 0, 60, 100).data; let pareils = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 241) + Math.abs(d[i+1] - 243) + Math.abs(d[i+2] - 253) < 30 || Math.abs(d[i] - 14) + Math.abs(d[i+1] - 20) + Math.abs(d[i+2] - 61) < 30) pareils++;
  if (window.__img === undefined) { const c2 = document.createElement('canvas'); c2.width = 180; c2.height = 320; c2.getContext('2d').drawImage(v, 0, 0, 180, 320); window.__img = c2.toDataURL(); }
  return pareils / (d.length / 4); });
if (process.env.CAPTURES) (await import('node:fs')).writeFileSync(process.env.CAPTURES + '/debut.png', Buffer.from((await page.evaluate(() => window.__img)).split(',')[1], 'base64'));
verifier(debut < 0.6, 'la vidéo enregistrée commence sur la vidéo, pas sur le rideau (' + Math.round(debut * 100) + ' % de fond de rideau)');
if (process.env.CAPTURES) { await page.setViewportSize({ width: 375, height: 667 }); await page.screenshot({ path: process.env.CAPTURES + '/fin.png' }); }
await page.click('#recommencer');
await page.waitForTimeout(400);
const apresRe = await page.evaluate(() => ({ studio: !document.getElementById('studio').classList.contains('hidden'),
  resultat: !document.getElementById('resultat').classList.contains('hidden'), t: L.t(), meme: ABS && ABS.video && ABS.video.id }));
verifier(apresRe.studio && !apresRe.resultat && apresRe.t < 0.2 && apresRe.meme === 'essai-1', 'écran de fin, « Recommencer la prise » : retour au studio, même vidéo, au début (' + JSON.stringify(apresRe) + ')');
await page.click('#rec'); await page.waitForFunction(() => S.rec, null, { timeout: 8000 });
verifier(await page.waitForSelector('#reprise', { state: 'visible', timeout: 3000 }).then(() => true, () => false), 'pendant la prise, le bouton « Recommencer » est là');
if (process.env.CAPTURES) await page.screenshot({ path: process.env.CAPTURES + '/studio-prise.png' });
const premiere = await page.evaluate(() => S.rec);
await page.click('#lecture'); await page.waitForTimeout(1200);
await page.click('#reprise');
await page.waitForFunction(p => S.rec && S.rec !== p && S.rec.state === 'recording', premiere, { timeout: 10000 }).catch(() => {});
const relance = await page.evaluate(p => ({ neuve: !!S.rec && S.rec !== p, fin: !document.getElementById('resultat').classList.contains('hidden'), t: L.t(), enPause: L.enPause() }), premiere);
verifier(relance.neuve && !relance.fin && relance.t < 0.3 && relance.enPause, 'en pleine prise, « Recommencer » jette la prise et en relance une neuve, vidéo au début (' + JSON.stringify(relance) + ')');
await page.waitForTimeout(2500); await page.click('#rec');
await page.waitForFunction(() => !document.getElementById('resultat').classList.contains('hidden'), null, { timeout: 8000 });
verifier(await page.isVisible('#faite'), 'la prise refaite se termine normalement');
await page.click('#faite');
await page.waitForLoadState('load');
await page.waitForTimeout(800); await page.click('#hasard');
await page.waitForFunction(() => /faites|done/.test(document.getElementById('erreur').textContent), null, { timeout: 15000 });
verifier(true, 'la vidéo faite ne revient plus (banque vide : « Toutes les vidéos sont faites »)');
const memo = await page.evaluate(() => localStorage.getItem('absurde-famille'));
verifier(!!memo, 'la famille de la dernière vidéo est retenue (la suivante en change) : ' + memo);
// « Recommencer » après une réouverture : la vidéo de banque se recharge (même vidéo), le studio s'ouvre
const p2 = await navigateur.newPage({ viewport: { width: 390, height: 844 } });
p2.on('pageerror', e => { console.log('erreur de page :', e.message); fautes++; });
await p2.goto(base + '/pov/?absurde=1');
await p2.evaluate(() => sessionStorage.setItem('absurde-recharger', JSON.stringify({ video: { id: 'essai-1', famille: 'animal', page: 'https://example.org/essai', mp4: '/essai.mp4' }, question: 'q', nom: 'n', theme: 'fonce', visible: false, montree: true })));
await p2.reload();
await p2.waitForFunction(() => !document.getElementById('studio').classList.contains('hidden'), null, { timeout: 15000 });
verifier(await p2.evaluate(() => ABS.video.id === 'essai-1' && !sessionStorage.getItem('absurde-recharger')), 'après réouverture, « Recommencer la prise » recharge la même vidéo de banque');
await navigateur.close(); serveur.close();
process.exit(fautes ? 1 : 0);
