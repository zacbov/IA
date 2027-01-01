/* avatar-pose.js — poses du corps entier : assise, allongée, à quatre pattes, à genoux, accroupie, penchée…
   Choisies à la main, ou automatiquement d'après la fiche de scène (position, étape) et l'humeur.

   S'installe SANS modifier avatar.js (accroché à api.extras, après la pose de base, avant la vie au repos) :
   - pose null = comportement d'origine, strictement inchangé ;
   - le tronc et le bassin tournent (rig.turn), les jambes sont placées par DIRECTIONS (rig.aim) : « la cuisse pointe vers l'avant à 90°
     et vers l'extérieur à 20° », sans dépendre des axes locaux des os du fichier .glb ;
   - le corps entier est ensuite orienté (debout, allongé sur le dos, à plat ventre, sur le côté…) puis posé sur le sol : le point le plus
     bas touche toujours le plan, sans flotter ni traverser ;
   - la caméra cadre le corps (Corps, Buste, Visage) quelle que soit la pose ; la tête suit la caméra ;
   - si un calcul échoue, la pose est coupée et l'avatar redevient exactement comme avant : jamais de plantage.

   Repère du corps : +Y vers la tête, +Z vers l'avant (le visage), +X vers la gauche de l'avatar. Angles en degrés.
   Jambes : thigh = cuisse [flex, abd], shin = tibia [flex, abd], foot = pied (0 = perpendiculaire au tibia, 90 = dans son prolongement).
   flex = angle vers l'AVANT depuis la verticale basse (90 = horizontal vers l'avant, négatif = vers l'arrière), abd = angle vers l'EXTÉRIEUR.
   spine / hips / head = [flexion avant, rotation, inclinaison] (flexion négative = cambrure). root = orientation du corps entier. */

const D2R = Math.PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const rnd = (a, b) => a + Math.random() * (b - a);

/* ---------- géométrie pure (testable sans navigateur) ---------- */
export function dirFrom(flex, abd, side = 1) {                       // direction d'un segment de jambe dans le repère du corps
  const f = flex * D2R, a = abd * D2R, c = Math.cos(a);
  return [side * Math.sin(a), -Math.cos(f) * c, Math.sin(f) * c];
}
export function toeDir(shin, pitch = 0) {                            // pied perpendiculaire au tibia (pitch 0) ou dans son prolongement (pitch 90)
  const phi = -(90 - pitch) * D2R, c = Math.cos(phi), s = Math.sin(phi), [x, y, z] = shin;
  return [x, y * c - z * s, y * s + z * c];
}
export function fitCamera(points, toCam, fovDeg, aspect, margin = 1.15) {   // points = [x, y, z, rayon] ; toCam = direction du centre vers la caméra
  const n = Math.hypot(...toCam), d = toCam.map((v) => v / n);
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of points) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i] - p[3]); hi[i] = Math.max(hi[i], p[i] + p[3]); }
  const C = lo.map((v, i) => (v + hi[i]) / 2);
  const f = d.map((v) => -v), up = [0, 1, 0];
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let r = cr(f, up); const rl = Math.hypot(...r) || 1; r = r.map((v) => v / rl);
  const u = cr(r, f), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const tv = Math.tan(fovDeg * D2R / 2), th = tv * aspect; let D = 0;
  for (const p of points) {                                          // la caméra doit être assez loin pour que CHAQUE point, rayon compris, reste dans l'image
    const q = [p[0] - C[0], p[1] - C[1], p[2] - C[2]];
    D = Math.max(D, Math.max((Math.abs(dot(q, u)) + p[3]) / tv, (Math.abs(dot(q, r)) + p[3]) / th) + dot(q, d));
  }
  D *= margin;
  return { look: C, pos: C.map((v, i) => v + d[i] * D), dist: D };
}

/* ---------- catalogue ---------- */
export const POSE_GROUPS = ['repos', 'sensuelle', 'erotique', 'explicite'];          // intensité croissante
export const GROUP_LABELS = { repos: 'Détendu', sensuelle: 'Sensuel', erotique: 'Érotique', explicite: 'Explicite' };
const S = (thigh, shin, foot = 0) => ({ thigh, shin, foot });
const SIT = S([90, 8], [0, 0]);

