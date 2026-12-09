// Absurde (OPT-1700, Alexis le 08/12) : Analyse POV pour la série « l'expert très sérieux analyse n'importe quoi ».
// Ce n'est pas une copie d'Analyse POV : c'est le même outil (pov/index.html) ouvert avec ?absurde=1, et ce module.
// Ce qu'il ajoute :
//  - la vidéo est choisie pour lui, au hasard, dans videos.json (banques libres de droits, jamais une vidéo déjà faite) ;
//  - une demande d'« élève » (questions.js) et un prénom du monde entier, tirés au hasard en évitant les derniers sortis ;
//  - la demande s'affiche en gros, aux couleurs d'Eoki, au moment où l'enregistrement démarre (il la découvre en direct,
//    sa caméra par-dessus), et disparaît quand il lance la vidéo ;
//  - « Vidéo faite » à la fin : elle ne revient plus jamais.
// Tout se garde sur l'appareil (localStorage), comme le reste des outils : rien n'est envoyé.

import { QUESTIONS, PRENOMS, PRENOMS_COURANTS, PRENOMS_OCCIDENTAUX, POIDS_PRENOMS } from './questions.js';

/* Plus de demande d'« élève » (Alexis, 08/12, OPT-1724 : « analyser son burpee » sur un mouvement qui n'en a rien, « ça
   fait forcé et ce n'est pas drôle » ; ce qui marchait, c'est qu'il voyait à quel sport la vidéo lui faisait penser et
   parlait du mouvement le plus proche). La vidéo reste cachée jusqu'à l'enregistrement : la surprise est gardée, le
   sujet vient de lui. La carte et la banque de questions restent ici, éteintes : DEMANDE = true les rallume. */
export const DEMANDE = false;

const CLE = { faites: 'absurde-faites', noms: 'absurde-noms', questions: 'absurde-questions', famille: 'absurde-famille' };
const lire = k => { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch (e) { return []; } };
const ecrire = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const auHasard = t => t[Math.floor(Math.random() * t.length)];

/** Un élément au hasard, hors des `recents` tant que possible. */
export function tirer(liste, recents) {
  const libres = liste.filter(x => !recents.includes(x));
  return auHasard(libres.length ? libres : liste);
}
/** Garde les derniers sortis : la moitié de la banque, pour qu'un prénom ou une question ne revienne pas trop tôt. */
function retenir(cle, x, taille) {
  const r = lire(cle).filter(y => y !== x); r.push(x);
  ecrire(cle, r.slice(-Math.max(1, Math.floor(taille / 2))));
}

/** Un prénom selon sa fréquence : d'abord le groupe (courants, autres occidentaux, monde), puis un prénom du groupe,
    hors des derniers sortis tant que possible. */
export function tirerPrenom(recents, hasard = Math.random()) {
  const p = POIDS_PRENOMS;
  const groupe = hasard < p.courants ? PRENOMS_COURANTS : hasard < p.courants + p.occidentaux ? PRENOMS_OCCIDENTAUX : PRENOMS;
  return tirer(groupe, recents);
}

/* Pas que des animaux (Alexis, 08/12 : « j'ai peur que ça ne fasse pas très drôle d'avoir des animaux
   systématiquement ; ce qui était drôle, c'était le niveau d'absurdité avec la surprise »). Chaque vidéo a une famille
   (animal, objet, nature, ville) : on tire d'abord la famille, à parts égales, jamais la même que la dernière vidéo
   tournée, puis une vidéo dans la famille. On ne sait donc jamais ce qui vient : une chèvre, une machine à laver, une
   vague.
   Revu le 08/12 (OPT-1724, « une voiture qui drifte, c'est trop tiré par les cheveux ») : la banque ne garde que des
   animaux qui essaient de faire quelque chose ; le tirage par famille reste, sans effet tant qu'il n'y en a qu'une. */
export function tirerVideo(restantes, derniere) {
  const familles = [...new Set(restantes.map(v => v.famille || 'animal'))];
  const autres = familles.filter(f => f !== derniere);
  const f = auHasard(autres.length ? autres : familles);
  return auHasard(restantes.filter(v => (v.famille || 'animal') === f));
}

