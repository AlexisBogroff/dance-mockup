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

/* ───────────── L'écoute par le Mac (OPT-1722, 08/12) ─────────────
   Alexis, le 07/12 : « la retranscription est trop déconnante […] il faudrait que ça capte bien tout ce que je dis ».
   Le téléphone ne peut faire tourner qu'un Whisper compressé (q4, ou le petit quand la mémoire manque), et n'écoute
   que là où il croit entendre une voix. Sur un appareil où on l'a activé une fois (?mac=1 dans l'adresse), la voix
   part au Mac d'Alexis par son réseau privé (Tailscale, https://hub.eoki.app/voix/, outils/voix/ dans Paperclip) :
   tout le son, Whisper en pleine précision, avec ses mots à bien entendre. Le Mac injoignable (ailleurs, éteint),
   on revient au téléphone sans rien demander. Un coach n'a pas le réglage : sa page ne cherche jamais le Mac. */
const CLE_MAC = 'eoki-voix-mac', CLE_VOCAB = 'eoki-voix-vocab';
export const URL_MAC = 'https://hub.eoki.app/voix';
const lire = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const ecrire = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} };

/** L'adresse du service d'écoute du Mac si cet appareil l'a activé, sinon null. `?mac=1` l'active (gardé sur
 *  l'appareil), `?mac=0` l'éteint, `?mac=<url http(s)>` en essaie un autre (le contrôle automatique). */
