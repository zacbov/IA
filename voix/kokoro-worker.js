/* kokoro-worker.js — voix féminine française Kokoro (voix « ff_siwis »), hors ligne après le premier chargement, gratuite.
   kokoro-js ne sait phonémiser que l'anglais : le texte français est converti en phonèmes par espeak-ng
   (le même phonémiseur que Piper : voix/moteur/piper_phonemize.mjs, sinon sa copie sur le CDN), puis lu par Kokoro.
   Même protocole que piper-worker.js : init -> pret ; dire {id, texte, vitesse} -> audio {pcm, sr}.
   Modèle : onnx-community/Kokoro-82M-v1.0-ONNX (Apache-2.0), ~90 Mo en 8 bits, gardé en cache par le navigateur. */

/* ---------- PARAMÈTRES MODIFIABLES ---------- */
const KOKORO_URL = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js';   // version figée
const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const VOICE = 'ff_siwis';        // seule voix française de Kokoro (féminine)
const DTYPE_WASM = 'q8';         // processeur : 'q8' (rapide, ~90 Mo) ; 'fp32' (un peu plus fidèle, ~320 Mo)
const PHONEMIZER_CDN = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/';   // repli si voix/moteur/ est absent

const B = new URL('./', import.meta.url).href;
let tts = null, phon = null;

async function phonemiseur() {
  if (phon) return phon;
  let creer = null, base = B + 'moteur/';
  try { creer = (await import(B + 'moteur/piper_phonemize.mjs')).default; }           // copie locale (celle de Piper)
  catch (e) {                                                                          // sinon : version du CDN (script classique)
    const src = await (await fetch(PHONEMIZER_CDN + 'piper_phonemize.js')).text();
    if (typeof self.importScripts !== 'function') self.importScripts = () => { throw new Error('importScripts indisponible'); };   // fait reconnaître un « worker » au chargeur Emscripten
    creer = new Function(src + '\nreturn createPiperPhonemize;')();
    base = PHONEMIZER_CDN;
  }
  let sortie = null;
  const m = await creer({ print: (l) => { sortie && sortie.push(l); }, printErr: () => {}, locateFile: (f) => base + f });
  phon = (texte) => {
    sortie = [];
    try { m.callMain(['-l', 'fr', '--input', JSON.stringify([{ text: texte }]), '--espeak_data', '/espeak-ng-data']); }
    catch (e) { if (!(e && (e.name === 'ExitStatus' || e.status === 0))) throw e; }
    const parts = [];
    for (const l of sortie) { try { parts.push((JSON.parse(l).phonemes || []).join('')); } catch (e) {} }
    return parts.join(' ').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
  };
  return phon;
}

async function modele(post) {
  if (tts) return tts;
  const { KokoroTTS } = await import(KOKORO_URL);
  const webgpu = !!(self.navigator && navigator.gpu && await navigator.gpu.requestAdapter().catch(() => null));
  const progress_callback = (p) => { if (p.status === 'progress' && p.total && /onnx/.test(p.file || '')) post({ type: 'etat', texte: 'Voix Kokoro : ' + Math.round(p.progress) + ' %' }); };
  try { tts = await KokoroTTS.from_pretrained(MODEL_ID, webgpu ? { dtype: 'fp32', device: 'webgpu', progress_callback } : { dtype: DTYPE_WASM, device: 'wasm', progress_callback }); }
  catch (e) { tts = await KokoroTTS.from_pretrained(MODEL_ID, { dtype: DTYPE_WASM, device: 'wasm', progress_callback }); }
  return tts;
}

self.onmessage = async ({ data: d }) => {
  const post = (m, t) => self.postMessage(m, t || []);
  try {
    if (d.type === 'init') {
      await Promise.all([phonemiseur(), modele(post)]);
      post({ type: 'pret', locuteurs: {} });
    } else if (d.type === 'dire') {
      const p = (await phonemiseur())(d.texte);
      if (!p) return post({ type: 'audio', id: d.id, pcm: new Float32Array(0), sr: 24000 });
      const t = await modele(post), t0 = performance.now();
      const { input_ids } = t.tokenizer(p, { truncation: true });
      const audio = await t.generate_from_ids(input_ids, { voice: VOICE, speed: d.vitesse || 1 });
      const pcm = Float32Array.from(audio.audio);
      post({ type: 'audio', id: d.id, pcm, sr: audio.sampling_rate || 24000, ms: Math.round(performance.now() - t0) }, [pcm.buffer]);
    }
  } catch (e) { post({ type: 'erreur', id: d.id, message: String(e && e.message || e) }); }
};
