// La découpe de Montage (commun/son.js), sans navigateur : node --test montage/decoupe.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enveloppe, parole, passages, moments, plages, actifDepuisJournal } from '../commun/son.js';

const PAS = 0.05;
/** Des tranches actives : `[debut, fin]` en secondes, sur `duree` secondes. */
const actif = (duree, ...ps) => Array.from({ length: Math.round(duree / PAS) }, (_, i) => ps.some(([a, b]) => i * PAS >= a && i * PAS < b));

test('un blanc court reste, un long coupe, un clic part', () => {
  const ps = passages(actif(20, [1, 3], [3.4, 5], [8, 10], [12, 12.1]), { duree: 20 });
  assert.equal(ps.length, 2);
  assert.deepEqual(ps[0], [0.85, 5.3]);   // 1 → 5 (le blanc de 0,4 s reste), plus la marge avant et après
  assert.deepEqual(ps[1], [7.85, 10.3]);  // le clic de 0,1 s à 12 s est parti
});

test('les moments regroupent les phrases proches, les plages coupent ou gardent les blancs', () => {
  const ps = passages(actif(30, [1, 3], [4.5, 6], [12, 14], [20, 22]), { duree: 30 });
  const ms = moments(ps);
  assert.equal(ms.length, 3);
  assert.equal(ms[0].morceaux.length, 2);
  const avec = plages(ms, [true, false, true], true);
  assert.deepEqual(avec.map(p => p.map(x => +x.toFixed(2))), [[0.85, 3.3], [4.35, 6.3], [19.85, 22.3]]);
  const sans = plages(ms, [true, true, false], false);
  // Sans couper : un moment garde son blanc jusqu'au moment suivant s'il est gardé aussi
  assert.deepEqual(sans.map(p => p.map(x => +x.toFixed(2))), [[0.85, 14.3]]);
});

test('le seuil suit l\'enregistrement : une voix sur un fond de bruit', () => {
  const rate = 8000, x = new Float32Array(rate * 10);
  for (let i = 0; i < x.length; i++) {
    const t = i / rate, voix = (t > 2 && t < 4) || (t > 7 && t < 8.5);
    x[i] = 0.003 * (Math.random() * 2 - 1) + (voix ? 0.3 * Math.sin(2 * Math.PI * 220 * t) : 0);
  }
  const ps = passages(parole(enveloppe(x, rate)), { duree: 10 });
  assert.equal(ps.length, 2);
  assert.ok(Math.abs(ps[0][0] - 1.85) < 0.06 && Math.abs(ps[0][1] - 4.3) < 0.06, JSON.stringify(ps));
});

test('le journal d\'Analyse POV : le micro seul, et le dessin compte comme actif', () => {
  const voix = Array.from({ length: 100 }, (_, k) => (k >= 10 && k < 30 ? 0.4 : 0.002));
  const dessin = Array.from({ length: 100 }, (_, k) => (k >= 60 && k < 70 ? 1 : 0));
  const ps = passages(actifDepuisJournal({ pas: 0.1, voix, dessin }, 10), { duree: 10 });
  assert.equal(ps.length, 2);
  assert.ok(ps[1][0] < 6 && ps[1][1] > 7, JSON.stringify(ps));
});

test('un blanc gardé reste dans le Reel, les autres partent', async () => {
  const { blancs, cleBlanc } = await import('../commun/son.js');
  const ps = passages(actif(30, [1, 3], [4.5, 6], [12, 14]), { duree: 30 });
  const ms = moments(ps), tous = ms.map(() => true);
  const bl = blancs(ms, tous);
  assert.equal(bl.length, 2);
  const gardes = new Set([cleBlanc(bl[0][0])]);
  const avec = plages(ms, tous, true, gardes);
  assert.equal(avec.length, 2);                          // les deux premiers passages se rejoignent par le blanc gardé
  assert.deepEqual(avec[0].map(x => +x.toFixed(2)), [0.85, 6.3]);
  assert.equal(blancs(ms, tous, gardes)[0][2], true);
});

test('les sous-titres : groupes de 3 mots au plus, coupés aux pauses, et un mot corrigé garde son minutage', async () => {
  const { groupes, groupeA, corriger } = await import('../commun/sous-titres.js');
  const mots = [['Regarde', 0, 0.4], ['bien', 0.4, 0.6], ['son', 0.6, 0.8], ['épaule', 0.8, 1.2], ['droite.', 1.2, 1.6],
    ['Elle', 2.5, 2.7], ['monte', 2.7, 3]].map(([m, t, f]) => ({ m, t, f }));
  const gs = groupes(mots);
  assert.deepEqual(gs.map(g => g.mots.map(w => w.m).join(' ')), ['Regarde bien son', 'épaule droite.', 'Elle monte']);
  assert.equal(groupeA(gs, 0.5).mots[0].m, 'Regarde');
  assert.equal(groupeA(gs, 2.1), null);                 // dans la pause, rien à l'écran
  const c = corriger(mots, 3, 4, 'ÉPAULE');
  assert.deepEqual(c[3], { m: 'ÉPAULE', t: 0.8, f: 1.2 });
  const d = corriger(mots, 3, 5, 'épaule gauche, là');   // 3 mots au lieu de 2 : le même temps, partagé
  assert.equal(d.length, 8); assert.equal(d[3].t, 0.8); assert.ok(Math.abs(d[5].f - 1.6) < 1e-6);
});

