// Ce que partagent les outils de com des coachs (Eoki Tools) : la marque peinte dans une image, le découpage d'un texte
// en lignes, l'image qui couvre un cadre, et la carte de fin.
//
// La règle commune (note KB « Outils pour aider les coachs à faire leur com », 03/12, OPT-1605 ; OPT-1645, 05/12) :
// chaque contenu qui sort d'un outil finit par une carte de fin, « Envoie-moi ta vidéo », le visage du coach et son
// Instagram. La marque Eoki n'y est qu'un petit logo, jamais une phrase : le contenu met le coach en avant, et le
// service (le retour annoté) se montre sans être nommé (Alexis, OPT-1645 : « de manière subtile et implicite »).
// Un nouvel outil importe ce module au lieu de redessiner sa fin : elle reste la même partout.

const BULLE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -6 176 146"><g transform="translate(10.249 -1.17) scale(0.872)"><path fill="#4D6BFF" d="M66 16H94C132.88 16 148 31.12 148 70V68C148 106.88 132.88 122 94 122H124Q125 138.8 128 150Q99.8 137.4 80 122H66C27.12 122 12 106.88 12 68V70C12 31.12 27.12 16 66 16Z"/><g transform="translate(11.245 0) skewX(-9)"><rect x="55.5" y="50" width="15" height="42" rx="7.5" fill="#FFFFFF"/><rect x="89.5" y="50" width="15" height="42" rx="7.5" fill="#FFFFFF"/></g></g></svg>';
const NOM = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 102"><path stroke="#FFFFFF" fill="none" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" transform="translate(10 0) skewX(-9)" d="M47 14 Q31 11 15 13 Q13 54 15 95 Q31 97 49 93 M16 53 Q28 51 40 54 M86 47 C80 44 66 44 62 58 C58 72 62 95 80 96 C95 96 100 80 99 66 C98 54 92 45 80 45 M117 6 Q115 52 117 95 M142 46 Q129 60 118 71 Q134 82 150 97 M160 48 Q159 72 160 95"/><circle fill="#5C7CFF" cx="165.1" cy="28" r="9"/></svg>';

export const POLICE_TITRE = '"Bricolage Grotesque", -apple-system, BlinkMacSystemFont, "SF Pro Display", system-ui, sans-serif';
export const POLICE = '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif';
export const FOND = '#0B0B0C';

function image(svg) {
  const i = new Image();
  const p = new Promise(ok => { i.onload = () => ok(i); i.onerror = () => ok(null); });
  i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  return p;
}
let marque = null;
/** La bulle et le nom « eoki », en images prêtes à peindre (chargées une fois). */
export function chargerMarque() { return (marque ||= Promise.all([image(BULLE), image(NOM)])); }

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

export function rond(ctx, img, cx, cy, d) {
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, d / 2, 0, Math.PI * 2); ctx.clip();
  const k = couvrir(img.naturalWidth || img.width || 1, img.naturalHeight || img.height || 1, d, d);
  ctx.drawImage(img, cx - d / 2 + k.x, cy - d / 2 + k.y, k.dw, k.dh);
  ctx.restore();
}

export const sortie = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3); // ease-out
const entree = (t, d, retard) => sortie((t - retard) / d);

/** Les mots de la carte de fin, par langue du contenu (pas celle de la page). */
export const FIN = {
  fr: { appel: 'Envoie-moi ta vidéo', sous: 'Je te fais un retour annoté, image par image.', bio: 'lien en bio' },
  en: { appel: 'Send me your video', sous: "I'll send you annotated feedback, frame by frame.", bio: 'link in bio' },
  es: { appel: 'Envíame tu vídeo', sous: 'Te devuelvo un análisis anotado, imagen por imagen.', bio: 'link en la bio' },
  it: { appel: 'Mandami il tuo video', sous: "Ti rispondo con un'analisi annotata, fotogramma per fotogramma.", bio: 'link in bio' },
};

/**
 * La carte de fin, dans (W × H), à l'instant `t` (secondes depuis son début : les éléments entrent l'un après l'autre ;
 * `t` grand = carte figée, pour une image). `fond` : une image à assombrir derrière (la dernière de la vidéo), ou rien.
 * p = { nom, insta, photo (Image|null), couleur, langue }.
 */
