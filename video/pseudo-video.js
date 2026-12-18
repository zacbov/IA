/* pseudo-video.js — « Animer » une image fixe, entièrement dans le navigateur : aucun serveur, aucun GPU distant, aucun quota.
   1) une carte de profondeur est estimée (depth-worker.js, Depth Anything V2 Small) ;
   2) un petit shader WebGL déplace chaque pixel selon sa profondeur (effet de relief / parallaxe 2,5D) ;
   3) le mouvement boucle sans à-coup et s'enregistre en vidéo (.webm, ou .mp4 sur Safari) avec MediaRecorder.
   En attendant le vrai relief (premier chargement du modèle), une profondeur approximative est utilisée pour l'aperçu.

   Utilisation : const { openPseudoVideo } = await import('./video/pseudo-video.js');
                 openPseudoVideo({ blob, caption, onSave: (videoBlob, info) => …, onChat: (videoBlob, info) => … }); */

/* ---------- PARAMÈTRES MODIFIABLES ---------- */
export const PV = {
  maxSide: 1280,          // côté le plus long de la vidéo (px). 720 = léger pour téléphone, 1280 = bon compromis, 1920 = lourd.
  fps: 30,                // images par seconde de l'enregistrement (24 à 30 ; 60 = fichiers plus gros, sans vrai gain ici).
  bitrate: 6_000_000,     // débit vidéo (bits/s). 3e6 = léger, 6e6 = net, 10e6 = très net mais gros fichiers.
  maxShift: 0.045,        // déplacement maximal (fraction de l'image) à intensité 100 %. Au-delà de 0.06 : déchirures visibles.
  depthBlur: 0.006,       // lissage de la carte de profondeur (fraction de la largeur). Plus haut = moins de déchirures, relief plus mou.
  defaults: { mode: 'orbite', intensity: 55, duration: 4, focus: 'sujet', loops: 1 },
};
// Mouvements proposés : off = décalage (x, y), dolly = avancée de caméra. p = phase 0→1 sur une boucle, A = amplitude.
const MODES = {
  orbite:      { label: 'Orbite (tour lent)',      f: (p, A) => ({ off: [A * Math.cos(2 * Math.PI * p), 0.55 * A * Math.sin(2 * Math.PI * p)], dolly: 0 }) },
  travelling:  { label: 'Travelling gauche-droite', f: (p, A) => ({ off: [A * Math.sin(2 * Math.PI * p), 0], dolly: 0 }) },
  vertical:    { label: 'Balayage haut-bas',        f: (p, A) => ({ off: [0, A * Math.sin(2 * Math.PI * p)], dolly: 0 }) },
  zoom:        { label: 'Zoom avant (dolly)',       f: (p, A) => ({ off: [0, 0], dolly: 2.2 * A * (0.5 - 0.5 * Math.cos(2 * Math.PI * p)) }) },
  respiration: { label: 'Respiration (subtil)',     f: (p, A) => ({ off: [0.15 * A * Math.sin(4 * Math.PI * p), 0.35 * A * Math.sin(2 * Math.PI * p)], dolly: 0.9 * A * (0.5 - 0.5 * Math.cos(2 * Math.PI * p)) }) },
};
const FOCUS = { sujet: 'Sujet fixe (le décor bouge)', milieu: 'Plan moyen fixe', fond: 'Fond fixe (le sujet bouge)' };

