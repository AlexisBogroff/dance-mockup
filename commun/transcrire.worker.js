// La reconnaissance de la voix des outils des coachs (OPT-1645, sous-titres demandés par Alexis le 05/12), dans un
// worker pour ne pas figer la page. Whisper « base » multilingue, quantifié (≈ 80 Mo, téléchargé une fois puis gardé
// par le navigateur), avec l'heure de chaque mot. Tout se passe sur l'appareil : le son n'est envoyé nulle part.
// Messages : { audio: Float32Array (16 kHz mono), morceaux: [[debut, fin], …] en secondes dans `audio`, langue } →
// { etat: 'chargement', x } pendant le téléchargement, { etat: 'ecoute', x } par morceau, { etat: 'fini', mots } ou
// { etat: 'erreur', message }. Chaque mot : { m: texte, t: début, f: fin }, en secondes dans `audio`.
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';

env.allowLocalModels = false;
const MODELE = 'onnx-community/whisper-base_timestamped';
let asr = null;

async function charger() {
  if (asr) return asr;
  const fichiers = {};
  asr = await pipeline('automatic-speech-recognition', MODELE, {
    dtype: 'q8', device: 'wasm',
    progress_callback: p => {
      if (p.status !== 'progress' || !p.total) return;
      fichiers[p.file] = [p.loaded, p.total];
      const v = Object.values(fichiers), l = v.reduce((s, [a]) => s + a, 0), t = v.reduce((s, [, b]) => s + b, 0);
      postMessage({ etat: 'chargement', x: t ? l / t : 0 });
    },
  });
  return asr;
}

onmessage = async ({ data: { audio, morceaux, langue } }) => {
  try {
    const asr = await charger();
    const rate = 16000, mots = [];
    // Les morceaux (la parole, sans les blancs) sont groupés par 25 s au plus : un appel par groupe, pour suivre l'avancée.
    const groupes = [];
    for (const [a, b] of morceaux) {
      const g = groupes[groupes.length - 1];
      if (g && b - g[0] <= 25) g[1] = b; else groupes.push([a, b]);
    }
    for (const [k, [a, b]] of groupes.entries()) {
      postMessage({ etat: 'ecoute', x: k / groupes.length });
      const x = audio.subarray(Math.max(0, Math.floor(a * rate)), Math.min(audio.length, Math.ceil(b * rate)));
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
    postMessage({ etat: 'fini', mots });
  } catch (e) {
    postMessage({ etat: 'erreur', message: String(e && e.message || e) });
  }
};
