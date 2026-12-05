// Les sous-titres des outils des coachs (OPT-1645, Alexis le 05/12 : « maintenant »). La plupart des Reels se regardent
// sans le son : la voix du coach est écrite à l'image, mot à mot. Trois temps :
//   1. transcrire() : la voix devient des mots minutés, dans le téléphone (commun/transcrire.worker.js, Whisper
//      large-v3-turbo sur la carte graphique, sinon small : depuis le 06/12, le modèle « base » se trompait trop) ;
//   2. le coach relit et corrige ses mots (ce sont les siens : la machine se trompe, on ne publie rien qu'il n'a pas vu) ;
//      corriger() garde le minutage quand il remplace un mot par un autre ;
//   3. groupes() les coupe en morceaux de 1 à 3 mots, peindreSousTitre() les écrit, le mot dit en couleur.
// Les fonctions de découpe sont pures (testées sans navigateur, montage/decoupe.test.mjs). Un nouvel outil qui sort
// une vidéo parlée prend ses sous-titres ici.
import { POLICE_TITRE, lignes } from './eoki-tools.js';

export const LANGUES = { fr: 'french', en: 'english', es: 'spanish', it: 'italian', pt: 'portuguese', de: 'german' };

let worker = null;
// Si la page a été fermée (ou tuée par l'iPhone, faute de mémoire) pendant le chargement du modèle précis, la fois
// suivante prend le léger : un téléphone qui n'a pas la mémoire du précis ne reste pas bloqué.
const GARDE = 'eoki-voix-precis';
/**
 * Les mots dits dans `mono` (Float32Array à `rate` Hz), en ne lisant que les `morceaux` ([[debut, fin]] en secondes,
 * la parole). `langue` : une clé de LANGUES. `suivi({ etat, x, nom })` reçoit l'avancée (modèle choisi, chargement,
 * écoute). `modele` : 'auto' (le précis si l'appareil le permet) ou 'leger'.
 * Renvoie { mots: [{ m, t, f }] en secondes dans le temps de `mono`, nom: le modèle qui a écouté }.
 */
export async function transcrire(mono, rate, morceaux, langue, suivi = () => {}, modele = 'auto') {
  // Whisper écoute à 16 kHz
  const n = Math.ceil(mono.length * 16000 / rate);
  const ctx = new OfflineAudioContext(1, n, 16000);
  const b = ctx.createBuffer(1, mono.length, rate); b.copyToChannel(mono, 0);
  const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start();
  const audio = (await ctx.startRendering()).getChannelData(0).slice();
  let garde = null;
  try { garde = localStorage.getItem(GARDE); } catch (e) {}
  if (garde === 'en-cours' || garde === 'echec') modele = 'leger';
  worker ||= new Worker(new URL('./transcrire.worker.js', import.meta.url), { type: 'module' });
  const marquer = v => { try { localStorage.setItem(GARDE, v); } catch (e) {} };
  return new Promise((ok, ko) => {
    worker.onmessage = ({ data }) => {
      if (data.etat === 'modele' && data.nom === 'precis' && garde !== 'ok') marquer('en-cours');
      if (data.etat === 'fini') { if (data.nom === 'precis') marquer('ok'); else if (garde === 'en-cours' || modele === 'auto') marquer(garde === 'ok' ? 'ok' : 'echec'); ok({ mots: data.mots, nom: data.nom }); }
      else if (data.etat === 'erreur') ko(new Error(data.message));
      else suivi(data);
    };
    worker.onerror = e => ko(new Error(e.message || 'worker'));
    worker.postMessage({ audio, morceaux, langue: LANGUES[langue] || null, modele }, [audio.buffer]);
  });
}

// Ce que Whisper invente parfois dans un blanc (des génériques de sous-titrage vus à l'entraînement)
const INVENTES = /sous-titr|amara\.org|merci d'avoir regard|abonnez-vous|subtitles by|thanks for watching|gracias por ver|grazie per la visione/i;

/** Retire les inventions de la machine : un même mot répété plus de 3 fois de suite (une boucle du modèle), et les
 *  génériques de sous-titrage qu'elle écrit parfois sur un blanc. */
export function nettoyerMots(mots) {
  const out = [];
  let rep = 0;
  for (const w of mots) {
    const d = out[out.length - 1];
    rep = d && d.m.toLowerCase() === w.m.toLowerCase() ? rep + 1 : 0;
    if (rep < 3) out.push(w);
  }
  const garde = out.map(() => true);
  for (let i = 0; i < out.length; i++) {
    for (let j = i; j < Math.min(out.length, i + 6); j++) {
      const dit = (a, b) => INVENTES.test(out.slice(a, b + 1).map(w => w.m).join(' '));
      if (!dit(i, j)) continue;
      // Le générique commence au dernier mot d'où il se lit encore, et court jusqu'à la fin de sa phrase (8 mots au plus)
      let a = j; while (!dit(a, j)) a--;
      for (let k = a; k < Math.min(out.length, a + 8); k++) { garde[k] = false; if (/[.!?…]$/.test(out[k].m)) break; }
      i = j; break;
    }
  }
  return out.filter((w, i) => garde[i]);
}