export const POSES = {
  debout:           { label: 'Debout, détendue', group: 'repos', hips: [0, 0, 2], spine: [0, 0, -2], head: [0, 0, 0], L: S([0, 3], [0, 0]), R: S([7, 5], [-3, 0]), cam: { az: 12, el: 4 } },
  debout_hanche:    { label: 'Debout, hanche cambrée', group: 'repos', hips: [0, 0, 6], spine: [0, 0, -7], head: [0, 0, 5], L: S([2, 6], [0, 0]), R: S([14, 12], [-3, 0]), cam: { az: 14, el: 4 } },
  adossee_mur:      { label: 'Adossée, cambrée', group: 'sensuelle', root: [-10, 0, 0], hips: [-8, 0, 0], spine: [-10, 0, 0], head: [8, 0, 0], L: S([16, 8], [4, 0]), R: S([18, 10], [4, 0]), cam: { az: 28, el: 4 } },
  assise_lit:       { label: 'Assise au bord du lit', group: 'repos', hips: [0, 0, 0], spine: [-4, 0, 0], head: [0, 0, 0], L: SIT, R: SIT, arms: { frame: 'body', dir: [0.12, -0.8, 0.58], len: 0.92 }, cam: { az: 22, el: 6 } },
  assise_dos:       { label: 'Assise, penchée en arrière', group: 'sensuelle', hips: [-12, 0, 0], spine: [-22, 0, 0], head: [-6, 0, 0], L: S([62, 22], [-14, 10]), R: S([62, 22], [-14, 10]), arms: { frame: 'world', dir: [0.3, -0.85, -0.5], len: 0.95 }, cam: { az: 28, el: 8 } },
  assise_sol_ecartee: { label: 'Assise au sol, jambes écartées', group: 'erotique', hips: [-10, 0, 0], spine: [-20, 0, 0], head: [-6, 0, 0], L: S([86, 42], [70, 44]), R: S([86, 42], [70, 44]), arms: { frame: 'world', dir: [0.3, -0.85, -0.5], len: 0.95 }, cam: { az: 22, el: 18 } },
  allongee_dos_bras_haut: { label: 'Allongée sur le dos, bras levés', group: 'sensuelle', root: [-90, 70, 0], hips: [0, 0, 0], spine: [-6, 0, 0], head: [-10, 0, 0], L: S([6, 6], [2, 4]), R: S([6, 6], [2, 4]), arms: { frame: 'body', dir: [0.3, 0.95, 0.12], len: 0.95 }, cam: { az: 0, el: 42 } },
  allongee_dos_genoux: { label: 'Allongée sur le dos, genoux relevés', group: 'erotique', root: [-90, 70, 0], hips: [0, 0, 0], spine: [-4, 0, 0], head: [-8, 0, 0], L: S([68, 18], [-62, 8]), R: S([68, 18], [-62, 8]), cam: { az: 0, el: 42 } },
  allongee_dos_jambes_ouvertes: { label: 'Allongée sur le dos, jambes ouvertes', group: 'explicite', root: [-90, 70, 0], hips: [-6, 0, 0], spine: [-6, 0, 0], head: [-8, 0, 0], L: S([76, 52], [-54, 40]), R: S([76, 52], [-54, 40]), cam: { az: 0, el: 46 } },
  allongee_dos_jambes_relevees: { label: 'Allongée, jambes en l\'air', group: 'explicite', root: [-90, 70, 0], hips: [8, 0, 0], spine: [2, 0, 0], head: [-8, 0, 0], L: S([108, 12], [98, 12]), R: S([108, 12], [98, 12]), cam: { az: 0, el: 40 } },
  allongee_cote:    { label: 'Allongée sur le côté', group: 'sensuelle', root: [0, 0, 90], hips: [0, 0, 0], spine: [0, 0, 10], head: [0, 0, 12], L: S([52, 12], [-22, 6]), R: S([16, 3], [-26, 0]), cam: { az: 0, el: 22 } },
  ventre:           { label: 'À plat ventre, jambes pliées', group: 'sensuelle', root: [90, 70, 0], hips: [0, 0, 0], spine: [-16, 0, 0], head: [-28, 0, 0], L: S([-8, 6], [-80, 6]), R: S([-8, 6], [-80, 6]), cam: { az: 0, el: 40 } },
  quatre_pattes:    { label: 'À quatre pattes', group: 'erotique', root: [90, 55, 0], hips: [-10, 0, 0], spine: [-10, 0, 0], head: [-34, 0, 0], L: S([90, 12], [0, 0]), R: S([90, 12], [0, 0]), arms: { frame: 'world', dir: [0.14, -1, 0.04], len: 0.93, ground: true }, cam: { az: 0, el: 12 } },
  quatre_pattes_cambree: { label: 'À quatre pattes, très cambrée', group: 'explicite', root: [104, 55, 0], hips: [-20, 0, 0], spine: [-20, 0, 0], head: [-38, 0, 0], L: S([88, 14], [0, 0]), R: S([88, 14], [0, 0]), arms: { frame: 'world', dir: [0.25, -1, 0.5], len: 0.6, ground: true }, cam: { az: 0, el: 14 } },
  genoux:           { label: 'À genoux', group: 'sensuelle', hips: [0, 0, 0], spine: [-4, 0, 0], head: [0, 0, 0], L: S([0, 6], [-90, 4], 85), R: S([0, 6], [-90, 4], 85), cam: { az: 14, el: 10 } },
  genoux_ecartes:   { label: 'À genoux, cuisses écartées', group: 'explicite', hips: [-6, 0, 0], spine: [-8, 0, 0], head: [-4, 0, 0], L: S([26, 40], [-80, 30], 85), R: S([26, 40], [-80, 30], 85), arms: { frame: 'body', dir: [0.2, -0.75, 0.35], len: 0.82 }, cam: { az: 18, el: 10 } },
  califourchon_dos: { label: 'À genoux, de dos', group: 'explicite', root: [0, 180, 0], hips: [-4, 0, 0], spine: [-6, 0, 0], head: [-4, 0, 0], L: S([26, 40], [-80, 30], 85), R: S([26, 40], [-80, 30], 85), arms: { frame: 'body', dir: [0.2, -0.75, 0.35], len: 0.82 }, cam: { az: 16, el: 12 } },
  accroupie:        { label: 'Accroupie', group: 'sensuelle', hips: [6, 0, 0], spine: [10, 0, 0], head: [-6, 0, 0], L: S([104, 30], [-24, 14]), R: S([104, 30], [-24, 14]), cam: { az: 20, el: 6 } },
  chevauche:        { label: 'À califourchon, assise sur lui', group: 'explicite', hips: [-4, 0, 0], spine: [6, 0, 0], head: [-8, 0, 0], L: S([60, 45], [-86, 16], 85), R: S([60, 45], [-86, 16], 85), arms: { frame: 'body', dir: [0.18, -0.55, 0.8], len: 0.9 }, cam: { az: 70, el: 14 } },
  chevauche_dos:    { label: 'À califourchon, de dos', group: 'explicite', root: [0, 180, 0], hips: [-6, 0, 0], spine: [10, 0, 0], head: [-6, 0, 0], L: S([60, 45], [-86, 16], 85), R: S([60, 45], [-86, 16], 85), arms: { frame: 'body', dir: [0.25, -0.75, 0.6], len: 0.92 }, cam: { az: 70, el: 14 } },
  ventre_plat:      { label: 'À plat ventre, jambes tendues', group: 'erotique', root: [90, 70, 0], hips: [-4, 0, 0], spine: [-12, 0, 0], head: [-26, 0, 0], L: S([-6, 5], [-4, 3], 70), R: S([-6, 5], [-4, 3], 70), cam: { az: 0, el: 35 } },
  penchee_appui:    { label: 'Penchée en avant, mains appuyées', group: 'explicite', hips: [64, 0, 0], spine: [8, 0, 0], head: [-42, 0, 0], L: S([2, 9], [0, 0]), R: S([2, 9], [0, 0]), arms: { frame: 'world', dir: [0.16, -0.55, 0.82], len: 0.95 }, cam: { az: 40, el: 6 } },
};
const RANK = Object.fromEntries(POSE_GROUPS.map((g, i) => [g, i]));

/* ---------- rythme selon l'étape de la scène (#17) ----------
   PARAMÈTRES MODIFIABLES : f = fréquence en Hz (coups de reins, balancement), a = amplitude de 0 à 1 (multipliée par le curseur « mouvement »).
   calm = immobile ; flirt = léger balancement ; erotic = va-et-vient ; climax = plus rapide + tremblements ; aftermath = respiration profonde. */
/* ---------- visage vivant pendant la scène (PARAMÈTRES MODIFIABLES) ----------
   L'expression choisie par le texte (ex. « plaisir ») restait figée, bouche ouverte. Pendant les étapes érotiques, la bouche
   suit maintenant le rythme (gémissements à chaque coup de reins), les yeux se ferment puis regardent, roulent vers le haut à
   l'orgasme, les sourcils bougent, elle se mord la lèvre ou sourit de temps en temps.
   mouth = ouverture de base ; moan = ouverture ajoutée à chaque coup ; closeEyes = part du temps les yeux fermés. */
/* ===== VISAGE VIVANT (PARAMÈTRES MODIFIABLES) =====
   Deux couches :
   1) EXPRESSIONS : des mimiques nommées, chacune = un jeu de morphs ARKit (le modèle en a 52, langue comprise).
      Elles se relaient au hasard, avec des tirages différents selon l'étape.
   2) BOUCHE RYTHMÉE : la bouche s'ouvre à chaque coup, d'un coup sec, et se referme plus lentement
      (enveloppe attaque/retour) — c'est ce qui fait la « bouche ouverte de plaisir » plutôt qu'un visage figé.
   Les poids vont de 0 à 1. Pour calmer une mimique, baisse ses valeurs ; pour la couper, mets {} . */
