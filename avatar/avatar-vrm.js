/* avatar-vrm.js — avatar au format VRM (VRoid Studio, VRoid Hub, Booth…) pour le chat de jeu de rôle.
   Même interface que AvatarRP (avatar-rp.js) : le chat l'utilise sans rien changer d'autre.
   - expressions : les émotions du chat (joie, taquin, désir, timide…) sont traduites en expressions VRM standard
     (happy, angry, sad, relaxed, surprised) + inclinaison de la tête ;
   - lèvres : voyelles du texte (aa, ih, ou, ee, oh) × volume réel de la voix (Piper, ElevenLabs) ou voix du navigateur ;
   - vie au repos : clignements, regard vers la caméra avec petits mouvements, respiration, balancement ;
   - apparence d'après le PERSONA : couleur des cheveux / sourcils, des yeux, teint, poitrine et taille (setLook),
     à partir de l'éditeur de persona ou d'une description libre (lookFromText dans avatar-look.js) ;
   - modèle : fichier .vrm choisi par profil (gardé dans le navigateur), sinon avatar/perso.vrm.
   Bibliothèque : @pixiv/three-vrm (licence MIT), chargée depuis le CDN avec three.js 0.160 (importmap de la page). */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from 'https://cdn.jsdelivr.net/npm/@pixiv/three-vrm@3.5.5/lib/three-vrm.module.min.js';
import { detect } from './avatar-rp.js';                     // charge aussi les expressions de jeu de rôle dans EMOTIONS
import { EMOTIONS, visemes } from './avatar.js';

/* ---------- PARAMÈTRES MODIFIABLES ---------- */
export const VRM_OPTS = {
  defaultModel: 'avatar/perso.vrm',   // modèle utilisé si aucun .vrm n'a été choisi (chemin relatif à la page)
  pixelRatioMax: 2,                   // netteté : 1 = léger (vieux téléphones), 2 = net. Au-delà, coûteux pour rien.
  armsDown: 1.32,                      // bras le long du corps (radians depuis la pose en T) : 1.0 = écartés, 1.3 = collés
  elbowBend: 0.25,                    // légère flexion des coudes (radians)
  blinkEvery: [2.2, 5.5],             // intervalle entre deux clignements (secondes, min-max)
  breath: 1,                          // amplitude de la respiration : 0 = aucune, 1 = naturelle, 2 = marquée
  mouthGain: 1,                       // ouverture de la bouche quand elle parle : 0.6 = discrète, 1 = normale, 1.4 = appuyée
  bustMax: 0.45,                      // agrandissement maximal de la poitrine via les os « Bust » des modèles VRoid (0.45 = +45 %)
};

/* émotion du chat -> poids des expressions VRM (presets du standard VRM) */
const EMO_VRM = {
  neutre: {}, joie: { happy: 0.75 }, rire: { happy: 1, aa: 0.25 }, tristesse: { sad: 0.8 }, colere: { angry: 0.8 },
  surprise: { surprised: 0.85 }, peur: { surprised: 0.45, sad: 0.35 }, degout: { angry: 0.35, sad: 0.25 }, doute: { sad: 0.2, relaxed: 0.15 },
  fatigue: { relaxed: 0.35, blink: 0.4 }, douleur: { sad: 0.5, angry: 0.25, blink: 0.25 }, anxieux: { sad: 0.4, surprised: 0.2 },
  presse: { angry: 0.25 }, bavard: { happy: 0.3 }, gene: { sad: 0.2, happy: 0.15 },
  taquin: { happy: 0.5, blinkLeft: 0.35 }, seduisant: { relaxed: 0.55, happy: 0.2, blink: 0.15 }, desir: { relaxed: 0.6, blink: 0.3, aa: 0.08 },
  plaisir: { relaxed: 0.7, blink: 0.6, aa: 0.25, surprised: 0.1 }, timide: { happy: 0.3, sad: 0.2, blink: 0.1 }, tendre: { relaxed: 0.55, happy: 0.3 },
  boude: { sad: 0.4, angry: 0.3, ou: 0.3 }, provocante: { relaxed: 0.4, happy: 0.3, blinkRight: 0.2 },
};
const VIS = { A: { aa: 1 }, E: { ee: 0.8, aa: 0.2 }, I: { ih: 0.9 }, O: { oh: 1 }, U: { ou: 1 }, EU: { ou: 0.6, ee: 0.3 }, M: {}, F: { ih: 0.25 }, CH: { ou: 0.45 }, T: { ih: 0.3, aa: 0.1 }, S: { ih: 0.35 }, K: { aa: 0.3 }, _: {} };
const MOUTH = ['aa', 'ih', 'ou', 'ee', 'oh'];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const rnd = (a, b) => a + Math.random() * (b - a);