/**
 * Le coach réécrit les mots de `mots[i..j[` : si le nombre de mots ne change pas, chacun garde son minutage ; sinon les
 * nouveaux mots se partagent le même temps, au prorata de leur longueur. Renvoie un nouveau tableau.
 */
export function corriger(mots, i, j, texte) {
  const nouveaux = String(texte || '').split(/\s+/).filter(Boolean);
  const anciens = mots.slice(i, j);
  let remplaces;
  if (nouveaux.length === anciens.length) remplaces = anciens.map((w, k) => ({ ...w, m: nouveaux[k] }));
  else if (!anciens.length || !nouveaux.length) remplaces = [];
  else {
    const t0 = anciens[0].t, f0 = anciens[anciens.length - 1].f, total = nouveaux.reduce((s, m) => s + m.length + 1, 0);
    let t = t0;
    remplaces = nouveaux.map(m => { const d = (f0 - t0) * (m.length + 1) / total, w = { m, t: +t.toFixed(3), f: +(t + d).toFixed(3) }; t += d; return w; });
  }
  return [...mots.slice(0, i), ...remplaces, ...mots.slice(j)];
}

/**
 * Les groupes affichés ensemble : 3 mots au plus, 22 caractères au plus ; un groupe se ferme après une ponctuation de fin
 * ou avant un blanc de plus de `pause` s. Il reste à l'écran jusqu'au groupe suivant si le blanc est court (< `tenue` s).
 */
export function groupes(mots, { max = 3, car = 22, pause = 0.45, tenue = 0.6 } = {}) {
  const out = [];
  let g = null;
  mots.forEach((w, k) => {
    const prec = mots[k - 1];
    const neuf = !g || g.mots.length >= max || (g.mots.map(x => x.m).join(' ') + ' ' + w.m).length > car
      || (prec && w.t - prec.f > pause) || (prec && /[.!?…:;]$/.test(prec.m));
    if (neuf) { g = { mots: [], t: w.t, f: w.f }; out.push(g); }
    g.mots.push(w); g.f = w.f;
  });
  out.forEach((g, k) => { const s = out[k + 1]; g.jusqua = s && s.t - g.f < tenue ? s.t : g.f + 0.25; });
  return out;
}

/** Le groupe à l'écran à l'instant `t` (temps de l'analyse), ou null. */
export function groupeA(gs, t) {
  let lo = 0, hi = gs.length - 1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (gs[m].t > t) hi = m - 1; else lo = m + 1; }
  const g = gs[hi];
  return g && t < g.jusqua ? g : null;
}

/**
 * Écrit le groupe `g` à l'instant `t` dans (W × H) : gros, blanc cerné de noir, le mot en train d'être dit à la couleur
 * du coach, un petit rebond quand le groupe arrive. Placé aux deux tiers de la hauteur : au-dessus des boutons
 * d'Instagram, sous le geste qu'il commente.
 */
export function peindreSousTitre(ctx, W, H, g, t, couleur = '#F5B53D') {
  if (!g) return;
  const u = W / 1080, taille = 92 * u;
  ctx.save();
  ctx.font = `700 ${taille}px ${POLICE_TITRE}`;
  const texte = g.mots.map(w => w.m).join(' ');
  const ls = lignes(ctx, texte, W - 160 * u, 2);
  const h = taille * 1.12, y0 = H * 0.66 - (ls.length * h) / 2;
  const rebond = 1 + 0.08 * Math.max(0, 1 - (t - g.t) / 0.12);
  ctx.translate(W / 2, y0 + (ls.length * h) / 2); ctx.scale(rebond, rebond); ctx.translate(-W / 2, -(y0 + (ls.length * h) / 2));
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.lineJoin = 'round';
  const esp = ctx.measureText(' ').width;
  let k = 0;
  ls.forEach((l, i) => {
    const y = y0 + i * h + taille * 0.9;
    let x = W / 2 - ctx.measureText(l).width / 2;
    for (const m of l.split(' ')) {
      const w = g.mots[k] || g.mots[g.mots.length - 1];
      const dit = t >= w.t && t < (g.mots[k + 1] ? g.mots[k + 1].t : g.jusqua);
      ctx.lineWidth = 14 * u; ctx.strokeStyle = 'rgba(0,0,0,.92)'; ctx.strokeText(m, x, y);
      ctx.fillStyle = dit ? couleur : '#fff'; ctx.fillText(m, x, y);
      x += ctx.measureText(m).width + esp; k++;
    }
  });
  ctx.restore();
}
