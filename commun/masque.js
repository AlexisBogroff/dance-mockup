// Le masque sur la tête du coach (OPT-1728, Alexis le 09/12 : « il faudrait qu'on me mette un masque sur la tête […]
// dans le style des masques qui floutent un peu les gens […] que je n'aie pas besoin d'aller rajouter un masque moi-même
// à la main »). Commun aux outils qui filment le coach (Analyse POV, Absurde) : il est peint dans la toile, donc dans
// chaque vidéo enregistrée, et dans Montage qui part de cet enregistrement.
//
// Le visage est trouvé dans le téléphone par MediaPipe Face Detector (Google, licence Apache 2.0, modèle BlazeFace
// « short range », fait pour la caméra de face) ; rien n'est envoyé. Le moteur (≈ 15 Mo, une fois, puis en cache) et
// le modèle (≈ 230 Ko) viennent de jsDelivr et de Google, version figée.
//
// Deux styles : « flou » (la tête fondue, bords doux) et « pixels » (mosaïque). Sûreté d'abord : tant que le visage n'est
// pas trouvé (moteur en chargement, visage perdu plus de 0,4 s, moteur indisponible), TOUTE la caméra est floutée. Le
// visage n'apparaît donc jamais, même une image.

const VERSION_MP = '1.3.0';
const MOTEUR = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION_MP}`;
const MODELE = 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';
export const STYLES = ['flou', 'pixels', 'aucun'];
const PERTE_MS = 400;          // visage perdu depuis plus longtemps : toute la caméra floutée
const PAS_MS = 66;             // une détection toutes les 66 ms (≈ 15 par seconde) suffit à suivre une tête

let detecteur = null, chargement = null, derniereDetection = 0;
const etat = { boite: null, vuA: 0, erreur: '' };   // boite : la tête, en pixels de la caméra, lissée

/** Charge le détecteur (une fois). Rend une promesse qui ne rejette jamais : en cas d'échec, `etat.erreur` est rempli. */
export function charger() {
  if (chargement) return chargement;
  chargement = (async () => {
    try {
      const { FaceDetector, FilesetResolver } = await import(`${MOTEUR}/vision_bundle.mjs`);
      const fichiers = await FilesetResolver.forVisionTasks(`${MOTEUR}/wasm`);
      const options = d => ({ baseOptions: { modelAssetPath: MODELE, delegate: d }, runningMode: 'VIDEO', minDetectionConfidence: 0.4 });
      try { detecteur = await FaceDetector.createFromOptions(fichiers, options('GPU')); }
      catch (e) { detecteur = await FaceDetector.createFromOptions(fichiers, options('CPU')); }
    } catch (e) { etat.erreur = (e && (e.message || e.name)) || 'moteur'; console.warn('masque', e); }
  })();
  return chargement;
}
export const pret = () => !!detecteur;
export const erreur = () => etat.erreur;

/** À chaque image : cherche la tête dans la vidéo de la caméra (au plus 15 fois par seconde). */
export function suivre(cam) {
  if (!detecteur || !cam || cam.readyState < 2 || !cam.videoWidth) return;
  const t = performance.now();
  if (t - derniereDetection < PAS_MS) return;
  derniereDetection = t;
  let r;
  try { r = detecteur.detectForVideo(cam, t); } catch (e) { return; }
  const d = (r && r.detections || []).sort((a, b) => (b.categories?.[0]?.score || 0) - (a.categories?.[0]?.score || 0))[0];
  if (!d || !d.boundingBox) return;
  const b = d.boundingBox;
  // La boîte du détecteur serre le visage : on prend la tête entière (cheveux, front, menton, oreilles)
  const w = b.width * 1.75, h = b.height * 2.1;
  const cible = { x: b.originX + b.width / 2 - w / 2, y: b.originY + b.height * 0.42 - h / 2, w, h };
  // Lissé, pour que le masque ne tremble pas ; un grand saut (la tête bouge vite) est suivi tout de suite
  const p = etat.boite, saut = p && Math.hypot(cible.x - p.x, cible.y - p.y) > p.w * 0.6;
  const k = !p || saut ? 1 : 0.45;
  etat.boite = p ? { x: p.x + (cible.x - p.x) * k, y: p.y + (cible.y - p.y) * k, w: p.w + (cible.w - p.w) * k, h: p.h + (cible.h - p.h) * k } : cible;
  etat.vuA = t;
}
/** La tête est-elle suivie en ce moment ? (sinon, toute la caméra est floutée) */
export const suivie = () => !!etat.boite && performance.now() - etat.vuA < PERTE_MS;

// Deux petites toiles de travail : réduire puis agrandir une image la floute (marche partout, iPhone compris, où
// le filtre « blur » de la toile n'existe pas).
const petite = document.createElement('canvas'), moyenne = document.createElement('canvas'), calque = document.createElement('canvas');
function floute(src, sx, sy, sw, sh, w, h, force) {
  // force : nombre de « grains » sur la largeur ; plus il est petit, plus c'est flou
  const pw = Math.max(2, Math.round(force)), ph = Math.max(2, Math.round(force * h / w));
  petite.width = pw; petite.height = ph;
  const p = petite.getContext('2d'); p.imageSmoothingEnabled = true; p.imageSmoothingQuality = 'high';
  p.drawImage(src, sx, sy, sw, sh, 0, 0, pw, ph);
  moyenne.width = pw * 4; moyenne.height = ph * 4;
  const m = moyenne.getContext('2d'); m.imageSmoothingEnabled = true; m.imageSmoothingQuality = 'high';
  m.drawImage(petite, 0, 0, moyenne.width, moyenne.height);
  return moyenne;
}

/**
 * Peint le masque sur la caméra déjà peinte dans `ctx` (cadre x, y, w, h, en miroir), avec la même découpe
 * (vx, vy, sw, sh) de la vidéo de la caméra. `clip` : la forme du cadre (Path2D), pour ne rien peindre au-dehors.
 */
export function peindre(ctx, style, cam, cadre, clip) {
  if (style === 'aucun' || !cam || !cam.videoWidth) return;
  const { x, y, w, h, vx, vy, sw, sh } = cadre;
  const k = w / sw;                                   // pixels de caméra -> pixels de la toile
  ctx.save();
  ctx.clip(clip);
  if (!suivie()) {
    // Sûreté : visage introuvable, toute la caméra floutée (et un voile, pour qu'on voie que c'est voulu)
    const f = floute(cam, vx, vy, sw, sh, w, h, 10);
    ctx.save(); ctx.translate(x + w, y); ctx.scale(-1, 1); ctx.drawImage(f, 0, 0, w, h); ctx.restore();
    ctx.fillStyle = 'rgba(20,22,40,.18)'; ctx.fillRect(x, y, w, h);
    ctx.restore();
    return;
  }
  // La boîte gardée dans l'image de la caméra (Safari ne peint rien d'une source qui déborde)
  const e = etat.boite, bx = Math.max(0, e.x), by = Math.max(0, e.y);
  const b = { x: bx, y: by, w: Math.min(cam.videoWidth, e.x + e.w) - bx, h: Math.min(cam.videoHeight, e.y + e.h) - by };
  if (b.w < 4 || b.h < 4) { ctx.restore(); return; }
  // La tête dans la toile, en miroir : le bord droit de la boîte dans la caméra devient le bord gauche à l'écran
  const tx = x + w - (b.x + b.w - vx) * k, ty = y + (b.y - vy) * k, tw = b.w * k, th = b.h * k;
  const cw = Math.max(8, Math.round(tw)), ch = Math.max(8, Math.round(th));
  calque.width = cw; calque.height = ch;
  const c = calque.getContext('2d');
  c.save(); c.translate(cw, 0); c.scale(-1, 1);
  if (style === 'pixels') {
    const n = 9, pw = n, ph = Math.max(2, Math.round(n * ch / cw));
    petite.width = pw; petite.height = ph;
    const p = petite.getContext('2d'); p.imageSmoothingEnabled = true;
    p.drawImage(cam, b.x, b.y, b.w, b.h, 0, 0, pw, ph);
    c.imageSmoothingEnabled = false; c.drawImage(petite, 0, 0, cw, ch);
  } else {
    // Le flou prend un peu plus large que la tête, pour fondre les bords
    c.imageSmoothingEnabled = true;
    c.drawImage(floute(cam, b.x, b.y, b.w, b.h, cw, ch, 4), 0, 0, cw, ch);
  }
  c.restore();
  // La forme du masque : une ellipse, aux bords doux (flou) ou nets (pixels)
  c.globalCompositeOperation = 'destination-in';
  if (style === 'pixels') {
    c.beginPath(); c.ellipse(cw / 2, ch / 2, cw / 2, ch / 2, 0, 0, Math.PI * 2); c.fillStyle = '#000'; c.fill();
  } else {
    c.save(); c.translate(cw / 2, ch / 2); c.scale(1, ch / cw);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, cw / 2);
    g.addColorStop(0, '#000'); g.addColorStop(0.78, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(-cw / 2, -cw / 2, cw, cw); c.restore();
  }
  c.globalCompositeOperation = 'source-over';
  ctx.drawImage(calque, tx, ty, tw, th);
  ctx.restore();
}
