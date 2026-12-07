// Absurde (OPT-1700, Alexis le 08/12) : Analyse POV pour la série « l'expert très sérieux analyse n'importe quoi ».
// Ce n'est pas une copie d'Analyse POV : c'est le même outil (pov/index.html) ouvert avec ?absurde=1, et ce module.
// Ce qu'il ajoute :
//  - la vidéo est choisie pour lui, au hasard, dans videos.json (banques libres de droits, jamais une vidéo déjà faite) ;
//  - une demande d'« élève » (questions.js) et un prénom du monde entier, tirés au hasard en évitant les derniers sortis ;
//  - la demande s'affiche en gros, aux couleurs d'Eoki, au moment où l'enregistrement démarre (il la découvre en direct,
//    sa caméra par-dessus), et disparaît quand il lance la vidéo ;
//  - « Vidéo faite » à la fin : elle ne revient plus jamais.
// Tout se garde sur l'appareil (localStorage), comme le reste des outils : rien n'est envoyé.

import { QUESTIONS, PRENOMS } from './questions.js';

const CLE = { faites: 'absurde-faites', noms: 'absurde-noms', questions: 'absurde-questions' };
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

export async function preparer() {
  const r = await fetch(new URL('./videos.json', import.meta.url).href + '?n=' + Date.now(), { cache: 'no-store' });
  const videos = (await r.json()).videos || [];
  const faites = lire(CLE.faites);
  const restantes = videos.filter(v => !faites.includes(v.id));
  const etat = {
    video: restantes.length ? auHasard(restantes) : null,
    restantes: restantes.length,
    question: tirer(QUESTIONS, lire(CLE.questions)),
    nom: tirer(PRENOMS, lire(CLE.noms)),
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
  etat.visible = true;
  if (!etat.montree) { etat.montree = true; retenir(CLE.questions, etat.question, QUESTIONS.length); retenir(CLE.noms, etat.nom, PRENOMS.length); }
}
export function cacher(etat) { etat.visible = false; }

export function marquerFaite(etat) {
  if (!etat.video) return;
  const f = lire(CLE.faites); if (!f.includes(etat.video.id)) f.push(etat.video.id); ecrire(CLE.faites, f);
}

/* La carte : fond bleu d'Eoki, la demande en Maize (le jaune de la charte), en gros, au milieu ; le prénom dessous, en
   blanc, comme une signature. Peinte dans la toile, donc dans la vidéo enregistrée ; la caméra se peint par-dessus. */
const BLEU = '#3D5CFF', MAIZE = '#F5B53D';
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
export function peindre(ctx, etat, W, H) {
  if (!etat || !etat.visible) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = BLEU; ctx.fillRect(0, 0, W, H);
  const marge = W * 0.1, largeur = W - 2 * marge;
  let taille = Math.round(Math.min(W, H) * 0.1), lignes;
  // la plus grande taille qui tient en 6 lignes au plus
  for (;;) {
    ctx.font = `700 ${taille}px ${POLICE}`;
    lignes = couper(ctx, '“' + etat.question + '”', largeur);
    if (lignes.length <= 6 || taille < 30) break;
    taille = Math.round(taille * 0.9);
  }
  const inter = taille * 1.15, hTexte = lignes.length * inter, hNom = taille * 0.75;
  let y = H * 0.42 - (hTexte + hNom * 1.6) / 2 + inter * 0.8;
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = MAIZE;
  for (const l of lignes) { ctx.fillText(l, W / 2, y); y += inter; }
  ctx.font = `600 ${Math.round(hNom)}px ${POLICE}`; ctx.fillStyle = '#FFFFFF';
  ctx.fillText('— ' + etat.nom, W / 2, y + hNom * 0.6);
  ctx.restore();
}
