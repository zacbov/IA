/* avatar-rp.js — l'avatar 3D (la femme) pour le chat de jeu de rôle.
   - expressions de jeu de rôle (taquin, séduisant, désir, plaisir, timide, rire, tendre, boude…) ajoutées à celles d'avatar.js ;
   - detect() : texte de la réponse + humeur de la fiche de scène -> expression ;
   - voix : voix du navigateur (A.say), voix locale Piper et ElevenLabs (lèvres calées sur le son). */
import { createAvatar, EMOTIONS, guessEmotion } from './avatar.js';

const B2 = (n, v) => ({ [n + '_Left']: v, [n + '_Right']: v });

/* ---------- expressions : poids des 32 formes du visage + inclinaison de la tête [haut/bas, gauche/droite, côté] ---------- */
Object.assign(EMOTIONS, {
  taquin:     { face: { Smile_Left: .75, Smile_Right: .25, Squint_Left: .3, BrowsUp_Right: .5, MouthNarrow_Right: .2 }, gesture: 'repos', head: [-0.02, 0.1, 0.09] },
  seduisant:  { face: { ...B2('Smile', .32), ...B2('Squint', .2), ...B2('Blink', .2), ...B2('BrowsUp', .1), Jaw_Down: .06 }, gesture: 'repos', head: [0.04, 0.06, 0.1] },
  desir:      { face: { ...B2('Blink', .35), ...B2('Smile', .12), ...B2('BrowsIn', .12), Jaw_Down: .13, MouthOpen: .08, ...B2('UpperLipUp', .1) }, gesture: 'repos', head: [0.02, 0.05, 0.1] },
  plaisir:    { face: { ...B2('Blink', .75), ...B2('BrowsIn', .45), ...B2('BrowsUp', .25), Jaw_Down: .28, MouthOpen: .32, ...B2('Smile', .08) }, gesture: 'repos', head: [-0.14, 0, 0.03] },
  timide:     { face: { ...B2('Smile', .25), ...B2('BrowsIn', .3), ...B2('BrowsUp', .12), ...B2('Blink', .1) }, gesture: 'protege', head: [0.14, 0.14, 0.05] },
  rire:       { face: { ...B2('Smile', 1), ...B2('Squint', .55), Jaw_Down: .3, MouthOpen: .25, ...B2('CheekPuff', .1) }, gesture: 'ouvert', head: [-0.1, 0, 0.04] },
  tendre:     { face: { ...B2('Smile', .45), ...B2('Squint', .2), ...B2('BrowsUp', .12), ...B2('Blink', .12) }, gesture: 'poitrine', head: [0.04, 0, 0.08] },
  boude:      { face: { ...B2('Frown', .35), LowerLipOut: .55, ...B2('BrowsIn', .2), ...B2('BrowsUp', .1) }, gesture: 'repos', head: [0.08, 0.12, 0] },
  provocante: { face: { Smile_Left: .55, Smile_Right: .15, ...B2('Squint', .2), BrowsDown_Left: .25, ...B2('Blink', .1) }, gesture: 'repos', head: [-0.06, -0.06, 0.05] },
});
/* Les expressions venues de l'outil de santé étaient trop appuyées ici, et leurs gestes (main sur le ventre,
   regarder sa montre, se protéger) n'ont plus de sens dans une scène intime : on les adoucit et on remet des
   gestes neutres. PARAMÈTRE MODIFIABLE : RP_SOFT = à quel point on les atténue (1 = telles quelles, 0 = visage neutre). */
const RP_SOFT = 0.55;
for (const [n, g] of [['douleur', 'repos'], ['fatigue', 'repos'], ['anxieux', 'repos'], ['peur', 'repos'], ['tristesse', 'repos'],
  ['colere', 'repos'], ['degout', 'repos'], ['doute', 'reflexion'], ['gene', 'repos'], ['presse', 'repos'], ['bavard', 'repos'], ['surprise', 'ouvert']]) {
  const E = EMOTIONS[n]; if (!E) continue;
  const face = {}; for (const k in E.face) face[k] = +(E.face[k] * RP_SOFT).toFixed(3);
  EMOTIONS[n] = { ...E, face, gesture: g, jitter: 0, head: (E.head || [0, 0, 0]).map((x) => x * RP_SOFT) };
}

