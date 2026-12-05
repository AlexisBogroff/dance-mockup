// Les temps forts d'une analyse (OPT-1645, Alexis le 06/12 : « ça met toute ma vidéo dès que je parle, ça n'a pas choisi
// les temps forts » ; il veut un Reel court, qui montre bien le mouvement quand la vidéo joue et prend les parties où le
// coach parle, « mais pas forcément tout ce qu'il dit »). Trois temps, tous purs (testés sans navigateur) :
//   1. phrases() coupe ses mots minutés en phrases ;
//   2. planifier() note chaque phrase et lui donne son élan : les secondes où la vidéo commentée jouait juste avant
//      (le mouvement dont il parle), lues dans le journal d'Analyse POV, sinon dans les images ;
//   3. choisir() garde les meilleures jusqu'à la durée visée, dans l'ordre de l'analyse.
// La note ne juge pas son analyse : elle cherche ce qui se regarde (une correction dite en dessinant, sur un geste
// qu'on vient de voir, en peu de mots) et écarte le reste (les hésitations, les « bon, alors », les salutations).
// Le coach voit le choix et le change d'un toucher : rien ne part sans lui.

const N = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9' -]/g, '').trim();

// Les mots qui ne portent rien : hésitations et tics. Comparés sans accents ni ponctuation.
const VIDES = new Set(['euh', 'heu', 'hum', 'hmm', 'bah', 'ben', 'bon', 'alors', 'donc', 'voila', 'ok', 'okay', 'bref', 'enfin', 'quoi',
  'genre', 'um', 'uh', 'erm', 'so', 'like', 'well', 'yeah', 'eh', 'este', 'pues', 'bueno', 'vale', 'cioe', 'allora', 'insomma', 'tipo',
  'entao', 'ah', 'oh']);
const VIDES2 = new Set(['du coup', 'en fait', 'tu vois', 'tu sais', 'you know', 'i mean', 'o sea', 'es decir']);
// Ce qui ne commence ni ne finit une phrase gardée (les tics seuls, pas « tu », « en » qui servent aussi au sens)
const BORDS = new Set(['euh', 'heu', 'hum', 'hmm', 'bah', 'ben', 'bon', 'alors', 'donc', 'voila', 'ok', 'okay', 'bref', 'enfin', 'quoi',
  'um', 'uh', 'erm', 'so', 'well', 'yeah', 'eh', 'este', 'pues', 'bueno', 'vale', 'allora', 'insomma', 'entao', 'ah', 'oh']);
// Ce qui fait une correction : le corps, le temps, et les mots qui corrigent (fr, en, es, it, pt).
const FORTS = new Set(['epaule', 'epaules', 'bras', 'main', 'mains', 'coude', 'poignet', 'hanche', 'hanches', 'bassin', 'genou', 'genoux',
  'pied', 'pieds', 'cheville', 'jambe', 'jambes', 'tete', 'regard', 'dos', 'poitrine', 'buste', 'torse', 'cage', 'appui', 'appuis', 'poids',
  'centre', 'axe', 'posture', 'temps', 'contretemps', 'tempo', 'rythme', 'musique', 'pas', 'tour', 'tours', 'guidage', 'connexion', 'cadre',
  'trop', 'assez', 'attention', 'faut', 'essaie', 'essaye', 'garde', 'plutot', 'mieux', 'regarde', 'ici', 'erreur', 'corrige', 'pousse',
  'tire', 'relache', 'tendu', 'tendue', 'souple', 'plie', 'tard', 'tot', 'vite', 'lent', 'avant', 'apres', 'stable', 'equilibre',
  'shoulder', 'shoulders', 'arm', 'arms', 'hand', 'hands', 'elbow', 'wrist', 'hip', 'hips', 'knee', 'knees', 'foot', 'feet', 'ankle', 'leg',
  'legs', 'head', 'chest', 'back', 'weight', 'frame', 'timing', 'beat', 'count', 'step', 'turn', 'spin', 'lead', 'follow', 'too', 'enough',
  'careful', 'keep', 'try', 'instead', 'better', 'look', 'here', 'mistake', 'push', 'pull', 'relax', 'bend', 'late', 'early', 'balance',
  'hombro', 'brazo', 'mano', 'cadera', 'rodilla', 'pie', 'pierna', 'cabeza', 'pecho', 'peso', 'tiempo', 'ritmo', 'paso', 'vuelta', 'giro',
  'demasiado', 'cuidado', 'mantén', 'manten', 'intenta', 'mejor', 'mira', 'aqui', 'error', 'tarde', 'equilibrio',
  'spalla', 'braccio', 'mano', 'anca', 'ginocchio', 'piede', 'gamba', 'testa', 'petto', 'peso', 'tempo', 'ritmo', 'passo', 'giro',
  'troppo', 'attenzione', 'tieni', 'prova', 'meglio', 'guarda', 'qui', 'errore', 'tardi', 'equilibrio',
  'ombro', 'braco', 'quadril', 'joelho', 'perna', 'cabeca', 'demais', 'cuidado', 'tenta', 'melhor', 'olha', 'aqui', 'erro']);