export function adresseMac(recherche = typeof location !== 'undefined' ? location.search : '') {
  const v = new URLSearchParams(recherche).get('mac');
  if (v === '1') ecrire(CLE_MAC, URL_MAC);
  else if (v === '0') ecrire(CLE_MAC, null);
  else if (v && /^https?:\/\//.test(v)) ecrire(CLE_MAC, v.replace(/\/$/, ''));
  return lire(CLE_MAC);
}

const NORM = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9'’ -]/g, '').trim();
// Les petits mots qu'une correction remet souvent (« la » → « là ») : ils n'apprennent rien au modèle
const COURANTS = new Set(['les', 'des', 'une', 'est', 'pas', 'que', 'qui', 'mais', 'tu', 'il', 'elle', 'on', 'je', 'de', 'la', 'le',
  'et', 'en', 'un', 'du', 'ce', 'ca', 'sa', 'se', 'ne', 'au', 'aux', 'ces', 'ses', 'son', 'mon', 'ton', 'the', 'and', 'you']);

/** Les mots à bien entendre, après une correction de `avant` en `apres` (deux textes) : les mots nouveaux d'au moins
 *  3 lettres (hors mots courants), et l'expression entière si elle fait 2 ou 3 mots (« tirage vertical »). Les plus
 *  récents d'abord, sans doublon, 120 au plus. Pure : `liste` est l'ancienne liste. */
export function apprendre(liste, avant, apres, max = 120) {
  const vus = new Set(String(avant || '').split(/\s+/).map(NORM));
  const mots = String(apres || '').split(/\s+/).map(m => m.replace(/^[«"(]+|[»")?!.,;:…]+$/g, '')).filter(Boolean);
  const neufs = mots.filter(m => NORM(m).replace(/['’-]/g, '').length >= 3 && !vus.has(NORM(m)) && !COURANTS.has(NORM(m)));
  if (!neufs.length) return liste;
  const ajout = [...(mots.length >= 2 && mots.length <= 3 ? [mots.join(' ')] : []), ...neufs];
  const out = [], cles = new Set();
  for (const m of [...ajout, ...liste]) { const k = NORM(m); if (k && !cles.has(k)) { cles.add(k); out.push(m); } }
  return out.slice(0, max);
}
/** La liste gardée sur l'appareil (ce qu'il a corrigé, et ce qu'il a écrit lui-même). */
export const vocabulaire = () => (lire(CLE_VOCAB) || '').split(',').map(m => m.trim()).filter(Boolean);
export const garderVocabulaire = liste => ecrire(CLE_VOCAB, liste.map(m => m.replace(/,/g, ' ').trim()).filter(Boolean).join(', '));

/* Les corrections retenues. Le vocabulaire ne suffit pas pour un homophone : « tirage dos » s'entend exactement comme
   « tirage d'eau », et Whisper écrit « d'eau » même quand on lui donne « tirage dos » (essayé le 08/12 sur une vraie
   analyse d'Alexis). Une correction faite une fois se refait donc toute seule aux écoutes suivantes : on retient la
   suite de mots fautive AVEC le mot qui la précède (« tirage d'eau » → « tirage dos », pas tous les « d'eau »). */
const CLE_REGLES = 'eoki-voix-corrections';
const CLE_MOT = m => String(m).toLowerCase().replace(/’/g, "'").replace(/^[«"(¿¡]+|[»")?!.,;:…]+$/g, '');
const FIN = m => (/[.!?…,;:]+$/.exec(m) || [''])[0];

/** Retient la correction de `avant` (le texte des mots remplacés) en `apres`, précédée du mot `precedent` (ou null).
 *  Rien n'est retenu pour une suppression, un changement de casse ou de ponctuation seul, ni un mot seul sans mot
 *  avant lui. La plus récente d'abord, 200 au plus. Pure. */
export function retenir(regles, avant, apres, precedent = null, max = 200) {
  const cles = s => String(s || '').split(/\s+/).map(CLE_MOT).filter(Boolean);
  const a = cles(avant), b = cles(apres), p = precedent ? CLE_MOT(precedent) : '';
  if (!a.length || !b.length || a.join(' ') === b.join(' ')) return regles;
  if (a.length === 1 && !p) return regles;
  const de = [...(p ? [p] : []), ...a].join(' '), vers = [...(p ? [p] : []), ...String(apres).trim().replace(/[.!?…,;:]+$/, '').split(/\s+/)].join(' ');
  return [{ de, vers }, ...regles.filter(r => r.de !== de)].slice(0, max);
}
/** Oublie la règle `de` (il a défait ce qu'elle avait fait). Pure. */
export const oublier = (regles, de) => regles.filter(r => r.de !== de);

/** Refait les corrections retenues dans `mots` : chaque suite qui lit exactement `de` devient `vers`, au même temps
 *  (corriger), sa ponctuation finale gardée. Les mots refaits portent `regle` (la règle) pour être défaits d'un
 *  toucher. Renvoie { mots, n } (n : le nombre de suites refaites). Pure. */
export function appliquer(mots, regles) {
  let out = mots, n = 0;
  for (const r of regles) {
    const de = r.de.split(' ');
    for (let i = 0; i + de.length <= out.length; i++) {
      if (!de.every((m, k) => CLE_MOT(out[i + k].m) === m)) continue;
      const fin = FIN(out[i + de.length - 1].m), vers = r.vers.split(' ');
      // Le mot d'avant (le contexte) garde son écriture à lui
      if (vers[0].toLowerCase() === de[0] && CLE_MOT(out[i].m) === de[0]) vers[0] = out[i].m;
      out = corriger(out, i, i + de.length, vers.join(' ') + fin);
      for (let k = i + 1; k < i + vers.length; k++) out[k] = { ...out[k], regle: r.de };
      if (vers.length === 1) out[i] = { ...out[i], regle: r.de };
      n++; i += vers.length - 1;
    }
  }
  return { mots: out, n };
}
export const corrections = () => { try { return JSON.parse(lire(CLE_REGLES) || '[]'); } catch (e) { return []; } };
export const garderCorrections = regles => ecrire(CLE_REGLES, JSON.stringify(regles));

/** Le son (Float32Array, 16 kHz mono) en WAV 16 bits : 1,9 Mo la minute, ce que le Mac lit tel quel. */
export function wav16(audio, rate = 16000) {
  const n = audio.length, b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
  const s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
  v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  s(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, audio[i])) * 0x7fff, true);
  return new Blob([b], { type: 'audio/wav' });
}

async function avecDelai(url, opts, ms) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { return await fetch(url, { ...opts, signal: c.signal }); } finally { clearTimeout(t); }
}