export const FACE_EXPR = {
  look:    {},                                                                                   // visage au repos : seule la bouche rythmée joue
  moan:    { browInnerUp: 0.55, eyeSquintLeft: 0.3, eyeSquintRight: 0.3, mouthUpperUpLeft: 0.25, mouthUpperUpRight: 0.25 },   // gémissement : sourcils relevés au milieu
  gasp:    { jawOpen: 0.35, mouthFunnel: 0.3, eyeWideLeft: 0.45, eyeWideRight: 0.45, browInnerUp: 0.5 },                      // souffle coupé
  closed:  { eyeBlinkLeft: 0.9, eyeBlinkRight: 0.9, browInnerUp: 0.35, mouthStretchLeft: 0.12, mouthStretchRight: 0.12 },     // yeux fermés, abandon
  smile:   { mouthSmileLeft: 0.5, mouthSmileRight: 0.5, cheekSquintLeft: 0.3, cheekSquintRight: 0.3, eyeSquintLeft: 0.25, eyeSquintRight: 0.25 },
  bite:    { mouthRollLower: 0.7, mouthPressLeft: 0.3, mouthPressRight: 0.3, mouthSmileLeft: 0.2, mouthSmileRight: 0.2, browDownLeft: 0.2, browDownRight: 0.2 },   // lèvre mordue
  strain:  { eyeSquintLeft: 0.6, eyeSquintRight: 0.6, noseSneerLeft: 0.35, noseSneerRight: 0.35, mouthStretchLeft: 0.4, mouthStretchRight: 0.4, browDownLeft: 0.3, browDownRight: 0.3 },   // elle serre les dents
  roll:    { eyeLookUpLeft: 0.85, eyeLookUpRight: 0.85, eyeBlinkLeft: 0.35, eyeBlinkRight: 0.35, browInnerUp: 0.6, browOuterUpLeft: 0.45, browOuterUpRight: 0.45 },   // yeux qui se révulsent
  ahegao:  { jawOpen: 0.75, tongueOut: 0.8, eyeLookUpLeft: 0.9, eyeLookUpRight: 0.9, browInnerUp: 0.8, browOuterUpLeft: 0.5, browOuterUpRight: 0.5,
             eyeBlinkLeft: 0.25, eyeBlinkRight: 0.25, cheekSquintLeft: 0.3, cheekSquintRight: 0.3, mouthUpperUpLeft: 0.3, mouthUpperUpRight: 0.3 },                  // bouche grande ouverte, langue sortie
  tongue:  { jawOpen: 0.45, tongueOut: 0.75, eyeSquintLeft: 0.3, eyeSquintRight: 0.3, browInnerUp: 0.3 },                      // elle lèche
  suck:    { mouthPucker: 0.55, mouthFunnel: 0.45, cheekSquintLeft: 0.35, cheekSquintRight: 0.35, jawForward: 0.2, eyeSquintLeft: 0.3, eyeSquintRight: 0.3 },        // joues creusées
  kiss:    { mouthPucker: 0.7, mouthFunnel: 0.3, eyeBlinkLeft: 0.7, eyeBlinkRight: 0.7 },
};
// Par étape : fréquence des mimiques et leurs chances de sortir (le reste du temps = « look »).
// mouth = bouche entrouverte en permanence ; moan = ouverture ajoutée à chaque coup ; keep = part de l'expression d'émotion gardée sur la bouche.
export const FACE_LIFE = {
  calm:      { mouth: 0,    moan: 0,    keep: 1,    every: [2.5, 5],   pick: { smile: 0.3, closed: 0.12, kiss: 0.05 } },
  flirt:     { mouth: 0.02, moan: 0.06, keep: 0.8,  every: [2, 4],     pick: { smile: 0.35, bite: 0.15, closed: 0.12, kiss: 0.06 } },
  erotic:    { mouth: 0.04, moan: 0.6,  keep: 0.3,  every: [1.2, 3],   pick: { moan: 0.3, closed: 0.2, bite: 0.12, strain: 0.1, smile: 0.08, gasp: 0.08, roll: 0.05 } },
  climax:    { mouth: 0.12, moan: 0.85, keep: 0.15, every: [0.8, 1.8], pick: { ahegao: 0.3, roll: 0.22, strain: 0.18, gasp: 0.15, closed: 0.1 } },
  aftermath: { mouth: 0.05, moan: 0.12, keep: 0.5,  every: [2, 4.5],  pick: { closed: 0.4, smile: 0.3, moan: 0.1 } },
};
/* Beaucoup de modèles sont exportés LÈVRES ENTROUVERTES : au repos, la bouche reste ouverte quoi qu'on fasse.
   On referme donc activement quand elle n'est pas censée être ouverte (cible ARKit « mouthClose », ignorée
   par les modèles qui ne l'ont pas). 0 = ne rien corriger, 0.6 = bouche bien fermée au repos. */
export const FACE_REST_CLOSE = 0.45;
export const FACE_JAW = 0.8;       // force de l'ouverture de mâchoire (1 = pleine amplitude du modèle)
// Mimiques imposées par l'acte, quelle que soit l'étape (elle a la bouche occupée).
export const FACE_BY_KIND = { oral: { suck: 0.55, closed: 0.15, roll: 0.12, strain: 0.1 }, lick: { tongue: 0.5, moan: 0.2, closed: 0.15, roll: 0.1 } };
/* ===== MOUVEMENT (PARAMÈTRES MODIFIABLES) =====
   Le coup de reins n'est plus une sinusoïde : retrait lent, coup très vif, choc à l'arrivée.
   C'est ce qui donne un va-et-vient qui « frappe » au lieu d'un balancement mou. */
export const MOTION = {
  thrustIn: 0.2,     // part du cycle que dure le coup (0.1 = très sec, 0.5 = doux)
  thrustPush: 0.05,  // de combien son corps est poussé à chaque coup (m)
  thrustLag: 0.09,   // retard du corps de la femme sur le coup (part de cycle)
  rideLift: 22,      // amplitude de la chevauchée (degrés de flexion des cuisses)
  hitDecay: 6.5,     // vitesse d'extinction du choc (par seconde ; plus haut = secousse plus courte)
  jolt: 1,           // force du sursaut à l'impact (buste, tête, poitrine)
  breathe: 1,        // respiration au repos et après (0 = coupée)
};
/* ===== CAMÉRA LIBRE (PARAMÈTRES MODIFIABLES) =====
   Le cadrage reste automatique (il suit les corps), mais on peut tourner autour, zoomer et monter ou
   descendre le point visé. Les limites évitent de passer sous le sol ou de se retrouver dans un corps. */
export const CAM_LIMITS = {
  elMin: -32, elMax: 78,         // hauteur de la caméra, en degrés (négatif = contre-plongée)
  zoomMin: 0.35, zoomMax: 2.6,   // 0.35 = très près, 2.6 = très loin
  panMin: -0.55, panMax: 0.55,   // déplacement du point visé, en mètres (haut / bas)
  povEye: [0, 0.07, 0.1],        // position de l'œil par rapport à l'os de sa tête : [côté, hauteur, avant]
  povEyeOral: [0, 0.02, 0.26],   // pareil quand elle est à genoux devant lui : l'œil avance, sinon on ne voit que son propre torse
  povFov: 42,                    // champ de vision à la première personne (plus grand = plus large, plus « caméra d'action »)
  povBob: 1,                     // à quel point la vue encaisse ses coups de reins (0 = vue stabilisée)
  dragAz: 0.5, dragEl: 0.35,     // degrés par pixel glissé
};
const TAU = Math.PI * 2;
const frac = (x) => ((x % 1) + 1) % 1;
// profondeur du coup : 0 = retiré, 1 = au plus profond
export function thrustDepth(u, inPart = MOTION.thrustIn) {
  const x = frac(u), out = 1 - inPart;
  if (x < out) { const k = x / out; return 1 - k * k * (3 - 2 * k); }     // retrait, progressif
  const k = (x - out) / inPart; return k * k * (3 - 2 * k);               // coup, bref
}
export const RHYTHM = { calm: { f: 0.3, a: 0 }, '': { f: 0.3, a: 0 }, flirt: { f: 0.35, a: 0.15 }, erotic: { f: 1.05, a: 0.8 }, climax: { f: 1.6, a: 1 }, aftermath: { f: 0.22, a: 0.3 } };
export const poseList = () => Object.entries(POSES).map(([id, p]) => ({ id, label: p.label, group: p.group }));

