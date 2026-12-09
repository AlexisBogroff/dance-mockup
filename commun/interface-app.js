// L'interface plein écran de l'app Eoki, peinte dans la vidéo des outils (OPT-1728, Alexis le 09/12 : « il faudrait
// que l'interface soit exactement la même que celle qu'il y a dans l'application, pour que ceux qui viennent sur
// l'application s'y retrouvent […] la petite barre en haut qui permet de choisir les outils d'annotation, de faire les
// vocaux […] les petits points jaunes aux différents endroits où je fais une annotation »).
//
// Recopiée de l'app (dépôt feedback, branche dev, 09/12) : `components/Player.tsx` (le lecteur en plein écran du prof
// qui corrige), `app/globals.css` (.gl, .ov-tools, .ov-close, .ov-side, .scrub-row, .scrub .tick, .knob),
// `components/Icons.tsx` (icônes au trait, 24 × 24). Les tailles sont celles de l'app en points CSS d'un iPhone de
// 390 pt de large, mises à l'échelle de la vidéo. Si l'app change, on change ici (le contrôle d'Absurde vérifie que
// chaque pièce est peinte).
//
// Ce qui est peint, comme dans l'app :
//  - en haut au centre, la barre d'outils de verre : poignée, stylo (allumé), micro, caméscope, bulle de texte, puis la
//    pastille de la couleur du trait et « annuler » ;
//  - en haut à gauche, la croix de sortie du plein écran ; à droite, au milieu, le bouton ✓ (bleu dès qu'un trait est
//    posé, comme une remarque prête) ;
//  - en bas, le dégradé, lecture/pause, la barre du temps (bleue jusqu'à l'instant), son pouce blanc, et un point
//    jaune (Maize) à chaque instant où le coach a dessiné. Le point de l'instant affiché est plus gros, jaune clair.

export const PT = 390;                 // largeur de référence de l'app, en points
/* Les marges, en points. En vertical (Reel) : en haut, celle de l'app sur un iPhone à Dynamic Island
   (env(safe-area-inset-top) = 59 pt), donc la barre d'outils là où on la voit dans l'app, et hors de l'en-tête
   « Reels » d'Instagram ; en bas, 120 pt, pour que la barre du temps et ses points jaunes restent au-dessus du nom et
   de la légende qu'Instagram et TikTok posent sur le bas de la vidéo. En paysage (YouTube) : celles de l'app sans
   encoche. */
const MARGES = { vertical: { haut: 59, bas: 120 }, paysage: { haut: 0, bas: 0 } };
const marges = (W, H) => MARGES[H > W ? 'vertical' : 'paysage'];
const ACC = '#3D5CFF', MAIZE = '#F5B53D', DRAW = '#FFD970';
// La palette du stylo de l'app (Player.tsx, PALETTE) : la couleur d'accent du dessin (--draw), puis rouge, vert, blanc, noir
export const PALETTE_APP = [[DRAW, 'Jaune'], ['#FF3B30', 'Rouge'], ['#34C759', 'Vert'], ['#FFFFFF', 'Blanc'], ['#000000', 'Noir']];
// L'épaisseur d'un trait dans l'app (DrawCanvas : w = 0,012 du petit côté de l'image)
export const TRAIT_APP = 0.012;

const ICONES = {
  stylo: ['M4 20l1-4L16.5 4.5a2.1 2.1 0 013 3L8 19z', 'M14.5 6.5l3 3'],
  micro: ['M12 3a3 3 0 013 3v5a3 3 0 01-6 0V6a3 3 0 013-3z', 'M5.5 11a6.5 6.5 0 0013 0M12 17.5V21'],
  camera: ['M5.5 6h8a2.5 2.5 0 012.5 2.5v7a2.5 2.5 0 01-2.5 2.5h-8A2.5 2.5 0 013 15.5v-7A2.5 2.5 0 015.5 6z', 'M16 10l5-3v10l-5-3'],
  bulle: ['M5 4.5h14a2 2 0 012 2v9a2 2 0 01-2 2h-7.5L7 21v-3.5H5a2 2 0 01-2-2v-9a2 2 0 012-2z'],
  annuler: ['M9 14L4 9l5-5', 'M4 9h10.5a5.5 5.5 0 010 11H11'],
  croix: ['M6 6l12 12M18 6L6 18'],
  coche: ['M5 12.5l4.5 4.5L19 7'],
};
const PLEINES = {
  lecture: ['M7 4.5v15l12.5-7.5z'],
  pause: ['M7.2 4.5h1.6a1.2 1.2 0 011.2 1.2v12.6a1.2 1.2 0 01-1.2 1.2H7.2A1.2 1.2 0 016 18.3V5.7a1.2 1.2 0 011.2-1.2z',
    'M15.2 4.5h1.6a1.2 1.2 0 011.2 1.2v12.6a1.2 1.2 0 01-1.2 1.2h-1.6a1.2 1.2 0 01-1.2-1.2V5.7a1.2 1.2 0 011.2-1.2z'],
};
const chemins = {};
const chemin = d => chemins[d] || (chemins[d] = new Path2D(d));

