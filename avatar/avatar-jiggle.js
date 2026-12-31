/* avatar-jiggle.js — #18 rebond de la poitrine et des fesses (le squelette du modèle n'a pas d'os pour les seins).

   Principe :
   - à l'installation, chaque sommet du corps reçoit un poids pour 4 zones (sein gauche, sein droit, fesse gauche, fesse droite),
     calculé sur le maillage au repos : centre de chaque zone trouvé automatiquement (pointe des seins, rebondi des fesses), poids qui
     décroît du centre vers le bord ; les sommets des bras ne bougent pas ;
   - à chaque image, un ressort amorti par zone suit le corps (accélérations du buste et du bassin : coups de reins, chevauchée,
     respiration…) ; la gravité fait aussi « tomber » la poitrine selon la pose (allongée, à quatre pattes) ;
   - le déplacement est ajouté dans le shader, avant le skinning : aucun os ajouté, le fichier .glb n'est pas modifié.
   Les collants (s'ils sont affichés) reçoivent le même déplacement : rien ne traverse. */

/* ---------- PARAMÈTRES MODIFIABLES ---------- */
export const JIGGLE_OPTS = {
  intensity: 1,        // 0 = coupé, 1 = naturel, 2 = très marqué
  breast: { freq: 2.2, damp: 0.16, gain: 0.9, sag: 0.022, max: 0.04 },   // freq Hz (plus bas = plus mou), damp 0–1 (plus bas = rebondit plus longtemps), gain, sag = chute avec la gravité (m), max = déplacement maximal (m)
  butt:   { freq: 3.0, damp: 0.22, gain: 0.8, sag: 0.008, max: 0.028 },
  radius: { breast: null, butt: 0.13 },   // rayon des zones (m) ; null = estimé d'après le modèle
  hit: 0.6,            // secousse ajoutée à chaque coup (m/s) : la chair encaisse l'impact. 0 = coupé
  hitButt: 1.3,        // les fesses encaissent plus que la poitrine (multiplicateur)
  squash: 0.014,       // écrasement des fesses contre lui au plus profond du coup (m). 0 = coupé
};

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function installJiggle(api, opts = {}) {
  const T = api.THREE, rig = api.rig, root = api.root;
  const O = { ...JIGGLE_OPTS, ...opts, breast: { ...JIGGLE_OPTS.breast, ...(opts.breast || {}) }, butt: { ...JIGGLE_OPTS.butt, ...(opts.butt || {}) }, radius: { ...JIGGLE_OPTS.radius, ...(opts.radius || {}) } };
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  const body = rig.body, sk = body && body.skeleton;
  if (!body || !sk || !body.geometry.attributes.skinIndex) throw new Error('corps sans squelette');
  const D = rig.D || {};
  const restPos = (name) => { const b = rig.bones[name], i = sk.bones.indexOf(b); return i >= 0 ? V().setFromMatrixPosition(sk.boneInverses[i].clone().invert()) : V(); };
  const hips = restPos('Hips'), sh = restPos('LeftArm');
  const armRx = /upperarm|lowerarm|hand|wrist|thumb|index|middle|ring|pinky|^mixamorig.*(Arm|Hand)|LeftArm|RightArm|ForeArm/i;
  const armBone = sk.bones.map((b) => armRx.test(b.name));

  /* ----- centres des zones, lus sur le maillage au repos ----- */
  const pos = body.geometry.attributes.position, si = body.geometry.attributes.skinIndex, sw = body.geometry.attributes.skinWeight, n = pos.count;
  const armW = new Float32Array(n);
  const comp = (at, i, c) => (c === 0 ? at.getX(i) : c === 1 ? at.getY(i) : c === 2 ? at.getZ(i) : at.getW(i));   // fonctionne aussi avec les attributs entrelacés
  for (let i = 0; i < n; i++) { let a = 0; for (let c = 0; c < 4; c++) if (armBone[comp(si, i, c)]) a += comp(sw, i, c); armW[i] = a; }
  const chestY0 = (D.chestY || hips.y + 0.3) - 0.12, chestY1 = sh.y - 0.02;
  const tip = { L: null, R: null }, glute = { L: null, R: null }, p = V();
  for (let i = 0; i < n; i++) {
    if (armW[i] > 0.05) continue;
    p.fromBufferAttribute(pos, i); const ax = Math.abs(p.x), s = p.x >= 0 ? 'L' : 'R';
    if (p.y > chestY0 && p.y < chestY1 && ax > 0.03 && ax < 0.2 && (!tip[s] || p.z > tip[s].z)) tip[s] = p.clone();
    if (p.y > hips.y - 0.22 && p.y < hips.y + 0.06 && ax > 0.03 && ax < 0.2 && (!glute[s] || p.z < glute[s].z)) glute[s] = p.clone();
  }
  if (!tip.L || !tip.R || !glute.L || !glute.R) throw new Error('zones introuvables');
  const bust = Math.max(0, D.bust || 0.05);
  const rB = O.radius.breast || clamp(0.075 + bust * 0.55, 0.085, 0.15), rG = O.radius.butt || 0.13;
  const Z = [                                                          // centre (repos), rayon, os porteur, réglages, sens « vers l'extérieur » (+1 devant, -1 derrière)
    { c: tip.L.clone().add(V(0, rB * 0.12, -rB * 0.72)), tipZ: tip.L.z, r: rB, bone: 'Spine2', P: O.breast, out: 1 },
    { c: tip.R.clone().add(V(0, rB * 0.12, -rB * 0.72)), tipZ: tip.R.z, r: rB, bone: 'Spine2', P: O.breast, out: 1 },
    { c: glute.L.clone().add(V(0, 0.015, rG * 0.7)), tipZ: glute.L.z, r: rG, bone: 'Hips', P: O.butt, out: -1 },
    { c: glute.R.clone().add(V(0, 0.015, rG * 0.7)), tipZ: glute.R.z, r: rG, bone: 'Hips', P: O.butt, out: -1 },
  ];
  function weights(mesh, useArm) {                                     // attribut « jiggle » (vec4) d'un maillage
    const g = mesh.geometry, ps = g.attributes.position, w = new Float32Array(ps.count * 4), q = V();
    for (let i = 0; i < ps.count; i++) {
      q.fromBufferAttribute(ps, i);
      for (let z = 0; z < 4; z++) {
        const Zn = Z[z], d = q.distanceTo(Zn.c) / (Zn.r * 1.3);
        if (d >= 1) continue;
        const side = z % 2 === 0 ? q.x >= -0.005 : q.x <= 0.005; if (!side) continue;   // chaque zone de son côté
        let v = smooth(1, 0.2, d);
        v *= Zn.out > 0 ? smooth(Zn.c.z - Zn.r * 0.35, Zn.tipZ, q.z) : smooth(Zn.c.z + Zn.r * 0.35, Zn.tipZ, q.z);   // la racine (cage thoracique, bassin) reste fixe
        if (useArm) v *= (1 - armW[i]) ** 3;
        w[i * 4 + z] = v;
      }
    }
    g.setAttribute('jiggle', new T.BufferAttribute(w, 4));
  }

  /* ----- shader : déplacement avant le skinning ----- */
  // jgOff = rebond (déplacement) ; jgSize = TAILLE de la zone (morphologie : poitrine et fesses), jgC = centre de la zone
  const U = { jgOff: { value: [V(), V(), V(), V()] }, jgSize: { value: [0, 0, 0, 0] }, jgC: { value: Z.map((z) => z.c.clone()) } };
  const patched = [];
  function patch(mesh, useArm) {
    weights(mesh, useArm);
    for (const m0 of [].concat(mesh.material)) {
      const m = m0;
      if (m.userData.jiggle) continue;
      const prev = m.onBeforeCompile;
      m.onBeforeCompile = (sh2, r) => {
        if (prev) prev(sh2, r);
        sh2.uniforms.jgOff = U.jgOff; sh2.uniforms.jgSize = U.jgSize; sh2.uniforms.jgC = U.jgC;
        sh2.vertexShader = 'attribute vec4 jiggle;\nuniform vec3 jgOff[4];\nuniform float jgSize[4];\nuniform vec3 jgC[4];\n' + sh2.vertexShader.replace('#include <morphtarget_vertex>',
          `#include <morphtarget_vertex>
\tvec4 jgW = jiggle;
\tfor (int jz = 0; jz < 4; jz++) {                       // taille : on écarte les sommets du centre de la zone (poitrine, fesses plus ou moins fortes)
\t\tfloat w = jz == 0 ? jgW.x : jz == 1 ? jgW.y : jz == 2 ? jgW.z : jgW.w;
\t\tif (w > 0.0 && jgSize[jz] != 0.0) transformed += w * jgSize[jz] * (transformed - jgC[jz]);
\t}
\ttransformed += jgW.x * jgOff[0] + jgW.y * jgOff[1] + jgW.z * jgOff[2] + jgW.w * jgOff[3];`);
      };
      const prevKey = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : () => '';
      m.customProgramCacheKey = () => prevKey() + '|jiggle1';
      m.userData.jiggle = true; m.needsUpdate = true; patched.push({ m, prev, prevKey });
    }
  }
  patch(body, true);
  const extra = [];
  const CLOTH_RX = /tights|stocking|collant|bodysuit|lingerie/i;
  rig.meshes.forEach((mm) => { if (mm !== body && (CLOTH_RX.test(mm.name) || (mm.parent && CLOTH_RX.test(mm.parent.name))) && mm.skeleton) { try { patch(mm, false); extra.push(mm); } catch (e) {} } });

  /* ----- ressorts ----- */
  const bones = Z.map((z) => rig.bones[z.bone]), idx = bones.map((b) => sk.bones.indexOf(b));
  const S = Z.map(() => ({ x: null, v: V(), a0: null }));
  const M = new T.Matrix4(), q = new T.Quaternion(), qRest = idx.map((i) => { const m = sk.boneInverses[i].clone().invert(), qq = new T.Quaternion(); m.decompose(V(), qq, V()); return qq; });
  const DOWN = V(0, -1, 0);
  let enabled = true, lastHits = -1; const DBG = { sag: [], dyn: [], dt: 0 };
  function tick(t, dt) {
    if (!enabled) return;
    try {
      root.updateMatrixWorld(true);
      const k = clamp(O.intensity, 0, 3), reset = !(dt > 0 && dt < 0.3);
      // choc du coup de reins (avatar-pose.js compte les coups) : on pousse directement les ressorts
      const rh = api.rhythm; let kick = null;
      if (O.hit && rh && rh.hits !== lastHits) {
        if (lastHits >= 0) { kick = (rh.dir ? rh.dir.clone() : V(0, 0, 1)).multiplyScalar(O.hit * k * Math.min(1, rh.m * 1.6)); kick.y -= O.hit * k * 0.45 * Math.min(1, rh.m * 1.6); }
        lastHits = rh.hits;
      }
      const steps = clamp(Math.ceil(dt / 0.006), 1, 50), h = dt / steps;   // pas de 6 ms au plus : stable même si l'image est lente
      for (let z = 0; z < 4; z++) {
        const Zn = Z[z], b = bones[z], st = S[z], Pp = Zn.P;
        M.multiplyMatrices(b.matrixWorld, sk.boneInverses[idx[z]]).multiply(body.bindMatrix);
        const a = Zn.c.clone().applyMatrix4(M);                           // centre de la zone, maintenant
        b.getWorldQuaternion(q); const R = q.clone().multiply(qRest[z].clone().invert());   // rotation repos -> maintenant (monde)
        const sagW = DOWN.clone().multiplyScalar(Pp.sag).sub(DOWN.clone().multiplyScalar(Pp.sag).applyQuaternion(R));   // gravité : écart à la pose debout du modèle
        const rest = a.clone().add(sagW.multiplyScalar(k));
        if (reset || !st.x) { st.x = rest.clone(); st.v.set(0, 0, 0); st.a0 = a.clone(); }
        if (kick) st.v.addScaledVector(kick, z >= 2 ? O.hitButt : 1);     // z 0,1 = seins ; 2,3 = fesses
        const va = a.clone().sub(st.a0).divideScalar(Math.max(dt, 1e-3)); st.a0.copy(a);
        const w0 = 2 * Math.PI * Pp.freq, kk = w0 * w0, cc = 2 * Pp.damp * w0;
        for (let s = 0; s < steps; s++) {
          const acc = rest.clone().sub(st.x).multiplyScalar(kk).sub(st.v.clone().sub(va).multiplyScalar(cc));
          st.v.addScaledVector(acc, h); st.x.addScaledVector(st.v, h);
        }
        const dyn = st.x.clone().sub(rest).multiplyScalar(Pp.gain * k); DBG.sag[z] = +sagW.length().toFixed(4); DBG.dyn[z] = +dyn.length().toFixed(4); DBG.dt = +dt.toFixed(3);
        const tot = sagW.clone().add(dyn);
        // les fesses s'écrasent contre lui quand il est au plus profond (contact entre les corps)
        if (z >= 2 && O.squash && rh && rh.dir && rh.kind === 'thrust') tot.addScaledVector(rh.dir, -O.squash * k * (rh.depth || 0) * Math.min(1, (rh.m || 0) * 2));
        const L = tot.length(), mx = Pp.max * Math.max(1, k);
        if (L > mx) tot.multiplyScalar(mx / L);
        if (L > mx * 1.6) st.x.copy(rest).add(dyn.clone().multiplyScalar(mx / L / (Pp.gain * k || 1)));   // empêche l'emballement
        U.jgOff.value[z].copy(tot.applyQuaternion(R.clone().invert()));   // monde -> repos (le skinning le remet ensuite dans la pose)
      }
    } catch (e) { enabled = false; U.jgOff.value.forEach((v) => v.set(0, 0, 0)); console.warn('[Avatar] rebond coupé :', e); }
  }
  api.extras.push(tick);
  return {
    get intensity() { return O.intensity; }, set intensity(v) { O.intensity = clamp(+v || 0, 0, 3); if (!O.intensity) U.jgOff.value.forEach((x) => x.set(0, 0, 0)); },
    get enabled() { return enabled; }, set enabled(v) { enabled = !!v; if (!enabled) U.jgOff.value.forEach((x) => x.set(0, 0, 0)); },
    get debug() { return JSON.parse(JSON.stringify(DBG)); },
    get offsets() { return U.jgOff.value.map((v) => +v.length().toFixed(4)); },   // déplacement actuel de chaque zone (m) : seins G/D, fesses G/D
    opts: O, zones: Z.map((z) => ({ centre: z.c.toArray().map((x) => +x.toFixed(3)), rayon: +z.r.toFixed(3), os: z.bone })),
    /* morphologie : 0 = taille d'origine, +0.5 = nettement plus fort, -0.4 = plus petit (poitrine, fesses) */
    size(breast, butt) { U.jgSize.value[0] = U.jgSize.value[1] = clamp(+breast || 0, -0.6, 1.2); U.jgSize.value[2] = U.jgSize.value[3] = clamp(+butt || 0, -0.6, 1.2); },
    get sizes() { return U.jgSize.value.slice(); },
    dispose() { const i = api.extras.indexOf(tick); if (i >= 0) api.extras.splice(i, 1); U.jgOff.value.forEach((v) => v.set(0, 0, 0)); U.jgSize.value.fill(0); },
  };
}