/* ---------- profondeur ---------- */
let worker = null, nReq = 0;
const waiting = new Map();
function depthFromWorker(blob, onState) {
  if (!worker) {
    worker = new Worker(new URL('./depth-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: d }) => {
      if (d.type === 'etat') { waiting.forEach((w) => w.onState && w.onState(d.texte)); return; }
      const w = waiting.get(d.id); if (!w) return; waiting.delete(d.id);
      d.type === 'erreur' ? w.ko(new Error(d.message)) : w.ok(d);
    };
    worker.onerror = (e) => { waiting.forEach((w) => w.ko(new Error(e.message || 'depth-worker'))); waiting.clear(); worker = null; };
  }
  return new Promise((ok, ko) => { const id = ++nReq; waiting.set(id, { ok, ko, onState }); worker.postMessage({ id, blob }); });
}
// Profondeur approximative (sans modèle) : bas de l'image et centre plus proches, un peu de luminance
export function roughDepth(rgba, w, h) {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, l = (0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]) / 255;
    const dx = (x / w - 0.5) / 0.38, dy = (y / h - 0.48) / 0.5, c = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy));
    out[i] = 0.25 * l + 0.35 * (y / h) + 0.4 * c;
  }
  return out;
}
// Mise à l'échelle (plus proche voisin, la profondeur est lissée ensuite), normalisation 0→1 et flou séparable
export function prepDepth(src, sw, sh, w, h, blurFrac = PV.depthBlur) {
  let a = new Float32Array(w * h), mn = Infinity, mx = -Infinity;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = src[Math.min(sh - 1, Math.floor(y * sh / h)) * sw + Math.min(sw - 1, Math.floor(x * sw / w))];
    a[y * w + x] = v; if (v < mn) mn = v; if (v > mx) mx = v;
  }
  const k = mx > mn ? 1 / (mx - mn) : 0;
  for (let i = 0; i < a.length; i++) a[i] = (a[i] - mn) * k;
  const r = Math.max(1, Math.round(w * blurFrac)), b = new Float32Array(w * h);
  for (let pass = 0; pass < 2; pass++) {                       // deux passes de flou en boîte ≈ flou gaussien
    for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += a[y * w + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) { b[y * w + x] = s / (2 * r + 1); s += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += b[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) { a[y * w + x] = s / (2 * r + 1); s += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x]; } }
  }
  return a;
}
export function focusLevel(dep, kind) {                        // profondeur qui reste immobile
  const q = kind === 'sujet' ? 0.85 : kind === 'fond' ? 0.1 : 0.5, n = 4096, s = new Float32Array(n);
  for (let i = 0; i < n; i++) s[i] = dep[Math.floor(i * dep.length / n)];
  s.sort(); return s[Math.floor(q * (n - 1))];
}

/* ---------- rendu WebGL ---------- */
const VS = 'attribute vec2 a;varying vec2 uv;void main(){uv=a*0.5+0.5;gl_Position=vec4(a,0.,1.);}';
const FS = `precision highp float;varying vec2 uv;uniform sampler2D img,dep;uniform vec2 off;uniform float zoom,dolly,focus;
vec2 T(vec2 p){return vec2(p.x,1.-p.y);}
void main(){vec2 c=(uv-.5)/zoom+.5;vec2 p=c;
for(int i=0;i<5;i++){float d=texture2D(dep,T(p)).r-focus;p=c-off*d-(c-.5)*dolly*d;}
gl_FragColor=texture2D(img,T(clamp(p,.001,.999)));}`;
function makeGL(canvas) {
  const gl = canvas.getContext('webgl', { preserveDrawingBuffer: false, premultipliedAlpha: false });
  if (!gl) throw new Error('WebGL indisponible sur cet appareil');
  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = (unit) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((p) => gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE));
    [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach((p) => gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR)); return t; };
  const tImg = tex(0), tDep = tex(1);
  gl.uniform1i(gl.getUniformLocation(pr, 'img'), 0); gl.uniform1i(gl.getUniformLocation(pr, 'dep'), 1);
  const U = (n) => gl.getUniformLocation(pr, n), uOff = U('off'), uZoom = U('zoom'), uDolly = U('dolly'), uFocus = U('focus');
  return {
    setImage(src) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tImg); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); },
    setDepth(f32, w, h) { const u8 = new Uint8Array(w * h); for (let i = 0; i < u8.length; i++) u8[i] = Math.round(f32[i] * 255);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tDep); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, w, h, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, u8); },
    draw(off, dolly, zoom, focus) { gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform2f(uOff, off[0], off[1]); gl.uniform1f(uDolly, dolly); gl.uniform1f(uZoom, zoom); gl.uniform1f(uFocus, focus); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); },
    dispose() { gl.deleteTexture(tImg); gl.deleteTexture(tDep); gl.deleteBuffer(buf); gl.deleteProgram(pr); const ext = gl.getExtension('WEBGL_lose_context'); ext && ext.loseContext(); },
  };
}


