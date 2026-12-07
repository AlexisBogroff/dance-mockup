// La reconnaissance de la voix des outils des coachs (OPT-1645, sous-titres demandés par Alexis le 05/12), dans un
// worker pour ne pas figer la page. Tout se passe sur l'appareil : le son n'est envoyé nulle part.
// Le 06/12, Alexis : « bien trop souvent, ça dit quasiment n'importe quoi ». Whisper « base » (v3) était trop petit pour
// le français parlé d'un coach. Deux modèles désormais, chacun avec l'heure de chaque mot :
//   - « précis » : Whisper large-v3-turbo, sur la carte graphique (WebGPU : iPhone sous iOS 26, Chrome, Safari récent),
//     ≈ 560 Mo téléchargés une fois ; de loin le plus juste ;
//   - « léger » : Whisper small, sur le processeur, ≈ 250 Mo, quand la carte graphique n'est pas disponible ou que le
//     précis n'a pas pu se charger.
// Messages : { audio: Float32Array (16 kHz mono), morceaux: [[debut, fin], …] en secondes dans `audio`, langue, modele:
// 'auto' | 'precis' | 'leger' } → { etat: 'modele', nom }, { etat: 'chargement', x }, { etat: 'ecoute', x } par groupe,
// { etat: 'fini', mots, nom } ou { etat: 'erreur', message }. Chaque mot : { m: texte, t: début, f: fin }, en secondes.
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
import { nettoyerMots } from './sous-titres.js';

env.allowLocalModels = false;
const MODELES = {
  precis: { id: 'onnx-community/whisper-large-v3-turbo_timestamped', device: 'webgpu',
    dtype: { encoder_model: 'q4f16', decoder_model_merged: 'q4f16' } },
  leger: { id: 'onnx-community/whisper-small_timestamped', device: 'wasm',
    dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' } },
};
const charges = {};

/** Le précis demande une carte graphique qui calcule en demi-précision (shader-f16). */
async function gpuPret() {
  try { const a = await navigator.gpu?.requestAdapter(); return !!(a && a.features.has('shader-f16')); } catch (e) { return false; }
}

async function charger(nom) {
  if (charges[nom]) return charges[nom];
  const m = MODELES[nom], fichiers = {};
  postMessage({ etat: 'modele', nom });
  charges[nom] = await pipeline('automatic-speech-recognition', m.id, {
    dtype: m.dtype, device: m.device,
    progress_callback: p => {
      if (p.status !== 'progress' || !p.total) return;
      fichiers[p.file] = [p.loaded, p.total];
      const v = Object.values(fichiers), l = v.reduce((s, [a]) => s + a, 0), t = v.reduce((s, [, b]) => s + b, 0);
      postMessage({ etat: 'chargement', x: t ? l / t : 0, nom });
    },
  });
  return charges[nom];
}

async function ecouter(asr, audio, morceaux, langue) {
  const rate = 16000, mots = [];
  // Les morceaux (la parole, sans les longs blancs) sont groupés par 28 s au plus : un appel par groupe, pour suivre
  // l'avancée et ne jamais couper un mot au bord de la fenêtre de 30 s de Whisper.
  const groupes = [];
  for (const [a, b] of morceaux) {
    const g = groupes[groupes.length - 1];
    if (g && b - g[0] <= 27) g[1] = b; else groupes.push([a, b]);
  }
  for (const [k, [a0, b0]] of groupes.entries()) {
    postMessage({ etat: 'ecoute', x: k / groupes.length });
    // 0,4 s de marge de chaque côté : le début d'un mot dit doucement (« alors », « plie ») passe sous le seuil de la
    // parole ; avec 0,2 s, il était coupé, et Whisper inventait le reste (OPT-1722)
    const a = Math.max(0, a0 - 0.4), b = Math.min(audio.length / rate, b0 + 0.4);
    const x = audio.subarray(Math.floor(a * rate), Math.ceil(b * rate));
    if (x.length < rate * 0.3) continue;
    const r = await asr(x, { return_timestamps: 'word', language: langue || null, task: 'transcribe', chunk_length_s: 30, stride_length_s: 5 });
    let premier = true;
    for (const c of r.chunks || []) {
      const m = c.text.trim(); if (!m) continue;
      const [t, f] = c.timestamp, fin = +(a + (f ?? t ?? 0)).toFixed(2);
      // Un morceau sans espace devant continue le mot d'avant (« d » + « 'appui », « basse » + « -ment »)
      if (!premier && !/^\s/.test(c.text) && mots.length) { const d = mots[mots.length - 1]; d.m += m; d.f = fin; continue; }
      mots.push({ m, t: +(a + (t ?? 0)).toFixed(2), f: fin });
      premier = false;
    }
  }
  return nettoyerMots(mots);
}

onmessage = async ({ data: { audio, morceaux, langue, modele = 'auto' } }) => {
  let nom = modele === 'leger' ? 'leger' : (await gpuPret()) ? 'precis' : 'leger';
  try {
    let asr;
    try { asr = await charger(nom); } catch (e) {
      if (nom !== 'precis') throw e;
      console.warn('précis indisponible, léger', e); delete charges.precis; nom = 'leger'; asr = await charger(nom);
    }
    postMessage({ etat: 'fini', mots: await ecouter(asr, audio, morceaux, langue), nom });
  } catch (e) {
    postMessage({ etat: 'erreur', message: String(e && e.message || e) });
  }
};