/* Les ratés (OPT-1728, Alexis le 09/12 : « des vidéos de gens qui font des tentatives de quelque chose et qui ratent
   […] à peine 3-4 secondes ») : des extraits de vidéos YouTube déjà très vues, coupés sur le Mac
   (outils/extraits/extraire.py de Paperclip) et servis à ses seuls appareils par le hub (Tailscale), jamais publiés
   ici. Le hook du Reel est l'extrait ; il revient ensuite en arrière et l'analyse. */
export const RATES = 'https://hub.eoki.app/extraits/';
export async function preparer(source = 'banque') {
  let videos;
  if (source === 'rates') {
    let r;
    try { r = await fetch(RATES + 'liste.json?n=' + Date.now(), { cache: 'no-store' }); }
    catch (e) { throw new Error('la banque des ratés est sur le Mac : Tailscale allumé sur ce téléphone ?'); }
    if (!r.ok) throw new Error('banque des ratés : réponse ' + r.status);
    videos = ((await r.json()).videos || []).map(v => ({ ...v, mp4: new URL(v.mp4, RATES).href }));
  } else {
    const r = await fetch(new URL('./videos.json', import.meta.url).href + '?n=' + Date.now(), { cache: 'no-store' });
    videos = (await r.json()).videos || [];
  }
  const faites = lire(CLE.faites);
  const restantes = videos.filter(v => !faites.includes(v.id));
  const etat = {
    video: restantes.length ? tirerVideo(restantes, lire(CLE.famille)[0]) : null,
    restantes: restantes.length,
    question: tirer(QUESTIONS, lire(CLE.questions)),
    nom: tirerPrenom(lire(CLE.noms)),
    theme: Math.random() < 0.5 ? 'clair' : 'fonce',   // tiré au hasard à chaque vidéo (Alexis, 08/12)
    visible: false,
    montree: false,
  };
  return etat;
}

/** Le fichier de la vidéo, en entier (les banques l'autorisent depuis une autre page : la toile reste enregistrable). */
export async function telecharger(video, progres) {
  const r = await fetch(video.mp4);
  if (!r.ok) throw new Error('http' + r.status);
  const total = +r.headers.get('content-length') || 0, morceaux = []; let recu = 0;
  const lecteur = r.body && r.body.getReader ? r.body.getReader() : null;
  if (!lecteur) return new File([await r.blob()], video.id + '.mp4', { type: 'video/mp4' });
  for (;;) {
    const { done, value } = await lecteur.read(); if (done) break;
    morceaux.push(value); recu += value.length;
    if (progres && total) progres(recu / total);
  }
  return new File(morceaux, video.id + '.mp4', { type: 'video/mp4' });
}

/** La demande apparaît : on la compte comme sortie (prénom et question), même s'il ne finit pas la vidéo. */
export function montrer(etat) {
  etat.visible = DEMANDE;
  if (!etat.montree) {
    etat.montree = true;
    if (DEMANDE) { retenir(CLE.questions, etat.question, QUESTIONS.length); retenir(CLE.noms, etat.nom, 60); }
    if (etat.video) ecrire(CLE.famille, [etat.video.famille || 'animal']);
  }
}
export function cacher(etat) { etat.visible = false; }

export function marquerFaite(etat) {
  if (!etat.video) return;
  const f = lire(CLE.faites); if (!f.includes(etat.video.id)) f.push(etat.video.id); ecrire(CLE.faites, f);
}

/* La carte, dans le style des posts d'@eoki.app (Alexis, 08/12 : « ça ferait propre dans le profil ») : fond bleu nuit
   (#0E143D) avec une lueur en haut à droite, la bulle d'Eoki, la demande en très gros, en gras italique blanc, alignée à
   gauche, et le prénom dessous en lavande (#BCC6FA), comme une signature. Le texte tient dans le carré central 3:4 que
   la grille du profil montre. Peinte dans la toile (donc dans la vidéo, la caméra par-dessus) et en miniature. */
