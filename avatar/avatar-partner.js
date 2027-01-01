/* avatar-partner.js — #15 partenaire masculin générique + positions de couple + décor minimal (matelas).

   - Le partenaire est un MANNEQUIN SANS VISAGE (capsules et ellipsoïdes, aucune texture) : il reste anonyme, toute l'attention va sur elle.
   - Il est placé d'après la position de la scène (catalogue POSITIONS de test4.html : doggy, cowgirl, missionary…) :
     un point de son corps (bassin, bouche) est aligné sur un point du corps de la femme (vulve, bouche, poitrine), puis ses jambes et ses bras
     sont résolus par cinématique inverse (genoux et pieds au sol, mains sur ses hanches, ses cuisses, sa tête…).
   - Le rythme (coups de reins, chevauchée…) vient d'avatar-pose.js (api.rhythm) : les deux corps bougent ensemble.
   - S'installe sur api.extras APRÈS avatar-pose.js. Si un calcul échoue, le partenaire est simplement caché : jamais de plantage.

   Repère du mannequin : origine au bassin, +Y vers la tête, +Z vers l'avant (son ventre), +X vers sa gauche. Distances en mètres, angles en degrés. */

/* ---------- PARAMÈTRES MODIFIABLES ---------- */
export const PARTNER_OPTS = {
  tone: 'neutre',   // teinte du mannequin : 'neutre' (gris beige) | 'clair' | 'mat' | 'fonce' | 'ombre' (silhouette sombre)
  size: 1.0,        // taille : 1 = 1,78 m ; 0.9 à 1.1 conseillé
  anatomy: true,    // sexe visible (forme simple) ; false = mannequin lisse
  bed: true,        // matelas sous le couple quand ils sont au sol
  bedColor: 0xe6e0ea, // couleur du drap
  thrust: 0.09,     // amplitude du coup de reins (m), multipliée par l'étape de la scène et le curseur « mouvement »
  follow: 1.4,      // vitesse à laquelle il suit le corps de la femme (1/s) : plus haut = plus collé, mais il suit aussi son rebond
  height: 1.82,     // taille de l'homme réaliste (avatar/homme.glb) en mètres, multipliée par « size »
  futaScale: 1.04,  // partenaire femme à pénis (copie du corps de la femme) : taille relative
  futaSkin: '#d9a98d', // couleur de son sexe (procédural)
  penisScale: 1.15, // grosseur du sexe (1 = proportions normales, 1.4 = très gros)
  penisLength: 1,   // longueur (1 = la distance calculée entre le bassin et la cible)
  glansColor: '#b9705f',  // couleur du gland (un peu plus rouge que la peau)
  shadows: true,    // ombres douces au sol sous les corps
};
/* 2e partenaire (2 hommes, 2 femmes à pénis…) : où il se place selon la position du 1er
   mouth = debout ou à genoux devant son visage ; hand = devant elle, elle le caresse ; pussy = derrière elle, en elle */
export const SECOND_ROLE_3D = { blowjob_kneel: 'hand', facial: 'hand', titjob: 'hand', handjob: 'hand', sixtynine: 'pussy', facesit: 'mouth', cunnilingus: 'mouth' };
const SECOND_SCENES = {
  mouth: { label: '2e : bouche', mode: 'auto', face: 'HEAD', anchor: 'P', target: 'M', depth: -0.11, lean: -4, hands: 'head', rhythm: 'thrust', look: 'camera' },
  hand:  { label: '2e : main', mode: 'auto', face: 'HEAD', anchor: 'P', target: 'M', depth: -0.3, lean: -2, hands: 'none', rhythm: 'none', look: 'camera' },
  pussy: { label: '2e : en elle', mode: 'kneel', face: 'Y', spread: 14, anchor: 'P', target: 'V', depth: 0.02, lean: 6, hands: 'hips', rhythm: 'thrust', look: 'camera' },
};
export const TONES = { neutre: 0xb0a194, clair: 0xe0bba2, mat: 0xb5825e, fonce: 0x6a432f, ombre: 0x2a2a32 };
export const TONE_MUL = { neutre: 1, clair: 1.15, mat: 0.85, fonce: 0.55, ombre: 0.15 };   // homme réaliste : sa texture multipliée par ce facteur

/* ---------- positions de couple ----------
   pose   : pose de la femme (avatar-pose.js)          mode : kneel | stand | back (lui sur le dos) | prone (sur le ventre) | plank | spoon | sit | null (seule)
   face   : (kneel, stand, sit) direction de son regard, dans le repère de la femme : 'Y' (vers sa tête), 'Z' (dans son dos, même sens qu'elle), '-Z' (face à elle)
   H      : (back, prone, plank) direction de SA tête, dans le repère de la femme
   anchor : point de lui aligné ('P' = base du sexe, 'mouth' = bouche) sur target : point d'elle ('V' = vulve, 'M' = bouche, 'C' = poitrine)
   depth  : décalage le long de son regard (m) : positif = plus profond en elle, négatif = devant elle ; lift : elle est soulevée de tant (m)
   lean   : buste penché en avant (degrés) ; head : tête penchée ; spread : écart des genoux (degrés)
   hands  : où vont SES mains (hips, thighs, knees, legs, ground, head, waist, back, none) ; herHands : où vont les mains de la femme (sur lui)
   rhythm : thrust (il donne les coups de reins) | ride (elle chevauche) | oral | lick | none ; look : 'him' (elle le regarde) ou 'camera'
   cam    : vue de côté du couple : el = hauteur (degrés), az = rotation vers sa tête à elle (degrés) */
