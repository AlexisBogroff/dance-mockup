// La frise du temps des outils des coachs (OPT-1645, Alexis le 06/12 : « sur une vidéo de 2 min, la timeline ne permet
// pas de déplacer le curseur d'une seconde, on saute beaucoup plus loin »). Le geste :
//   - toucher ou glisser : la tête de lecture va sous le doigt, comme d'habitude ;
//   - garder le doigt immobile un instant (TENUE), au toucher ou au milieu d'un glissé : la frise se zoome autour du
//     doigt. Elle ne montre plus que FENETRE secondes, graduées à la seconde, la tête reste sous le doigt et l'heure
//     s'affiche au dixième. Le doigt avance alors d'environ un dixième de seconde par millimètre ; près d'un bord, la
//     fenêtre défile toute seule ;
//   - relâcher : la frise revient entière.
// Alexis proposait 1,5 s d'appui : la tenue est de 0,45 s, celle d'un appui long d'iPhone. À 1,5 s, le doigt ne reste pas
// immobile et on croit que rien ne se passe.
// Chaque outil qui montre une vidéo prend sa frise ici (Analyse POV, Montage) : `friseFine(canvas, …)`. Il peut peindre
// ses propres couches (le son, ce qui part dans le Reel) dans la fenêtre visible. Les calculs de fenêtre sont purs et
// testés sans navigateur (montage/decoupe.test.mjs).

export const TENUE = 450;   // ms d'immobilité avant le zoom
export const FENETRE = 8;   // secondes visibles une fois zoomée
const IMMOBILE = 6;         // px : en deçà, le doigt est « immobile »
const BORD = 0.12;          // part de la largeur, de chaque côté, où la fenêtre défile toute seule

/** La fenêtre zoomée [a, b] qui garde l'instant `t` sous le doigt, placé à la part `u` (0..1) de la largeur. */
export function fenetreSous(t, u, duree, largeur = FENETRE) {
  const l = Math.min(largeur, duree);
  let a = t - u * l;
  a = Math.max(0, Math.min(duree - l, a));
  return [a, a + l];
}

/** L'instant sous la part `u` (0..1) de la largeur, dans la fenêtre [a, b], borné à la durée. */
export const instant = (u, [a, b], duree) => Math.max(0, Math.min(duree, a + Math.max(0, Math.min(1, u)) * (b - a)));

/** Fait défiler la fenêtre quand le doigt est près d'un bord : `dt` secondes écoulées, renvoie la nouvelle fenêtre. */
export function defiler([a, b], u, duree, dt) {
  const l = b - a, v = u < BORD ? -(1 - u / BORD) : u > 1 - BORD ? (u - (1 - BORD)) / BORD : 0;
  if (!v) return [a, b];
  const na = Math.max(0, Math.min(duree - l, a + v * l * 0.8 * dt)); // jusqu'à 0,8 fenêtre par seconde
  return [na, na + l];
}

/**
 * Placer une vidéo pendant qu'on glisse (Alexis, 08/12 : « quand je bouge le curseur, il faut que ça montre précisément
 * sur quelle image je suis »). Sur iPhone, une nouvelle demande de position annule la précédente avant qu'elle ait
 * affiché son image : en glissant vite, on ne voyait rien. Ici, une seule recherche à la fois ; la suivante part quand
 * la précédente a montré son image, toujours vers la dernière position demandée. `lecteur()` rend l'élément vidéo
 * (il peut changer : Analyse POV en crée un neuf à chaque relance). Tout outil qui déplace une vidéo passe par là.
 */
export function allerFluide(lecteur) {
  let attente = null;
  const branches = new WeakSet();
  return t => {
    const v = lecteur(); if (!v) return;
    if (!branches.has(v)) {
      branches.add(v);
      v.addEventListener('seeked', () => {
        if (attente == null || v !== lecteur()) return;
        const x = attente; attente = null;
        if (Math.abs(v.currentTime - x) > 0.001) v.currentTime = x;
      });
    }
    if (v.seeking) { attente = t; return; }
    attente = null; v.currentTime = t;
  };
}

/** m:ss, ou m:ss,d (au dixième) quand on est zoomé. */
export function heure(s, dixiemes = false) {
  s = Math.max(0, s || 0);
  if (!dixiemes) { const r = Math.floor(s); return Math.floor(r / 60) + ':' + String(r % 60).padStart(2, '0'); }
  const d = Math.floor(s * 10 + 1e-6), m = Math.floor(d / 600), r = (d % 600) / 10;
  return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1).replace('.', ',');
}

/**
 * Branche la frise sur un <canvas>. Options :
 *   duree() et temps() : la durée et l'instant de la vidéo ; aller(t) : y placer la tête ;
 *   toucher(t) : un toucher bref, sans glisser ni zoomer (facultatif) ;
 *   peindre(ctx, W, H, x, vue, k) : les couches de l'outil, dans la fenêtre `vue` = [a, b], `x(t)` en pixels, `k` la
 *     densité de l'écran (facultatif : sinon une piste fine, la partie lue en couleur) ;
 *   style : 'pouce' (un rond, comme un curseur d'iPhone) ou 'ligne' (un trait sur toute la hauteur) ;
 *   couleur() : la couleur de l'outil.
 * Renvoie { dessiner() } : l'outil l'appelle à chaque image, et { zoom() } : vrai pendant le zoom.
 */