/* ---------- de la scène à la pose ---------- */
const POSITION_RULES = [
  [/reverse cowgirl|facing away|back to (him|the camera)/, 'califourchon_dos'],
  [/cowgirl|astride|straddl|riding|on top of him|sitting on (him|his)|on his lap/, 'genoux_ecartes'],
  [/all fours|hands and knees|doggy|from behind|rear entry|on her knees and hands/, null],          // quatre pattes (voir arch)
  [/bent over|leaning over|over the (desk|table|counter|sofa|couch|bed)|hands (on|against) the (wall|desk|table|counter)/, 'penchee_appui'],
  [/against (the |a )?wall|pinned|leaning (back )?against/, 'adossee_mur'],
  [/legs (up|raised|in the air|over (his |the )?shoulders)|ankles (on|over)/, 'allongee_dos_jambes_relevees'],
  [/spread[- ]eagle|legs (spread|apart|open|wide)/, 'allongee_dos_jambes_ouvertes'],
  [/missionary|on her back|lying on (her )?back|supine|face up/, 'allongee_dos_genoux'],
  [/on (her )?side|spoon/, 'allongee_cote'],
  [/stomach|face down|prone|belly/, 'ventre'],
  [/squat|crouch/, 'accroupie'],
  [/kneel|on her knees|knees/, 'genoux'],
  [/legs (spread|apart|open|wide).*(floor|sitting|seated)|sitting.*(legs (spread|apart|wide))/, 'assise_sol_ecartee'],
  [/sitting|seated|\bsat\b|edge of the (bed|couch|sofa)|on the (bed|couch|sofa|chair)/, 'assise_lit'],
  [/standing|stood|upright/, 'debout_hanche'],
  [/lying|laying|\blies\b|\blay\b/, 'allongee_dos_bras_haut'],
];
const MOOD_POSES = {                                                     // poses de repos selon l'humeur (rotation lente)
  calme: ['debout', 'debout_hanche', 'assise_lit'], timide: ['assise_lit', 'debout'], tendre: ['assise_lit', 'allongee_cote', 'debout_hanche'],
  sensuel: ['debout_hanche', 'allongee_cote', 'adossee_mur', 'assise_dos'], desir: ['allongee_dos_bras_haut', 'allongee_cote', 'assise_dos', 'adossee_mur'],
};
const MOOD_OF = { timide: 'timide', gene: 'timide', tendre: 'tendre', boude: 'timide', taquin: 'sensuel', seduisant: 'sensuel', provocante: 'sensuel', desir: 'desir', plaisir: 'desir' };
const STAGE_POSES = { flirt: ['assise_lit', 'debout_hanche', 'allongee_cote', 'adossee_mur', 'assise_dos'], erotic: ['allongee_dos_genoux', 'quatre_pattes', 'allongee_cote', 'assise_dos', 'genoux'],
  climax: ['allongee_dos_jambes_ouvertes', 'quatre_pattes', 'allongee_dos_genoux', 'genoux_ecartes'], aftermath: ['allongee_cote', 'assise_lit', 'allongee_dos_bras_haut'] };

/* pose d'après la fiche de scène : { pose, why } ; pose null = aucune indication (on garde la pose actuelle ou on en choisit une de repos) */
export function poseForScene(sheet = {}, emotion = 'neutre') {
  const pos = String(sheet.position || '').toLowerCase(), stage = String(sheet.stage || '');
  if (pos) {
    for (const [re, id] of POSITION_RULES) {
      if (!re.test(pos)) continue;
      if (id === null) return { pose: /arch|ass up|face down|chest down/.test(pos) ? 'quatre_pattes_cambree' : 'quatre_pattes', why: 'position' };
      if (id === 'assise_lit') {
        if (/leaning back|hands behind|propped/.test(pos)) return { pose: 'assise_dos', why: 'position' };
        if (/floor|ground/.test(pos) && /(spread|apart|wide)/.test(pos)) return { pose: 'assise_sol_ecartee', why: 'position' };
      }
      return { pose: id, why: 'position' };
    }
  }
  return { pose: null, why: stage ? 'étape' : 'aucune' };
}
export function candidates(stage, emotion, maxGroup = 'explicite') {
  const max = RANK[maxGroup] ?? 3, ok = (id) => POSES[id] && RANK[POSES[id].group] <= max;
  let list = STAGE_POSES[stage];
  if (!list) { const m = MOOD_OF[emotion] ? MOOD_POSES[MOOD_OF[emotion]] : MOOD_POSES.calme; list = m; }
  const f = list.filter(ok);
  return f.length ? f : ['debout'];
}
export function limitIntensity(id, stage, emotion, maxGroup = 'explicite') {   // pose demandée trop intense pour le réglage : on la remplace par une pose permise
  const max = RANK[maxGroup] ?? 3;
  if (POSES[id] && RANK[POSES[id].group] <= max) return id;
  const c = candidates(stage, emotion, maxGroup);
  return c[0];
}

/* ---------- installation ---------- */
const SEGMENTS = [                                                      // [os, os, rayon] : points d'appui possibles (cuisses, genoux, bassin, buste, tête, mains…)
  ['LeftUpLeg', 'LeftLeg', 0.085], ['RightUpLeg', 'RightLeg', 0.085], ['LeftLeg', 'LeftFoot', 0.065], ['RightLeg', 'RightFoot', 0.065],
  ['LeftFoot', 'LeftToeBase', 0.05], ['RightFoot', 'RightToeBase', 0.05], ['Hips', 'Spine1', 0.12], ['Spine1', 'Spine2', 0.12], ['Spine2', 'Neck', 0.11],
  ['Neck', 'Head', 0.07], ['LeftArm', 'LeftForeArm', 0.05], ['RightArm', 'RightForeArm', 0.05], ['LeftForeArm', 'LeftHand', 0.045], ['RightForeArm', 'RightHand', 0.045],
];
const VIEW_BONES = { corps: null, buste: ['Head', 'Neck', 'Spine2', 'Spine1', 'LeftArm', 'RightArm'], visage: ['Head', 'Neck'] };
const VIEW_MARGIN = { corps: 1.12, buste: 1.18, visage: 1.55 };