/** Tout le son écouté par le Mac. Lit la réponse ligne à ligne (l'avancée, puis les mots). Lève une erreur si le Mac
 *  ne répond pas : l'appelant revient alors au téléphone. */
async function ecouterParLeMac(url, audio, langue, vocab, suivi) {
  const s = await avecDelai(url + '/sante', { cache: 'no-store' }, 4000);
  if (!s.ok) throw new Error('mac ' + s.status);
  suivi({ etat: 'envoi', x: 0, nom: 'mac' });
  const q = new URLSearchParams({ langue: langue || '', vocab: vocab.join(',').slice(0, 1500) });
  const r = await fetch(url + '/transcrire?' + q, { method: 'POST', body: wav16(audio), headers: { 'Content-Type': 'audio/wav' } });
  if (!r.ok || !r.body) throw new Error('mac ' + r.status);
  const lecteur = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let reste = '';
  for (;;) {
    const { value, done } = await lecteur.read();
    reste += value || '';
    const lignes = reste.split('\n'); reste = done ? '' : lignes.pop();
    for (const l of lignes) {
      if (!l.trim()) continue;
      const d = JSON.parse(l);
      if (d.etat === 'fini') return { mots: nettoyerMots(d.mots), nom: 'mac', modele: d.modele, calcul: d.calcul };
      if (d.etat === 'erreur') throw new Error('mac : ' + d.message);
      suivi({ etat: d.etat === 'attente' ? 'ecoute' : d.etat, x: d.x || 0, nom: 'mac' });
    }
    if (done) throw new Error('mac : réponse coupée');
  }
}

let worker = null;
// Si la page a été fermée (ou tuée par l'iPhone, faute de mémoire) pendant le chargement du modèle précis, la fois
// suivante prend le léger : un téléphone qui n'a pas la mémoire du précis ne reste pas bloqué.
const GARDE = 'eoki-voix-precis';
/**
 * Les mots dits dans `mono` (Float32Array à `rate` Hz), en ne lisant que les `morceaux` ([[debut, fin]] en secondes,
 * la parole). `langue` : une clé de LANGUES. `suivi({ etat, x, nom })` reçoit l'avancée (modèle choisi, chargement,
 * écoute). `modele` : 'auto' (le Mac s'il est activé et joignable, sinon le précis si l'appareil le permet),
 * 'telephone' (jamais le Mac) ou 'leger'. `vocab` : ses mots à bien entendre (le Mac seulement).
 * Renvoie { mots: [{ m, t, f, p? }] en secondes dans le temps de `mono`, nom: 'mac' | 'precis' | 'leger', repli: le Mac
 * était activé mais n'a pas répondu }. `p` (le Mac seulement) : la confiance du modèle dans le mot, de 0 à 1.
 */
export async function transcrire(mono, rate, morceaux, langue, suivi = () => {}, modele = 'auto', vocab = []) {
  // Whisper écoute à 16 kHz
  const n = Math.ceil(mono.length * 16000 / rate);
  const ctx = new OfflineAudioContext(1, n, 16000);
  const b = ctx.createBuffer(1, mono.length, rate); b.copyToChannel(mono, 0);
  const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start();
  const audio = (await ctx.startRendering()).getChannelData(0).slice();
  const mac = modele === 'auto' ? adresseMac() : null;
  let repli = false;
  if (mac) {
    try { return await ecouterParLeMac(mac, audio, langue, vocab, suivi); } catch (e) { console.warn('écoute par le Mac', e); repli = true; }
  }
  return { ...(await transcrireIci(audio, morceaux, langue, suivi, modele === 'leger' ? 'leger' : 'auto')), repli };
}

/** Dans le téléphone (le worker). Un échec du précis fait prendre le léger pendant 3 jours, puis le précis est
 *  réessayé : avant le 08/12, un seul échec (la page tuée une fois pendant le téléchargement) laissait l'appareil
 *  sur le léger pour toujours, sans le dire. */
