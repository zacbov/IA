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
  const base = guessEmotion(t, '');            // peur, tristesse, doute, joie, surprise… (détection d'avatar.js)
  if (base && base !== 'neutre' && EMOTIONS[base]) return base;
  const m = String(mood || '');
  for (const [re, name] of MOODS) if (re.test(m) && EMOTIONS[name]) return name;
  return 'neutre';
}

/* ---------- l'avatar ---------- */
let A = null, starting = null, actx = null, LIFE = null, LOOK = {};

/* Modules facultatifs, chargés à part : si un fichier manque (ou est resté en cache), l'avatar démarre quand même, sans cette fonction.
   - avatar-life.js : vie au repos (clignements, regard, respiration, micro-mouvements)
   - avatar-look.js : apparence d'après le persona (cheveux, yeux, teint, corps) */
let installLife = null, applyLook = null, inspectLook = null, extrasLoading = null;
const extrasMissing = [];
function loadExtras() {
  if (!extrasLoading) extrasLoading = (async () => {
    try { ({ installLife } = await import('./avatar-life.js')); } catch (e) { extrasMissing.push('avatar-life.js'); console.warn('[Avatar] vie au repos indisponible (avatar-life.js) :', e); }
    try { ({ applyLook, inspect: inspectLook } = await import('./avatar-look.js')); } catch (e) { extrasMissing.push('avatar-look.js'); console.warn('[Avatar] apparence indisponible (avatar-look.js) :', e); }
  })();
  return extrasLoading;
}

async function start(stage, o = {}) {
  if (A) return A;
  if (starting) return starting;
  starting = (async () => {
    const sources = [o.glb || 'avatar/femme.glb', o.fallback || 'avatar/femme_base.glb'];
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
    try { LIFE = installLife ? installLife(A, EMOTIONS, { enabled: o.life !== false }) : null; } catch (e) { LIFE = null; console.warn('[Avatar] vie au repos non installée :', e); }   // désactivable : AvatarRP.life = false
    try { if (applyLook && Object.keys(LOOK).length) A.lookReport = applyLook(A, LOOK); } catch (e) { console.warn('[Avatar] apparence non appliquée :', e); }   // apparence mémorisée avant l'ouverture du panneau
    return A;
  })();
  try { return await starting; } finally { starting = null; }
}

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
  setLook(look) {                                                                      // apparence d'après le persona : {hair, eyes, skin, body} ; {} = modèle d'origine
    LOOK = look || {};
    if (!A || !applyLook) return null;                                                 // pas prêt ou avatar-look.js absent : mémorisée, appliquée au démarrage
    try { return (A.lookReport = applyLook(A, LOOK)); } catch (e) { console.warn('[Avatar] apparence non appliquée :', e); return null; }
  },
  inspect() { return A && inspectLook ? inspectLook(A) : null; },                      // liste des matériaux et formes du modèle (aide au réglage)
  get life() { return LIFE ? LIFE.enabled : false; },
  set life(v) { if (LIFE) LIFE.enabled = !!v; },
  setLifeIntensity(x) { if (LIFE) LIFE.setIntensity(x); },
  stop() { if (A) A.stop(); },
  view(kind) { if (A) A.view(kind); },
  resize() { if (A && A.resize) A.resize(); },
  dispose() { if (LIFE) { LIFE.dispose(); LIFE = null; } if (A) { A.dispose(); A = null; } },
};
export default AvatarRP;