const SALUTS = new Set(['salut', 'bonjour', 'coucou', 'hello', 'hi', 'hey', 'hola', 'ciao', 'ola', 'merci', 'thanks', 'gracias', 'grazie', 'obrigado', 'bisous', 'bye']);

/** Les phrases : une ponctuation de fin, ou un blanc de plus de `pause` s, ferme la phrase ; au-delà de `max` s, elle se
 *  coupe à son plus grand blanc. Renvoie [{ i0, i1 (mots[i0..i1[), t, f }]. */
export function phrases(mots, { pause = 0.7, max = 12 } = {}) {
  const out = [];
  let i0 = 0;
  for (let i = 0; i < mots.length; i++) {
    const s = mots[i + 1];
    if (!s || /[.!?…]$/.test(mots[i].m) || s.t - mots[i].f > pause) { out.push([i0, i + 1]); i0 = i + 1; }
  }
  const coupe = ([a, b]) => {
    if (mots[b - 1].f - mots[a].t <= max || b - a < 4) return [[a, b]];
    let k = a + 1, g = -1;
    for (let i = a + 1; i < b - 1; i++) { const e = mots[i].t - mots[i - 1].f + (/[,;:]$/.test(mots[i - 1].m) ? 0.2 : 0); if (e > g) { g = e; k = i; } }
    return [...coupe([a, k]), ...coupe([k, b])];
  };
  return out.flatMap(coupe).map(([i0, i1]) => ({ i0, i1, t: mots[i0].t, f: mots[i1 - 1].f }));
}

/** Les plages actives d'un signal par tranches (`pas` s) : [[debut, fin]], les trous de moins de `trou` s bouchés. */
export function plagesActives(actif, pas, { trou = 0.4, min = 0.5 } = {}) {
  const out = [];
  let d = -1;
  for (let i = 0; i <= actif.length; i++) {
    const a = i < actif.length && actif[i];
    if (a && d < 0) d = i;
    if (!a && d >= 0) { const p = [d * pas, i * pas], q = out[out.length - 1]; if (q && p[0] - q[1] < trou) q[1] = p[1]; else out.push(p); d = -1; }
  }
  return out.filter(([a, b]) => b - a >= min);
}

/**
 * Les plans candidats : une phrase chacun, rognée de ses tics au début et à la fin, avec son élan (le mouvement qui la
 * précède), sa note et sa raison. `contexte` : { lecture: [[a, b]] (la vidéo commentée joue), dessin: [[a, b]],
 * niveau(a, b) → dB au-dessus du niveau courant de sa voix (facultatif), duree }.
 * Renvoie [{ debut, fin, morceaux, elan, i0, i1, note, dessin, mouvement }], dans l'ordre de l'analyse.
 */