export const SCENES = {
  doggy:           { label: 'Levrette (à quatre pattes)', pose: 'quatre_pattes_cambree', mode: 'kneel', face: 'Y', spread: 14, anchor: 'P', target: 'V', depth: 0.02, lean: 6, hands: 'hips', rhythm: 'thrust', look: 'camera', cam: { el: 14, az: 18 } },
  standing_doggy:  { label: 'Levrette debout', pose: 'penchee_appui', mode: 'stand', face: 'Z', anchor: 'P', target: 'V', depth: 0.02, lean: 12, hands: 'hips', rhythm: 'thrust', look: 'camera', cam: { el: 8, az: 18 } },
  missionary:      { label: 'Missionnaire', pose: 'allongee_dos_jambes_ouvertes', mode: 'kneel', face: 'Y', spread: 34, anchor: 'P', target: 'V', depth: 0.02, lean: 24, hands: 'hips', rhythm: 'thrust', look: 'him', cam: { el: 24, az: 22 } },
  edge_bed:        { label: 'Au bord du lit', pose: 'allongee_dos_jambes_ouvertes', mode: 'kneel', face: 'Y', spread: 34, anchor: 'P', target: 'V', depth: 0.02, lean: 6, hands: 'knees', rhythm: 'thrust', look: 'him', cam: { el: 22, az: 22 } },
  legs_shoulders:  { label: 'Jambes sur ses épaules', pose: 'allongee_dos_jambes_relevees', mode: 'kneel', face: 'Y', spread: 22, anchor: 'P', target: 'V', depth: 0.02, lean: 6, hands: 'legs', rhythm: 'thrust', look: 'him', cam: { el: 18, az: 20 } },
  mating_press:    { label: 'Mating press', pose: 'allongee_dos_jambes_relevees', mode: 'kneel', face: 'Y', spread: 28, anchor: 'P', target: 'V', depth: 0.02, lean: 52, hands: 'ground', rhythm: 'thrust', look: 'him', cam: { el: 16, az: 20 } },
  cowgirl:         { label: 'Elle sur lui (cowgirl)', pose: 'chevauche', mode: 'back', H: 'Z', anchor: 'P', target: 'V', head: 22, hands: 'thighs', herHands: 'chest', rhythm: 'ride', look: 'him', cam: { el: 12, az: 28 } },
  reverse_cowgirl: { label: 'Cowgirl inversée', pose: 'chevauche_dos', mode: 'back', H: '-Z', anchor: 'P', target: 'V', head: 22, hands: 'hips', herHands: 'thighs', rhythm: 'ride', look: 'camera', cam: { el: 12, az: -28 } },
  lap_face:        { label: 'Assise sur lui, face à face', pose: 'chevauche', mode: 'sit', face: '-Z', anchor: 'P', target: 'V', lean: -14, hands: 'back', herHands: 'shoulders', rhythm: 'ride', look: 'him', cam: { el: 10, az: 30 } },
  facesit:         { label: 'Assise sur son visage', pose: 'chevauche', mode: 'back', H: '-Z', anchor: 'mouth', target: 'V', head: 28, hands: 'thighs', herHands: 'chest', rhythm: 'ride', look: 'camera', cam: { el: 14, az: 28 } },
  sixtynine:       { label: '69', pose: 'quatre_pattes', mode: 'back', H: '-Y', anchor: 'mouth', target: 'V', head: 34, hands: 'hips', rhythm: 'lick', look: 'camera', cam: { el: 16, az: 0 } },
  cunnilingus:     { label: 'Cunnilingus', pose: 'allongee_dos_jambes_ouvertes', mode: 'prone', H: 'Y', anchor: 'mouth', target: 'V', depth: -0.03, hands: 'thighs', rhythm: 'lick', look: 'him', cam: { el: 22, az: 25 } },
  prone_bone:      { label: 'À plat ventre (prone bone)', pose: 'ventre_plat', mode: 'plank', H: 'Y', anchor: 'P', target: 'V', depth: 0.02, hands: 'ground', rhythm: 'thrust', look: 'camera', cam: { el: 18, az: 20 } },
  spooning:        { label: 'Cuillère', pose: 'allongee_cote', mode: 'spoon', anchor: 'P', target: 'V', depth: 0.02, hands: 'waist', rhythm: 'thrust', look: 'camera', cam: { el: 30, az: 0 } },
  blowjob_kneel:   { label: 'Fellation, à genoux', pose: 'genoux', mode: 'stand', face: '-Z', anchor: 'P', target: 'M', depth: -0.12, lean: -4, hands: 'head', herHands: 'histhighs', rhythm: 'oral', look: 'him', cam: { el: 6, az: -15 } },
  facial:          { label: 'Sur le visage', pose: 'genoux', mode: 'stand', face: '-Z', anchor: 'P', target: 'M', depth: -0.22, lean: -2, hands: 'none', rhythm: 'none', look: 'camera', cam: { el: 6, az: -40 } },
  titjob:          { label: 'Entre ses seins', pose: 'genoux', mode: 'stand', face: '-Z', anchor: 'P', target: 'C', depth: -0.02, lean: -2, hands: 'none', herHands: 'breasts', rhythm: 'oral', look: 'him', cam: { el: 6, az: -20 } },
  handjob:         { label: 'Branlette', pose: 'genoux', mode: 'stand', face: '-Z', anchor: 'P', target: 'C', depth: -0.24, lean: -2, hands: 'none', herHands: 'penis', rhythm: 'none', look: 'him', cam: { el: 6, az: -25 } },
  against_wall:    { label: 'Contre le mur', pose: 'adossee_mur', mode: 'stand', face: '-Z', anchor: 'P', target: 'V', depth: 0.0, lean: 4, lift: 0.1, hands: 'hips', herHands: 'shoulders', rhythm: 'thrust', look: 'him', cam: { el: 6, az: 0 } },
  standing_carry:  { label: 'Portée debout', pose: 'adossee_mur', mode: 'stand', face: '-Z', anchor: 'P', target: 'V', depth: 0.0, lean: 4, lift: 0.2, hands: 'hips', herHands: 'shoulders', rhythm: 'thrust', look: 'him', cam: { el: 6, az: 0 } },
  ballerina:       { label: 'Ballerine (debout)', pose: 'debout_hanche', mode: 'stand', face: '-Z', anchor: 'P', target: 'V', depth: 0.0, lean: 2, lift: 0.07, hands: 'hips', herHands: 'shoulders', rhythm: 'thrust', look: 'him', cam: { el: 6, az: 0 } },
  solo:            { label: 'Seule', pose: 'allongee_dos_jambes_ouvertes', mode: null, rhythm: 'lick' },
  kneeling:        { label: 'À genoux', pose: 'genoux', mode: null, rhythm: 'none' },
  standing:        { label: 'Debout', pose: 'debout_hanche', mode: null, rhythm: 'none' },
};
export const sceneList = () => Object.entries(SCENES).map(([id, s]) => ({ id, label: s.label, duo: !!s.mode }));
const UPRIGHT_POSES = /^(debout|adossee|penchee)/;                     // poses debout : pas de matelas

/* ---------- proportions du partenaire (repère local, origine au bassin) ----------
   mannequin : 1,78 m ; homme réaliste : lues sur son squelette (voir modelB). Vecteurs [x, y, z] en m, côté gauche (le droit est symétrique). */
