// Le son des outils des coachs (OPT-1645, Alexis le 05/12) : trouver où le coach parle, regrouper ses phrases en
// moments, couper les blancs (et garder ceux qu'il veut, Alexis le 06/12), et nettoyer sa voix. Les fonctions de découpe sont pures (des tableaux de nombres) :
// elles se testent sans navigateur (montage/decoupe.test.mjs). Le nettoyage passe par l'audio du navigateur, hors ligne.

const PAS = 0.05; // une mesure toutes les 50 ms

/** Le niveau (dB, RMS) de chaque tranche de `pas` secondes d'un signal mono. */
export function enveloppe(x, rate, pas = PAS) {
  const n = Math.max(1, Math.round(rate * pas)), out = new Float32Array(Math.ceil(x.length / n));
  for (let i = 0; i < out.length; i++) {
    let s = 0; const a = i * n, b = Math.min(x.length, a + n);
    for (let j = a; j < b; j++) s += x[j] * x[j];
    out[i] = 10 * Math.log10(s / Math.max(1, b - a) + 1e-12);
  }
  return out;
}

const centile = (v, p) => { const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? -120; };

/** Parle-t-il, tranche par tranche ? Le seuil s'adapte à l'enregistrement : au-dessus du fond (centile 15) d'au moins
 *  un tiers de l'écart avec les passages forts (centile 95), et d'au moins 6 dB. */
export function parole(db) {
  const fond = centile(db, 0.15), fort = centile(db, 0.95);
  const seuil = fond + Math.max(6, (fort - fond) * 0.35);
  return Array.from(db, v => v > seuil);
}

/**
 * Les passages gardés (en secondes), à partir de tranches actives (parole ou dessin) :
 * un blanc plus court que `blanc` reste (c'est le rythme de la phrase), un éclat plus court que `eclat` part (un clic),
 * et chaque passage garde `avant` et `apres` secondes autour, pour ne pas couper une syllabe.
 */
export function passages(actif, { pas = PAS, blanc = 0.6, eclat = 0.2, avant = 0.15, apres = 0.3, duree = actif.length * pas } = {}) {
  let bruts = [], debut = -1;
  actif.forEach((a, i) => { if (a && debut < 0) debut = i; if (!a && debut >= 0) { bruts.push([debut * pas, i * pas]); debut = -1; } });
  if (debut >= 0) bruts.push([debut * pas, actif.length * pas]);
  const joints = [];
  for (const p of bruts) { const d = joints[joints.length - 1]; if (d && p[0] - d[1] < blanc) d[1] = p[1]; else joints.push([...p]); }
  const out = [];
  for (const [a, b] of joints.filter(([a, b]) => b - a >= eclat)) {
    const p = [Math.max(0, a - avant), Math.min(duree, b + apres)], d = out[out.length - 1];
    if (d && p[0] <= d[1]) d[1] = Math.max(d[1], p[1]); else out.push(p);
  }
  return out.map(([a, b]) => [+a.toFixed(3), +b.toFixed(3)]);
}

/** Les moments : les passages séparés de moins de `ecart` secondes vont ensemble (une même idée, dite en plusieurs phrases). */
export function moments(ps, { ecart = 2.5 } = {}) {
  const out = [];
  for (const p of ps) {
    const d = out[out.length - 1];
    if (d && p[0] - d.fin < ecart) { d.morceaux.push(p); d.fin = p[1]; } else out.push({ debut: p[0], fin: p[1], morceaux: [p] });
  }
  return out;
}

/** La clé d'un blanc : l'instant où il commence (la fin du passage d'avant), au centième. */
export const cleBlanc = a => String(Math.round(a * 100));

/**
 * Ce qui part dans le Reel : les plans choisis (moments de parole, ou phrases des temps forts), sans leurs blancs
 * (`couper`), ou avec, jusqu'au plan suivant. Un plan peut avoir un élan ([a, b], le mouvement vu juste avant), qui part
 * avec lui. `gardes` : les blancs que le coach a choisi de garder (clés de cleBlanc) ; ils restent dans le Reel même coupé.
 */
export function plages(ms, choisis, couper = true, gardes = new Set()) {
  const out = [];
  ms.forEach((m, i) => {
    if (!choisis[i]) return;
    if (m.elan) out.push([...m.elan]);
    if (couper) out.push(...m.morceaux.map(p => [...p]));
    else out.push([m.debut, choisis[i + 1] && ms[i + 1] ? ms[i + 1].elan ? ms[i + 1].elan[0] : ms[i + 1].debut : m.fin]);
  });
  out.sort((p, q) => p[0] - q[0]);
  const joints = [];
  for (const p of out) {
    const d = joints[joints.length - 1];
    if (d && (p[0] <= d[1] + 1e-3 || gardes.has(cleBlanc(d[1])))) d[1] = Math.max(d[1], p[1]); else joints.push(p);
  }
  return joints;
}

/** Les blancs entre les plages des plans choisis : [debut, fin, garde], ceux que le coach peut garder d'un toucher.
 *  Un écart qui contient un plan écarté (une phrase qu'il n'a pas gardée) n'est pas un blanc : le garder la remettrait. */
