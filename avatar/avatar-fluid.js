/* avatar-fluid.js — fluide blanc épais : giclées, coulées sur la peau, gouttes qui tombent.

   Principe :
   - un seul maillage instancié (sphères) : toutes les gouttes sont dessinées en un appel, même à 200 gouttes ;
   - en vol, chaque goutte est étirée dans le sens de sa vitesse (effet « jet épais ») et tombe avec une gravité
     réduite, ce qui donne l'aspect visqueux ;
   - à l'arrivée sur un corps, la goutte s'écrase (aplatie contre la peau) et s'accroche à l'os le plus proche :
     elle suit ensuite les mouvements du corps, puis coule lentement vers le bas avant de disparaître ;
   - la giclée part du sexe du partenaire (ou de sa main quand elle est seule) et vise une cible (visage, bouche,
     poitrine, ventre, fesses) choisie d'après la position ; plusieurs jets se suivent, de plus en plus faibles.
   Aucun fichier .glb n'est modifié, aucun os ajouté. */

/* ---------- PARAMÈTRES MODIFIABLES ---------- */
export const FLUID_OPTS = {
  max: 260,            // nombre maximal de gouttes affichées en même temps (plus = plus lourd)
  color: '#fbf8f0',    // couleur du fluide
  glow: 0.3,           // 0 = la couleur dépend de la lumière de la scène ; 0.3 = toujours bien blanc, même dans l'ombre
  roughness: 0.18,     // 0 = très brillant (mouillé), 1 = mat
  wet: 1,              // vernis brillant par-dessus (aspect mouillé). 0 = coupé
  sag: 1,              // les coulées s'étirent vers le bas en vieillissant (goutte qui pend)
  shed: 0.35,          // de temps en temps, une coulée lâche une goutte qui tombe (0 = jamais)
  size: 0.008,         // rayon d'une goutte en vol (m) : 0.008 = une grosse goutte ; une fois posée elle s'étale un peu
  thickness: 1,        // épaisseur générale : 0.6 = fluide, 1 = épais, 1.6 = très épais
  gravity: 3.4,        // gravité (m/s²) ; la vraie est 9.8 : plus bas = plus visqueux, retombe lentement
  jetSpeed: 1,         // vitesse du jet : 1 = tendu, 0.6 = mou (il retombe plus court)
  jets: 5,             // nombre de giclées par éjaculation
  jetGap: 0.24,        // temps entre deux giclées (s)
  perJet: 11,          // gouttes par giclée
  big: 1.9,            // une goutte sur trois est plus grosse (donne l'aspect « épais »)
  spread: 0.11,        // dispersion du jet (0 = laser, 0.3 = arrosoir)
  stick: 16,           // durée des coulées sur la peau (s)
  run: 0.012,          // vitesse d'écoulement sur la peau (m/s)
  autoClimax: true,    // gicle tout seul quand l'étape passe à « climax »
  drip: true,          // après : elle goutte (sexe, bouche)
  dripEvery: 1.7,      // temps entre deux gouttes (s)
};