/* ───────────── Les temps forts (commun/temps-forts.js, Alexis le 06/12) ───────────── */
const motsDe = phrasesMinutees => phrasesMinutees.flatMap(([texte, t0, pas = 0.35]) => texte.split(' ').map((m, k) => ({ m, t: +(t0 + k * pas).toFixed(2), f: +(t0 + k * pas + 0.3).toFixed(2) })));

test('les phrases : coupées à la ponctuation et aux pauses, une trop longue coupée à son plus grand blanc', async () => {
  const { phrases } = await import('../commun/temps-forts.js');
  const mots = motsDe([['Regarde son épaule.', 0], ['Elle monte trop tôt', 2], ['et le bassin suit', 4.5]]);
  assert.deepEqual(phrases(mots).map(p => [p.i0, p.i1]), [[0, 3], [3, 7], [7, 11]]);
  const longue = motsDe([['un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize dix-sept dix-huit dix-neuf vingt vingt-et-un vingt-deux vingt-trois vingt-quatre vingt-cinq vingt-six vingt-sept vingt-huit vingt-neuf trente trente-et-un trente-deux trente-trois trente-quatre trente-cinq trente-six', 0, 0.38]]);
  longue[20].t += 0.3; longue[20].f += 0.3;           // le plus grand blanc, sous le seuil de pause
  const ps = phrases(longue, { max: 12 });
  assert.ok(ps.length >= 2 && ps.every(p => p.f - p.t <= 12.5), JSON.stringify(ps.map(p => [p.t, p.f])));
  assert.equal(ps[1].i0, 20);
});