/* ---------- fichiers .vrm gardés dans le navigateur (IndexedDB), un par profil ---------- */
const idb = () => new Promise((ok, ko) => { const r = indexedDB.open('avatarVrm', 1); r.onupgradeneeded = () => r.result.createObjectStore('models'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
async function idbDo(mode, fn) { const db = await idb(); return new Promise((ok, ko) => { const tx = db.transaction('models', mode), rq = fn(tx.objectStore('models')); tx.oncomplete = () => ok(rq && rq.result); tx.onerror = () => ko(tx.error); }); }
const modelGet = (key) => idbDo('readonly', (st) => st.get(key)).catch(() => null);
const modelPut = (key, blob, name) => idbDo('readwrite', (st) => st.put({ blob, name, ts: Date.now() }, key));
const modelDel = (key) => idbDo('readwrite', (st) => st.delete(key));

/* ---------- état ---------- */
let R = null, starting = null, LIFE = true, lookMod = null, LOOK = {}, lastLookRep = null, curKey = null, curSrc = '';

async function resolveModel(profileKey) {                 // profil -> modèle global -> fichier par défaut
  for (const k of [profileKey ? 'p:' + profileKey : null, '_']) {
    if (!k) continue;
    const rec = await modelGet(k);
    if (rec && rec.blob) return { url: URL.createObjectURL(rec.blob), src: k + ':' + rec.ts, name: rec.name, revoke: true };
  }
  return { url: VRM_OPTS.defaultModel, src: 'default', name: VRM_OPTS.defaultModel.split('/').pop(), revoke: false };
}

async function loadVRM(url) {
  const loader = new GLTFLoader(); loader.register((p) => new VRMLoaderPlugin(p));
  const gltf = await loader.loadAsync(url), vrm = gltf.userData.vrm;
  if (!vrm) throw new Error('ce fichier n\'est pas un modèle VRM valide');
  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  if (VRMUtils.combineSkeletons) VRMUtils.combineSkeletons(gltf.scene); else if (VRMUtils.removeUnnecessaryJoints) VRMUtils.removeUnnecessaryJoints(gltf.scene);
  VRMUtils.rotateVRM0(vrm);                               // les anciens VRM 0.x regardent dans l'autre sens
  vrm.scene.traverse((o) => { o.frustumCulled = false; });
  return vrm;
}

function build(stage, vrm) {
  stage.style.position = stage.style.position || 'relative';
  const canvas = document.createElement('canvas'); canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none'; stage.prepend(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(VRM_OPTS.pixelRatioMax, devicePixelRatio || 1)); renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(28, 1, 0.05, 30);
  const key = new THREE.DirectionalLight(0xffffff, Math.PI * 0.9); key.position.set(0.6, 1.6, 2.2); scene.add(key);
  scene.add(new THREE.AmbientLight(0xffffff, 0.9));
  const fit = () => { const w = stage.clientWidth || 300, h = stage.clientHeight || 400; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  const ro = new ResizeObserver(fit); ro.observe(stage); fit();
  const target = new THREE.Object3D(); scene.add(target);
  return { stage, canvas, renderer, scene, camera, fit, ro, target, vrm: null, viewKind: 'buste', emotion: 'neutre', speaking: false, rest: null };
}

function attach(vrm) {
  if (R.vrm) { R.scene.remove(R.vrm.scene); VRMUtils.deepDispose(R.vrm.scene); }
  R.vrm = vrm; R.scene.add(vrm.scene);
  if (vrm.lookAt) vrm.lookAt.target = R.target;
  const H = vrm.humanoid, bone = (n) => H.getNormalizedBoneNode(n);
  R.bone = bone;
  // os de poitrine des modèles VRoid (J_Sec_L_Bust1…) : servent au réglage « poitrine » du persona
  R.bust = []; vrm.scene.traverse((o) => { if (o.isBone && /bust1$|_bust_?1|breast/i.test(o.name)) R.bust.push(o); });
  R.baseScale = vrm.scene.scale.x;
  R.exprNames = new Set(vrm.expressionManager ? Object.keys(vrm.expressionManager.expressionMap || {}) : []);
  R.ew = {};                                              // poids d'expression courants (lissés)
  view(R.viewKind);
}

/* ---------- cadrage (Corps / Buste / Visage) ---------- */
function view(kind = 'buste') {
  if (!R || !R.vrm) return;
  R.viewKind = kind;
  R.vrm.scene.updateMatrixWorld(true);
  const head = R.bone('head').getWorldPosition(new THREE.Vector3()), hips = R.bone('hips').getWorldPosition(new THREE.Vector3());
  const tall = head.y + 0.12;                             // hauteur approximative du personnage
  let look, dist;
  if (kind === 'visage') { look = new THREE.Vector3(head.x, head.y + 0.03, head.z); dist = 0.75; }
  else if (kind === 'corps') { look = new THREE.Vector3(hips.x, tall * 0.52, hips.z); dist = tall * 2.2; }
  else { look = new THREE.Vector3(head.x, head.y - 0.16, head.z); dist = 1.45; }
  const aspectK = clamp(0.75 / (R.camera.aspect || 0.75), 0.8, 1.8);   // écran étroit (téléphone) : on recule un peu
  R.camera.position.set(look.x, look.y + (kind === 'corps' ? 0.1 : 0.03), look.z + dist * aspectK);
  R.camera.lookAt(look);
}

/* ---------- apparence d'après le persona ---------- */
async function applyLookVRM(look) {
  if (!R || !R.vrm) return null;
  try { lookMod = lookMod || await import('./avatar-look.js'); } catch (e) { return null; }
  const fake = { THREE, root: R.vrm.scene, _skin: null, names: [], manual: {} };
  const { body, height, ...colors } = look || {};
  const rep = lookMod.applyLook(fake, colors);
  // MToon : la couleur d'ombre a sa propre texture / teinte ; on l'aligne sur la nouvelle couleur
  R.vrm.scene.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (!m || !m.isMToonMaterial && !('shadeColorFactor' in m)) continue;
      const u = m.userData, L = u._look, sh = u._vrmShade = u._vrmShade || { tex: m.shadeMultiplyTexture || null, col: m.shadeColorFactor ? m.shadeColorFactor.clone() : null };
      const painted = L && L.st && m.map === L.st.tx;
      if (painted) {                                     // cheveux, sourcils, yeux recolorés : l'ombre reprend la texture recolorée
        if (sh.tex) m.shadeMultiplyTexture = m.map;
        if (sh.col) { const g = 0.299 * sh.col.r + 0.587 * sh.col.g + 0.114 * sh.col.b; m.shadeColorFactor.setRGB(g, g, g); }
      } else {
        if (sh.tex) m.shadeMultiplyTexture = sh.tex;
        if (sh.col) m.shadeColorFactor.copy(sh.col);
        const tone = colors.skin && lookMod.SKIN_TONES[colors.skin];
        if (tone && sh.col && /skin|peau|body|face_00|face(?!mouth|eyeline|brow)/i.test(m.name || '')) m.shadeColorFactor.setRGB(sh.col.r * tone[0], sh.col.g * tone[1], sh.col.b * tone[2]);
      }
      m.needsUpdate = true;
    }
  });
  // corps : poitrine (os VRoid) et taille ; les autres formes n'existent pas dans un VRM standard
  rep.corps = rep.corps || []; rep.absent = (rep.absent || []).filter((x) => !['cheveux', 'yeux', 'peau'].includes(x) || colors[{ cheveux: 'hair', yeux: 'eyes', peau: 'skin' }[x]]);
  const bust = (body && body.bust) || 0;
  R.bustScale = 1 + clamp(bust, 0, 1) * VRM_OPTS.bustMax - ((body && body.slim) || 0) * 0.12;
  if (bust && R.bust.length) rep.corps.push('poitrine (os ' + R.bust.length + ')'); else if (bust) rep.absent.push('poitrine');
  for (const k of Object.keys(body || {})) if (!['bust', 'slim'].includes(k) && body[k] > 0) rep.absent.push(k);
  R.vrm.scene.scale.setScalar(R.baseScale * (height || 1));
  view(R.viewKind);
  lastLookRep = rep;
  return rep;
}

/* ---------- voix (même contrat que avatar.js : position(), amp(), fin, stop()) ---------- */
let actx = null;
function fromAudio(el) {
  actx = actx || new (window.AudioContext || window.webkitAudioContext)();
  if (!el._an) {
    el._srcNode = actx.createMediaElementSource(el);
    el._an = actx.createAnalyser(); el._an.fftSize = 512; el._buf = new Uint8Array(el._an.fftSize);
    el._srcNode.connect(el._an); el._an.connect(actx.destination);
  }
  const an = el._an, buf = el._buf; let sm = 0;
  const fin = new Promise((ok) => { const done = () => { ['ended', 'pause', 'error'].forEach((e) => el.removeEventListener(e, done)); ok(); }; ['ended', 'pause', 'error'].forEach((e) => el.addEventListener(e, done)); });
  return {
    fin, position: () => (el.duration > 0 ? el.currentTime / el.duration : 0),
    amp: () => { an.getByteTimeDomainData(buf); let s = 0; for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; s += v * v; } sm += (Math.min(1, Math.sqrt(s / buf.length) * 4.5) - sm) * 0.5; return sm; },
    stop: () => { try { el.pause(); } catch (e) {} },
  };
}
const S = { VQ: [], charPos: 0, cps: 14, lastB: null, ext: null, n: 0 };
const hasTTS = typeof speechSynthesis !== 'undefined';
function frVoice() { if (!hasTTS) return null; const v = speechSynthesis.getVoices(); return v.find((x) => /^fr/i.test(x.lang) && /female|femme|amélie|audrey|marie|julie|denise|google/i.test(x.name)) || v.find((x) => /^fr/i.test(x.lang)) || null; }
function say(text, opt = {}) {
  return new Promise((resolve) => {
    const txt = String(text || '').trim(); if (!txt || !R) return resolve();
    S.VQ = visemes(txt); S.charPos = 0; S.cps = 14; S.lastB = null; S.n = txt.length;
    const end = () => { R && (R.speaking = false); S.ext = null; resolve(); };
    if (opt.voice) { S.ext = opt.voice; R.speaking = true; Promise.resolve(opt.voice.fin).then(end, end); return; }
    if (!hasTTS) { R.speaking = true; setTimeout(end, Math.min(20000, txt.length / S.cps * 1000)); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(txt); u.lang = 'fr-FR'; const v = frVoice(); if (v) u.voice = v;
    u.onstart = () => { R && (R.speaking = true); }; u.onend = u.onerror = end;
    u.onboundary = (e) => { const now = performance.now(); if (S.lastB && e.charIndex > S.lastB.i && now > S.lastB.t) S.cps = clamp((e.charIndex - S.lastB.i) / ((now - S.lastB.t) / 1000), 5, 40); S.charPos = e.charIndex; S.lastB = { i: e.charIndex, t: now }; };
    speechSynthesis.speak(u);
  });
}

/* ---------- animation ---------- */
const L = { nextBlink: 1.5, blinkT0: -9, blinkDur: 0.18, sacc: new THREE.Vector2(), saccGoal: new THREE.Vector2(), nextSacc: 0.5, phase: 0 };
function blinkValue(t) { const x = (t - L.blinkT0) / L.blinkDur; if (x < 0 || x > 1) return 0; return x < 0.4 ? x / 0.4 : 1 - (x - 0.4) / 0.6; }
function tick(t, dt) {
  const vrm = R.vrm; if (!vrm) return;
  const E = EMOTIONS[R.emotion] || EMOTIONS.neutre || {}, map = EMO_VRM[R.emotion] || {}, em = vrm.expressionManager, b = R.bone;
  const k = 1 - Math.exp(-dt * 6), km = 1 - Math.exp(-dt * 18);

  // --- lèvres : voyelle courante × volume ---
  let mouth = {};
  if (R.speaking) {
    if (S.ext) { S.charPos = clamp(S.ext.position(), 0, 1) * S.n; } else S.charPos += dt * S.cps;
    const v = S.VQ[Math.floor(S.charPos)] || '_', g = (S.ext && S.ext.amp ? 0.15 + 0.95 * S.ext.amp() : 0.55 + 0.3 * Math.abs(Math.sin(t * 11))) * VRM_OPTS.mouthGain;
    for (const [n, w] of Object.entries(VIS[v] || {})) mouth[n] = clamp(w * g, 0, 1);
    if (!S.ext && S.charPos > S.VQ.length + 2 && !hasTTS) R.speaking = false;
  }
  // --- clignements ---
  if (LIFE && t > L.nextBlink) { L.blinkT0 = t; L.blinkDur = rnd(0.14, 0.22); L.nextBlink = t + rnd(...VRM_OPTS.blinkEvery) / ((E.blink || 1)); }
  const bv = LIFE ? blinkValue(t) : 0;
  // --- expressions : émotion + bouche + clignement ---
  if (em) {
    const want = {};
    for (const [n, w] of Object.entries(map)) want[n] = (R.speaking && MOUTH.includes(n)) ? w * 0.3 : w;
    for (const n of MOUTH) want[n] = Math.max(want[n] || 0, mouth[n] || 0);
    want.blink = Math.max(want.blink || 0, bv);
    for (const n of R.exprNames) {
      const goal = want[n] || 0, cur = R.ew[n] || 0, kk = MOUTH.includes(n) ? km : n === 'blink' ? 1 : k;
      R.ew[n] = cur + (goal - cur) * kk;
      em.setValue(n, R.ew[n]);
    }
  }
  // --- pose de repos : bras le long du corps, respiration, balancement, tête ---
  const set = (n, x, y, z) => { const o = b(n); if (o) o.rotation.set(x, y, z); };
  const A = VRM_OPTS.armsDown, br = LIFE ? VRM_OPTS.breath : 0;
  L.phase = (L.phase + dt * (R.speaking ? 0.27 : 0.22)) % 1;
  const w = L.phase < 0.4 ? Math.sin(L.phase / 0.4 * Math.PI / 2) : Math.cos((L.phase - 0.4) / 0.6 * Math.PI / 2);
  const sway = LIFE ? 1 : 0;
  set('hips', 0, Math.sin(t * 0.29) * 0.02 * sway, Math.sin(t * 0.37 + 1.3) * 0.012 * sway);
  set('spine', -w * 0.008 * br, 0, -Math.sin(t * 0.37 + 1.3) * 0.008 * sway);
  set('chest', -w * 0.018 * br, 0, 0);
  set('upperChest', -w * 0.012 * br, 0, 0);
  set('leftShoulder', 0, 0, w * 0.02 * br); set('rightShoulder', 0, 0, -w * 0.02 * br);
  set('leftUpperArm', 0.05, 0, -A + Math.sin(t * 0.5) * 0.015 * sway); set('rightUpperArm', 0.05, 0, A - Math.sin(t * 0.5 + 1) * 0.015 * sway);
  set('leftLowerArm', 0, -VRM_OPTS.elbowBend, 0); set('rightLowerArm', 0, VRM_OPTS.elbowBend, 0);
  set('leftHand', 0, 0, -0.1); set('rightHand', 0, 0, 0.1);
  const hd = E.head || [0, 0, 0], talk = R.speaking ? Math.sin(t * 5.5) * 0.025 : 0;
  R.headS = R.headS || [0, 0, 0]; for (let i = 0; i < 3; i++) R.headS[i] += (hd[i] - R.headS[i]) * k;
  const nx = sway * (Math.sin(t * 0.71 + 1) + 0.6 * Math.sin(t * 1.7)) * 0.01, ny = sway * (Math.sin(t * 0.53) + 0.6 * Math.sin(t * 1.31 + 2)) * 0.012;
  set('neck', R.headS[0] * 0.4 - w * 0.004 * br, R.headS[1] * 0.4, R.headS[2] * 0.4);
  set('head', R.headS[0] * 0.6 + nx + talk, R.headS[1] * 0.6 + ny, R.headS[2] * 0.6 + Math.sin(t * 0.43) * 0.006 * sway);
  for (const o of R.bust) o.scale.setScalar(R.bustScale || 1);
  // --- regard : vers la caméra, avec de petits sauts naturels ---
  if (LIFE && t > L.nextSacc) { L.saccGoal.set(rnd(-0.04, 0.04), rnd(-0.03, 0.03)); L.nextSacc = t + rnd(0.4, 1.4); }
  L.sacc.lerp(LIFE ? L.saccGoal : new THREE.Vector2(), 1 - Math.exp(-dt * 14));
  R.target.position.copy(R.camera.position).add(new THREE.Vector3(L.sacc.x, L.sacc.y, 0));
  vrm.update(dt);
}

/* ---------- API publique (identique à AvatarRP) ---------- */
export const AvatarVRM = {
  kind: 'vrm', EMOTIONS, detect, version: 3, VRM_OPTS,
  get ready() { return !!(R && R.vrm); },
  get api() { return R; },
  get missing() { return []; },
  async start(stage, o = {}) {
    if (R && R.vrm) return R;
    if (starting) return starting;
    starting = (async () => {
      curKey = o.profile ?? curKey;
      const src = o.url ? { url: o.url, src: 'url:' + o.url, revoke: false } : await resolveModel(curKey);
      let vrm;
      try { vrm = await loadVRM(src.url); }
      catch (e) { if (src.src === 'default') throw new Error('modèle VRM introuvable (' + VRM_OPTS.defaultModel + ') : ' + (e.message || e)); console.warn('[VRM] modèle choisi illisible, retour au modèle par défaut :', e); vrm = await loadVRM(VRM_OPTS.defaultModel); src.src = 'default'; }
      finally { if (src.revoke) URL.revokeObjectURL(src.url); }
      R = build(stage, null); attach(vrm); curSrc = src.src; R.modelName = src.name || '';
      const clock = new THREE.Clock(); let t = 0;
      R.renderer.setAnimationLoop(() => { const dt = Math.min(0.05, clock.getDelta()); t += dt; try { tick(t, dt); } catch (e) { console.error('[VRM]', e); } R.renderer.render(R.scene, R.camera); });
      if (Object.keys(LOOK).length) await applyLookVRM(LOOK);
      return R;
    })();
    try { return await starting; } finally { starting = null; }
  },
  /* modèle propre à un profil : recharge seulement si le fichier change */
  async useModelFor(profileKey) {
    curKey = profileKey || '';
    if (!R) return false;
    const src = await resolveModel(curKey);
    if (src.src === curSrc) { if (src.revoke) URL.revokeObjectURL(src.url); return false; }
    try { const vrm = await loadVRM(src.url); attach(vrm); curSrc = src.src; R.modelName = src.name || ''; if (Object.keys(LOOK).length) await applyLookVRM(LOOK); return true; }
    finally { if (src.revoke) URL.revokeObjectURL(src.url); }
  },
  async setModelFile(file, profileKey) {                 // profileKey vide = modèle par défaut de tous les profils
    await modelPut(profileKey ? 'p:' + profileKey : '_', file, file.name);
    curSrc = ''; return this.useModelFor(curKey);
  },
  async clearModelFile(profileKey) { await modelDel(profileKey ? 'p:' + profileKey : '_'); curSrc = ''; return this.useModelFor(curKey); },
  async modelInfo(profileKey) { const own = await modelGet('p:' + (profileKey || '')), glob = await modelGet('_'); return { profil: own ? own.name : '', global: glob ? glob.name : '', actuel: R ? R.modelName : '' }; },
  react(text, o = {}) { const e = detect(text, o.mood); if (R) R.emotion = e; return e; },
  setEmotion(e) { if (R && EMOTIONS[e]) R.emotion = e; },
  say(text, o = {}) { return R ? say(text, o) : Promise.resolve(); },
  sayVoice(text, voice) { return R ? say(text, { voice }) : Promise.resolve(); },
  async sayAudio(el, text) {
    if (!R) return;
    if (actx && actx.state === 'suspended') await actx.resume();
    const ctl = fromAudio(el), p = say(text, { voice: ctl });
    try { await el.play(); } catch (e) { console.warn('[VRM] lecture audio bloquée', e); ctl.stop(); }
    return p;
  },
  setLook(look) {                                         // même format que AvatarRP.setLook ; renvoie un rapport (promesse)
    LOOK = look || {};
    return R && R.vrm ? applyLookVRM(LOOK) : null;
  },
  get lookReport() { return lastLookRep; },
  inspect() {
    if (!R || !R.vrm) return null;
    const rows = []; R.vrm.scene.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) rows.push({ maillage: o.name, materiau: m.name, type: m.type, texture: !!m.map }); });
    return { materiaux: rows, reconnus: lastLookRep, morphs: [...R.exprNames], os_poitrine: R.bust.map((b) => b.name), meta: R.vrm.meta };
  },
  get life() { return LIFE; }, set life(v) { LIFE = !!v; },
  setLifeIntensity(x) { VRM_OPTS.breath = clamp(+x || 0, 0, 2); },
  stop() { if (hasTTS) speechSynthesis.cancel(); if (S.ext && S.ext.stop) { try { S.ext.stop(); } catch (e) {} } S.ext = null; if (R) R.speaking = false; },
  view(kind) { view(kind); },
  resize() { if (R) { R.fit(); view(R.viewKind); } },
  dispose() {
    if (!R) return;
    this.stop(); R.renderer.setAnimationLoop(null); R.ro.disconnect();
    if (R.vrm) { R.scene.remove(R.vrm.scene); VRMUtils.deepDispose(R.vrm.scene); }
    R.renderer.dispose(); R.canvas.remove(); R = null; curSrc = '';
  },
};
export default AvatarVRM;