/** Une icône de l'app (24 × 24), centrée en (cx, cy), de `taille` pixels, au trait de 1,8 (ou pleine). */
function icone(ctx, nom, cx, cy, taille, couleur = '#fff', epaisseur = 1.8) {
  const k = taille / 24;
  ctx.save(); ctx.translate(cx - taille / 2, cy - taille / 2); ctx.scale(k, k);
  if (PLEINES[nom]) { ctx.fillStyle = couleur; PLEINES[nom].forEach(d => ctx.fill(chemin(d))); }
  else {
    ctx.strokeStyle = couleur; ctx.lineWidth = epaisseur; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ICONES[nom].forEach(d => ctx.stroke(chemin(d)));
  }
  ctx.restore();
}
function rondi(x, y, w, h, r) {
  const p = new Path2D(); r = Math.min(r, w / 2, h / 2);
  p.moveTo(x + r, y); p.arcTo(x + w, y, x + w, y + h, r); p.arcTo(x + w, y + h, x, y + h, r);
  p.arcTo(x, y + h, x, y, r); p.arcTo(x, y, x + w, y, r); p.closePath();
  return p;
}
// Le verre de l'app (.gl) : l'image derrière, floutée (backdrop-filter: blur(20px) saturate(180%)), un voile
// rgba(30,30,34,.42), un liseré clair en haut. Le flou se fait en réduisant puis agrandissant la zone de la toile.
const flouC = document.createElement('canvas');
function verre(ctx, forme, x, y, w, h, u) {
  const cv = ctx.canvas, n = Math.max(2, Math.round(w / (u * 10))), m = Math.max(2, Math.round(h / (u * 10)));
  flouC.width = n; flouC.height = m;
  const f = flouC.getContext('2d'); f.imageSmoothingEnabled = true; f.imageSmoothingQuality = 'high';
  try { f.drawImage(cv, Math.max(0, x), Math.max(0, y), Math.min(w, cv.width - x), Math.min(h, cv.height - y), 0, 0, n, m); } catch (e) {}
  ctx.save(); ctx.clip(forme);
  ctx.imageSmoothingEnabled = true; ctx.drawImage(flouC, x, y, w, h);
  ctx.fillStyle = 'rgba(30,30,34,.42)'; ctx.fillRect(x, y, w, h);
  // liseré : inset 0 .5px 0 rgba(255,255,255,.25), inset 0 0 0 .5px rgba(255,255,255,.1)
  ctx.lineWidth = u; ctx.strokeStyle = 'rgba(255,255,255,.1)'; ctx.stroke(forme);
  ctx.translate(0, u * 0.5); ctx.lineWidth = u; ctx.strokeStyle = 'rgba(255,255,255,.22)';
  ctx.beginPath(); ctx.moveTo(x + h / 3, y); ctx.lineTo(x + w - h / 3, y); ctx.stroke();
  ctx.restore();
}

/**
 * Peint l'interface sur la toile (W × H), par-dessus la vidéo et les traits, sous la caméra du coach.
 * e : { lecture: bool, t, d (secondes), reperes: [secondes], couleur, brouillon: bool (un trait posé, pas encore lu) }
 * Rend les zones prises (pour que la caméra du coach ne les couvre pas).
 */
