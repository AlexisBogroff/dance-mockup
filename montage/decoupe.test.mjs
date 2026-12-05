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
