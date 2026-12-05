// Ce que partagent les outils de com des coachs (Eoki Tools) : les polices, le découpage d'un texte en lignes, l'image
// qui couvre un cadre, le téléchargement.
//
// La règle commune (OPT-1645, Alexis le 06/12) : un contenu qui sort d'un outil n'a ni titre ajouté au début, ni carte
// de fin au nom du coach. Il est posté sur son propre compte : son nom et sa photo y sont déjà, et une carte de fin fait
// décrocher avant la boucle du Reel. L'appel (« Envoie-moi ta vidéo, je te fais un retour annoté ») et le lien vers sa
// fiche Eoki vont dans la légende et la bio, que l'outil prépare. Ce qui reste à l'image, c'est le travail du coach,
// sa voix et ses sous-titres (commun/sous-titres.js). La carte de fin de la v1 est dans l'historique git (cfed464).
// Exception : un contenu posté par quelqu'un d'autre que le coach (un élève qui partage son retour) garde son nom.

export const POLICE_TITRE = '"Bricolage Grotesque", -apple-system, BlinkMacSystemFont, "SF Pro Display", system-ui, sans-serif';
export const POLICE = '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif';
export const FOND = '#0B0B0C';

/** Les polices des titres, avant de peindre : sinon la première image part en police système. */
export async function chargerPolices() {
  try { await Promise.all([document.fonts.load(`700 80px ${POLICE_TITRE}`), document.fonts.load(`600 80px ${POLICE_TITRE}`)]); } catch (e) {}
}

/** Échelle et décalage pour qu'une image (iw × ih) couvre un cadre (w × h), centrée sur (cx, cy) entre 0 et 1. */
export function couvrir(iw, ih, w, h, zoom = 1, cx = 0.5, cy = 0.5) {
  const s = Math.max(w / iw, h / ih) * zoom;
  const dw = iw * s, dh = ih * s;
  const x = Math.min(0, Math.max(w - dw, w / 2 - cx * dw)), y = Math.min(0, Math.max(h - dh, h / 2 - cy * dh));
  return { s, x, y, dw, dh };
}

/** Peint `src` pour qu'elle couvre (x, y, w, h). */
export function peindreCouvert(ctx, src, sw, sh, x, y, w, h, zoom = 1, cx = 0.5, cy = 0.5) {
  const k = couvrir(sw, sh, w, h, zoom, cx, cy);
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.drawImage(src, x + k.x, y + k.y, k.dw, k.dh);
  ctx.restore();
}

/** Coupe un texte en lignes qui tiennent dans `w`, `max` lignes au plus (la dernière finit par « … » si on coupe). */
export function lignes(ctx, s, w, max = 3) {
  const out = []; let l = '';
  for (const mot of String(s || '').split(/\s+/).filter(Boolean)) {
    const essai = l ? `${l} ${mot}` : mot;
    if (ctx.measureText(essai).width <= w || !l) l = essai; else { out.push(l); l = mot; }
  }
  if (l) out.push(l);
  if (out.length > max) { out.length = max; out[max - 1] = `${out[max - 1].replace(/[….,;:!?]*$/, '')}…`; }
  return out;
}

/** La plus grande taille (de `max` à `min`) à laquelle `s` tient en `n` lignes dans `w`. */
export function tailleQuiTient(ctx, s, w, n, max, min, poids = 700, police = POLICE_TITRE) {
  for (let t = max; t > min; t -= 4) {
    ctx.font = `${poids} ${t}px ${police}`;
    const ls = lignes(ctx, s, w, 99);
    if (ls.length <= n) return t;
  }
  return min;
}

export const sortie = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3); // ease-out
/** Télécharger un fichier (repli quand le partage du téléphone n'existe pas). */
export function telecharger(f) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f); a.download = f.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