export function installFluid(api, poseApi, opts = {}) {
  const T = api.THREE, rig = api.rig, scene = api.root.parent || api.scene;
  const O = { ...FLUID_OPTS, ...opts };
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  const UP = V(0, 1, 0);

  /* ----- maillage instancié ----- */
  const geo = new T.SphereGeometry(1, 10, 7);
  const matOpts = { color: new T.Color(O.color), roughness: O.roughness, metalness: 0, envMapIntensity: 1.4,
    emissive: new T.Color(O.color), emissiveIntensity: O.glow };    // un peu lumineux : le fluide reste blanc même dans l'ombre
  const mat = O.wet && T.MeshPhysicalMaterial
    ? new T.MeshPhysicalMaterial({ ...matOpts, clearcoat: O.wet, clearcoatRoughness: 0.08, sheen: 0.3, sheenColor: new T.Color('#ffffff') })   // vernis : reflet mouillé
    : new T.MeshStandardMaterial(matOpts);
  const mesh = new T.InstancedMesh(geo, mat, O.max);
  mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); mesh.renderOrder = 2; mesh.visible = false;
  scene.add(mesh);

  const D = rig.D || {};
  const drops = [];                                                     // { p, v, r, st:'fly'|'skin'|'floor', bone, loc, life, max, flat }
  const M = new T.Matrix4(), Q = new T.Quaternion(), S = V(), P2 = V(), tmp = V(), tmpM = new T.Matrix4();
  const HIDE = new T.Matrix4().makeScale(0, 0, 0);

  /* ----- repères du corps de la femme (monde) ----- */
  const wp = (n) => (rig.bones[n] ? rig.bones[n].getWorldPosition(V()) : null);
  function frame(name) {                                              // repère d'un os : avant (ventre / visage) et haut (vers la tête)
    const b = rig.bones[name];
    if (!b) return { f: V(0, 0, 1), u: V(0, 1, 0) };
    const rest = rig.restWQ && rig.restWQ[name] ? rig.restWQ[name].clone().invert() : new T.Quaternion();
    const q = b.getWorldQuaternion(new T.Quaternion()).multiply(rest);
    return { f: V(0, 0, 1).applyQuaternion(q).normalize(), u: V(0, 1, 0).applyQuaternion(q).normalize() };
  }
  const headFwd = () => frame('Head').f;
  /* Cibles possibles d'une giclée. On se sert du repère du BUSTE (et non de la verticale du monde) :
     à quatre pattes, « le dos » est au-dessus d'elle, allongée sur le dos « le ventre » est vers le haut.
     PARAMÈTRES MODIFIABLES : les distances (m) écartent le point de l'os, pour tomber sur la peau et non dedans. */
  function spot(kind) {
    const head = wp('Head'), chest = wp('Spine2'), hips = wp('Hips');
    const H = frame('Head'), B = rig.bones.Spine2 ? frame('Spine2') : H;
    if (kind === 'face' || kind === 'mouth') {
      const p = head ? head.clone().addScaledVector(H.f, 0.055).addScaledVector(H.u, kind === 'mouth' ? -0.02 : 0.02) : V(0, 1.5, 0.1);
      return { p, n: H.f.clone() };
    }
    if (kind === 'breasts') return { p: (chest || V(0, 1.2, 0)).clone().addScaledVector(B.f, 0.13).addScaledVector(B.u, 0.02), n: B.f.clone() };
    if (kind === 'belly') return { p: (chest && hips ? chest.clone().lerp(hips, 0.6) : V(0, 1, 0)).addScaledVector(B.f, 0.12), n: B.f.clone() };
    if (kind === 'back') return { p: (chest || V(0, 1.2, 0)).clone().addScaledVector(B.f, -0.13), n: B.f.clone().negate() };
    if (kind === 'ass') return { p: (hips || V(0, 0.9, 0)).clone().addScaledVector(B.f, -0.15).addScaledVector(B.u, 0.03), n: B.f.clone().negate() };   // haut des fesses : visible, pas coincé entre les corps
    return { p: (hips || V(0, 0.9, 0)).clone().addScaledVector(B.f, 0.05).addScaledVector(B.u, -0.1), n: B.f.clone() };   // sexe
  }
  /* Corps approché par une boule autour de chaque os : sert à savoir qu'une goutte touche, et à la
     reposer SUR la peau (sinon elle resterait cachée à l'intérieur du corps).
     PARAMÈTRES MODIFIABLES : rayons en mètres, à ajuster si le modèle est plus mince ou plus fort. */
  const BODY = [['Head', 0.105], ['Neck', 0.07], ['Spine2', 0.16], ['Spine1', 0.15], ['Spine', 0.145], ['Hips', 0.155],
    ['LeftUpLeg', 0.105], ['RightUpLeg', 0.105], ['LeftLeg', 0.07], ['RightLeg', 0.07],
    ['LeftArm', 0.06], ['RightArm', 0.06], ['LeftForeArm', 0.05], ['RightForeArm', 0.05]].filter(([n]) => rig.bones[n]);
  function bodyHit(world) {                                             // os touché : renvoie l'os, le point posé sur la peau et la normale
    for (const [n, r] of BODY) {
      const c = rig.bones[n].getWorldPosition(P2);
      const d2 = world.distanceToSquared(c);
      if (d2 < r * r) {
        const nrm = world.clone().sub(c); if (nrm.lengthSq() < 1e-8) nrm.set(0, 0, 1); nrm.normalize();
        return { bone: n, p: c.clone().addScaledVector(nrm, r * (0.98 + Math.random() * 0.06)), n: nrm };
      }
    }
    return null;
  }
  function exitPoint(from) {                                            // le jet doit partir HORS du corps : on remonte à la peau la plus proche
    const p = from.clone();
    for (let i = 0; i < 6; i++) { const b = bodyHit(p); if (!b) return p; p.copy(b.p).addScaledVector(b.n, 0.014); }
    return p;
  }
  function stickTo(bone, world, nrm) {                                  // passage dans le repère de l'os : la coulée suit ensuite le corps
    const inv = tmpM.copy(rig.bones[bone].matrixWorld).invert();
    return { loc: world.clone().applyMatrix4(inv), nloc: nrm.clone().transformDirection(inv).normalize() };
  }

  /* ----- création des gouttes ----- */
  function add(p, v, r) {
    if (drops.length >= O.max) drops.shift();
    drops.push({ p: p.clone(), v: v.clone(), r, st: 'fly', life: 0, max: 6, flat: 0, bone: null, loc: null, nloc: null, p0: p.clone(), n: V(0, 1, 0), ov: 0.75 + Math.random() * 0.5 });
  }
  /* Jet « balistique » : on calcule la vitesse de départ pour que la goutte RETOMBE sur la cible
     (sinon le jet part au hasard et arrose à côté). axis = sens du sexe : si la cible est derrière,
     le jet sort quand même dans le bon sens puis retombe. */
  function jet(from, axis, aim, power, n) {
    const start = exitPoint(from.clone().addScaledVector(axis || V(0, 0, 1), 0.02));            // d'abord : d'où ça sort vraiment
    const to = aim.clone().sub(start), dist = Math.max(0.05, to.length());                       // puis : la vitesse qui RETOMBE sur la cible
    const flight = Math.min(0.95, Math.max(0.18, (0.22 + dist * 0.38) / Math.max(0.4, O.jetSpeed * power)));
    const base = to.clone().divideScalar(flight); base.y += 0.5 * O.gravity * flight;
    for (let i = 0; i < n; i++) {
      const v = base.clone()
        .addScaledVector(V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5), base.length() * O.spread * (0.4 + Math.random()))
        .multiplyScalar(0.88 + Math.random() * 0.3);
      const r = O.size * O.thickness * (i % 3 === 0 ? O.big : 0.55 + Math.random() * 0.6);
      add(start.clone().addScaledVector(v, 0.014 * i), v, r);            // décalées le long du jet : elles forment une coulée, pas un paquet
    }
  }

  /* ----- source et cible selon la scène ----- */
  function source() {                                                 // d'où part le jet, et dans quel sens est le sexe
    for (const f of [api.partnerPoints, api.partner2]) {
      const W = f && f();
      if (W && W.tip) return { p: W.tip.clone(), axis: W.P ? W.tip.clone().sub(W.P).normalize() : null };
    }
    const h = wp('RightHand') || wp('LeftHand'), s = spot('sex');
    return { p: (h || s.p).clone(), axis: headFwd() };                  // seule : sa main / son sexe
  }
  const FACE_KINDS = /blow|oral|fellation|facial|mouth|titjob|handjob/i;
  function targetKind() {
    const k = (api.rhythm && api.rhythm.kind) || '', pose = (poseApi && poseApi.pose) || '';
    const sc = (api.partnerScene && api.partnerScene()) || '';
    // on vise ce qui se VOIT : dans les positions par derrière, le dos et le haut des fesses ; sinon la poitrine, le ventre ou le visage
    if (FACE_KINDS.test(sc) || k === 'oral') return Math.random() < 0.65 ? 'face' : 'breasts';
    if (/doggy|prone|ass_up|spoon/i.test(sc)) return Math.random() < 0.55 ? 'back' : 'ass';
    if (/cowgirl|ride|lap/i.test(sc) || k === 'ride') return Math.random() < 0.55 ? 'breasts' : 'face';
    if (/cunni|lick|sixtynine|facesit/i.test(sc) || k === 'lick') return 'face';
    return Math.random() < 0.45 ? 'belly' : 'breasts';
  }

  /* ----- déclenchements ----- */
  let queue = 0, qNext = 0, qPower = 1, qKind = '', dripNext = 0, lastStage = '', tNow = 0;
  function squirt(o = {}) {
    queue = Math.max(queue, o.jets || O.jets); qNext = tNow; qPower = o.power || 1; qKind = o.target || '';
    mesh.visible = true;
    return queue;
  }
  function dripOnce() {
    const k = /oral|blow/i.test((api.partnerScene && api.partnerScene()) || '') ? 'mouth' : 'sex';
    const s = spot(k); mesh.visible = true;
    add(s.p.clone(), V((Math.random() - 0.5) * 0.02, -0.02, (Math.random() - 0.5) * 0.02), O.size * O.thickness * 0.9);
  }

  /* ----- image par image ----- */
  function tick(t, dt) {
    tNow = t;
    if (!(dt > 0 && dt < 0.3)) dt = 0.016;
    const stage = (api.rhythm && api.rhythm.stage) || '';
    if (O.autoClimax && stage === 'climax' && lastStage !== 'climax') squirt({ power: 1 });
    if (O.drip && (stage === 'climax' || stage === 'aftermath') && drops.length < O.max * 0.5) {
      if (!dripNext) dripNext = t + O.dripEvery;
      if (t > dripNext) { dripOnce(); dripNext = t + O.dripEvery * (0.6 + Math.random()); }
    } else dripNext = 0;
    lastStage = stage;

    if (queue > 0 && t >= qNext) {                                      // giclée suivante
      const s = source(), tgt = spot(qKind || targetKind());
      const aim = tgt.p.clone().addScaledVector(tgt.n, 0.025);
      jet(s.p, s.axis, aim, qPower * (0.5 + 0.5 * (queue / Math.max(1, O.jets))), O.perJet);
      queue--; qNext = t + O.jetGap * (0.85 + Math.random() * 0.4);
    }

    if (!drops.length) { if (mesh.visible) { mesh.count = 0; mesh.visible = false; } return; }
    mesh.visible = true;
    let n = 0;
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.life += dt;
      if (d.st === 'fly') {
        d.v.y -= O.gravity * dt;
        d.p.addScaledVector(d.v, dt);
        // contact : la goutte sort d'abord du corps (elle part de lui), puis elle peut se poser
        const free = d.life < 0.3 && d.p.distanceToSquared(d.p0) < 0.035 * 0.035;
        const b = free ? null : bodyHit(d.p);
        if (d.p.y <= 0.004) { d.st = 'floor'; d.p.y = 0.004; d.n.set(0, 1, 0); d.flat = 1; d.max = O.stick * 1.5; d.life = 0; }
        else if (b) {
          const s = stickTo(b.bone, b.p, b.n);
          d.st = 'skin'; d.bone = b.bone; d.loc = s.loc; d.nloc = s.nloc; d.p.copy(b.p); d.n.copy(b.n); d.max = O.stick; d.life = 0;
        } else if (d.life > 4) { d.st = 'floor'; d.p.y = Math.max(0.004, d.p.y); d.n.set(0, 1, 0); d.flat = 1; d.max = O.stick; d.life = 0; }
      } else if (d.st === 'skin') {
        d.flat = Math.min(1, d.flat + dt * 6);
        // une coulée qui a vieilli finit par lâcher une goutte, qui tombe
        if (O.shed && d.life > 3 && !d.shed && d.r > O.size * 0.8 && Math.random() < O.shed * dt * 0.25) {
          d.shed = 1; d.r *= 0.8;
          add(d.p.clone().add(V(0, -d.r, 0)), V(0, -0.05, 0), d.r * 0.55);
        }
        const b = rig.bones[d.bone];
        if (b) {
          d.p.copy(d.loc).applyMatrix4(b.matrixWorld);                    // suit le corps
          d.n.copy(d.nloc).transformDirection(b.matrixWorld).normalize();
          if (d.life > 0.4) {                                             // coule vers le bas, le long de la peau
            tmp.set(0, -1, 0).addScaledVector(d.n, -d.n.y).normalize().multiplyScalar(O.run * dt)
              .applyMatrix4(tmpM.copy(b.matrixWorld).invert().setPosition(0, 0, 0));
            d.loc.add(tmp);
          }
        }
      } else {
        d.flat = 1;
      }
      if (d.life > d.max) { drops.splice(i, 1); continue; }

      // matrice de l'instance : étirée dans le sens de la vitesse en vol, aplatie une fois collée
      const fade = d.st === 'fly' ? 1 : Math.min(1, (d.max - d.life) / 2.5);
      if (fade <= 0.02) { drops.splice(i, 1); continue; }
      let sx = d.r, sy = d.r, sz = d.r;
      if (d.st === 'fly') {
        const sp = d.v.length();
        Q.setFromUnitVectors(UP, sp > 1e-4 ? tmp.copy(d.v).normalize() : UP);
        const st2 = 1 + Math.min(2.2, sp * 0.55);
        sy = d.r * st2; sx = sz = d.r / Math.sqrt(st2);
      } else {                                                          // posée : goutte écrasée, à plat sur la peau (ou au sol)
        const spread = 1 + d.flat * 0.55;                                 // étalement en se posant (plus grand = plus liquide)
        Q.setFromUnitVectors(UP, d.n);
        const age = Math.min(1, d.life / 6), run = d.st === 'skin' ? O.sag * age * (1 - Math.abs(d.n.y)) : 0;   // sur une surface verticale, la goutte s'allonge vers le bas
        sx = d.r * spread * fade * d.ov * (1 - 0.25 * run); sz = d.r * spread * fade / d.ov * (1 + 1.1 * run); sy = d.r * (1 - 0.6 * d.flat) * fade;
      }
      M.compose(d.p, Q, S.set(sx, sy, sz));
      mesh.setMatrixAt(n++, M);
      if (n >= O.max) break;
    }
    for (let k = n; k < mesh.count; k++) mesh.setMatrixAt(k, HIDE);
    mesh.count = Math.max(n, 0);
    mesh.instanceMatrix.needsUpdate = true;
  }
  api.extras.push(tick);

  return {
    squirt, drip: dripOnce,
    clear() { drops.length = 0; mesh.count = 0; mesh.visible = false; },
    get count() { return drops.length; },
    get flying() { return drops.filter((d) => d.st === 'fly').length; },
    get debug() { return drops.slice(-8).map((d) => ({ st: d.st, bone: d.bone, p: d.p.toArray().map((x) => +x.toFixed(2)), r: +d.r.toFixed(3) })); },
    where() { const s2 = source(), t = spot(targetKind()); return { src: s2.p.toArray().map((x) => +x.toFixed(2)), exit: exitPoint(s2.p.clone()).toArray().map((x) => +x.toFixed(2)), tgt: t.p.toArray().map((x) => +x.toFixed(2)), kind: targetKind(), scene: api.partnerScene && api.partnerScene() }; },
    opts: O,
    set color(c) { mat.color.set(c); },
    dispose() {
      const i = api.extras.indexOf(tick); if (i >= 0) api.extras.splice(i, 1);
      mesh.removeFromParent(); geo.dispose(); mat.dispose(); drops.length = 0;
    },
  };
}