export function planifier(mots, { lecture = [], dessin = [], niveau = null, duree = Infinity } = {}) {
  const ps = phrases(mots);
  const recouvre = (zs, a, b) => zs.reduce((s, [x, y]) => s + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0);
  return ps.map((p, k) => {
    // Rogner les tics du début et de la fin (« alors, euh, regarde son épaule » → « regarde son épaule »)
    let i0 = p.i0, i1 = p.i1;
    while (i1 - i0 > 1 && BORDS.has(N(mots[i0].m))) i0++;
    while (i1 - i0 > 1 && BORDS.has(N(mots[i1 - 1].m))) i1--;
    const prec = ps[k - 1], suiv = ps[k + 1];
    const debut = Math.max(prec ? prec.f : 0, mots[i0].t - 0.12), fin = Math.min(suiv ? suiv.t : duree, mots[i1 - 1].f + 0.28);
    const ws = mots.slice(p.i0, p.i1).map(w => N(w.m)).filter(Boolean);
    const vides = ws.filter(w => VIDES.has(w)).length + ws.slice(1).filter((w, i) => VIDES2.has(ws[i] + ' ' + w)).length * 2, forts = ws.filter(w => FORTS.has(w)).length, d = fin - debut;
    // L'élan : le mouvement vu juste avant la phrase (la fin de la lecture qui la précède, 3 s au plus)
    let elan = null;
    for (const [a, b] of lecture) {
      if (b < debut - 1.2 || a >= debut) continue;
      const e = [Math.max(a, debut - 3, prec ? prec.f : 0), Math.min(b, debut)];
      if (e[1] - e[0] >= 0.8) elan = [+e[0].toFixed(3), +e[1].toFixed(3)];
    }
    const pendant = recouvre(lecture, debut, fin) > 0.3 * d;
    const dessine = recouvre(dessin, debut - 0.8, fin) > 0.2;
    let note = 0;
    if (dessine) note += 2.5;
    if (elan) note += 1.2; else if (pendant) note += 0.6;
    note += Math.min(3, forts);
    note -= 3 * (vides / Math.max(1, ws.length));
    note += d < 1 ? -2 : d < 1.8 ? -0.6 : d <= 9 ? 0.5 : -0.8;
    if (ws.slice(0, 2).some(w => SALUTS.has(w)) || ws.slice(-2).some(w => SALUTS.has(w))) note -= 1.5;
    if (niveau) note += Math.max(-1, Math.min(1, niveau(debut, fin) / 6));
    return { debut: +debut.toFixed(3), fin: +fin.toFixed(3), morceaux: [[+debut.toFixed(3), +fin.toFixed(3)]], elan, i0: p.i0, i1: p.i1,
      note: +note.toFixed(2), dessin: dessine, mouvement: !!elan || pendant };
  });
}

/** La durée d'un plan dans le Reel (son élan compris). */
export const dureePlan = p => p.fin - p.debut + (p.elan ? p.elan[1] - p.elan[0] : 0);

/**
 * Les plans gardés pour viser `cible` secondes : les mieux notés d'abord, sans dépasser la cible de plus de 10 %,
 * jamais une phrase de note négative tant qu'il en reste une positive ; au moins un plan. Renvoie un tableau de booléens.
 */
export function choisir(plans, cible) {
  const choisis = plans.map(() => false);
  if (!plans.length) return choisis;
  if (!cible) return plans.map(() => true);
  const ordre = plans.map((p, i) => i).sort((a, b) => plans[b].note - plans[a].note || plans[a].debut - plans[b].debut);
  let total = 0;
  for (const i of ordre) {
    const d = dureePlan(plans[i]);
    if (plans[i].note < 0 && choisis.some(Boolean)) continue;
    if (total + d > cible * 1.1) continue;
    choisis[i] = true; total += d;
    if (total >= cible * 0.9) break;
  }
  if (!choisis.some(Boolean)) choisis[ordre[0]] = true;
  return choisis;
}