export function friseFine(canvas, { duree, temps, aller, toucher = null, peindre = null, style = 'ligne', couleur = () => '#3D5CFF' }) {
  let geste = null;       // { id, x0, ancre, bouge, minuteur, u, t }
  // L'instant visé pendant le geste. Le zoom s'ancrait sur temps(), la position que la vidéo annonce : sur iPhone, elle
  // retarde (ou vaut encore 0) tant que la recherche n'est pas finie, et le zoom renvoyait au début (Alexis, 08/12).
  const viser = t => { if (geste) geste.t = t; aller(t); };
  let cible = null;       // la fenêtre zoomée voulue, ou null
  let vue = null;         // la fenêtre affichée (glisse vers la cible)
  let avant = performance.now();
  const part = e => { const r = canvas.getBoundingClientRect(); return r.width ? (e.clientX - r.left) / r.width : 0; };
  const pleine = () => [0, Math.max(0.001, duree() || 0)];

  function armer(e) {
    clearTimeout(geste.minuteur);
    geste.ancre = e.clientX;
    geste.minuteur = setTimeout(() => {
      if (!geste || cible || !(duree() > FENETRE * 1.5)) return;
      cible = fenetreSous(geste.t ?? temps(), geste.u, duree());
      vue ||= pleine();
      navigator.vibrate?.(8);
    }, TENUE);
  }
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    geste = { id: e.pointerId, x0: e.clientX, bouge: false, u: part(e) };
    viser(instant(geste.u, pleine(), duree()));
    armer(e);
  });
  canvas.addEventListener('pointermove', e => {
    if (!geste || e.pointerId !== geste.id) return;
    geste.u = part(e);
    if (Math.abs(e.clientX - geste.x0) > IMMOBILE) geste.bouge = true;
    if (Math.abs(e.clientX - geste.ancre) > IMMOBILE && !cible) armer(e); // il bouge encore : la tenue repart de zéro
    if (cible) viser(instant(geste.u, cible, duree()));
    else if (geste.bouge) viser(instant(geste.u, pleine(), duree()));
  });
  const lever = e => {
    if (!geste || e.pointerId !== geste.id) return;
    clearTimeout(geste.minuteur);
    const bref = !geste.bouge && !cible;
    geste = null; cible = null;
    if (bref && toucher && e.type === 'pointerup') toucher(instant(part(e), pleine(), duree()));
  };
  canvas.addEventListener('pointerup', lever);
  canvas.addEventListener('pointercancel', lever);

  function dessiner() {
    const r = canvas.getBoundingClientRect(), k = devicePixelRatio || 1, d = duree();
    const maintenant = performance.now(), dt = Math.min(0.1, (maintenant - avant) / 1000); avant = maintenant;
    if (!r.width || !d) return;
    const W = Math.round(r.width * k), H = Math.round(r.height * k);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    // Près d'un bord, la fenêtre défile et la tête suit le doigt
    if (cible && geste) {
      const n = defiler(cible, geste.u, d, dt);
      if (n[0] !== cible[0]) { cible = n; vue = [...n]; viser(instant(geste.u, cible, d)); }
    }
    // La fenêtre affichée glisse vers la cible (zoom) ou vers la frise entière (retour)
    const but = cible || pleine();
    if (vue) {
      const f = 1 - Math.pow(0.0005, dt); // ≈ 150 ms
      vue = [vue[0] + (but[0] - vue[0]) * f, vue[1] + (but[1] - vue[1]) * f];
      if (!cible && Math.abs(vue[0]) < 0.01 && Math.abs(vue[1] - d) < 0.01) vue = null;
    }
    const v = vue || pleine(), x = t => (t - v[0]) / (v[1] - v[0]) * W;
    const ctx = canvas.getContext('2d'), acc = couleur(), t = geste && geste.t != null ? geste.t : temps();
    ctx.clearRect(0, 0, W, H);
    if (peindre) peindre(ctx, W, H, x, v, k);
    else {
      const h = 4 * k, y = (H - h) / 2;
      ctx.fillStyle = 'rgba(235,235,245,.24)'; arrondi(ctx, 0, y, W, h, h / 2); ctx.fill();
      ctx.fillStyle = acc; arrondi(ctx, 0, y, Math.max(h, Math.min(W, x(t))), h, h / 2); ctx.fill();
    }
    // Zoomée : une graduation par seconde (plus haute toutes les 5 s), et l'heure au dixième au-dessus de la tête
    const zoome = v[1] - v[0] < d * 0.9;
    if (zoome) {
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      for (let s = Math.ceil(v[0]); s <= v[1]; s++) {
        const h = (s % 5 ? 6 : 11) * k;
        ctx.fillRect(Math.round(x(s)) - k / 2, H - h, k, h);
      }
    }
    const xt = Math.max(k, Math.min(W - k, x(t)));
    if (style === 'pouce') {
      const rr = (zoome ? 9 : 7) * k;
      ctx.beginPath(); ctx.arc(Math.max(rr, Math.min(W - rr, xt)), H / 2, rr, 0, Math.PI * 2);
      ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 4 * k; ctx.fill(); ctx.shadowBlur = 0;
    } else { ctx.fillStyle = '#fff'; ctx.fillRect(xt - k, 0, 2 * k, H); }
    if (zoome) {
      const txt = heure(t, true);
      ctx.font = `600 ${12 * k}px -apple-system, BlinkMacSystemFont, system-ui, sans-serif`;
      const w = ctx.measureText(txt).width + 12 * k, bx = Math.max(0, Math.min(W - w, xt - w / 2)), bh = 18 * k;
      ctx.fillStyle = acc; arrondi(ctx, bx, 1 * k, w, bh, bh / 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillText(txt, bx + w / 2, 1 * k + bh / 2);
    }
  }
  return { dessiner, zoom: () => !!cible };
}

function arrondi(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
}