// Deux thèmes, comme les posts du profil (Alexis, 08/12) : foncé (bleu nuit, texte blanc, prénom lavande) ou clair
// (fond lavande très pâle, texte presque noir, prénom en bleu d'Eoki), tirés au hasard à chaque vidéo.
const THEMES = {
  fonce: { fond: '#0E143D', lueur: '#2A3488', lueur0: 'rgba(14,20,61,0)', texte: '#FFFFFF', nom: '#BCC6FA' },
  clair: { fond: '#F1F3FD', lueur: '#D4DBFB', lueur0: 'rgba(241,243,253,0)', texte: '#131417', nom: '#3D5CFF' },
};
const POLICE = '"Bricolage Grotesque", -apple-system, BlinkMacSystemFont, "SF Pro Display", system-ui, sans-serif';
function couper(ctx, texte, largeur) {
  const out = []; let l = '';
  for (const mot of texte.split(/\s+/)) {
    const essai = l ? l + ' ' + mot : mot;
    if (ctx.measureText(essai).width > largeur && l) { out.push(l); l = mot; } else l = essai;
  }
  if (l) out.push(l);
  return out;
}
export function peindreCarte(ctx, etat, W, H, bulle) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const T = THEMES[etat.theme] || THEMES.fonce;
  ctx.fillStyle = T.fond; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W * 0.8, H * 0.12, 0, W * 0.8, H * 0.12, Math.max(W, H) * 0.55);
  g.addColorStop(0, T.lueur); g.addColorStop(1, T.lueur0);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const marge = W * 0.09, largeur = W - 2 * marge;
  const zoneH = Math.min(H, W * 4 / 3) * 0.78;       // le texte tient dans le 3:4 du profil
  const avecBulle = !!(bulle && bulle.complete && bulle.naturalWidth);
  let taille = Math.round(W * 0.115), lignes, hNom, hBulle, total;
  for (;;) {
    ctx.font = `italic 800 ${taille}px ${POLICE}`;
    lignes = couper(ctx, etat.question, largeur);
    hNom = taille * 0.62; hBulle = avecBulle ? taille * 1.25 : 0;
    total = hBulle * 1.35 + lignes.length * taille * 1.06 + hNom * 2;
    if (total <= zoneH || taille < 30) break;
    taille = Math.round(taille * 0.93);
  }
  let y = H / 2 - total / 2;
  if (avecBulle) ctx.drawImage(bulle, marge - hBulle * 0.06, y, hBulle * 176 / 146, hBulle);
  y += hBulle * 1.35 + taille * 0.85;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = T.texte;
  ctx.font = `italic 800 ${taille}px ${POLICE}`;
  for (const l of lignes) { ctx.fillText(l, marge, y); y += taille * 1.06; }
  ctx.font = `italic 600 ${Math.round(hNom)}px ${POLICE}`; ctx.fillStyle = T.nom;
  ctx.fillText('— ' + etat.nom, marge, y + hNom * 0.7);
  ctx.restore();
}
export function peindre(ctx, etat, W, H, bulle) {
  if (!etat) return;
  if (etat.visible) peindreCarte(ctx, etat, W, H, bulle);
  else if (!etat.montree) peindreRideau(ctx, etat, W, H);
}
/* Avant l'enregistrement, ni la vidéo ni la demande ne se voient (Alexis, 08/12 : « je savais déjà que c'était une
   brebis ») : un rideau du thème tiré, avec une seule consigne. Il n'est jamais enregistré, puisque la demande le
   remplace dès que l'enregistrement démarre. */
function peindreRideau(ctx, etat, W, H) {
  const T = THEMES[etat.theme] || THEMES.fonce;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = T.fond; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = T.texte; ctx.globalAlpha = 0.7; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `600 ${Math.round(W * 0.045)}px ${POLICE}`;
  ctx.fillText('Lance l\u2019enregistrement :', W / 2, H * 0.45);
  ctx.fillText(DEMANDE ? 'la demande arrive, puis Play.' : 'la vidéo apparaît, puis Play.', W / 2, H * 0.45 + W * 0.065);
  ctx.restore();
}
/** La miniature du Reel : la carte seule, sans caméra, en 1080 × 1920 PNG. */
/** La miniature : la carte sans la bulle d'Eoki (Alexis, 08/12 : dans la grille du profil, des logos partout ; la
    bulle reste sur la carte de la vidéo, pendant qu'il lit la demande). */
export async function miniature(etat) {
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
  peindreCarte(c.getContext('2d'), etat, 1080, 1920, null);
  const b = await new Promise(ok => c.toBlob(ok, 'image/png'));
  const nom = 'miniature-' + etat.nom.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '') + '.png';
  return new File([b], nom, { type: 'image/png' });
}