export function installPose(api, opts = {}) {
  const T = api.THREE, rig = api.rig, scene = api.root, camera = api.camera;
  const fov0 = camera.fov, near0 = camera.near;                         // réglages d'origine, à remettre en quittant la vue à la première personne
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const AXX = V(1, 0, 0), AXY = V(0, 1, 0), AXZ = V(0, 0, 1), has = (n) => !!rig.bones[n];
  const SPW = [0.25, 0.35, 0.40];
  const yaw0 = scene.rotation.y;                                        // orientation d'origine (api.flip)

  const P = { pose: null, auto: opts.auto !== false, motion: opts.motion ?? 0.5, maxGroup: opts.maxGroup || 'explicite', view: opts.view || 'buste', look: 0.85,
              lab: null, failed: 0, lastAuto: 0, nextAuto: 0,
              rhythm: 'none', faceLife: opts.faceLife !== false, tempo: opts.tempo ?? 1, phase: 0, ampS: 0, freqS: 0.3, lastPos: V(0, 0, 0), lift: 0, liftS: 0,
              camAz: 0, camEl: 0, camZoom: 1, camPan: 0, camFree: false, pov: false };   // caméra : écarts voulus par l'utilisateur (0 = cadrage automatique seul) ; pov = vue à la première personne   // lift : elle est soulevée (portée, contre le mur), en m   // rhythm : none | thrust (elle reçoit) | ride (elle chevauche) | oral | lick
  // partagé avec le partenaire (avatar-partner.js) : phase et amplitude du mouvement, décalage du corps de la femme, direction de la poussée
  // hit : choc du dernier coup (1 -> 0) ; hits : nombre de coups donnés ; depth : profondeur (0 retiré, 1 au plus profond)
  api.rhythm = { ph: 0, m: 0, g: 0, kind: 'none', stage: '', herOffset: V(0, 0, 0), dir: null, hit: 0, hits: 0, depth: 0 };
  let depthPrev = 0;
  let cur = null, tgt = null, armW = 0, armSpec = null, groundRest = null, camPos = null, camLook = null, t0 = 0, groundY = null, centerX = 0, centerZ = 0;

  function flat(def, name) {                                            // pose -> nombres à interpoler
    const side = (s) => ({ tf: s.thigh[0], ta: s.thigh[1], sf: s.shin[0], sa: s.shin[1], ft: s.foot || 0 });
    const L = side(def.L || S([0, 3], [0, 0])), R = side(def.R || def.L || S([0, 3], [0, 0]));
    const r = def.root || [0, 0, 0], h = def.hips || [0, 0, 0], s = def.spine || [0, 0, 0], hd = def.head || [0, 0, 0], c = def.cam || { az: 0, el: 8 };
    return { rp: r[0], ry: r[1], rr: r[2], hp: h[0], hy: h[1], hr: h[2], sp: s[0], sy: s[1], sr: s[2], hdp: hd[0], hdy: hd[1], hdr: hd[2], dy: def.dy || 0,
             L, R, az: c.az, el: c.el };
  }
  const blend = (a, b, k) => { const o = {}; for (const key in b) o[key] = (b[key] && typeof b[key] === 'object') ? blend(a[key], b[key], k) : lerp(a[key], b[key], k); return o; };

  function setPose(id, o = {}) {
    if (id === null || id === undefined) { P.pose = null; return null; }
    const def = typeof id === 'object' ? id : POSES[id];
    if (!def) return P.pose;
    const name = typeof id === 'object' ? 'lab' : id;
    tgt = flat(def, name); armSpec = def.arms || null; P.pose = name; P.def = def; P.failed = 0;
    if (!cur || o.snap) cur = JSON.parse(JSON.stringify(tgt));
    P.lastAuto = performance.now() / 1000;
    return name;
  }
  function stop() {                                                     // retour exact au comportement d'origine
    P.pose = null; api.faceAdd = null; api.faceMul = null; api.faceBlinkOff = false; api.eyeRoll = 0; setPov(false); scene.rotation.set(0, yaw0, 0, 'YXZ'); scene.position.set(0, 0, 0); scene.updateMatrixWorld(true); P.lastPos.set(0, 0, 0);
    if (camera && camPos) { camPos = camLook = null; try { api.view(P.view); } catch (e) {} }
    api.headFrame = null;
  }

  const wp = (n) => rig.bones[n].getWorldPosition(V(0, 0, 0));
  function lowest() {                                                    // point le plus bas du corps (rayons compris)
    let m = Infinity;
    for (const [a, b, r] of SEGMENTS) {
      if (!has(a) || !has(b)) continue;
      const A = wp(a), B = wp(b);
      for (const k of [0, 0.5, 1]) m = Math.min(m, A.y + (B.y - A.y) * k - r);
    }
    return m;
  }
  const aim = (a, b, d) => { if (has(a) && has(b)) rig.aim(rig.bones[a], rig.bones[b], V(d[0], d[1], d[2])); };
  try { scene.updateMatrixWorld(true); groundRest = lowest(); } catch (e) { groundRest = null; }   // sol = pieds du modèle debout, mesuré à l'installation (et non dans la première pose choisie)

  // visage : phases au hasard (yeux fermés / regard / lèvre mordue / sourire) + bouche rythmée ; écrit dans api.faceAdd / api.faceMul
  const FL = { phase: 'look', until: 0, w: {} };
  function pickExpr(L, kind) {
    const table = FACE_BY_KIND[kind] || L.pick, r = Math.random(); let acc = 0;
    for (const n in table) { acc += table[n]; if (r < acc) return n; }
    return 'look';
  }
  // ouverture de la bouche à chaque coup : montée très rapide, retour lent (c'est ce qui donne le halètement)
  function moanEnvelope(ph, kind) {
    if (kind === 'oral') return 0.35 + 0.65 * (0.5 - 0.5 * Math.cos(ph * 2));   // bouche pleine : elle se referme au plus profond
    if (kind === 'lick') return 0.5 + 0.5 * Math.sin(ph * 0.5);
    const TAU = Math.PI * 2, u = (((ph % TAU) + TAU) % TAU) / TAU;              // 0 -> 1 sur un cycle
    const x = (u - (kind === 'ride' ? 0 : 0.08) + 1) % 1;                       // le coup arrive juste après le début du cycle
    return x < 0.12 ? x / 0.12 : Math.max(0, 1 - (x - 0.12) / 0.62) ** 1.6;
  }
  function liveFace(t, dt, ph, g, kind) {
    const L = FACE_LIFE[P.stage || 'calm'] || FACE_LIFE.calm, amp = Math.max(P.ampS, P.stage === 'calm' || !P.stage ? 0 : 0.3);
    if (t > FL.until) {                                                  // nouvelle mimique
      FL.phase = pickExpr(L, kind);
      FL.until = t + L.every[0] + Math.random() * (L.every[1] - L.every[0]);
    }
    const env = moanEnvelope(ph, kind);
    const open = L.mouth + L.moan * amp * env * (FL.phase === 'bite' || FL.phase === 'kiss' ? 0.15 : FL.phase === 'suck' ? 0.4 : 1);
    const want = {}, E = FACE_EXPR[FL.phase] || {};
    for (const n in E) want[n] = E[n] * (FL.phase === 'ahegao' || FL.phase === 'roll' ? Math.max(0.5, amp) : 1);
    // bouche rythmée par-dessus la mimique (jamais en dessous : on garde la plus ouverte des deux)
    want.jawOpen = Math.max(want.jawOpen || 0, open) * FACE_JAW;
    const shut = FACE_REST_CLOSE * Math.max(0, 1 - (want.jawOpen || 0) * 4 - (E.mouthPucker || 0) - (E.mouthFunnel || 0));
    if (shut > 0.01) want.mouthClose = Math.max(want.mouthClose || 0, shut);   // lèvres refermées quand elle ne gémit pas
    want.mouthLowerDownLeft = Math.max(want.mouthLowerDownLeft || 0, open * 0.45);
    want.mouthLowerDownRight = Math.max(want.mouthLowerDownRight || 0, open * 0.45);
    want.browInnerUp = Math.max(want.browInnerUp || 0, 0.45 * amp * env);
    if (P.stage === 'climax') want.jawOpen = Math.min(1, (want.jawOpen || 0) + Math.abs(0.12 * Math.sin(t * 34)));   // mâchoire qui tremble
    if (open > 0.25 && !want.tongueOut) want.tongueOut = Math.min(0.35, (open - 0.25) * 0.8);                        // bout de langue quand elle ouvre grand
    const k = 1 - Math.exp(-dt * (FL.phase === 'gasp' ? 16 : 11));
    for (const n of new Set([...Object.keys(want), ...Object.keys(FL.w)])) { FL.w[n] = (FL.w[n] || 0) + ((want[n] || 0) - (FL.w[n] || 0)) * k; if (FL.w[n] < 0.004 && !want[n]) delete FL.w[n]; }
    api.faceAdd = FL.w;
    const keep = L.keep;                                                 // part de l'expression fixe gardée pour la bouche et les paupières
    api.faceMul = { Jaw_Down: keep, MouthOpen: keep, Blink_Left: keep, Blink_Right: keep, UpperLipIn: keep, LowerLipIn: keep };
    api.faceBlinkOff = P.stage === 'climax' || FL.phase === 'roll' || FL.phase === 'ahegao';   // on ne cligne pas des yeux pendant ça
    api.eyeRoll = (FL.w.eyeLookUpLeft || 0) * 0.9;                       // les yeux eux-mêmes tournent vers le haut (os d'yeux : marche sur tous les modèles)
  }
  /* ----- vue à la première personne : la caméra est dans la tête du partenaire dominant -----
     On regarde ce qui se passe : son visage pendant une fellation, sinon l'endroit où les corps se rejoignent.
     Le glissement de la caméra (camAz / camEl) tourne la tête ; le zoom rapproche ou éloigne un peu. */
  const povQ = new T.Quaternion(), povV = V(), povL = V();
  let povOn = false;
  function povCamera(dt) {
    const W = api.partnerPoints && api.partnerPoints();
    if (!W || !W.head) { P.pov = false; setPov(false); return; }
    const sc = (api.partnerScene && api.partnerScene()) || '';
    const oral = /blow|titjob|handjob|facial|oral/i.test(sc) || P.rhythm === 'oral';
    const E = oral ? CAM_LIMITS.povEyeOral : CAM_LIMITS.povEye;
    const fwd = W.pelvis ? W.head.clone().sub(W.pelvis).setY(0) : V(0, 0, 1);                      // approximation : son avant
    const toHer = (rig.bones.Hips ? rig.bones.Hips.getWorldPosition(V()) : V()).sub(W.head).setY(0);
    const f = (toHer.lengthSq() > 1e-4 ? toHer : fwd).normalize(), side = V(-f.z, 0, f.x);
    const eye = W.head.clone().addScaledVector(side, E[0]).add(V(0, E[1], 0)).addScaledVector(f, E[2]);
    // ce qu'il regarde : son visage à elle pendant une fellation, sinon le point de jonction
    const herHead = rig.bones.Head ? rig.bones.Head.getWorldPosition(V()) : V(0, 1, 0);
    const junction = W.tip ? W.tip.clone() : herHead.clone();
    const look = oral ? herHead.clone() : herHead.clone().lerp(junction, 0.6);
    if (P.camFree) {                                                   // on tourne la tête avec le doigt
      const d = look.clone().sub(eye), r = d.length();
      const az = Math.atan2(d.x, d.z) + P.camAz * D2R, el = clamp(Math.asin(clamp(d.y / Math.max(r, 1e-4), -1, 1)) + P.camEl * D2R, -70 * D2R, 70 * D2R);
      look.set(eye.x + Math.sin(az) * Math.cos(el) * r, eye.y + Math.sin(el) * r, eye.z + Math.cos(az) * Math.cos(el) * r);
      look.y += clamp(P.camPan, CAM_LIMITS.panMin, CAM_LIMITS.panMax);
    }
    const k = 1 - Math.exp(-dt * 16);                                  // un peu de lissage, sinon la vue tremble trop
    povV.lerp(eye, k); povL.lerp(look, k);
    camera.position.copy(povV); camera.lookAt(povL);
    if (camera.fov !== CAM_LIMITS.povFov) { camera.fov = CAM_LIMITS.povFov; camera.near = Math.min(camera.near, 0.06); camera.updateProjectionMatrix(); }
  }
  function setPov(on) {
    on = !!on && !!(api.partnerPoints && api.partnerPoints());
    P.pov = on; povOn = on;
    if (api.partnerHideHead) api.partnerHideHead(on);                  // sa tête ne doit pas boucher la vue
    if (!on) { camera.fov = fov0; camera.near = near0; camera.updateProjectionMatrix(); povV.set(0, 0, 0); povL.set(0, 0, 0); }
    else { const W = api.partnerPoints(); if (W && W.head) { povV.copy(W.head); povL.copy(rig.bones.Head ? rig.bones.Head.getWorldPosition(V()) : V()); } }
    return P.pov;
  }
  function arms(c) {
    let AT = null; try { AT = api.armTargets ? api.armTargets() : null; } catch (e) { AT = null; }   // mains posées sur le partenaire (points du monde, image précédente)
    const w = armW; if (w < 0.02 || !(armSpec || AT)) return;
    const inv = scene.quaternion.clone().invert();
    for (const s of ['Left', 'Right']) {
      if (!(has(s + 'Arm') && has(s + 'ForeArm') && has(s + 'Hand'))) continue;
      const at = AT && AT[s]; if (!at && !armSpec) continue;
      const o = rig.out[s] || (s === 'Left' ? 1 : -1), sp = armSpec || { frame: 'body', dir: [0.2, -0.8, 0.4] }, frame = sp.frame || 'world';
      const p0 = wp(s + 'Hand');                                          // main telle que la pose de base (et le tronc) l'a laissée : point de départ de la transition
      rig.reset(s + 'Shoulder', s + 'Arm', s + 'ForeArm', s + 'Hand');
      const S0 = wp(s + 'Arm'), len = ((rig.l1[s] || 0.3) + (rig.l2[s] || 0.27)) * (sp.len || 0.9);
      const toW = (v) => (frame === 'body' ? v.clone().applyQuaternion(scene.quaternion) : v), mir = (a) => V(a[0] * o, a[1], a[2]);
      const dirW = toW(mir(sp.dir)).normalize(), target = at ? at.clone().sub(P.lastPos).lerp(p0, 1 - w) : S0.clone().addScaledVector(dirW, len);
      if (!at && sp.ground && groundY !== null) target.y = Math.min(target.y, 0.035 - groundY);   // mains posées à plat sur le lit (repère avant la mise au sol)
      if (!at) target.lerp(p0, 1 - w);
      const poleB = toW(mir(sp.elbow || [1, 0, -0.25])).applyQuaternion(inv), fingB = toW(mir(sp.fing || [0, 0, 1])).applyQuaternion(inv), palmB = toW(mir(sp.palm || [0, -1, 0])).applyQuaternion(inv);
      rig.reach(s, scene.worldToLocal(target.clone()), poleB, 0, fingB, palmB);
    }
  }
  function lookAtCamera(w) {                                             // la tête et le cou se tournent vers la caméra (dans des limites naturelles)
    if (!(has('Head') && has('Neck') && rig.restWQ && rig.restWQ.Head) || w < 0.01) return;
    const head = rig.bones.Head, neck = rig.bones.Neck;
    const fwdOf = () => V(0, 0, 1).applyQuaternion(head.getWorldQuaternion(new T.Quaternion()).multiply(rig.restWQ.Head.clone().invert()));
    let lt = null; try { lt = api.lookTarget ? api.lookTarget() : null; } catch (e) { lt = null; }   // regard vers le partenaire (sinon vers la caméra)
    const want = (lt ? lt.clone().sub(P.lastPos) : camera.position.clone()).sub(wp('Head')).normalize();
    let q = new T.Quaternion().setFromUnitVectors(fwdOf(), want);
    const ang = 2 * Math.acos(clamp(q.w, -1, 1)), maxA = 60 * D2R * w;
    if (ang > maxA) q = new T.Quaternion().slerp(q, maxA / ang);
    const half = new T.Quaternion().slerp(q, 0.45);
    rig.setWorldQ(neck, neck.getWorldQuaternion(new T.Quaternion()).premultiply(half));
    const q2 = new T.Quaternion().setFromUnitVectors(fwdOf(), want), a2 = 2 * Math.acos(clamp(q2.w, -1, 1)), m2 = maxA * 0.7;
    const q3 = a2 > m2 ? new T.Quaternion().slerp(q2, m2 / a2) : q2;
    rig.setWorldQ(head, head.getWorldQuaternion(new T.Quaternion()).premultiply(q3));
  }
  function frameCamera(dt, c) {
    if (!camera) return;
    const kind = VIEW_BONES[P.view] === undefined ? 'buste' : P.view, pts = [];
    const add = (n, r) => { if (has(n)) { const p = wp(n); pts.push([p.x, p.y, p.z, r]); } };
    if (VIEW_BONES[kind]) VIEW_BONES[kind].forEach((n) => add(n, kind === 'visage' ? 0.11 : 0.1));
    else SEGMENTS.forEach(([a, b, r]) => { add(a, r); add(b, r); });
    if (has('Head')) { const hu = V(0, 0.15, 0).applyQuaternion(rig.bones.Head.getWorldQuaternion(new T.Quaternion()).multiply(rig.restWQ.Head.clone().invert())); const h = wp('Head'); pts.push([h.x + hu.x, h.y + hu.y, h.z + hu.z, 0.04]); }
    if (!pts.length) return;
    const az = c.az * D2R, el = c.el * D2R;
    let toCam = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
    let ov = null; try { ov = api.poseCam ? api.poseCam(kind) : null; } catch (e) { ov = null; }   // partenaire visible : vue de côté du couple (et lui dans le cadre en vue « corps »)
    if (ov) { if (ov.dir) toCam = ov.dir; if (ov.points) pts.push(...ov.points); }
    if (P.pov) { povCamera(dt); return; }                              // vue à la première personne : on prend sa place
    const fit = fitCamera(pts, toCam, camera.fov || 28, camera.aspect || 0.75, VIEW_MARGIN[kind] || 1.15);
    const np = V(...fit.pos), nl = V(...fit.look);
    if (P.camFree) {                                                     // l'utilisateur a bougé la caméra : le cadrage auto reste, on tourne autour
      const d = np.clone().sub(nl), dist = d.length();
      const el0 = Math.asin(clamp(d.y / Math.max(dist, 1e-4), -1, 1)), az0 = Math.atan2(d.x, d.z);
      const az = az0 + P.camAz * D2R;
      const el = clamp(el0 + P.camEl * D2R, CAM_LIMITS.elMin * D2R, CAM_LIMITS.elMax * D2R);
      const r = dist * clamp(P.camZoom, CAM_LIMITS.zoomMin, CAM_LIMITS.zoomMax);
      nl.y += clamp(P.camPan, CAM_LIMITS.panMin, CAM_LIMITS.panMax);
      np.set(nl.x + Math.sin(az) * Math.cos(el) * r, Math.max(0.06, nl.y + Math.sin(el) * r), nl.z + Math.cos(az) * Math.cos(el) * r);
    }
    if (![np.x, np.y, np.z, nl.x, nl.y, nl.z].every(Number.isFinite)) return;
    if (!camPos) { camPos = camera.position.clone(); camLook = nl.clone(); }
    const k = 1 - Math.exp(-dt * 2.6); camPos.lerp(np, k); camLook.lerp(nl, k);
    camera.position.copy(camPos); camera.lookAt(camLook);
  }

  function tick(t, dt) {
    if (!P.pose || !tgt) return;
    try {
      if (!cur) cur = JSON.parse(JSON.stringify(tgt));
      const kk = 1 - Math.exp(-dt * 2.3); cur = blend(cur, tgt, kk); armW += (((armSpec || (api.armTargets && (() => { try { return api.armTargets(); } catch (e) { return null; } })())) ? 1 : 0) - armW) * kk;
      // mouvement rythmé selon l'étape (#17) : fréquence et amplitude lissées, proportionnelles au curseur « mouvement »
      const RT = RHYTHM[P.stage || ''] || RHYTHM.calm, kr = 1 - Math.exp(-dt * 1.2);
      P.ampS += (RT.a - P.ampS) * kr; P.freqS += (RT.f * P.tempo - P.freqS) * kr;
      P.phase = (P.phase + 2 * Math.PI * P.freqS * dt) % (2 * Math.PI * 1000);
      const ph = P.phase, m = P.motion * P.ampS, kind = P.rhythm;
      const u = ph / TAU, depth = thrustDepth(u), g = depth * 2 - 1;      // g (partagé avec le partenaire) : aller très vif, retour lent
      const hitNow = depthPrev < 0.9 && depth >= 0.9 && m > 0.03;         // le coup touche
      depthPrev = depth;
      if (hitNow) { api.rhythm.hits++; api.rhythm.hit = 1; } else api.rhythm.hit *= Math.exp(-dt * MOTION.hitDecay);
      const hit = api.rhythm.hit * MOTION.jolt;
      const mv = { hp: 0, sp: 0, hdp: 0, hr: 0, tf: 0, sf: 0, tr: 0, push: 0 };
      if (kind === 'ride') {                                             // elle monte et descend : elle retombe d'un coup, elle remonte plus lentement
        mv.tf = MOTION.rideLift * m * depth; mv.hp = 7 * m * Math.sin(ph + 0.6); mv.sp = -4 * m * Math.sin(ph + 0.9) - 3 * m * hit; mv.hdp = 3 * m * Math.sin(ph + 1.4) - 5 * m * hit;
      } else if (kind === 'thrust') {                                    // elle reçoit les coups de reins : le corps est poussé puis revient
        const dHer = thrustDepth(u - MOTION.thrustLag) * 2 - 1;           // son corps suit avec un peu de retard
        mv.push = MOTION.thrustPush * m * dHer;
        mv.hp = 3 * m * dHer; mv.sp = -2.2 * m * dHer - 2.5 * m * hit; mv.hdp = 2.6 * m * dHer - 5 * m * hit;   // le buste encaisse, la tête part en arrière
      } else if (kind === 'oral') {                                      // va-et-vient de la tête vers lui
        mv.push = -0.03 * m * depth; mv.hdp = 7 * m * (depth * 2 - 1); mv.sp = 2.5 * m * Math.sin(ph - 0.4);
      } else if (kind === 'lick') {                                      // elle reçoit : bassin qui ondule lentement
        mv.hp = 4.5 * m * Math.sin(ph * 0.5); mv.sp = -3 * m * Math.sin(ph * 0.5 + 0.5); mv.hdp = -3 * m * Math.sin(ph * 0.5 + 0.9); mv.hr = 2 * m * Math.sin(ph * 0.25);
      } else {                                                           // seule : léger balancement du bassin
        mv.hp = 3.2 * m * Math.sin(ph); mv.sp = -2.4 * m * Math.sin(ph - 0.7); mv.hdp = 1.6 * m * Math.sin(ph - 1.2); mv.hr = 2 * m * Math.sin(ph * 0.5);
      }
      if (P.stage === 'climax') {                                        // tremblements par vagues, dos cambré, tête en arrière
        const burst = Math.max(0, Math.sin(t * 0.55)) ** 2, n = Math.sin(t * 58.4) * 0.5 + Math.sin(t * 73.5 + 1) * 0.3 + Math.sin(t * 82.3 + 2) * 0.2;
        mv.tr = n * 2.4 * P.motion * P.ampS * (0.3 + 0.7 * burst); mv.sp += -5 * m; mv.hdp += -7 * m * burst;
      } else if (P.stage === 'aftermath') { mv.sp += 2.4 * m * Math.sin(ph); mv.hdp += 1.3 * m * Math.sin(ph - 0.4); }   // respiration profonde
      if (m < 0.1 && MOTION.breathe) {                                   // au repos : respiration (le buste se soulève, la tête suit)
        const br = Math.sin(t * 1.15);
        mv.sp += -1.5 * MOTION.breathe * br * (1 - m * 10); mv.hdp += 0.6 * MOTION.breathe * br * (1 - m * 10);
      }
      Object.assign(api.rhythm, { ph, m, g, kind, stage: P.stage || '', depth });
      if (P.faceLife) liveFace(t, dt, ph, g, kind);

      // 1) corps remis dans le repère du modèle, puis tronc et bassin
      scene.rotation.set(0, yaw0, 0, 'YXZ'); scene.position.set(0, 0, 0); scene.updateMatrixWorld(true);
      const D = (v) => v * D2R, hp = cur.hp + mv.hp, hr = cur.hr + mv.hr;
      rig.turn('Hips', AXX, D(hp)); rig.turn('Hips', AXY, D(cur.hy), true); rig.turn('Hips', AXZ, D(hr), true);
      ['Spine', 'Spine1', 'Spine2'].forEach((n, i) => {
        const add = n === 'Spine1';                                      // Spine1 : déjà posé par avatar.js (respiration) → on ajoute ; les autres sont réécrits depuis le repos
        rig.turn(n, AXX, D((cur.sp + mv.sp) * SPW[i]), add); rig.turn(n, AXY, D(cur.sy * SPW[i]), true); rig.turn(n, AXZ, D(cur.sr * SPW[i]), true);
      });
      rig.turn('Neck', AXX, D((cur.hdp + mv.hdp) * 0.5), true); rig.turn('Neck', AXY, D(cur.hdy * 0.5), true); rig.turn('Neck', AXZ, D(cur.hdr * 0.5), true);
      rig.turn('Head', AXX, D((cur.hdp + mv.hdp) * 0.5), true); rig.turn('Head', AXY, D(cur.hdy * 0.5), true); rig.turn('Head', AXZ, D(cur.hdr * 0.5), true);
      // 2) jambes : directions des segments
      for (const s of ['Left', 'Right']) {
        const side = rig.out[s] || (s === 'Left' ? 1 : -1), p = s === 'Left' ? cur.L : cur.R, tr = mv.tr * (s === 'Left' ? 1 : -0.8);
        const th = dirFrom(p.tf + mv.tf + tr, p.ta + tr * 0.5, side), sh = dirFrom(p.sf + mv.sf + tr * 0.6, p.sa, side);
        aim(s + 'UpLeg', s + 'Leg', th); aim(s + 'Leg', s + 'Foot', sh); aim(s + 'Foot', s + 'ToeBase', toeDir(sh, p.ft));
      }
      // 3) orientation du corps entier
      scene.rotation.set(D(cur.rp), yaw0 + D(cur.ry), D(cur.rr), 'YXZ'); scene.updateMatrixWorld(true);
      // 4) bras, tête vers la caméra
      arms(cur); lookAtCamera(P.look * (api.speaking ? 1 : 0.9));
      scene.updateMatrixWorld(true);
      // 5) pose sur le sol : le point le plus bas touche le plan (référence = pied debout, mesurée à l'installation) ; le corps reste centré
      if (groundRest === null) groundRest = lowest();
      const low = lowest() - groundRest, hip = wp('Hips');
      P.liftS += (P.lift - P.liftS) * (1 - Math.exp(-dt * 2));
      const ty = -low + cur.dy + P.liftS;
      const moving = m > 0.02, kc = 1 - Math.exp(-dt * (moving ? 0.5 : 6));   // en mouvement : sol suivi de près, recentrage très lent (les genoux ne glissent pas)
      groundY = groundY === null ? ty : lerp(groundY, ty, 1 - Math.exp(-dt * (moving ? 22 : 8)));
      centerX = lerp(centerX, -hip.x, kc); centerZ = lerp(centerZ, -hip.z, kc);
      const off = api.rhythm.herOffset.set(0, 0, 0); if (mv.push && api.rhythm.dir) off.copy(api.rhythm.dir).multiplyScalar(mv.push);
      scene.position.set(centerX, groundY, centerZ).add(off); scene.updateMatrixWorld(true); P.lastPos.copy(scene.position);
      const hf = rig.bones.Head ? rig.bones.Head.getWorldQuaternion(new T.Quaternion()).multiply(rig.restWQ.Head.clone().invert()) : null;
      api.headFrame = hf;                                                // repère de la tête : la vie au repos y accroche le regard
      // 6) caméra
      frameCamera(dt, cur);
      if (![groundY, centerX, centerZ].every(Number.isFinite)) throw new Error('valeurs non numériques');
    } catch (e) {
      console.error('[Avatar] pose désactivée (retour à la pose d\'origine) :', e);
      P.failed++; P.error = String(e && e.message || e); stop();
    }
  }
  api.extras.push(tick);

  /* ---------- pose automatique d'après la scène et l'humeur ---------- */
  function fromScene(sheet, emotion, force) {
    P.stage = (sheet && sheet.stage) || '';
    if (!P.auto) return P.pose;
    const r = poseForScene(sheet, emotion), now = performance.now() / 1000;
    let id = r.pose;
    if (!id) {                                                           // aucune position : pose de repos selon l'étape / l'humeur, qui change lentement
      const list = candidates(P.stage, emotion, P.maxGroup);
      if (!force && P.pose && list.includes(P.pose) && now - P.lastAuto < rnd(25, 50)) return P.pose;
      const others = list.filter((x) => x !== P.pose); id = (others.length ? others : list)[Math.floor(Math.random() * (others.length || list.length))];
    }
    id = limitIntensity(id, P.stage, emotion, P.maxGroup);
    if (id !== P.pose) setPose(id);
    P.lastAuto = now;
    return P.pose;
  }

  // la vue (Corps / Buste / Visage) est mémorisée : le cadrage s'y adapte
  const baseView = api.view;
  api.view = (k) => { if (k && VIEW_BONES[k] !== undefined) P.view = k; if (!P.pose) return baseView(k); camPos = null; };
  const api2 = {
    get pose() { return P.pose; }, get def() { return P.def || null; }, get auto() { return P.auto; }, set auto(v) { P.auto = !!v; },
    get motion() { return P.motion; }, set motion(v) { P.motion = clamp(+v || 0, 0, 1); },
    get maxGroup() { return P.maxGroup; }, set maxGroup(v) { if (RANK[v] !== undefined) P.maxGroup = v; },
    get error() { return P.error || ''; },
    get rhythm() { return P.rhythm; }, set rhythm(v) { P.rhythm = ['thrust', 'ride', 'oral', 'lick'].includes(v) ? v : 'none'; },
    get faceLife() { return P.faceLife; }, set faceLife(v) { P.faceLife = !!v; if (!v) { api.faceAdd = null; api.faceMul = null; } },
    get lift() { return P.lift; }, set lift(v) { P.lift = clamp(+v || 0, 0, 0.4); },
    /* ----- caméra libre : on tourne autour des corps, on zoome, on monte ou descend la visée ----- */
    /* ----- vue à la première personne (on prend la place de l'homme / de la futanari) ----- */
    get pov() { return P.pov; }, set pov(v) { setPov(v); },
    togglePov() { return setPov(!P.pov); },
    camOrbit(dxPx, dyPx) { P.camFree = true; P.camAz -= dxPx * CAM_LIMITS.dragAz; P.camEl = clamp(P.camEl + dyPx * CAM_LIMITS.dragEl, -120, 120); return this.camState; },
    camZoomBy(f) { P.camFree = true; P.camZoom = clamp(P.camZoom * f, CAM_LIMITS.zoomMin, CAM_LIMITS.zoomMax); return P.camZoom; },
    camPanBy(dy) { P.camFree = true; P.camPan = clamp(P.camPan + dy, CAM_LIMITS.panMin, CAM_LIMITS.panMax); return P.camPan; },
    camReset() { P.camFree = false; P.camAz = P.camEl = P.camPan = 0; P.camZoom = 1; },
    get camFree() { return P.camFree; },
    get camState() { return { az: +P.camAz.toFixed(1), el: +P.camEl.toFixed(1), zoom: +P.camZoom.toFixed(2), pan: +P.camPan.toFixed(2), free: P.camFree }; },
    set camState(v) { if (!v) return; P.camAz = +v.az || 0; P.camEl = +v.el || 0; P.camZoom = +v.zoom || 1; P.camPan = +v.pan || 0; P.camFree = !!v.free; },
    get tempo() { return P.tempo; }, set tempo(v) { P.tempo = clamp(+v || 1, 0.3, 2.5); },
    get stage() { return P.stage || ''; }, set stage(v) { P.stage = String(v || ''); },
    set: setPose, stop, fromScene, list: poseList,
    lab: { get: () => JSON.parse(JSON.stringify(P.def || POSES.debout)), set: (def) => setPose(def, { snap: false }) },
    dispose() { const i = api.extras.indexOf(tick); if (i >= 0) api.extras.splice(i, 1); stop(); api.view = baseView; },
  };
  return api2;
}