export function peindre(ctx, W, H, e) {
  const u = Math.min(W, H) / PT;                 // un point de l'app, en pixels de la toile
  const mg = marges(W, H), haut = (mg.haut + 10) * u, cote = 10 * u;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);

  // ── En bas : le dégradé, puis lecture et la barre du temps (.edit.full .scrub-row)
  const bas = (mg.bas + 6) * u, rangH = 44 * u, rangY = H - bas - rangH;
  const deg = ctx.createLinearGradient(0, rangY - 36 * u, 0, H);
  deg.addColorStop(0, 'rgba(0,0,0,0)'); deg.addColorStop(1, 'rgba(0,0,0,.5)');
  ctx.fillStyle = deg; ctx.fillRect(0, rangY - 36 * u, W, H - rangY + 36 * u);
  const cyR = rangY + rangH / 2;
  icone(ctx, e.lecture ? 'pause' : 'lecture', 4 * u + 22 * u, cyR, 26 * u);
  // la piste : de 4 + 44 + 8 pt à W − 8 pt ; le pouce (22 pt) reste dedans (onTrack : (100% − 22px) · f + 11px)
  const px0 = (4 + 44 + 8) * u, px1 = W - 8 * u, pw = px1 - px0, rayonPouce = 11 * u;
  const surPiste = f => px0 + rayonPouce + (pw - 2 * rayonPouce) * Math.max(0, Math.min(1, f));
  const f = e.d > 0 ? e.t / e.d : 0, xP = surPiste(f);
  ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fill(rondi(px0, cyR - 2 * u, pw, 4 * u, 2 * u));
  ctx.save(); ctx.clip(rondi(px0, cyR - 2 * u, pw, 4 * u, 2 * u)); ctx.fillStyle = ACC; ctx.fillRect(px0, cyR - 2 * u, xP - px0, 4 * u); ctx.restore();
  // le pouce, puis les points jaunes par-dessus (z-index 4 dans l'app)
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 6 * u; ctx.shadowOffsetY = 2 * u;
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(xP, cyR, rayonPouce, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  for (const r of e.reperes || []) {
    const on = !e.lecture && Math.abs(r - e.t) < 0.06;
    const rr = 4.5 * u * (on ? 1.45 : 1), x = surPiste(e.d > 0 ? r / e.d : 0);
    ctx.beginPath(); ctx.arc(x, cyR, rr + 2 * u, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fill();
    ctx.beginPath(); ctx.arc(x, cyR, rr, 0, Math.PI * 2); ctx.fillStyle = on ? DRAW : MAIZE; ctx.fill();
  }

  // ── En haut à gauche : la croix (.ov-close, rond de verre de 44 pt)
  const r44 = 22 * u, croixX = cote + r44, croixY = haut + r44;
  const rond = new Path2D(); rond.arc(croixX, croixY, r44, 0, Math.PI * 2);
  verre(ctx, rond, croixX - r44, croixY - r44, 2 * r44, 2 * r44, u);
  icone(ctx, 'croix', croixX, croixY, 20 * u);

  // ── En haut au centre : la barre d'outils (.ov-tools : verre, 3 pt de marge, coins de 16 pt, boutons de 40 pt)
  const b = 40 * u, sepW = 7 * u, grip = 22 * u;
  const largeur = 3 * u + grip + 2 * u + 4 * (b + 2 * u) + sepW + 2 * u + b + 2 * u + b + 3 * u;
  const bx = W / 2 - largeur / 2, by = haut, bh = b + 6 * u;
  const barre = rondi(bx, by, largeur, bh, 16 * u);
  verre(ctx, barre, bx, by, largeur, bh, u);
  let x = bx + 3 * u; const cy = by + bh / 2;
  // poignée : six points
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  for (const yy of [7, 12, 17]) for (const xx of [9, 15]) {
    ctx.beginPath(); ctx.arc(x + grip / 2 + (xx - 12) * (16 * u / 24), cy + (yy - 12) * (16 * u / 24), 1.6 * (16 * u / 24), 0, Math.PI * 2); ctx.fill();
  }
  x += grip + 2 * u;
  // stylo allumé (button.on : le bleu d'Eoki à 55 %)
  ctx.fillStyle = 'rgba(61,92,255,.55)'; ctx.fill(rondi(x, cy - b / 2, b, b, 12 * u));
  for (const nom of ['stylo', 'micro', 'camera', 'bulle']) { icone(ctx, nom, x + b / 2, cy, 20 * u); x += b + 2 * u; }
  ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(x + 3 * u, cy - 10 * u, u, 20 * u); x += sepW + 2 * u;
  // la pastille de la couleur du trait (.ov-tools .dot : 20 pt, liseré clair)
  ctx.beginPath(); ctx.arc(x + b / 2, cy, 10 * u, 0, Math.PI * 2); ctx.fillStyle = e.couleur || DRAW; ctx.fill();
  ctx.lineWidth = u; ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.stroke();
  x += b + 2 * u;
  icone(ctx, 'annuler', x + b / 2, cy, 20 * u, e.brouillon ? '#fff' : 'rgba(255,255,255,.4)');

  // ── À droite, au milieu : le ✓ (.ov-side .ov-check, 50 pt ; bleu quand une remarque est prête)
  const rc = 25 * u, ccx = W - 8 * u - rc, ccy = H / 2;
  const coche = new Path2D(); coche.arc(ccx, ccy, rc, 0, Math.PI * 2);
  if (e.brouillon) { ctx.fillStyle = ACC; ctx.fill(coche); icone(ctx, 'coche', ccx, ccy, 24 * u, '#fff', 2.4); }
  else { verre(ctx, coche, ccx - rc, ccy - rc, 2 * rc, 2 * rc, u); ctx.globalAlpha = 0.55; icone(ctx, 'coche', ccx, ccy, 24 * u, '#fff', 2.4); ctx.globalAlpha = 1; }

  ctx.restore();
  // Les zones à laisser libres pour la caméra du coach : la barre du haut, le ✓ à droite, la barre du temps
  return { haut: by + bh + 8 * u, bas: rangY - 10 * u, droite: ccx - rc - 8 * u, coche: { y0: ccy - rc - 8 * u, y1: ccy + rc + 8 * u } };
}

/** Les zones prises par l'interface, sans peindre (pour placer la caméra avant la première image). */
export function zones(W, H) {
  const u = Math.min(W, H) / PT, mg = marges(W, H);
  return { haut: (mg.haut + 10 + 46 + 8) * u, bas: H - (mg.bas + 6 + 44 + 10) * u, droite: W - (8 + 50 + 8) * u };
}
