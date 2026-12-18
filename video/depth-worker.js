/* depth-worker.js — carte de profondeur d'une image, calculée dans le navigateur (aucun serveur, aucun quota).
   Modèle : Depth Anything V2 Small (Apache-2.0), format ONNX, via transformers.js.
   Le modèle (~27 Mo en 8 bits) est téléchargé une seule fois depuis Hugging Face puis gardé en cache par le navigateur. */

/* ---------- PARAMÈTRES MODIFIABLES ---------- */
// Version de transformers.js chargée depuis le CDN (version figée pour éviter les surprises).
const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js';
// Modèle de profondeur. 'onnx-community/depth-anything-v2-small' (léger, Apache-2.0, recommandé).
// Les variantes base / large sont sous licence non commerciale et beaucoup plus lourdes : déconseillées sur téléphone.
const MODEL_ID = 'onnx-community/depth-anything-v2-small';
// Dossier local facultatif (hors ligne) : copie du modèle dans video/modeles/<MODEL_ID>/… ; vide = Hugging Face.
const LOCAL_MODELS = '';

let pipe = null, loading = null;
async function getPipe(post) {
  if (pipe) return pipe;
  if (!loading) loading = (async () => {
    const { pipeline, env } = await import(TRANSFORMERS_URL);
    if (LOCAL_MODELS) { env.localModelPath = new URL(LOCAL_MODELS, self.location.href).href; env.allowRemoteModels = false; }
    const webgpu = !!(self.navigator && navigator.gpu && await navigator.gpu.requestAdapter().catch(() => null));
    const progress_callback = (p) => { if (p.status === 'progress' && p.total) post({ type: 'etat', texte: 'Modèle de profondeur : ' + Math.round(p.progress) + ' %' }); };
    try {
      pipe = await pipeline('depth-estimation', MODEL_ID, webgpu ? { device: 'webgpu', dtype: 'fp16', progress_callback } : { device: 'wasm', dtype: 'q8', progress_callback });
    } catch (e) {                                   // WebGPU présent mais capricieux : on retombe sur le processeur
      pipe = await pipeline('depth-estimation', MODEL_ID, { device: 'wasm', dtype: 'q8', progress_callback });
    }
    return pipe;
  })();
  try { return await loading; } catch (e) { loading = null; throw e; }
}

self.onmessage = async ({ data: d }) => {
  const post = (m) => self.postMessage(m);
  try {
    const { RawImage } = await import(TRANSFORMERS_URL);
    const p = await getPipe(post);
    post({ type: 'etat', texte: 'Calcul du relief…' });
    const img = await RawImage.fromBlob(d.blob);
    const t0 = performance.now(), out = await p(img);
    const dep = out.depth;                          // image en niveaux de gris : clair = proche
    const g = dep.channels === 1 ? dep : dep.grayscale();
    post({ type: 'depth', id: d.id, w: g.width, h: g.height, data: g.data, ms: Math.round(performance.now() - t0) }, [g.data.buffer]);
  } catch (e) { post({ type: 'erreur', id: d.id, message: String(e && e.message || e) }); }
};