async function transcrireIci(audio, morceaux, langue, suivi, modele) {
  let garde = null;
  try { garde = localStorage.getItem(GARDE); } catch (e) {}
  const echec = /^echec(:(\d+))?$/.exec(garde || '');
  if (echec && Date.now() - +(echec[2] || 0) > 3 * 864e5) garde = null;
  else if (garde === 'en-cours' || echec) modele = 'leger';
  worker ||= new Worker(new URL('./transcrire.worker.js', import.meta.url), { type: 'module' });
  const marquer = v => { try { localStorage.setItem(GARDE, v); } catch (e) {} };
  return new Promise((ok, ko) => {
    worker.onmessage = ({ data }) => {
      if (data.etat === 'modele' && data.nom === 'precis' && garde !== 'ok') marquer('en-cours');
      if (data.etat === 'fini') { if (data.nom === 'precis') marquer('ok'); else if (garde === 'en-cours' || modele === 'auto') marquer(garde === 'ok' ? 'ok' : 'echec:' + Date.now()); ok({ mots: data.mots, nom: data.nom }); }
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

/* ───────────── Les sous-titres traduits (Alexis, 08/12, OPT-1724 : « dans le montage, une traduction en anglais, de
   bonne qualité ») ─────────────
   Il parle dans sa langue (son naturel fait la vidéo) ; les sous-titres sortent dans une autre. La traduction se fait
   par phrase entière, avec tout le texte en contexte, par Claude sur son Mac (outils/voix, POST /traduire) : pas mot à
   mot. Chaque phrase traduite occupe le temps de la phrase dite ; ses mots s'y répartissent selon leur longueur, et
   s'affichent par groupes comme les sous-titres d'origine. */

/** Les phrases dites : une ponctuation de fin, un blanc de plus de `pause` s, ou `max` mots ferment une phrase. */
export function phrasesDe(mots, { pause = 0.8, max = 16 } = {}) {
  const out = [];
  let p = null;
  mots.forEach((w, k) => {
    const prec = mots[k - 1];
    if (!p || p.j - p.i >= max || (prec && w.t - prec.f > pause) || (prec && /[.!?…]$/.test(prec.m))) {
      p = { i: k, j: k, t: w.t, f: w.f }; out.push(p);
    }
    p.j = k + 1; p.f = w.f;
  });
  out.forEach(p => { p.texte = mots.slice(p.i, p.j).map(w => w.m).join(' '); });
  return out;
}

/** Traduit les phrases par le Mac (réponse ligne à ligne, comme l'écoute). Lève une erreur si le Mac ne répond pas. */
export async function traduireParLeMac(url, phrases, vers = 'en', contexte = '') {
  const r = await fetch(url + '/traduire', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phrases, vers, contexte }) });
  if (!r.ok || !r.body) throw new Error('mac ' + r.status);
  const lecteur = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let reste = '';
  for (;;) {
    const { value, done } = await lecteur.read();
    reste += value || '';
    const lignes = reste.split('\n'); reste = done ? '' : lignes.pop();
    for (const l of lignes) {
      if (!l.trim()) continue;
      const d = JSON.parse(l);
      if (d.etat === 'fini') return d.phrases;
      if (d.etat === 'erreur') throw new Error('mac : ' + d.message);
    }
    if (done) throw new Error('mac : réponse coupée');
  }
}

/** Des mots minutés pour les phrases traduites : chaque phrase garde le temps de la phrase dite, ses mots s'y
 *  partagent ce temps selon leur longueur. À passer à groupes(), comme les mots entendus. */
export function motsTraduits(phrases, traductions) {
  const out = [];
  phrases.forEach((p, k) => {
    const ms = String(traductions[k] || '').split(/\s+/).filter(Boolean);
    if (!ms.length) return;
    const poids = ms.map(m => m.length + 2), total = poids.reduce((a, b) => a + b, 0), d = Math.max(0.3, p.f - p.t);
    let t = p.t;
    ms.forEach((m, i) => { const f = t + d * poids[i] / total; out.push({ m, t, f }); t = f; });
  });
  return out;
}