/* ---------- rendu SANS fenêtre (pour le chat) : image -> vidéo, avec les réglages mémorisés ----------
   renderPseudoVideo(blob, { mode, intensity, duration, focus, loops, maxSide, onState }) -> Promise<Blob vidéo>
   La page doit rester affichée pendant l'enregistrement (un onglet caché est mis en pause par le navigateur). */
export async function renderPseudoVideo(blob, o = {}) {
  let saved = {}; try { saved = JSON.parse(localStorage.getItem('pvOpts') || '{}'); } catch (e) {}
  const S = { ...PV.defaults, ...saved, ...o }, say = o.onState || (() => {});
  const mime = pickMime(); if (!mime) throw new Error('enregistrement vidéo non pris en charge par ce navigateur');
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, (o.maxSide || PV.maxSide) / Math.max(bmp.width, bmp.height));
  const W = Math.max(2, Math.round(bmp.width * k / 2) * 2), H = Math.max(2, Math.round(bmp.height * k / 2) * 2);
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  canvas.style.cssText = 'position:fixed;left:-10000px;top:0;width:2px;height:2px;opacity:0;pointer-events:none';   // hors écran mais « vivant »
  document.body.appendChild(canvas);
  const c2 = document.createElement('canvas'); c2.width = W; c2.height = H; c2.getContext('2d').drawImage(bmp, 0, 0, W, H);
  let R = null;
  try {
    R = makeGL(canvas); R.setImage(c2);
    const dw = Math.round(W / 2), dh = Math.round(H / 2);
    let dep;
    try { say('relief…'); const d = await depthFromWorker(blob, say); dep = prepDepth(d.data, d.w, d.h, dw, dh); }
    catch (e) {
      console.warn('[Pseudo-vidéo] relief approximatif :', e);
      const sm = document.createElement('canvas'); sm.width = dw; sm.height = dh; const g = sm.getContext('2d'); g.drawImage(bmp, 0, 0, dw, dh);
      dep = prepDepth(roughDepth(g.getImageData(0, 0, dw, dh).data, dw, dh), dw, dh, dw, dh);
    }
    R.setDepth(dep, dw, dh);
    const focus = focusLevel(dep, S.focus), m = MODES[S.mode] || MODES.orbite, A = PV.maxShift * S.intensity / 100, T = S.duration * 1000;
    const draw = (now, t0) => { const { off, dolly } = m.f(((now - t0) % T) / T, A); R.draw(off, dolly, 1 + 1.6 * A + dolly * 0.5, focus); };
    const t0 = performance.now(); draw(t0, t0);
    const stream = canvas.captureStream(PV.fps), rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: PV.bitrate }), parts = [];
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    const done = new Promise((ok) => { rec.onstop = ok; });
    let raf = 0; const loop = (now) => { draw(now, t0); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop); rec.start(250); say('enregistrement…');
    await new Promise((r) => setTimeout(r, T * (S.loops || 1) + 120));
    rec.stop(); await done; cancelAnimationFrame(raf); stream.getTracks().forEach((t) => t.stop());
    return new Blob(parts, { type: mime.split(';')[0] });
  } finally { try { R && R.dispose(); } catch (e) {} canvas.remove(); bmp.close && bmp.close(); }
}