test('les temps forts : la correction dite en dessinant, après le mouvement, passe avant les hésitations', async () => {
  const { planifier, choisir, dureePlan } = await import('../commun/temps-forts.js');
  const mots = motsDe([
    ['Salut, bon, alors euh on va regarder ça.', 0],
    ['Euh bon voilà euh.', 6],
    ['Regarde, son épaule droite monte trop tôt avant le tour.', 14],
    ['Euh ok donc du coup voilà quoi.', 24],
    ['Garde le poids sur la jambe d\'appui, plie le genou.', 33],
    ['Merci, à bientôt.', 45],
  ]);
  const plans = planifier(mots, { lecture: [[9, 13.6], [28, 32.5]], dessin: [[15, 16.5]], duree: 50 });
  assert.equal(plans.length, 6);
  // Les tics du bord sont rognés : « Euh ok donc du coup voilà quoi. » commence à « du »
  assert.ok(plans[3].debut > 24.9 && plans[3].fin < 26.5, JSON.stringify(plans[3]));
  // L'élan : le mouvement juste avant, 3 s au plus
  assert.deepEqual(plans[2].elan, [10.88, 13.6]);
  assert.equal(plans[2].dessin, true);
  const meilleurs = plans.map((p, i) => [p.note, i]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  assert.deepEqual(meilleurs.slice(0, 2).sort(), [2, 4], JSON.stringify(plans.map(p => p.note)));
  const choisis = choisir(plans, 15);
  assert.deepEqual(choisis, [false, false, true, false, true, false]);
  const total = plans.reduce((s, p, i) => s + (choisis[i] ? dureePlan(p) : 0), 0);
  assert.ok(total <= 16.5, String(total));
  assert.ok(choisir(plans, 0).every(Boolean));           // « Tout » : toutes les phrases
});

test('un plan écarté n\'est pas un blanc à garder, et l\'élan part avec sa phrase', async () => {
  const { blancs } = await import('../commun/son.js');
  const ms = [{ debut: 2, fin: 4, morceaux: [[2, 4]] }, { debut: 5, fin: 7, morceaux: [[5, 7]] },
    { debut: 9, fin: 11, morceaux: [[9, 11]], elan: [7.5, 9] }];
  assert.deepEqual(plages(ms, [true, false, true]), [[2, 4], [7.5, 11]]);
  assert.deepEqual(blancs(ms, [true, false, true]), []);         // entre 4 et 7,5 il y a la phrase écartée
  assert.deepEqual(blancs(ms, [true, true, true]).map(b => b.slice(0, 2)), [[4, 5], [7, 7.5]]);
});

test('le micro seul se cale sur le son de l\'analyse', async () => {
  const { decalage } = await import('../commun/son.js');
  const a = Array.from({ length: 400 }, (_, i) => (Math.sin(i / 7) > 0.6 ? -20 : -60) + (i % 13 === 0 ? 5 : 0));
  const b = a.slice(4).concat([-60, -60, -60, -60]);     // b est en avance de 4 tranches
  assert.equal(decalage(a, b), 4);
});

/* ───────────── La frise fine (commun/frise.js, Alexis le 06/12) ───────────── */
test('la frise zoomée garde l\'instant sous le doigt, reste dans la vidéo, et défile près des bords', async () => {
  const { fenetreSous, instant, defiler, heure } = await import('../commun/frise.js');
  const v = fenetreSous(60, 0.5, 120, 8);
  assert.deepEqual(v, [56, 64]);
  assert.equal(instant(0.5, v, 120), 60);
  assert.equal(instant(0.5 + 1 / 80, v, 120).toFixed(2), '60.10');     // 1/80 de la largeur = 0,1 s
  assert.deepEqual(fenetreSous(1, 0.5, 120, 8), [0, 8]);                 // bornée au début
  assert.deepEqual(fenetreSous(119.5, 0.5, 120, 8), [112, 120]);           // et à la fin
  assert.ok(defiler(v, 0.02, 120, 0.1)[0] < 56);                         // doigt au bord gauche : la fenêtre recule
  assert.deepEqual(defiler(v, 0.5, 120, 0.1), v);                        // au milieu : rien ne bouge
  assert.equal(heure(83.47, true), '1:23,4');
  assert.equal(heure(5.06, true), '0:05,0');
});

test('les inventions de la machine partent : boucle d\'un mot, générique de sous-titrage', async () => {
  const { nettoyerMots } = await import('../commun/sous-titres.js');
  const w = s => s.split(' ').map((m, k) => ({ m, t: k, f: k + 0.5 }));
  assert.equal(nettoyerMots(w('non non non non non non')).length, 3);
  assert.deepEqual(nettoyerMots(w('Garde ton appui. Sous-titres réalisés par la communauté')).map(x => x.m), ['Garde', 'ton', 'appui.']);
});

/* ───────────── La transcription qui marche (OPT-1722, Alexis le 07/12) ───────────── */
test('une correction apprend ses mots au Mac : les nouveaux, l\'expression courte, pas les petits mots', async () => {
  const { apprendre } = await import('../commun/sous-titres.js');
  let v = apprendre([], 'tirage d\'eau', 'tirage vertical');
  assert.deepEqual(v, ['tirage vertical', 'vertical']);
  v = apprendre(v, 'la', 'là');                          // un petit mot n'apprend rien
  assert.deepEqual(v, ['tirage vertical', 'vertical']);
  v = apprendre(v, 'en bois', 'omoplates,');             // ponctuation ôtée, le plus récent d'abord
  assert.deepEqual(v, ['omoplates', 'tirage vertical', 'vertical']);
  v = apprendre(v, 'trucs', 'Vertical');                 // sans doublon (casse et accents ignorés)
  assert.deepEqual(v, ['Vertical', 'omoplates', 'tirage vertical']);
  assert.equal(apprendre(Array.from({ length: 200 }, (_, i) => 'mot' + i), 'a', 'bachata').length, 120);
});

test('le son part au Mac en WAV 16 bits 16 kHz, sans saturer', async () => {
  const { wav16 } = await import('../commun/sous-titres.js');
  const b = new Uint8Array(await wav16(new Float32Array([0, 0.5, -1, 2])).arrayBuffer()), v = new DataView(b.buffer);
  assert.equal(String.fromCharCode(...b.slice(0, 4)), 'RIFF'); assert.equal(String.fromCharCode(...b.slice(8, 12)), 'WAVE');
  assert.equal(v.getUint32(24, true), 16000); assert.equal(v.getUint16(34, true), 16); assert.equal(b.length, 44 + 8);
  assert.deepEqual([0, 1, 2, 3].map(i => v.getInt16(44 + i * 2, true)), [0, 16383, -32767, 32767]);
});

test('une correction se refait toute seule ensuite, avec le mot d\'avant comme contexte (homophones)', async () => {
  const { retenir, appliquer, oublier } = await import('../commun/sous-titres.js');
  const w = s => s.split(' ').map((m, k) => ({ m, t: k, f: k + 0.5 }));
  let rs = retenir([], "d'eau", 'dos', 'tirage');
  assert.deepEqual(rs, [{ de: "tirage d'eau", vers: 'tirage dos' }]);
  assert.deepEqual(retenir([], "d'eau", 'dos', null), []);          // un mot seul, sans contexte : rien
  assert.deepEqual(retenir([], 'Épaule.', 'épaule', 'son'), []);     // casse et ponctuation seules : rien
  assert.deepEqual(retenir([], 'bassin', '', 'le'), []);              // une suppression : rien
  const { mots, n } = appliquer(w("Là je suis en Tirage d'eau, puis un verre d'eau"), rs);
  assert.equal(n, 1);
  assert.equal(mots.map(x => x.m).join(' '), 'Là je suis en Tirage dos, puis un verre d\'eau');
  assert.equal(mots[5].regle, "tirage d'eau"); assert.equal(mots[5].t, 5);   // même minutage, marqué
  rs = retenir(rs, 'basse en par', 'bassin part', 'le');
  const b = appliquer(w('le basse en par trop tard'), rs);
  assert.equal(b.mots.map(x => x.m).join(' '), 'le bassin part trop tard'); assert.equal(b.mots[2].f, 3.5);
  assert.equal(oublier(rs, "tirage d'eau").length, 1);
});