export async function peindreCarteFin(ctx, W, H, p, t = 99, fond = null) {
  const [bulle] = await chargerMarque();
  const m = FIN[p.langue] || FIN.fr;
  ctx.save();
  ctx.fillStyle = FOND; ctx.fillRect(0, 0, W, H);
  if (fond) {
    ctx.globalAlpha = 0.35; peindreCouvert(ctx, fond.src, fond.w, fond.h, 0, 0, W, H, 1.08); ctx.globalAlpha = 1;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(11,11,12,.55)'); g.addColorStop(0.5, 'rgba(11,11,12,.8)'); g.addColorStop(1, 'rgba(11,11,12,.95)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  const u = W / 1080, cx = W / 2;
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  // Bloc centré : photo, nom, appel, phrase, pilule. Hauteurs en unités de 1080 de large.
  const d = 300 * u, aPhoto = p.photo || p.nom;
  ctx.font = `700 ${92 * u}px ${POLICE_TITRE}`;
  const lAppel = lignes(ctx, m.appel, W - 160 * u, 2);
  ctx.font = `500 ${42 * u}px ${POLICE}`;
  const lSous = lignes(ctx, m.sous, W - 220 * u, 3);
  const haut = (aPhoto ? d + 80 * u : 0) + (p.nom ? 70 * u : 0) + lAppel.length * 104 * u + 30 * u + lSous.length * 56 * u + 60 * u + 96 * u;
  let y = Math.max(H * 0.16, (H - haut) / 2 - 30 * u);

  const a1 = entree(t, 0.45, 0), a2 = entree(t, 0.45, 0.15), a3 = entree(t, 0.45, 0.3), a4 = entree(t, 0.45, 0.45);
  if (aPhoto) {
    const cy = y + d / 2, s = 0.85 + 0.15 * a1;
    ctx.globalAlpha = a1;
    ctx.fillStyle = p.couleur; ctx.beginPath(); ctx.arc(cx, cy, (d / 2 + 12 * u) * s, 0, Math.PI * 2); ctx.fill();
    if (p.photo) rond(ctx, p.photo, cx, cy, d * s);
    else {
      ctx.fillStyle = FOND; ctx.beginPath(); ctx.arc(cx, cy, (d / 2) * s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `700 ${150 * u * s}px ${POLICE_TITRE}`; ctx.textBaseline = 'middle';
      ctx.fillText((p.nom || '?').trim().charAt(0).toUpperCase(), cx, cy + 6 * u); ctx.textBaseline = 'alphabetic';
    }
    y += d + 80 * u;
  }
  if (p.nom) {
    ctx.globalAlpha = a1; ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = `600 ${44 * u}px ${POLICE}`;
    ctx.fillText(p.nom, cx, y); y += 70 * u;
  }
  ctx.globalAlpha = a2; ctx.fillStyle = '#fff'; ctx.font = `700 ${92 * u}px ${POLICE_TITRE}`;
  for (const l of lAppel) { y += 90 * u; ctx.fillText(l, cx, y + (1 - a2) * 30 * u); y += 14 * u; }
  y += 30 * u;
  ctx.globalAlpha = a3; ctx.fillStyle = 'rgba(255,255,255,.72)'; ctx.font = `500 ${42 * u}px ${POLICE}`;
  for (const l of lSous) { y += 48 * u; ctx.fillText(l, cx, y); y += 8 * u; }
  y += 60 * u;
  // La pilule : « @insta · lien en bio », à la couleur du coach.
  const pil = [p.insta ? '@' + p.insta.replace(/^@/, '') : '', m.bio].filter(Boolean).join('  ·  ');
  ctx.font = `700 ${44 * u}px ${POLICE}`;
  const pw = ctx.measureText(pil).width + 80 * u, ph = 96 * u;
  ctx.globalAlpha = a4; ctx.fillStyle = p.couleur;
  ctx.beginPath(); ctx.roundRect(cx - pw / 2, y, pw, ph, ph / 2); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(pil, cx, y + ph / 2 + 2 * u); ctx.textBaseline = 'alphabetic';
  // La marque : la bulle seule, petite, en bas. Pas de nom, pas de phrase.
  if (bulle) {
    const hb = 56 * u, wb = hb * 176 / 146;
    ctx.globalAlpha = 0.55 * a4; ctx.drawImage(bulle, cx - wb / 2, H - H * 0.1 - hb, wb, hb);
  }
  ctx.restore();
}

/** Télécharger un fichier (repli quand le partage du téléphone n'existe pas). */
export function telecharger(f) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f); a.download = f.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