/* ---------- interface ---------- */
const CSS = `#pvBox{position:fixed;inset:0;z-index:9600;display:flex;flex-direction:column;background:rgba(var(--bg-rgb,12,14,13),.97);color:var(--text,#eee);font:13px system-ui,sans-serif}
#pvBox .pvh{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--line,#333)}#pvBox .pvh b{flex:1}
#pvBox .pvs{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:8px}
#pvBox canvas{max-width:100%;max-height:100%;border-radius:8px;background:#000}
#pvBox .pvc{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 12px;border-top:1px solid var(--line,#333)}
#pvBox label{display:flex;align-items:center;gap:5px;font-size:12px}#pvBox select,#pvBox input[type=range]{font-size:12px;max-width:170px}
#pvBox button{font-size:12px;padding:7px 11px;width:auto;border-radius:8px;cursor:pointer}#pvBox .pvst{font-size:11px;opacity:.75;min-height:14px;padding:0 12px 8px}
#pvBox button:disabled{opacity:.45;cursor:default}`;
function pickMime() {
  for (const m of ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4;codecs=avc1', 'video/mp4'])
    if (window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) return m;
  return '';
}

export async function openPseudoVideo({ blob, caption = '', onSave = null, onChat = null } = {}) {
  if (!blob) throw new Error('image introuvable');
  if (!document.getElementById('pvCss')) { const st = document.createElement('style'); st.id = 'pvCss'; st.textContent = CSS; document.head.appendChild(st); }
  document.getElementById('pvBox')?.remove();
  const box = document.createElement('div'); box.id = 'pvBox';
  const opt = (o, v) => Object.entries(o).map(([k, x]) => `<option value="${k}"${k === v ? ' selected' : ''}>${typeof x === 'string' ? x : x.label}</option>`).join('');
  let saved = {}; try { saved = JSON.parse(localStorage.getItem('pvOpts') || '{}'); } catch (e) {}
  const S = { ...PV.defaults, ...saved };
  box.innerHTML = `<div class="pvh"><b>🎞️ Pseudo-vidéo locale</b><button type="button" data-a="close">✕ Fermer</button></div>
  <div class="pvs"><canvas></canvas></div><div class="pvst"></div>
  <div class="pvc">
    <label>Mouvement <select data-k="mode">${opt(MODES, S.mode)}</select></label>
    <label>Point fixe <select data-k="focus">${opt(FOCUS, S.focus)}</select></label>
    <label>Intensité <input type="range" min="10" max="100" step="5" data-k="intensity" value="${S.intensity}"></label>
    <label>Durée <select data-k="duration">${[3, 4, 6, 8].map((d) => `<option value="${d}"${+S.duration === d ? ' selected' : ''}>${d} s</option>`).join('')}</select></label>
    <label>Boucles <select data-k="loops">${[1, 2, 3].map((d) => `<option value="${d}"${+S.loops === d ? ' selected' : ''}>${d}</option>`).join('')}</select></label>
    <button type="button" data-a="rec">⏺ Enregistrer la vidéo</button>
    <button type="button" data-a="dl" disabled>⬇ Télécharger</button>
    ${onSave ? '<button type="button" data-a="save" disabled>🖼️ Galerie</button>' : ''}
    ${onChat ? '<button type="button" data-a="chat" disabled>💬 Dans le chat</button>' : ''}
  </div>`;
  document.body.appendChild(box);
  const canvas = box.querySelector('canvas'), stEl = box.querySelector('.pvst'), say = (t) => { stEl.textContent = t || ''; };
  const btn = (a) => box.querySelector(`[data-a="${a}"]`);

  // image réduite à maxSide, dimensions paires (exigé par certains encodeurs)
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, PV.maxSide / Math.max(bmp.width, bmp.height));
  const W = Math.max(2, Math.round(bmp.width * k / 2) * 2), H = Math.max(2, Math.round(bmp.height * k / 2) * 2);
  canvas.width = W; canvas.height = H;
  const c2 = document.createElement('canvas'); c2.width = W; c2.height = H; const g2 = c2.getContext('2d'); g2.drawImage(bmp, 0, 0, W, H);
  const R = makeGL(canvas); R.setImage(c2);

  // profondeur : approximative tout de suite, puis la vraie
  const dw = Math.round(W / 2), dh = Math.round(H / 2), small = document.createElement('canvas'); small.width = dw; small.height = dh;
  small.getContext('2d').drawImage(bmp, 0, 0, dw, dh);
  let dep = prepDepth(roughDepth(small.getContext('2d').getImageData(0, 0, dw, dh).data, dw, dh), dw, dh, dw, dh);
  let depthReal = false;
  const applyDepth = () => { R.setDepth(dep, dw, dh); focus = focusLevel(dep, S.focus); };
  let focus = 0.5; applyDepth();
  say('Aperçu avec un relief approximatif… (chargement du vrai relief)');
  depthFromWorker(blob, say).then((d) => {
    dep = prepDepth(d.data, d.w, d.h, dw, dh); depthReal = true; applyDepth();
    say('Relief calculé en ' + (d.ms / 1000).toFixed(1) + ' s. Règle le mouvement puis « Enregistrer ».');
  }).catch((e) => { console.warn('[Pseudo-vidéo] relief :', e); say('⚠️ Modèle de profondeur indisponible (' + e.message + ') : relief approximatif utilisé.'); });

  // boucle d'animation
  let raf = 0, t0 = performance.now(), recording = null, lastVideo = null;
  const frame = (now) => {
    const T = S.duration * 1000, p = ((now - t0) % T) / T, A = PV.maxShift * S.intensity / 100, m = MODES[S.mode] || MODES.orbite, { off, dolly } = m.f(p, A);
    const zoom = 1 + 1.6 * A + dolly * 0.5;                    // léger recadrage : les bords ne se découvrent pas
    R.draw(off, dolly, zoom, focus);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  // réglages
  box.querySelectorAll('[data-k]').forEach((el) => el.addEventListener('input', () => {
    const v = el.value; S[el.dataset.k] = el.type === 'range' || el.dataset.k !== 'mode' && el.dataset.k !== 'focus' ? +v : v;
    if (el.dataset.k === 'focus') focus = focusLevel(dep, S.focus);
    try { localStorage.setItem('pvOpts', JSON.stringify(S)); } catch (e) {}
  }));

  // enregistrement d'une ou plusieurs boucles complètes, en partant du début de la boucle
  btn('rec').onclick = () => {
    if (recording) return;
    const mime = pickMime(); if (!mime || !canvas.captureStream) { say('⚠️ Ce navigateur ne sait pas enregistrer une vidéo depuis la page.'); return; }
    const stream = canvas.captureStream(PV.fps), rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: PV.bitrate }), parts = [];
    recording = rec; btn('rec').disabled = true; t0 = performance.now();
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop()); recording = null; btn('rec').disabled = false;
      const type = mime.split(';')[0]; lastVideo = new Blob(parts, { type });
      ['dl', 'save', 'chat'].forEach((a) => btn(a) && (btn(a).disabled = false));
      say('✅ Vidéo prête : ' + (lastVideo.size / 1048576).toFixed(1) + ' Mo (' + type + ')' + (depthReal ? '' : ' — relief approximatif'));
    };
    rec.start(250);
    const ms = S.duration * S.loops * 1000;
    say('⏺ Enregistrement… ' + (ms / 1000) + ' s (garde cet écran affiché)');
    setTimeout(() => rec.state !== 'inactive' && rec.stop(), ms + 120);
  };
  const info = () => ({ mode: S.mode, duration: S.duration * S.loops, caption, ext: /mp4/.test(lastVideo.type) ? 'mp4' : 'webm' });
  btn('dl').onclick = () => { if (!lastVideo) return; const a = document.createElement('a'); a.href = URL.createObjectURL(lastVideo); a.download = 'pseudo-video-' + Date.now() + '.' + info().ext; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  if (btn('save')) btn('save').onclick = async () => { if (!lastVideo) return; await onSave(lastVideo, info()); say('🖼️ Rangée dans la galerie.'); };
  if (btn('chat')) btn('chat').onclick = () => { if (!lastVideo) return; onChat(lastVideo, info()); close(); };
  const close = () => { cancelAnimationFrame(raf); if (recording && recording.state !== 'inactive') recording.stop(); R.dispose(); bmp.close && bmp.close(); box.remove(); };
  btn('close').onclick = close;
  return { close };
}