function mannequinB(k) {
  return { hipL: [0.095 * k, -0.07 * k, 0], P: [0, -0.095 * k, 0.085 * k], waist: [0, 0.16 * k, 0], chest: [0, 0.18 * k, 0.01 * k], neck: [0, 0.16 * k, 0], sh: [0.185 * k, 0.11 * k, -0.01 * k],
    head: [0, 0.12 * k, 0.015 * k], mouth: [0, -0.045 * k, 0.088 * k], thigh: 0.44 * k, shin: 0.43 * k, foot: 0.2 * k, ankleY: 0.075 * k, kneeR: 0.055 * k,
    upper: 0.29 * k, fore: 0.26 * k, hand: 0.17 * k, shaft: 0.15 * k, pelvisY: 0.11 * k, balls: [0, -0.045 * k, -0.015 * k] };
}
const D2R = Math.PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function installPartner(api, poseApi, opts = {}) {
  const T = api.THREE, rig = api.rig, root = api.root, scene = root.parent || api.scene;
  const O = { ...PARTNER_OPTS, ...opts };
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  const UP = V(0, 1, 0);
  const SECOND = opts.role === 'second';                               // 2e partenaire : pas de liens avec la femme (mains, regard, caméra), pas de matelas
  const st = { id: null, S: null, show: 'auto', who: '', ok: false, Vf: null, err: '', lastT: 0, thrustDir: V(0, 0, 1), force: false };

  /* ----- points du corps de la femme (repère de repos du modèle), transportés par les os comme la peau ----- */
  const sk = rig.body && rig.body.skeleton;
  const boneM = (name) => {                                            // matrice « repos -> maintenant » d'un os (comme le skinning)
    const b = rig.bones[name]; if (!b) return null;
    const i = sk ? sk.bones.indexOf(b) : -1;
    const M = new T.Matrix4();
    if (i >= 0) return M.multiplyMatrices(b.matrixWorld, sk.boneInverses[i]).multiply(rig.body.bindMatrix);
    return null;
  };
  const her = (name, p) => { const M = boneM(name); return M ? p.clone().applyMatrix4(M) : (rig.bones[name] ? rig.bones[name].getWorldPosition(V()) : V()); };
  const jw = (name) => (rig.bones[name] ? rig.bones[name].getWorldPosition(V()) : V());   // articulation de la femme, maintenant
  const restPos = (name) => {                                          // articulation au repos (repère du modèle)
    const b = rig.bones[name], i = sk && b ? sk.bones.indexOf(b) : -1;
    return i >= 0 ? V().setFromMatrixPosition(sk.boneInverses[i].clone().invert()) : (b ? rig.local(name) : V());
  };
  const D = rig.D || {};
  const REST = (() => {                                                // vulve, bouche, poitrine, hanches : lus sur le maillage au repos
    const r = {}, hips = restPos('Hips');
    try {                                                              // vulve : surface du milieu du corps tournée vers le bas, entre le pubis et le périnée
      const g = rig.body.geometry, pos = g.attributes.position, nor = g.attributes.normal, p = V(), nn = V(), sum = V(); let n = 0;
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i);
        if (Math.abs(p.x) > 0.012 || p.y > hips.y - 0.05 || p.y < hips.y - 0.22 || p.z < hips.z - 0.07 || p.z > hips.z + 0.09) continue;
        if (nor) { nn.fromBufferAttribute(nor, i); if (nn.y > -0.5) continue; }   // pas l'intérieur des cuisses (qui se touchent souvent au milieu)
        sum.add(p); n++;
      }
      r.V = n ? sum.divideScalar(n).add(V(0, 0.01, 0)) : hips.clone().add(V(0, -0.12, 0.02));
    } catch (e) { r.V = hips.clone().add(V(0, -0.12, 0.02)); }
    const head = restPos('Head');
    r.M = D.mouth ? D.mouth.clone().add(V(0, 0, -0.012)) : head.clone().add(V(0, -0.07, 0.1));
    const by = D.bustY || D.chestY || hips.y + 0.35;
    r.C = V(0, by, (D.zf ? D.zf(by) : 0.12) - 0.035);
    const hy = D.hipY || hips.y, hx = D.hx ? D.hx(hy) : 0.17, zc = D.zf ? (D.zf(hy) + D.zb(hy)) / 2 : hips.z;
    r.hipL = V(hx, hy, zc); r.hipR = V(-hx, hy, zc);
    r.breastL = V(0.13, by, (D.zf ? D.zf(by) : 0.12) - 0.06); r.breastR = r.breastL.clone().setX(-0.13);
    return r;
  })();

  /* ----- mannequin ----- */
  const group = new T.Group(); group.name = 'Partenaire'; group.visible = false; scene.add(group);
  const caps = new T.Group(); caps.name = 'Mannequin'; group.add(caps);           // mannequin en capsules (remplacé par l'homme réaliste quand il est chargé)
  const mat = new T.MeshStandardMaterial({ color: TONES[O.tone] || TONES.neutre, roughness: 0.58, metalness: 0 });
  const sphG = new T.SphereGeometry(1, 24, 16);
  function limb(rA, rB) {                                             // segment effilé : cylindre (rayon rA au départ, rB au bout) + deux sphères
    const g = new T.Group(), c = new T.Mesh(new T.CylinderGeometry(rB, rA, 1, 20, 1, true), mat), a = new T.Mesh(sphG, mat), b = new T.Mesh(sphG, mat);
    a.scale.setScalar(rA); b.scale.setScalar(rB); g.add(c, a, b); caps.add(g);
    g.userData = { c, a, b, rA, rB };
    return g;
  }
  const Yax = V(0, 1, 0);
  function place(g, A, B) {
    const { c, a, b, rA, rB } = g.userData, d = B.clone().sub(A), L = d.length() || 1e-4;
    a.position.copy(A); b.position.copy(B); c.position.copy(A).addScaledVector(d, 0.5);
    c.quaternion.setFromUnitVectors(Yax, d.divideScalar(L)); c.scale.set(1, L, 1);
  }
  function blob(sx, sy, sz) { const m = new T.Mesh(sphG, mat); m.scale.set(sx, sy, sz); caps.add(m); return m; }

  /* ----- SEXE (modelé, pas une capsule) -----------------------------------------------------------
     Un profil tourné autour de l'axe : hampe, bourrelet de la couronne, gland bombé. Le maillage fait
     1 de long sur l'axe Y (base en 0) : on l'étire ensuite entre le bassin et la cible, et on règle la
     grosseur à part. Le gland est teinté par couleur de sommet (un seul matériau, donc un seul appel).
     PARAMÈTRES MODIFIABLES : le profil ci-dessous, en fractions de la longueur. */
  const PENIS_PROFILE = [                                              // [rayon relatif, position sur la longueur]
    [0.00, 0.00], [0.135, 0.005], [0.145, 0.03], [0.142, 0.18], [0.138, 0.42], [0.134, 0.60], [0.128, 0.70],
    [0.122, 0.745], [0.150, 0.775], [0.156, 0.80], [0.150, 0.85], [0.134, 0.91], [0.105, 0.955], [0.055, 0.985], [0.00, 1.0],
  ];
  function makePenis() {
    const pts = PENIS_PROFILE.map(([r, y]) => new T.Vector2(Math.max(r, 0.0001), y));
    const g = new T.LatheGeometry(pts, 26);
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3), c1 = new T.Color(1, 1, 1), c2 = new T.Color(O.glansColor);
    for (let i = 0; i < pos.count; i++) {                              // teinte du gland : mélange progressif à partir de la couronne
      const y = pos.getY(i), k = Math.max(0, Math.min(1, (y - 0.70) / 0.12));
      const c = c1.clone().lerp(c2, k * 0.85);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new T.MeshStandardMaterial({ color: 0xd8a389, roughness: 0.42, metalness: 0, vertexColors: true });
    const mesh = new T.Mesh(g, m); mesh.castShadow = true; mesh.frustumCulled = false;
    const ballsG = new T.Mesh(sphG, m); ballsG.castShadow = true;
    const grp = new T.Group(); grp.add(mesh, ballsG); grp.visible = false; group.add(grp);
    return { grp, mesh, balls: ballsG, mat: m };
  }
  let PEN = null;
  function penisPlace(W, q) {                                          // entre le bassin et la cible, orienté vers elle
    if (!PEN) PEN = makePenis();
    const on = !!O.anatomy && st.ok;
    PEN.grp.visible = on; if (!on) return;
    const d = W.tip.clone().sub(W.P), L = Math.max(0.04, d.length()) * O.penisLength;
    PEN.mesh.position.copy(W.P);
    PEN.mesh.quaternion.setFromUnitVectors(Yax, d.normalize());
    // le profil est donné en fractions de la longueur : la grosseur suit donc la longueur, × penisScale
    const girth = L * O.penisScale * (MODEL && MODEL.kind === 'femme' ? 0.95 : 1);
    PEN.mesh.scale.set(girth, L, girth);
    PEN.balls.position.copy(W.balls); PEN.balls.quaternion.copy(q);
    PEN.balls.scale.set(0.26 * girth, 0.21 * girth, 0.23 * girth);
    const skin = MODEL && MODEL.kind === 'femme' ? new T.Color(O.futaSkin) : new T.Color(0xd8a389).multiplyScalar(TONE_MUL[O.tone] ?? 1);
    PEN.mat.color.copy(skin);
  }
  const S_ = O.size;
  let B = mannequinB(S_);
  const parts = {
    pelvis: blob(0.165 * S_, 0.11 * S_, 0.115 * S_), belly: blob(0.15 * S_, 0.13 * S_, 0.11 * S_), chest: blob(0.185 * S_, 0.16 * S_, 0.115 * S_),
    head: blob(0.085 * S_, 0.112 * S_, 0.1 * S_), neck: limb(0.05 * S_, 0.046 * S_),
    upL: limb(0.052 * S_, 0.042 * S_), upR: limb(0.052 * S_, 0.042 * S_), foL: limb(0.04 * S_, 0.031 * S_), foR: limb(0.04 * S_, 0.031 * S_), haL: limb(0.032 * S_, 0.022 * S_), haR: limb(0.032 * S_, 0.022 * S_),
    thL: limb(0.082 * S_, 0.056 * S_), thR: limb(0.082 * S_, 0.056 * S_), shL: limb(0.056 * S_, 0.038 * S_), shR: limb(0.056 * S_, 0.038 * S_), ftL: limb(0.036 * S_, 0.03 * S_), ftR: limb(0.036 * S_, 0.03 * S_),
    shaft: limb(0.023 * S_, 0.02 * S_), balls: blob(0.034 * S_, 0.03 * S_, 0.03 * S_), glans: blob(0.026 * S_, 0.024 * S_, 0.026 * S_),
  };
  const bed = new T.Mesh(new T.BoxGeometry(2.1, 0.22, 2.2), new T.MeshStandardMaterial({ color: O.bedColor, roughness: 0.92 }));
  bed.name = 'Matelas'; bed.position.y = -0.11; bed.visible = false; scene.add(bed);

  /* ----- squelette du mannequin (repère local) ----- */
  const rx = (deg, v) => v.clone().applyAxisAngle(V(1, 0, 0), deg * D2R);
  function skeletonLocal(lean, headP) {                                 // bassin, buste, tête : le bassin bascule de la moitié du buste
    const L = {}, v = (a) => V(a[0], a[1], a[2]), mi = (a) => V(-a[0], a[1], a[2]);
    L.pelvis = V(); L.P = rx(lean * 0.5, v(B.P)); L.hipL = rx(lean * 0.5, v(B.hipL)); L.hipR = rx(lean * 0.5, mi(B.hipL));
    L.waist = rx(lean * 0.5, v(B.waist));
    L.chest = L.waist.clone().add(rx(lean, v(B.chest)));
    L.neck = L.chest.clone().add(rx(lean, v(B.neck)));
    L.shL = L.chest.clone().add(rx(lean, v(B.sh))); L.shR = L.chest.clone().add(rx(lean, mi(B.sh)));
    L.head = L.neck.clone().add(rx(lean + headP, v(B.head)));
    L.mouth = L.head.clone().add(rx(lean + headP, v(B.mouth)));
    return L;
  }
  function ik2(A, Tg, l1, l2, pole) {                                 // deux os : renvoie le point du milieu (genou, coude) et l'extrémité atteinte
    const d = Tg.clone().sub(A), dist = clamp(d.length(), Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.999), u = d.normalize();
    const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(l1 * l1 - a * a, 0));
    let pp = pole.clone().sub(u.clone().multiplyScalar(pole.dot(u))); if (pp.lengthSq() < 1e-6) pp = V(0, 1, 0).cross(u); pp.normalize();
    return { mid: A.clone().addScaledVector(u, a).addScaledVector(pp, h), end: A.clone().addScaledVector(u, dist) };
  }
  const basis = (X, Y, Z) => new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(X, Y, Z));
  const horiz = (v) => { const h = V(v.x, 0, v.z); return h.lengthSq() > 1e-6 ? h.normalize() : V(0, 0, 1); };
  const herAxes = () => { const q = root.getWorldQuaternion(new T.Quaternion()); return { X: V(1, 0, 0).applyQuaternion(q), Y: V(0, 1, 0).applyQuaternion(q), Z: V(0, 0, 1).applyQuaternion(q) }; };
  const axisOf = (ax, s) => { const n = s.replace('-', ''), v = ax[n].clone(); return s[0] === '-' ? v.negate() : v; };

  /* ----- un pas : place le mannequin, renvoie ses points (monde) ----- */
  let J = null;
  function solve(dt) {
    let S = st.S; const ax = herAxes(), rh = api.rhythm || { m: 0, g: 0, ph: 0, herOffset: V() };
    const tgtPt = S.target === 'M' ? her('Head', REST.M) : S.target === 'C' ? her('Spine2', REST.C) : her('Hips', REST.V);
    tgtPt.sub(rh.herOffset || V());                                    // sans le rebond de la femme
    const kf = 1 - Math.exp(-dt * O.follow);
    if (!st.Vf || dt > 0.5) st.Vf = tgtPt.clone(); else st.Vf.lerp(tgtPt, kf);
    const Tp = st.Vf.clone();
    // orientation
    let X, Y, Z, F;
    if (S.mode === 'auto') S = { ...S, mode: tgtPt.y > 0.62 ? 'stand' : 'kneel' };   // devant son visage : debout ou à genoux selon sa hauteur
    if (S.face === 'HEAD') {                                           // face à son visage
      const hq = rig.bones.Head.getWorldQuaternion(new T.Quaternion()).multiply(rig.restWQ.Head.clone().invert());
      const hf = V(0, 0, 1).applyQuaternion(hq), hh = V(hf.x, 0, hf.z);
      F = (hh.length() > 0.5 ? hh.normalize() : horiz(ax.Y)).negate(); Y = UP.clone(); Z = F.clone(); X = Y.clone().cross(Z);
    } else if (S.mode === 'kneel' || S.mode === 'stand' || S.mode === 'sit') { F = horiz(axisOf(ax, S.face)); Y = UP.clone(); Z = F.clone(); X = Y.clone().cross(Z); }
    else if (S.mode === 'back') { Y = horiz(axisOf(ax, S.H)); Z = UP.clone(); X = Y.clone().cross(Z); F = Y.clone().negate(); }   // il regarde vers le haut ; poussée vers le haut
    else if (S.mode === 'prone' || S.mode === 'plank') { Y = horiz(axisOf(ax, S.H)); Z = UP.clone().negate(); X = Y.clone().cross(Z); F = Y.clone(); }
    else { Y = ax.Y.clone(); Z = ax.Z.clone(); X = ax.X.clone(); F = Z.clone(); }   // spoon : même orientation qu'elle, dans son dos
    const q = basis(X, Y, Z);
    // poussée (#17) : il donne les coups de reins (thrust), suit à peine quand elle chevauche (ride)
    const m = rh.m || 0, ph = rh.ph || 0;
    let push = 0, lean = S.lean || 0, headP = S.head || 0;
    if (S.rhythm === 'thrust') { push = O.thrust * m * (rh.g !== undefined ? rh.g : Math.sin(ph)); lean -= push * 110; }   // même courbe que la femme (coup vif, retrait lent)
    else if (S.rhythm === 'ride') push = -0.012 * m * Math.sin(ph);
    else if (S.rhythm === 'lick') headP += 6 * m * Math.sin(ph * 1.3);
    const thrustDir = S.mode === 'back' ? UP.clone() : S.mode === 'spoon' ? Z.clone() : F.clone();
    st.thrustDir.copy(thrustDir);
    const L = skeletonLocal(lean, headP), toW = (v) => v.clone().applyQuaternion(q);
    const anchorL = S.anchor === 'mouth' ? L.mouth : L.P;
    const target = Tp.clone().addScaledVector(F, S.depth || 0);
    const pel = target.clone().sub(toW(anchorL));
    // hauteur imposée par le sol pour les modes allongés
    if (S.mode === 'back' || S.mode === 'prone') {
      pel.y = B.pelvisY;
      if (S.anchor === 'mouth') {                                     // la bouche monte vers elle : la tête se redresse (au plus 60°)
        for (let k = 0; k < 6; k++) { const Lk = skeletonLocal(lean, headP), mo = pel.clone().add(toW(Lk.mouth)); const dy = target.y - mo.y; if (Math.abs(dy) < 0.01) break; headP = clamp(headP + dy * 160 * (S.mode === 'prone' ? -1 : 1), -60, 60); if (S.mode === 'prone') lean = clamp(lean + dy * 60 * -1, -35, 0); }
        const Lk = skeletonLocal(lean, headP), mo = toW(Lk.mouth); pel.x = target.x - mo.x; pel.z = target.z - mo.z;
      }
    }
    if (S.mode === 'sit') pel.y = B.pelvisY + 0.01;
    pel.addScaledVector(thrustDir, push);
    const Lf = skeletonLocal(lean, headP), W = {};
    for (const k in Lf) W[k] = pel.clone().add(toW(Lf[k]));
    const k = 1, l1 = B.thigh, l2 = B.shin;
    // jambes
    for (const s of ['L', 'R']) {
      const sg = s === 'L' ? 1 : -1, hip = W['hip' + s];
      if (S.mode === 'kneel' || S.mode === 'plank') {                 // genoux au sol, tibias à plat vers l'arrière
        const spread = (S.spread ?? 12) * D2R, fwdH = S.mode === 'plank' ? Y.clone().negate() : F.clone();
        const dirH = fwdH.clone().applyAxisAngle(UP, sg * spread * (S.mode === 'plank' ? -1 : 1)).normalize();
        const hy = hip.y - B.kneeR; let d = Math.sqrt(Math.max(l1 * l1 - hy * hy, 0));
        if (hy > l1) { const lift = hy - l1; for (const key in W) W[key].y -= lift; }   // trop haut pour ses jambes : il descend (léger décalage plutôt que des genoux en l'air)
        const knee = V(hip.x, B.kneeR, hip.z).addScaledVector(dirH, S.mode === 'plank' ? Math.max(d, 0.25) : d);
        const back = F.clone().negate(); if (S.mode === 'plank') back.copy(Y).negate();
        const ankle = knee.clone().addScaledVector(back, l2 * 0.98).setY(B.ankleY * 0.7).addScaledVector(X, sg * 0.03);
        W['knee' + s] = knee; W['ankle' + s] = ankle; W['toe' + s] = ankle.clone().addScaledVector(back, B.foot).setY(0.03);
      } else if (S.mode === 'stand') {                                // pieds au sol, genoux vers l'avant
        const foot = V(hip.x, B.ankleY, hip.z).addScaledVector(X, sg * 0.05).addScaledVector(F, -0.03);
        const reach = (l1 + l2) * 0.995, dd = hip.distanceTo(foot);
        if (dd > reach) { const lift = hip.y - (foot.y + Math.sqrt(Math.max(reach * reach - (hip.x - foot.x) ** 2 - (hip.z - foot.z) ** 2, 0))); for (const key in W) W[key].y -= lift; }
        const r = ik2(W['hip' + s], foot, l1, l2, F.clone().add(V(0, 0.1, 0)));
        W['knee' + s] = r.mid; W['ankle' + s] = r.end; W['toe' + s] = r.end.clone().addScaledVector(F, B.foot).setY(0.03);
      } else if (S.mode === 'back' || S.mode === 'sit') {             // jambes allongées, genoux un peu relevés
        const feetDir = S.mode === 'sit' ? F.clone() : Y.clone().negate();
        const out = X.clone().multiplyScalar(sg);
        const kneeDir = feetDir.clone().multiplyScalar(Math.cos(18 * D2R)).addScaledVector(UP, Math.sin(18 * D2R)).addScaledVector(out, 0.16).normalize();
        const knee = hip.clone().addScaledVector(kneeDir, l1);
        const dy = B.ankleY - knee.y, hzl = Math.sqrt(Math.max(l2 * l2 - dy * dy, 0));
        const ankle = knee.clone().addScaledVector(feetDir, hzl).addScaledVector(out, 0.04); ankle.y = B.ankleY;
        W['knee' + s] = knee; W['ankle' + s] = ankle; W['toe' + s] = ankle.clone().addScaledVector(UP, B.foot * 0.8).addScaledVector(feetDir, 0.05);
      } else if (S.mode === 'prone') {                                // à plat ventre, jambes tendues vers l'arrière
        const back = Y.clone().negate(), out = X.clone().multiplyScalar(sg);
        const knee = hip.clone().addScaledVector(back, l1).addScaledVector(out, 0.08); knee.y = 0.07;
        const ankle = knee.clone().addScaledVector(back, l2).addScaledVector(out, 0.03); ankle.y = 0.08;
        W['knee' + s] = knee; W['ankle' + s] = ankle; W['toe' + s] = ankle.clone().addScaledVector(back, 0.04).setY(0.02);
      } else {                                                        // spoon : jambes pliées comme les siennes
        const d1 = Y.clone().negate().applyAxisAngle(X, -40 * D2R), d2 = Y.clone().negate().applyAxisAngle(X, 30 * D2R);
        const knee = hip.clone().addScaledVector(d1, l1).addScaledVector(X, sg * 0.03), ankle = knee.clone().addScaledVector(d2, l2);
        W['knee' + s] = knee; W['ankle' + s] = ankle; W['toe' + s] = ankle.clone().addScaledVector(Z, B.foot * 0.9);
      }
    }
    // spoon : posé sur le sol (point le plus bas à hauteur du matelas)
    if (S.mode === 'spoon') { let low = Infinity; for (const key in W) low = Math.min(low, W[key].y); const lift = low - 0.07; for (const key in W) W[key].y -= lift; }
    // bras
    const hp = handTargets(S.hands, W, X, Y, Z, F);
    for (const s of ['L', 'R']) {
      const sg = s === 'L' ? 1 : -1, sh = W['sh' + s], tgt = hp[s];
      const pole = Y.clone().multiplyScalar(-0.6).addScaledVector(X, sg * 0.8).addScaledVector(Z, -0.4);
      const r = ik2(sh, tgt, B.upper, B.fore, pole);
      W['el' + s] = r.mid; W['wr' + s] = r.end;
      const hd = r.end.clone().sub(r.mid).normalize();
      W['hand' + s] = r.end.clone().addScaledVector(hd, B.hand * 0.85);
    }
    // sexe : vers sa vulve (ou sa bouche, sa poitrine)
    const shaftDir = (S.target && S.anchor === 'P') ? st.Vf.clone().sub(W.P).add(F.clone().multiplyScalar(0.12)).normalize() : F.clone().addScaledVector(UP, 0.3).normalize();
    W.tip = W.P.clone().addScaledVector(shaftDir, B.shaft);
    W.balls = W.P.clone().add(toW(V(...B.balls)));
    return { W, q, lean, headP, X, Y, Z, F };
  }
  function handTargets(kind, W, X, Y, Z, F) {
    const k = S_ * (MODEL ? 1.05 : 1), sideOf = (a, b) => (a.clone().sub(W.pelvis).dot(X) >= b.clone().sub(W.pelvis).dot(X) ? [a, b] : [b, a]);
    let pair = null;
    if (kind === 'hips') pair = [her('Hips', REST.hipL), her('Hips', REST.hipR)].map((p) => p.addScaledVector(p.clone().sub(jw('Hips')).normalize(), 0.02));
    else if (kind === 'thighs') pair = ['Left', 'Right'].map((s) => jw(s + 'UpLeg').lerp(jw(s + 'Leg'), 0.45).add(V(0, 0.07, 0)));
    else if (kind === 'knees') pair = ['Left', 'Right'].map((s) => jw(s + 'Leg').add(V(0, 0.05, 0)));
    else if (kind === 'legs') pair = ['Left', 'Right'].map((s) => jw(s + 'Leg').lerp(jw(s + 'Foot'), 0.55));
    else if (kind === 'ground') pair = ['Left', 'Right'].map((s) => { const a = jw(s + 'Arm'), c = jw('Spine2'); const o = horiz(a.clone().sub(c)); return a.addScaledVector(o, 0.14).setY(0.05); });
    else if (kind === 'head') { const h = jw('Head'), q = rig.bones.Head.getWorldQuaternion(new T.Quaternion()).multiply(rig.restWQ.Head.clone().invert()), hx = V(1, 0, 0).applyQuaternion(q), hy = V(0, 1, 0).applyQuaternion(q); const hz = V(0, 0, 1).applyQuaternion(q); pair = [h.clone().addScaledVector(hx, 0.06).addScaledVector(hy, 0.1).addScaledVector(hz, -0.03), h.clone().addScaledVector(hx, -0.06).addScaledVector(hy, 0.1).addScaledVector(hz, -0.03)]; }   // mains sur le dessus de sa tête : les bras passent au-dessus du visage
    else if (kind === 'waist') { const ax = herAxes(), s1 = jw('Spine1'); pair = [s1.clone().addScaledVector(ax.Z, 0.15), jw('Spine2').addScaledVector(ax.Y, 0.1).addScaledVector(ax.Z, -0.05)]; }
    else if (kind === 'back') { const ax = herAxes(), s1 = jw('Spine1'); pair = [s1.clone().addScaledVector(ax.Z, -0.13).addScaledVector(ax.X, 0.08), s1.clone().addScaledVector(ax.Z, -0.13).addScaledVector(ax.X, -0.08)]; }
    if (pair) { const [l, r] = sideOf(pair[0], pair[1]); return { L: l, R: r }; }
    const rest = (s) => W['sh' + s].clone().addScaledVector(Y, -0.5 * k).addScaledVector(X, (s === 'L' ? 1 : -1) * 0.07).addScaledVector(Z, 0.06);   // bras le long du corps
    return { L: rest('L'), R: rest('R') };
  }

  /* ----- partenaire réaliste : homme (avatar/homme.glb) ou femme à pénis (copie du corps de la femme) ----------
     Les deux sont pilotés par les mêmes points (bassin, genoux, mains…). Noms logiques -> os réels (map) ; les os
     intermédiaires (spine_02, neck_02…) suivent leur parent. Rotation finale = rotation calculée × orientation de repos. */
  let MODEL = null, GEN = 0;                                          // GEN : seul le dernier chargement demandé s'affiche
  const ORDER = ['pelvis', 'spine', 'chest', 'neck', 'head', 'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r',
    'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r', 'penis'];
  function setupModel(r2, map, kind, extras = {}) {
    r2.position.set(0, 0, 0); r2.quaternion.identity(); r2.scale.setScalar(1); r2.updateMatrixWorld(true);
    const bones = {}, rest = {}, RQ = {}, all = [], restLocal = new Map();
    r2.traverse((o) => { if (o.isBone) { all.push(o); restLocal.set(o, o.quaternion.clone()); } if (o.isSkinnedMesh) o.frustumCulled = false; });
    for (const n in map) { const b = map[n]; if (!b) continue; bones[n] = b; rest[n] = b.getWorldPosition(V()); RQ[n] = b.getWorldQuaternion(new T.Quaternion()); }
    const need = ['pelvis', 'spine', 'chest', 'neck', 'head', 'upperarm_l', 'lowerarm_l', 'hand_l', 'thigh_l', 'calf_l', 'foot_l'];
    if (need.some((n) => !bones[n])) throw new Error('squelette incompatible (il manque : ' + need.filter((n) => !bones[n]).join(', ') + ')');
    const pt = (n, fb) => (extras[n] ? V(...extras[n]) : fb);
    rest.head_end = pt('head_end', rest.head.clone().add(V(0, 0.2, 0)));
    for (const a of ['l', 'r']) {
      rest['hand_end_' + a] = pt('hand_end_' + a, rest['hand_' + a].clone().add(rest['hand_' + a].clone().sub(rest['lowerarm_' + a]).multiplyScalar(0.6)));
      rest['toe_end_' + a] = pt('toe_end_' + a, rest['ball_' + a] ? rest['ball_' + a].clone().add(V(0, -0.01, 0.07)) : rest['foot_' + a].clone().add(V(0, -0.07, 0.2)));
    }
    if (bones.penis) rest.penis_end = pt('penis_end', rest.penis.clone().add(V(0, -0.12, 0.05)));
    const box = new T.Box3().setFromObject(r2), H = extras.height || (box.max.y - box.min.y) || 1.8;
    const s = kind === 'femme' ? O.futaScale * O.size : O.height / H * O.size;
    const mouth = extras.mouth ? V(...extras.mouth) : (kind === 'femme' && D.mouth ? D.mouth.clone() : rest.head.clone().add(V(0, 0.05, 0.1)));
    r2.scale.setScalar(s); r2.visible = true; group.add(r2);
    const mats = []; r2.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) { mats.push(m); m.userData.c0 = m.color.clone(); } });
    if (MODEL) disposeModel();
    MODEL = { root: r2, bones, rest, RQ, all, restLocal, s, mouth, mats, kind };
    const len = (a, b) => rest[a].distanceTo(rest[b]) * s, d = (a, b) => rest[b].clone().sub(rest[a]).multiplyScalar(s).toArray();
    const Pf = kind === 'femme' ? REST.V.clone().sub(rest.pelvis).add(V(0, 0.035, 0.025)).multiplyScalar(s).toArray() : [0, -0.09 * s, 0.12 * s];   // femme à pénis : sexe à la place du pubis
    B = { hipL: d('pelvis', 'thigh_l'), P: bones.penis ? d('pelvis', 'penis') : Pf, waist: d('pelvis', 'spine'), chest: d('spine', 'chest'), neck: d('chest', 'neck'), sh: d('chest', 'upperarm_l'),
      head: d('neck', 'head'), mouth: mouth.clone().sub(rest.head).multiplyScalar(s).toArray(), thigh: len('thigh_l', 'calf_l'), shin: len('calf_l', 'foot_l'), foot: len('foot_l', 'toe_end_l'),
      ankleY: rest.foot_l.y * s, kneeR: 0.06 * s, upper: len('upperarm_l', 'lowerarm_l'), fore: len('lowerarm_l', 'hand_l'), hand: len('hand_l', 'hand_end_l'),
      shaft: bones.penis ? len('penis', 'penis_end') * 1.3 : 0.19 * s, pelvisY: (kind === 'femme' ? 0.15 : 0.17) * s, balls: [0, -0.05 * s, -0.02 * s] };
    caps.visible = false; tintModel(); st.Vf = null;
    return true;
  }
  async function loadModel(url) {                                      // homme réaliste (os pelvis, spine, chest… sans rotation de repos)
    const g = ++GEN, { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const gltf = await new GLTFLoader().loadAsync(url), r2 = gltf.scene, map = {};
    if (g !== GEN) { r2.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); return false; }   // remplacé entre-temps
    r2.traverse((o) => { if (o.isBone && ORDER.includes(o.name)) map[o.name] = o; });
    return setupModel(r2, map, 'homme', gltf.userData || {});
  }
  // femme à pénis : copie du corps de la femme (géométrie et textures partagées : peu de mémoire en plus), couleur de cheveux à part
  const UE_NAMES = { pelvis: 'pelvis', spine: 'spine_01', chest: 'spine_05', neck: 'neck_01', head: 'head', clavicle_l: 'clavicle_l', upperarm_l: 'upperarm_l', lowerarm_l: 'lowerarm_l', hand_l: 'hand_l',
    clavicle_r: 'clavicle_r', upperarm_r: 'upperarm_r', lowerarm_r: 'lowerarm_r', hand_r: 'hand_r', thigh_l: 'thigh_l', calf_l: 'calf_l', foot_l: 'foot_l', ball_l: 'ball_l',
    thigh_r: 'thigh_r', calf_r: 'calf_r', foot_r: 'foot_r', ball_r: 'ball_r' };
  const MIXAMO_NAMES = { pelvis: 'Hips', spine: 'Spine', chest: 'Spine2', neck: 'Neck', head: 'Head', clavicle_l: 'LeftShoulder', upperarm_l: 'LeftArm', lowerarm_l: 'LeftForeArm', hand_l: 'LeftHand',
    clavicle_r: 'RightShoulder', upperarm_r: 'RightArm', lowerarm_r: 'RightForeArm', hand_r: 'RightHand', thigh_l: 'LeftUpLeg', calf_l: 'LeftLeg', foot_l: 'LeftFoot', ball_l: 'LeftToeBase',
    thigh_r: 'RightUpLeg', calf_r: 'RightLeg', foot_r: 'RightFoot', ball_r: 'RightToeBase' };
  const HAIR_COLORS = { blonde: 0xf2d9a0, platinum: 0xfaf6ee, red: 0x9b3a1e, redhead: 0x9b3a1e, ginger: 0xc8601f, auburn: 0x7a2e18, black: 0x141214, brunette: 0x3a2416, brown: 0x4a2c1c, pink: 0xe8a0c0, blue: 0x2e6fe0, silver: 0xb9bdc4, white: 0xe8e6e2 };
  async function useHerClone(desc = '') {
    const g = ++GEN, { clone } = await import('three/addons/utils/SkeletonUtils.js');
    if (g !== GEN) return false;
    const r2 = clone(root), byName = {};
    r2.traverse((o) => {
      if (o.isBone) { const k = o.name.replace(/^mixamorig[_: ]?/i, ''); byName[k] = o; if (rig.tpose[k]) o.quaternion.copy(rig.tpose[k]); }
      if (o.isMesh) {
        o.material = [].concat(o.material).map((m) => m.clone()); if (o.material.length === 1) o.material = o.material[0];   // matériaux propres (sans les détails peints de la femme)
        if (/tights|stocking|collant/i.test(o.name + ' ' + (o.parent ? o.parent.name : ''))) o.visible = false; else o.visible = true;
      }
    });
    const names = rig.ue ? UE_NAMES : MIXAMO_NAMES, map = {};
    for (const n in names) if (byName[names[n]]) map[n] = byName[names[n]];
    const hc = Object.keys(HAIR_COLORS).find((k) => new RegExp('\\b' + k + '\\b', 'i').test(desc));
    if (hc) r2.traverse((o) => {                                     // teinte qui garde le relief de la texture (même sur des cheveux noirs)
      if (o.isMesh && /hair|cheveu|brow|sourcil/i.test(o.name + ' ' + [].concat(o.material).map((m) => m.name).join(' '))) for (const m of [].concat(o.material)) {
        const tint = new T.Color(HAIR_COLORS[hc]);
        m.onBeforeCompile = (sh) => { sh.uniforms.hairTint = { value: tint }; sh.fragmentShader = 'uniform vec3 hairTint;\n' + sh.fragmentShader.replace('#include <alphamap_fragment>',
          '#include <alphamap_fragment>\n  { float lu = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); diffuseColor.rgb = hairTint * (0.8 + 1.6 * lu); }'); };
        m.customProgramCacheKey = () => 'hairTint'; m.needsUpdate = true;
      }
    });
    return setupModel(r2, map, 'femme');
  }
  function disposeModel(fromApi) {
    if (fromApi === true) GEN++;                                       // « mannequin » demandé : annule les chargements en cours
    if (!MODEL) return;
    MODEL.root.removeFromParent();
    if (MODEL.kind === 'femme') MODEL.root.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) m.dispose(); });   // géométrie et textures partagées avec la femme : on ne les libère pas
    else MODEL.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) for (const m of [].concat(o.material)) { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); } });
    MODEL = null; B = mannequinB(S_); caps.visible = true; st.Vf = null;
    futa.shaft.visible = futa.glans.visible = futa.balls.visible = false;
  }
  function tintModel() { if (MODEL && MODEL.kind !== 'femme') for (const m of MODEL.mats) m.color.copy(m.userData.c0).multiplyScalar(TONE_MUL[O.tone] ?? 1); }
  const AXX = V(1, 0, 0), rxq = (deg) => new T.Quaternion().setFromAxisAngle(AXX, deg * D2R);
  function frameQ(d0, r0, d, r) {                                      // rotation qui amène (direction, référence) du repos sur (d, r)
    const a = d0.clone().normalize(), b = d.clone().normalize();
    const ra = r0.clone().sub(a.clone().multiplyScalar(r0.dot(a))).normalize();
    let rb = r.clone().sub(b.clone().multiplyScalar(r.dot(b))); if (rb.lengthSq() < 1e-8) rb = Math.abs(b.y) < 0.9 ? V(0, 1, 0).cross(b) : V(1, 0, 0).cross(b); rb.normalize();
    const M0 = new T.Matrix4().makeBasis(a, ra, a.clone().cross(ra)), M1 = new T.Matrix4().makeBasis(b, rb, b.clone().cross(rb));
    return new T.Quaternion().setFromRotationMatrix(M1.multiply(M0.transpose()));
  }
  const swing = (Qp, d0, d) => new T.Quaternion().setFromUnitVectors(d0.clone().applyQuaternion(Qp).normalize(), d.clone().normalize()).multiply(Qp);
  const tq = new T.Quaternion();
  function drive(R) {
    const M = MODEL, { W, q, lean, headP } = R, r = M.rest, s = M.s, bn = M.bones, Dq = {}, WP = {};
    const dir = (a, b) => r[b].clone().sub(r[a]).normalize();
    const fk = (b, p) => { WP[b] = WP[p].clone().add(r[b].clone().sub(r[p]).multiplyScalar(s).applyQuaternion(Dq[p])); };
    const perp = (v, axis) => { const u = axis.clone().normalize(); return v.clone().sub(u.multiplyScalar(v.dot(u))); };
    M.root.position.copy(W.pelvis).sub(r.pelvis.clone().multiplyScalar(s)); M.root.quaternion.identity();
    WP.pelvis = W.pelvis.clone(); Dq.pelvis = q.clone().multiply(rxq(lean * 0.5));
    Dq.spine = q.clone().multiply(rxq(lean)); fk('spine', 'pelvis');
    Dq.chest = Dq.spine.clone(); fk('chest', 'spine');
    Dq.neck = q.clone().multiply(rxq(lean + headP)); fk('neck', 'chest');
    Dq.head = Dq.neck.clone(); fk('head', 'neck');
    const Zw = V(0, 0, 1).applyQuaternion(q);
    for (const [a, S2] of [['l', 'L'], ['r', 'R']]) {
      if (bn['clavicle_' + a]) { Dq['clavicle_' + a] = Dq.chest.clone(); fk('clavicle_' + a, 'chest'); fk('upperarm_' + a, 'clavicle_' + a); } else { fk('upperarm_' + a, 'chest'); }
      const el = W['el' + S2], wr = W['wr' + S2], hd = W['hand' + S2], dU = el.clone().sub(WP['upperarm_' + a]);
      let ref = perp(wr.clone().sub(el), dU); if (ref.lengthSq() < 4e-4) ref = Zw.clone();     // côté vers lequel le coude plie
      Dq['upperarm_' + a] = frameQ(dir('upperarm_' + a, 'lowerarm_' + a), V(0, 0, 1), dU, ref); fk('lowerarm_' + a, 'upperarm_' + a);
      Dq['lowerarm_' + a] = swing(Dq['upperarm_' + a], dir('lowerarm_' + a, 'hand_' + a), wr.clone().sub(WP['lowerarm_' + a])); fk('hand_' + a, 'lowerarm_' + a);
      Dq['hand_' + a] = swing(Dq['lowerarm_' + a], dir('hand_' + a, 'hand_end_' + a), hd.clone().sub(WP['hand_' + a]));
      fk('thigh_' + a, 'pelvis');
      const kn = W['knee' + S2], an = W['ankle' + S2], to = W['toe' + S2], dT = kn.clone().sub(WP['thigh_' + a]);
      let rl = perp(kn.clone().sub(an), dT); if (rl.lengthSq() < 4e-4) rl = Zw.clone();            // le genou regarde à l'opposé du tibia plié
      Dq['thigh_' + a] = frameQ(dir('thigh_' + a, 'calf_' + a), V(0, 0, 1), dT, rl); fk('calf_' + a, 'thigh_' + a);
      Dq['calf_' + a] = swing(Dq['thigh_' + a], dir('calf_' + a, 'foot_' + a), an.clone().sub(WP['calf_' + a])); fk('foot_' + a, 'calf_' + a);
      Dq['foot_' + a] = swing(Dq['calf_' + a], dir('foot_' + a, 'toe_end_' + a), to.clone().sub(WP['foot_' + a]));
      if (bn['ball_' + a]) Dq['ball_' + a] = Dq['foot_' + a].clone();
    }
    if (bn.penis) bn.penis.scale.setScalar(0.001);                     // celui du modèle est grossier : on le masque, le sexe modelé prend sa place
    for (const b of M.all) b.quaternion.copy(M.restLocal.get(b));     // os intermédiaires : position de repos par rapport à leur parent
    M.root.updateMatrixWorld(true);
    for (const n of ORDER) {
      const b = bn[n]; if (!b || !Dq[n]) continue;
      const want = Dq[n].clone().multiply(M.RQ[n]);
      b.parent.updateWorldMatrix(true, false); b.parent.getWorldQuaternion(tq);
      b.quaternion.copy(tq.invert().multiply(want));
    }
    futa.shaft.visible = futa.glans.visible = futa.balls.visible = false;   // remplacés par le sexe modelé (penisPlace)
  }
  const futaMat = new T.MeshStandardMaterial({ color: new T.Color(O.futaSkin), roughness: 0.5 });
  const futa = (() => {
    const shaft = new T.Group(), c = new T.Mesh(new T.CylinderGeometry(0.02, 0.023, 1, 20, 1, true), futaMat), a = new T.Mesh(sphG, futaMat), b = new T.Mesh(sphG, futaMat);
    a.scale.setScalar(0.023); b.scale.setScalar(0.02); shaft.add(c, a, b); shaft.userData = { c, a, b, rA: 0.023, rB: 0.02 };
    const glans = new T.Mesh(sphG, futaMat); glans.scale.set(0.026, 0.024, 0.026);
    const balls = new T.Mesh(sphG, futaMat); balls.scale.set(0.034, 0.028, 0.03);
    for (const m of [shaft, glans, balls]) { m.visible = false; group.add(m); }
    return { shaft, glans, balls };
  })();

  /* ----- rendu ----- */
  const qq = new T.Quaternion();
  function draw(R) {
    const { W, q, lean, headP } = R;
    const P = parts;
    P.pelvis.position.copy(W.pelvis).add(V(0, 0.01, -0.012).applyQuaternion(q)); P.pelvis.quaternion.copy(q);
    const qc = q.clone().multiply(qq.setFromAxisAngle(V(1, 0, 0), lean * D2R));
    P.belly.position.copy(W.waist); P.belly.quaternion.copy(q.clone().multiply(new T.Quaternion().setFromAxisAngle(V(1, 0, 0), lean * 0.5 * D2R)));
    P.chest.position.copy(W.chest).add(V(0, 0.05, 0).applyQuaternion(qc)); P.chest.quaternion.copy(qc);
    P.head.position.copy(W.head); P.head.quaternion.copy(q.clone().multiply(new T.Quaternion().setFromAxisAngle(V(1, 0, 0), (lean + headP) * D2R)));
    place(P.neck, W.neck, W.head.clone().lerp(W.neck, 0.45));
    place(P.upL, W.shL, W.elL); place(P.upR, W.shR, W.elR); place(P.foL, W.elL, W.wrL); place(P.foR, W.elR, W.wrR); place(P.haL, W.wrL, W.handL); place(P.haR, W.wrR, W.handR);
    place(P.thL, W.hipL, W.kneeL); place(P.thR, W.hipR, W.kneeR); place(P.shL, W.kneeL, W.ankleL); place(P.shR, W.kneeR, W.ankleR); place(P.ftL, W.ankleL, W.toeL); place(P.ftR, W.ankleR, W.toeR);
    P.shaft.visible = P.balls.visible = P.glans.visible = false;       // remplacés par le sexe modelé (penisPlace)
  }

  /* ----- liaison avec la femme : ses mains, son regard, la caméra ----- */
  function herHandTargets() {
    if (!st.ok || !J || !st.S || !st.S.herHands || !group.visible) return null;
    const { W, X, Z, F } = J, kind = st.S.herHands, ax = herAxes();
    let pair = null;
    if (kind === 'chest') pair = [W.chest.clone().addScaledVector(Z, 0.11).addScaledVector(X, 0.1), W.chest.clone().addScaledVector(Z, 0.11).addScaledVector(X, -0.1)];
    else if (kind === 'thighs') pair = [W.hipL.clone().lerp(W.kneeL, 0.6).addScaledVector(Z, 0.07), W.hipR.clone().lerp(W.kneeR, 0.6).addScaledVector(Z, 0.07)];
    else if (kind === 'histhighs') pair = [W.hipL.clone().lerp(W.kneeL, 0.3).addScaledVector(F, 0.085), W.hipR.clone().lerp(W.kneeR, 0.3).addScaledVector(F, 0.085)];
    else if (kind === 'shoulders') pair = [W.shL.clone().addScaledVector(Z, 0.03).add(V(0, 0.05, 0)), W.shR.clone().addScaledVector(Z, 0.03).add(V(0, 0.05, 0))];
    else if (kind === 'penis') pair = [W.P.clone().lerp(W.tip, 0.55), W.hipR.clone().lerp(W.kneeR, 0.25).addScaledVector(F, 0.08)];
    else if (kind === 'breasts') pair = [her('Spine2', REST.breastL).addScaledVector(ax.X, 0.04), her('Spine2', REST.breastR).addScaledVector(ax.X, -0.04)];
    if (!pair) return null;
    const a = pair[0], b = pair[1], dx = (p) => p.clone().sub(jw('Hips')).dot(ax.X);   // main gauche d'elle = point le plus à sa gauche
    return dx(a) >= dx(b) ? { Left: a, Right: b } : { Left: b, Right: a };
  }
  /* Vue à la première personne : on réduit l'os de la tête à presque rien (ça marche sur n'importe quel
     squelette) et on cache la tête du mannequin. Le reste du corps, lui, doit rester visible. */
  let headHidden = false;
  function hideHead(on) {
    on = !!on;
    if (on === headHidden) return headHidden;
    headHidden = on;
    const b = MODEL && MODEL.bones ? MODEL.bones.head : null;
    if (b) { if (on) { b.userData.s0 = b.userData.s0 || b.scale.clone(); b.scale.setScalar(0.001); } else if (b.userData.s0) b.scale.copy(b.userData.s0); }
    if (parts && parts.head) parts.head.visible = !on;                  // mannequin : la tête est un maillage à part
    return headHidden;
  }
  function camFor(kind) {
    if (!st.ok || !J || !st.S || !group.visible) return null;
    const c = st.S.cam || { el: 15, az: 20 }, W = J.W, md = st.S.mode;
    const axis = md === 'stand' || md === 'kneel' || md === 'sit' ? horiz(J.F) : horiz(W.head.clone().sub(W.ankleL.clone().lerp(W.ankleR, 0.5)));   // axe du couple : son regard, ou son corps allongé
    let perp = UP.clone().cross(axis).normalize(); const ax = herAxes(), dz = perp.dot(ax.Z);
    if (Math.abs(dz) > 0.3 ? dz < 0 : perp.dot(ax.X) < 0) perp.negate();   // côté où l'on voit son ventre, sinon toujours le même côté
    const az = (c.az || 0) * D2R, el = (c.el ?? 15) * D2R + (kind === 'visage' ? 0.1 : 0);
    const dh = perp.clone().multiplyScalar(Math.cos(az)).addScaledVector(axis, Math.sin(az)).normalize();
    const dir = dh.multiplyScalar(Math.cos(el)).addScaledVector(UP, Math.sin(el));
    const out = { dir: [dir.x, dir.y, dir.z] };
    if (kind === 'corps') {
      const W2 = api.partner2 ? api.partner2() : null, names = ['head', 'pelvis', 'kneeL', 'kneeR', 'ankleL', 'ankleR', 'handL', 'handR', 'chest'];
      out.points = [...names.map((n) => [W[n].x, W[n].y, W[n].z, 0.1]), ...(W2 ? names.map((n) => [W2[n].x, W2[n].y, W2[n].z, 0.1]) : [])];
    }
    return out;
  }
  function hook(on) {
    if (SECOND) { api.partner2 = on ? () => (st.ok && J ? J.W : null) : null; return; }
    if (on) {
      api.partnerPoints = () => (st.ok && J && group.visible ? J.W : null);   // points du partenaire (dont W.tip : le bout du sexe) pour le fluide
      api.partnerHideHead = hideHead;                                   // vue à la première personne : on escamote sa tête
      api.partnerScene = () => (st.ok && group.visible ? st.id || '' : '');
      api.armTargets = herHandTargets;
      api.lookTarget = () => (st.ok && J && st.S && group.visible && st.S.look === 'him' ? J.W.head.clone() : null);
      api.poseCam = camFor;
      api.rhythm && (api.rhythm.dir = st.thrustDir);
    } else {
      if (api.armTargets === herHandTargets) api.armTargets = null;
      api.partnerPoints = null; api.partnerScene = null; api.partnerHideHead = null; hideHead(false);
      api.lookTarget = null; api.poseCam = null; if (api.rhythm) api.rhythm.dir = null;
    }
  }

  function wanted() {
    if (!st.S || !st.S.mode || !poseApi || !poseApi.pose) return false;
    if (st.show === 'off') return false;
    if (SECOND) return !!(opts.first && opts.first.visible);            // le 2e n'apparaît qu'avec le 1er
    if (st.show === 'on' || st.force) return true;
    return !st.who || /\b(man|men|he|him|guy|boyfriend|husband|homme|lui|partenaire|mec)\b/i.test(st.who) || !/\b(women|two woman|woman and a woman|femmes)\b/i.test(st.who);
  }
  function tick(t, dt) {
    try {
      const show = wanted();
      bed.visible = !SECOND && !!O.bed && !!poseApi && !!poseApi.pose && !UPRIGHT_POSES.test(poseApi.pose);
      shadows(show);
      if (!show) { if (group.visible) { group.visible = false; st.ok = false; st.Vf = null; hook(false); } return; }
      root.updateMatrixWorld(true);
      J = solve(dt);
      if (MODEL) drive(J); else draw(J);
      penisPlace(J.W, J.q);   // le sexe modelé, commun à l'homme, à la femme à pénis et au mannequin
      if (bed.visible) { const c = J.W.pelvis.clone().lerp(jw('Hips'), 0.5); bed.position.set(c.x, -0.11, c.z); bed.quaternion.setFromUnitVectors(V(0, 0, 1), horiz(J.W.head.clone().sub(J.W.ankleL))); }
      if (!group.visible) { group.visible = true; hook(true); }
      st.ok = true; st.err = '';
      if (![J.W.pelvis.x, J.W.pelvis.y, J.W.pelvis.z].every(Number.isFinite)) throw new Error('valeurs non numériques');
    } catch (e) {
      st.err = String(e && e.message || e); st.ok = false; group.visible = false; hook(false);
      if (!st.warned) { st.warned = true; console.warn('[Avatar] partenaire masqué :', e); }
    }
  }
  api.extras.push(tick);

  /* ----- ombres douces au sol (une tache sombre sous chaque corps, sans calcul d'ombre coûteux) ----- */
  const shadowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.2)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t2 = new T.CanvasTexture(c); return t2; })();
  const shMat = new T.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
  const mkShadow = () => { const m = new T.Mesh(new T.PlaneGeometry(1, 1), shMat); m.rotation.x = -Math.PI / 2; m.renderOrder = -1; m.visible = false; scene.add(m); return m; };
  const shHer = SECOND ? null : mkShadow(), shHim = mkShadow();
  function shadowUnder(m, pts) {                                       // ovale qui couvre les points donnés (corps vu du dessus)
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    m.position.set((x0 + x1) / 2, 0.004, (z0 + z1) / 2); m.scale.set(x1 - x0 + 0.5, z1 - z0 + 0.5, 1); m.visible = true;
  }
  function shadows(show) {
    const on = !!O.shadows && !!poseApi && !!poseApi.pose;
    if (shHer) { if (on) shadowUnder(shHer, ['Head', 'Hips', 'LeftFoot', 'RightFoot', 'LeftHand', 'RightHand'].filter((n) => rig.bones[n]).map(jw)); else shHer.visible = false; }
    if (on && show && J) shadowUnder(shHim, ['head', 'pelvis', 'ankleL', 'ankleR', 'handL', 'handR'].map((n) => J.W[n])); else shHim.visible = false;
  }

  /* ----- scène : position du catalogue -> pose de la femme + partenaire + rythme ----- */
  function setScene(id) {
    const S = SCENES[id];
    if (!S) { st.id = null; st.S = null; st.ok = false; group.visible = false; hook(false); if (poseApi) { poseApi.rhythm = 'none'; poseApi.lift = 0; } return null; }
    st.id = id; st.S = S; st.Vf = null;
    if (poseApi && S.pose) poseApi.set(S.pose);
    if (poseApi) poseApi.lift = S.mode ? (S.lift || 0) : 0;
    if (poseApi) poseApi.rhythm = S.mode || id === 'solo' ? (S.rhythm || 'none') : 'none';
    return id;
  }
  function setSecondFor(firstId) {                                     // 2e partenaire : placé d'après la position du 1er
    const role = SECOND_ROLE_3D[firstId] || 'mouth', S = firstId && SCENES[firstId] && SCENES[firstId].mode ? SECOND_SCENES[role] : null;
    st.id = S ? 'second:' + role : null; st.S = S; st.Vf = null; if (!S) { st.ok = false; group.visible = false; hook(false); }
    return st.id;
  }
  return {
    SCENES, list: sceneList, setSecondFor, useHerClone,
    get force() { return st.force; }, set force(v) { st.force = !!v; },
    get scene() { return st.id; }, setScene,
    clear() { st.id = null; st.S = null; st.ok = false; group.visible = false; hook(false); if (poseApi) { poseApi.rhythm = 'none'; poseApi.lift = 0; } },
    set who(v) { st.who = String(v || ''); }, get who() { return st.who; },
    get show() { return st.show; }, set show(v) { st.show = ['auto', 'on', 'off'].includes(v) ? v : 'auto'; },
    get visible() { return group.visible; },
    get tone() { return O.tone; }, set tone(v) { if (TONES[v] !== undefined) { O.tone = v; mat.color.setHex(TONES[v]); tintModel(); } },
    loadModel, useMannequin: () => disposeModel(true), get model() { return MODEL ? MODEL.kind : 'mannequin'; },
    get anatomy() { return O.anatomy; }, set anatomy(v) { O.anatomy = !!v; },
    get bed() { return O.bed; }, set bed(v) { O.bed = !!v; },
    get error() { return st.err; },
    points() { return J ? J.W : null; },
    get rest() { return REST; },
    dispose() { const i = api.extras.indexOf(tick); if (i >= 0) api.extras.splice(i, 1); hook(false); disposeModel(); group.removeFromParent(); bed.removeFromParent(); for (const m of [shHer, shHim]) if (m) { m.removeFromParent(); m.geometry.dispose(); } shMat.dispose(); shadowTex.dispose(); futaMat.dispose(); group.traverse((o) => { if (o.geometry && o.geometry !== sphG) o.geometry.dispose(); }); mat.dispose(); sphG.dispose(); bed.geometry.dispose(); bed.material.dispose(); },
  };
}