export function blancs(ms, choisis, gardes = new Set()) {
  const ps = plages(ms, choisis, true), out = [];
  const ecarte = (a, b) => ms.some((m, i) => !choisis[i] && m.debut < b - 1e-3 && m.fin > a + 1e-3);
  for (let k = 1; k < ps.length; k++) {
    const a = ps[k - 1][1], b = ps[k][0];
    if (!ecarte(a, b)) out.push([a, b, gardes.has(cleBlanc(a))]);
  }
  return out;
}

/** Le décalage (en tranches) qui aligne le niveau `b` sur le niveau `a` (deux enveloppes en dB, même pas), cherché
 *  entre −max et +max : la piste du micro seul (Analyse POV) se cale ainsi sur le son de l'analyse. */
export function decalage(a, b, max = 20) {
  const n = Math.min(a.length, b.length, 1200);
  const c = v => { const s = Array.from(v.slice(0, n)), m = s.reduce((x, y) => x + y, 0) / (s.length || 1); return s.map(x => x - m); };
  const A = c(a), B = c(b);
  let best = 0, bv = -Infinity;
  for (let d = -max; d <= max; d++) {
    let s = 0;
    for (let i = Math.max(0, d); i < Math.min(n, n + d); i++) s += A[i] * B[i - d];
    if (s > bv) { bv = s; best = d; }
  }
  return best;
}

/** Les tranches actives d'un journal d'Analyse POV (le micro seul, mesuré pendant l'enregistrement, et le dessin),
 *  ramenées à une tranche toutes les `pas` secondes. Le micro seul ne contient pas la musique de la vidéo commentée. */
export function actifDepuisJournal(j, duree, pas = PAS) {
  const n = Math.ceil(duree / pas), db = new Float32Array(n), dessin = new Array(n).fill(false);
  for (let i = 0; i < n; i++) {
    const k = Math.min(j.voix.length - 1, Math.floor(i * pas / j.pas));
    db[i] = 20 * Math.log10((j.voix[k] || 0) + 1e-6);
    dessin[i] = !!(j.dessin && j.dessin[k]);
  }
  return parole(db).map((p, i) => p || dessin[i]);
}

/**
 * Nettoie une voix (Float32Array mono) : coupe le grave qui gronde (sous 80 Hz), retire un peu de « boue » (250 Hz),
 * éclaircit la voix (3,5 kHz), égalise son volume (compresseur), la porte à un niveau de parole régulier, puis évite
 * les crêtes. Renvoie un nouveau Float32Array de même longueur.
 */
export async function nettoyerVoix(x, rate) {
  const passe = async (entree, chaine) => {
    const ctx = new OfflineAudioContext(1, entree.length, rate);
    const b = ctx.createBuffer(1, entree.length, rate); b.copyToChannel(entree, 0);
    const s = ctx.createBufferSource(); s.buffer = b;
    let n = s; for (const f of chaine(ctx)) { n.connect(f); n = f; } n.connect(ctx.destination);
    s.start(); return (await ctx.startRendering()).getChannelData(0);
  };
  const filtre = (ctx, type, f, gain = 0, q = 0.7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.gain.value = gain; b.Q.value = q; return b; };
  const compresseur = (ctx, seuil, ratio, attaque, relache, genou) => {
    const c = ctx.createDynamicsCompressor();
    c.threshold.value = seuil; c.ratio.value = ratio; c.attack.value = attaque; c.release.value = relache; c.knee.value = genou; return c;
  };
  const y = await passe(x, ctx => [filtre(ctx, 'highpass', 80), filtre(ctx, 'peaking', 250, -2.5, 1), filtre(ctx, 'peaking', 3500, 3, 0.9),
    filtre(ctx, 'highshelf', 9000, 1.5), compresseur(ctx, -26, 3, 0.005, 0.15, 8)]);
  // Le niveau : la parole (les tranches actives) amenée vers −18 dBFS RMS, sans monter de plus de 18 dB.
  const db = enveloppe(y, rate), act = parole(db);
  let s = 0, n = 0;
  db.forEach((v, i) => { if (act[i]) { s += Math.pow(10, v / 10); n++; } });
  const rms = n ? 10 * Math.log10(s / n) : -40, gain = Math.pow(10, Math.min(18, -18 - rms) / 20);
  const g = new Float32Array(y.length); for (let i = 0; i < y.length; i++) g[i] = y[i] * gain;
  // Les crêtes : un limiteur rapide, puis un plafond doux à −1 dBFS.
  const z = await passe(g, ctx => [compresseur(ctx, -4, 20, 0.001, 0.1, 0)]);
  const plafond = 0.89;
  for (let i = 0; i < z.length; i++) { const a = Math.abs(z[i]); if (a > 0.7) z[i] = Math.sign(z[i]) * (0.7 + (plafond - 0.7) * Math.tanh((a - 0.7) / (plafond - 0.7))); }
  return z;
}