/* ---------- du texte à l'expression ---------- */
const RULES = [
  ['plaisir',    /g[ée]mi|soupir(e|s)? de plaisir|jouis|orgasm|haletan|hal[èe]te|frisson(s)? de plaisir|plus fort|ahh+|mmh+|ohh+|ne t['’]arr[êe]te pas/i],
  ['rire',       /\brit\b|\brire\b|[ée]clate de rire|pouffe|haha|hihi|glouss/i],
  ['colere',     /fur(ie|ieuse|ieux)|col[èe]re|en rage|hurle|\bcrie\b|claque la porte/i],
  ['timide',     /rougi|g[êe]n[ée]e?\b|timide|baisse les yeux|d[ée]tourne le regard|b[ée]gaie|h[ée]site/i],
  ['taquin',     /sourire en coin|sourire narquois|malicieu|taquin|clin d['’][œo]eil|esp[ièi]gle|provoc|d[ée]fie|d[ée]fi\b/i],
  ['desir',      /d[ée]sir|envie de toi|br[ûu]l|chaleur monte|mord(s)? (sa|ma|la) l[èe]vre|se mord|regard (br[ûu]lant|intense|ardent)|l[èe]vres entrouvertes|souffle chaud|frissonne/i],
  ['tendre',     /tendre|douce(ment)?|caresse|c[âa]lin|blottit|serre contre|affection|front contre/i],
  ['boude',      /boude|\bmoue\b|croise les bras|vex[ée]e?\b/i],
  ['seduisant',  /s[ée]duis|sensuel|lascive|ondule|se rapproche|s['’]approche|se penche vers|effleure/i],
];
const MOODS = [
  [/aroused|passion|lust|heated|horny|intense/i, 'desir'],
  [/play|tease|flirt|cheeky|mischiev/i, 'taquin'],
  [/tender|loving|gentle|affection|warm/i, 'tendre'],
  [/shy|embarrass|nervous|bashful/i, 'timide'],
  [/angry|furious|irritat/i, 'colere'],
  [/sad|melanchol|tearful/i, 'tristesse'],
  [/seduct|sensual|sultry|alluring/i, 'seduisant'],
  [/sulk|pout/i, 'boude'],
  [/afraid|scared|anxious|fear|tense/i, 'peur'],
  [/surpris|shock/i, 'surprise'],
  [/happy|cheerful|joy|excited/i, 'joie'],
];
export function detect(text, mood = '') {
  const t = String(text || '');
  for (const [name, re] of RULES) if (re.test(t)) return name;
  // repli sur la détection d'avatar.js, mais seulement pour ce qui a du sens dans une scène intime
  const base = guessEmotion(t, '');
  if (['joie', 'surprise', 'tristesse', 'peur', 'colere'].includes(base) && EMOTIONS[base]) return base;
  const m = String(mood || '');
  for (const [re, name] of MOODS) if (re.test(m) && EMOTIONS[name]) return name;
  return 'neutre';
}

/* ---------- l'avatar ---------- */
let A = null, starting = null, actx = null, LIFE = null, LOOK = {}, POSE = null, PARTNER = null, PARTNER2 = null, JIGGLE = null, ANAT = null, LEGS = 'auto';
let FLUID = null, REND = null, SHAPE = null;
let CAST = { mode: 'man', desc: '' }, PMODEL = 'homme';   // partenaires (profil) et modèle choisi pour les hommes

/* ---------- [Humanoit] modèle .glb personnel, gardé dans ce navigateur (IndexedDB) : jamais publié sur le site ----------
   PARAMÈTRES MODIFIABLES : fichiers essayés dans l'ordre quand aucun modèle n'est enregistré dans le navigateur. */
// Noms acceptés pour « Mon modèle .glb (Humanoit) » : le premier trouvé est chargé. Ajoute le tien ici si tu le nommes autrement.
export const MODEL_FILES = { perfect: ['avatar/perfect.glb'],
  petite: ['avatar/petite.glb', 'avatar/humanoit.glb', 'avatar/mon-modele.glb', 'avatar/femme-humanoit.glb', 'avatar/modele.glb'],
  glb: ['avatar/femme.glb', 'avatar/femme_base.glb'], partner: ['avatar/homme.glb', 'avatar/man.glb'] };
const idb = () => new Promise((ok, ko) => { const r = indexedDB.open('avatarGlb', 1); r.onupgradeneeded = () => r.result.createObjectStore('models'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
async function idbDo(mode, fn) { const db = await idb(); return new Promise((ok, ko) => { const tx = db.transaction('models', mode), rq = fn(tx.objectStore('models')); tx.oncomplete = () => ok(rq && rq.result); tx.onerror = () => ko(tx.error); }); }
const modelGet = (key) => idbDo('readonly', (st) => st.get(key)).catch(() => null);
const modelPut = (key, blob, name) => idbDo('readwrite', (st) => st.put({ blob, name, ts: Date.now() }, key));
const modelDel = (key) => idbDo('readwrite', (st) => st.delete(key));
let modelUrl = null;

/* Modules facultatifs, chargés à part : si un fichier manque (ou est resté en cache), l'avatar démarre quand même, sans cette fonction.
   - avatar-life.js : vie au repos (clignements, regard, respiration, micro-mouvements)
   - avatar-look.js : apparence d'après le persona (cheveux, yeux, teint, corps) */
let installLife = null, applyLook = null, inspectLook = null, installPose = null, installPartner = null, installJiggle = null, installAnatomy = null, installFluid = null, installRender = null, installShape = null, extrasLoading = null;
const extrasMissing = [];
function loadExtras() {
  if (!extrasLoading) extrasLoading = (async () => {
    try { ({ installLife } = await import('./avatar-life.js')); } catch (e) { extrasMissing.push('avatar-life.js'); console.warn('[Avatar] vie au repos indisponible (avatar-life.js) :', e); }
    try { ({ applyLook, inspect: inspectLook } = await import('./avatar-look.js')); } catch (e) { extrasMissing.push('avatar-look.js'); console.warn('[Avatar] apparence indisponible (avatar-look.js) :', e); }
    // [Humanoit] poses du corps entier (#14), partenaire (#15), rythme (#17, dans avatar-pose.js), rebond (#18)
    try { ({ installPose } = await import('./avatar-pose.js')); } catch (e) { extrasMissing.push('avatar-pose.js'); console.warn('[Avatar] poses indisponibles (avatar-pose.js) :', e); }
    try { ({ installPartner } = await import('./avatar-partner.js')); } catch (e) { extrasMissing.push('avatar-partner.js'); console.warn('[Avatar] partenaire indisponible (avatar-partner.js) :', e); }
    try { ({ installAnatomy } = await import('./avatar-anatomy.js')); } catch (e) { extrasMissing.push('avatar-anatomy.js'); console.warn('[Avatar] détails intimes indisponibles (avatar-anatomy.js) :', e); }
    try { ({ installJiggle } = await import('./avatar-jiggle.js')); } catch (e) { extrasMissing.push('avatar-jiggle.js'); console.warn('[Avatar] rebond indisponible (avatar-jiggle.js) :', e); }
    try { ({ installFluid } = await import('./avatar-fluid.js')); } catch (e) { extrasMissing.push('avatar-fluid.js'); console.warn('[Avatar] fluide indisponible (avatar-fluid.js) :', e); }
    try { ({ installRender } = await import('./avatar-render.js')); } catch (e) { extrasMissing.push('avatar-render.js'); console.warn('[Avatar] rendu avancé indisponible (avatar-render.js) :', e); }
    try { ({ installShape } = await import('./avatar-shape.js')); } catch (e) { extrasMissing.push('avatar-shape.js'); console.warn('[Avatar] morphologie indisponible (avatar-shape.js) :', e); }
  })();
  return extrasLoading;
}

async function start(stage, o = {}) {
  if (A) return A;
  if (starting) return starting;
  starting = (async () => {
    let sources = [o.glb || 'avatar/femme.glb', o.fallback || 'avatar/femme_base.glb'];
    if (!o.glb && (o.kind === 'petite' || o.kind === 'perfect')) {   // modèle Humanoit : d'abord celui enregistré dans le navigateur, puis le fichier local, puis la femme d'origine
      const rec = await modelGet('_');
      if (modelUrl) { URL.revokeObjectURL(modelUrl); modelUrl = null; }
      if (rec && rec.blob) modelUrl = URL.createObjectURL(rec.blob);
      const first = o.kind === 'perfect' ? MODEL_FILES.perfect : MODEL_FILES.petite;
      const second = o.kind === 'perfect' ? MODEL_FILES.petite : MODEL_FILES.perfect;
      sources = [modelUrl, ...first, ...second, ...MODEL_FILES.glb].filter(Boolean);
    }
    let err = null;
    for (const glb of sources) {
      try {
        // pas de décor ni d'objet : la femme seule
        A = await createAvatar(stage, { glb, background: null, tensio: null, draco: o.draco || 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/', view: o.view || 'buste', interactive: false });
        A.glbUsed = glb; err = null; break;
      } catch (e) { err = e; console.warn('[Avatar] chargement impossible :', glb, e); }
    }
    if (!A) throw err || new Error('avatar indisponible');
    await loadExtras();
    A.nu(true);                                  // sans vêtement (les couches restent dans le fichier mais cachées)
    A.emotion = 'neutre';
    // ordre des modules (api.extras) : pose du corps -> vie au repos -> partenaire -> rebond (lit la pose finale)
    try { POSE = installPose ? installPose(A, { auto: o.poseAuto !== false, motion: o.motion ?? 0.5, view: o.view || 'buste' }) : null; } catch (e) { POSE = null; console.warn('[Avatar] poses non installées :', e); }
    try { LIFE = installLife ? installLife(A, EMOTIONS, { enabled: o.life !== false }) : null; } catch (e) { LIFE = null; console.warn('[Avatar] vie au repos non installée :', e); }   // désactivable : AvatarRP.life = false
    try { PARTNER = installPartner && POSE ? installPartner(A, POSE, o.partner || {}) : null; } catch (e) { PARTNER = null; console.warn('[Avatar] partenaire non installé :', e); }
    if (PARTNER) applyCast();   // homme réaliste en arrière-plan : le mannequin s'affiche en attendant
    // détails intimes + vêtements gardés : pour le modèle Humanoit (squelette Unreal) ; o.anatomy = true pour les autres modèles
    // nu = pas de vêtements dans le modèle : on peut peindre les détails intimes (Humanoit, Perfect…)
    const nudeBody = !!(A.rig.ue || (A.rig.body && !A.rig.meshes.some((m) => /shirt|pant|dress|jean|top|boot|skirt|denim/i.test(m.name || ''))));
    try { ANAT = installAnatomy && (nudeBody || o.anatomy) ? installAnatomy(A, typeof o.anatomy === 'object' ? o.anatomy : {}) : null; if (ANAT) { ANAT.legs = LEGS; ANAT.setPersona(personaIntimate(LOOK)); } } catch (e) { ANAT = null; console.warn('[Avatar] détails intimes non installés :', e); }
    try { JIGGLE = installJiggle ? installJiggle(A, o.jiggle || {}) : null; } catch (e) { JIGGLE = null; console.warn('[Avatar] rebond non installé :', e); }
    try { FLUID = installFluid ? installFluid(A, POSE, o.fluid || {}) : null; } catch (e) { FLUID = null; console.warn('[Avatar] fluide non installé :', e); }
    try { SHAPE = installShape ? installShape(A, JIGGLE, o.shape || {}) : null; applyShape(); } catch (e) { SHAPE = null; console.warn('[Avatar] morphologie non installée :', e); }
    // rendu avancé en dernier : il règle les matières de tous les maillages déjà posés (y compris le partenaire et le lit)
    try { REND = installRender ? await installRender(A, { quality: o.quality || localStorage.getItem('avatarQuality') || 'auto', ...(o.render || {}) }) : null; } catch (e) { REND = null; console.warn('[Avatar] rendu avancé non installé :', e); }   // modèle sans corps détectable : pas de rebond
    try { if (applyLook && Object.keys(LOOK).length) A.lookReport = applyLook(A, LOOK); } catch (e) { console.warn('[Avatar] apparence non appliquée :', e); }   // apparence mémorisée avant l'ouverture du panneau
    return A;
  })();
  try { return await starting; } finally { starting = null; }
}

function applyShape() {                                                                // morphologie du persona (poitrine, hanches, rondeur, taille)
  if (!SHAPE) return null;
  try { return SHAPE.set(LOOK.body || {}, LOOK.height || 1); } catch (e) { console.warn('[Avatar] morphologie :', e); return null; }
}
/* ---------- partenaires selon le profil : 1 homme, 1 ou 2 femmes à pénis, 2 hommes, 1 homme + 1 femme à pénis ----------
   Homme : modèle réaliste (ou mannequin) ; femme à pénis : copie du corps de la femme. Le 2e partenaire se place devant son visage
   (ou derrière elle), d'après la position du 1er. */
const CAST_KINDS = { man: ['homme'], futa: ['femme'], futa2: ['femme', 'femme'], men2: ['homme', 'homme'], manfuta: ['homme', 'femme'] };
async function kindFor(P, kind, first) {
  if (!P) return;
  if (kind === 'femme') { if (P.model !== 'femme') { try { await P.useHerClone(CAST.desc); } catch (e) { console.warn('[Avatar] femme à pénis :', e); } } return; }
  if (PMODEL === 'mannequin') { if (P.model !== 'mannequin') P.useMannequin(); return; }
  if (P.model !== 'homme') { if (first) await loadPartnerModel(); else await loadModelInto(P); }
}
async function loadModelInto(P) {
  const rec = await modelGet('partner'), urls = [rec && rec.blob ? URL.createObjectURL(rec.blob) : null, ...MODEL_FILES.partner].filter(Boolean);
  for (const u of urls) { try { await P.loadModel(u); return u; } catch (e) {} }
  return null;
}
let castChain = Promise.resolve();
function applyCast() { return (castChain = castChain.then(applyCastNow, applyCastNow)); }   // une mise à jour à la fois
async function applyCastNow() {
  if (!PARTNER || !A) return;
  const kinds = CAST_KINDS[CAST.mode] || CAST_KINDS.man;
  PARTNER.force = kinds[0] === 'femme';                       // la fiche dit « deux femmes » : le partenaire reste visible
  await kindFor(PARTNER, kinds[0], true);
  if (kinds[1]) {
    if (!PARTNER2 && installPartner) { try { PARTNER2 = installPartner(A, POSE, { role: 'second', bed: false, first: PARTNER }); } catch (e) { PARTNER2 = null; } }
    if (PARTNER2) { PARTNER2.force = true; await kindFor(PARTNER2, kinds[1], false); PARTNER2.setSecondFor(PARTNER.scene); }
  } else if (PARTNER2) { PARTNER2.dispose(); PARTNER2 = null; }
}
/* homme réaliste : d'abord celui enregistré dans le navigateur, puis avatar/homme.glb ; sinon le mannequin reste */
let partnerLoading = null;
function loadPartnerModel() {
  if (!PARTNER) return Promise.resolve(null);
  if (partnerLoading) return partnerLoading;
  return (partnerLoading = (async () => {
    const rec = await modelGet('partner'), urls = [rec && rec.blob ? URL.createObjectURL(rec.blob) : null, ...MODEL_FILES.partner].filter(Boolean);
    for (const u of urls) { try { if (!PARTNER) return null; await PARTNER.loadModel(u); return u; } catch (e) { console.info('[Avatar] partenaire réaliste non chargé (' + u + ') :', e && e.message || e); } }
    return null;
  })().finally(() => { partnerLoading = null; }));
}
const personaIntimate = (look = {}) => ({ ...(look.intimate || {}), hair: look.hair, legs: look.legs });

/* contrôleur de voix à partir d'un <audio> (ElevenLabs) : position() dans le texte, amp() = volume réel */
function fromAudio(el) {
  actx = actx || new (window.AudioContext || window.webkitAudioContext)();
  if (!el._an) {
    el._srcNode = actx.createMediaElementSource(el);
    el._an = actx.createAnalyser(); el._an.fftSize = 512; el._buf = new Uint8Array(el._an.fftSize);
    el._srcNode.connect(el._an); el._an.connect(actx.destination);
  }
  const an = el._an, buf = el._buf; let sm = 0;
  const fin = new Promise((ok) => {
    const done = () => { ['ended', 'pause', 'error'].forEach((e) => el.removeEventListener(e, done)); ok(); };
    ['ended', 'pause', 'error'].forEach((e) => el.addEventListener(e, done));
  });
  return {
    fin,
    position: () => (el.duration > 0 ? el.currentTime / el.duration : 0),
    amp: () => { an.getByteTimeDomainData(buf); let s = 0; for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; s += v * v; } sm += (Math.min(1, Math.sqrt(s / buf.length) * 4.5) - sm) * 0.5; return sm; },
    stop: () => { try { el.pause(); } catch (e) {} },
  };
}

export const AvatarRP = {
  EMOTIONS, detect,
  get ready() { return !!A; },
  get api() { return A; },
  start,
  react(text, o = {}) {                          // choisit l'expression d'après la réponse et l'humeur de la scène
    const e = detect(text, o.mood);
    if (A) A.emotion = e;
    return e;
  },
  setEmotion(e) { if (A && EMOTIONS[e]) A.emotion = e; },
  say(text, o = {}) { return A ? A.say(text, o) : Promise.resolve(); },                // voix du navigateur (A.say gère les lèvres)
  sayVoice(text, voice) { return A ? A.say(text, { voice }) : Promise.resolve(); },    // voix externe : Piper (position()/amp()/fin/stop())
  async sayAudio(el, text) {                                                           // <audio> : ElevenLabs
    if (!A) return;
    if (actx && actx.state === 'suspended') await actx.resume();
    const ctl = fromAudio(el);
    const p = A.say(text, { voice: ctl });
    try { await el.play(); } catch (e) { console.warn('[Avatar] lecture audio bloquée', e); ctl.stop(); }
    return p;
  },
  version: 3,                                                                          // 3 = vie au repos + apparence (chat.html s'en sert pour détecter un fichier trop ancien)
  get missing() { return extrasMissing.slice(); },                                     // fichiers facultatifs introuvables
  shape(body, height) { if (!SHAPE) return null; LOOK.body = body || LOOK.body; if (height) LOOK.height = height; return applyShape(); },   // morphologie : {bust, hips, weight, slim, muscle}
  get morpho() { return SHAPE ? SHAPE.state : null; },
  pov(on) { if (!POSE || !POSE.togglePov) return false; return on === undefined ? POSE.togglePov() : (POSE.pov = on); },   // 👁 vue à la première personne
  get povOn() { return !!(POSE && POSE.pov); },
  setLook(look) {                                                                      // apparence d'après le persona : {hair, eyes, skin, body} ; {} = modèle d'origine
    LOOK = look || {};
    if (ANAT) { try { ANAT.setPersona(personaIntimate(LOOK)); } catch (e) { console.warn('[Avatar] détails intimes :', e); } }
    if (!A || !applyLook) return null;                                                 // pas prêt ou avatar-look.js absent : mémorisée, appliquée au démarrage
    applyShape();
    try { return (A.lookReport = applyLook(A, LOOK)); } catch (e) { console.warn('[Avatar] apparence non appliquée :', e); return null; }
  },
  inspect() { return A && inspectLook ? inspectLook(A) : null; },                      // liste des matériaux et formes du modèle (aide au réglage)
  get life() { return LIFE ? LIFE.enabled : false; },
  set life(v) { if (LIFE) LIFE.enabled = !!v; },
  setLifeIntensity(x) { if (LIFE) LIFE.setIntensity(x); },
  stop() { if (A) A.stop(); },
  view(kind) { if (A) A.view(kind); },
  resize() { if (A && A.resize) A.resize(); },
  /* ---- [Humanoit] poses (#14), partenaire (#15), mouvement (#17), rebond (#18) ---- */
  get pose() { return POSE; },                                                         // set(id), list(), motion, tempo, rhythm, stage, auto, maxGroup…
  get partner() { return PARTNER; },                                                   // setScene(id), show ('auto'|'on'|'off'), tone, anatomy, bed…
  get jiggle() { return JIGGLE; },                                                     // intensity (0 à 2)
  get anatomy() { return ANAT; },                                                      // détails intimes (enabled) et jambes (legs)
  legwear(id) { if (id !== undefined) { LEGS = id || 'auto'; if (ANAT) ANAT.legs = LEGS; } return ANAT ? ANAT.legsApplied : ''; },   // 'auto' | 'none' | 'collants' | 'ouverts' | 'bas' | 'resille' | 'jarretelles' | 'hautes' | 'chaussettes'
  /* scène du chat -> corps : sheet = fiche de scène { position, stage, who, mood } ; o.positionId = id du catalogue POSITIONS (test4.html)
     o.manual = id choisi à la main (catalogue ou pose seule) : prioritaire sur la scène */
  scene(sheet = {}, o = {}) {
    if (!POSE) return null;
    if (ANAT) ANAT.sceneOutfit(sheet.outfit || '', sheet.stage || '');               // vêtements d'après la tenue de la scène (et l'étape si la tenue est vide)
    POSE.stage = sheet.stage || '';
    // une position à deux implique de l'action : au moins « erotic » (sinon aucun va-et-vient quand la fiche est restée « calm »)
    const duo = (id0) => PARTNER && PARTNER.SCENES[id0] && PARTNER.SCENES[id0].mode;
    const boost = () => { if (!['erotic', 'climax', 'aftermath'].includes(POSE.stage)) POSE.stage = 'erotic'; };
    if (PARTNER) PARTNER.who = sheet.who || '';
    const manual = o.manual || '';
    if (manual) {
      if (PARTNER && PARTNER.SCENES[manual]) { if (duo(manual)) boost(); const r = PARTNER.setScene(manual); if (PARTNER2) PARTNER2.setSecondFor(r); return r; }
      if (PARTNER) PARTNER.clear(); if (PARTNER2) PARTNER2.setSecondFor(null); return POSE.set(manual);
    }
    if (!POSE.auto) return POSE.pose;
    const id = o.positionId && PARTNER && PARTNER.SCENES[o.positionId] ? o.positionId : null;
    const calm = !sheet.stage || sheet.stage === 'calm' || sheet.stage === 'flirt';
    if (id && !calm) { if (duo(id)) boost(); const r = PARTNER.setScene(id); if (PARTNER2) PARTNER2.setSecondFor(r); return r; }
    if (PARTNER) PARTNER.clear(); if (PARTNER2) PARTNER2.setSecondFor(null);
    return POSE.fromScene(sheet, A ? A.emotion : 'neutre');
  },
  clothes(on) { if (A) A.nu(!on); },
  async setPartnerFile(file) {                                                         // nouvel homme : recharge les partenaires masculins
    await modelPut('partner', file, file.name || 'homme.glb'); PMODEL = 'homme';
    for (const P of [PARTNER, PARTNER2]) if (P && P.model === 'homme') P.useMannequin();
    if (PARTNER) await applyCast();
    return !!(PARTNER && (PARTNER.model === 'homme' || PARTNER.model === 'femme'));
  },
  async clearPartnerFile() { await modelDel('partner'); },
  partnerModel(kind) {                                                                 // hommes : 'homme' (réaliste) | 'mannequin'
    PMODEL = kind === 'mannequin' ? 'mannequin' : 'homme';
    if (PARTNER) applyCast();
    return PARTNER ? PARTNER.model : '';
  },
  setCast(mode, desc = '') { CAST = { mode: CAST_KINDS[mode] ? mode : 'man', desc: String(desc || '') }; return applyCast(); },   // profil : partenaires avec pénis
  get partner2() { return PARTNER2; },
  get fluid() { return FLUID; },
  get render() { return REND; },                                                       // qualité du rendu : 'auto' | 'bas' | 'moyen' | 'haut'
  quality(q) { if (REND && q) { REND.quality = q; try { localStorage.setItem('avatarQuality', q); } catch (e) {} } return REND ? REND.quality : ''; },
  cum(o) { return FLUID ? FLUID.squirt(o || {}) : 0; },                                // 💦 giclée (auto aussi quand l'étape passe à « climax »)                                                   // vêtements du modèle (collants…) : false = nue
  async setModelFile(file) { await modelPut('_', file, file.name || 'modele.glb'); return true; },   // à recharger ensuite (dispose + start)
  async clearModelFile() { await modelDel('_'); return true; },
  async modelInfo() { const r = await modelGet('_'); return r ? { name: r.name, size: r.blob.size, date: new Date(r.ts) } : null; },
  get modelUsed() { return A ? (A.glbUsed && A.glbUsed.startsWith('blob:') ? 'navigateur' : A.glbUsed) : ''; },
  dispose() {
    try { if (JIGGLE) JIGGLE.dispose(); } catch (e) {} JIGGLE = null;
    try { if (ANAT) ANAT.dispose(); } catch (e) {} ANAT = null;
    try { if (SHAPE) SHAPE.dispose(); } catch (e) {} SHAPE = null;
    try { if (REND) REND.dispose(); } catch (e) {} REND = null;
    try { if (FLUID) FLUID.dispose(); } catch (e) {} FLUID = null;
    try { if (PARTNER2) PARTNER2.dispose(); } catch (e) {} PARTNER2 = null;
    try { if (PARTNER) PARTNER.dispose(); } catch (e) {} PARTNER = null;
    try { if (POSE) POSE.dispose(); } catch (e) {} POSE = null;
    if (LIFE) { LIFE.dispose(); LIFE = null; } if (A) { A.dispose(); A = null; }
  },
};
export default AvatarRP;
