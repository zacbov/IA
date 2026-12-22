/* avatar-life.js — la vie au repos de l'avatar : clignements naturels, regard vivant, respiration visible,
   petits mouvements de tête et de buste, micro-expressions.

   S'installe SANS modifier avatar.js : il s'accroche à la liste `api.extras`, appelée à chaque image après la pose
   principale. Il ne touche donc ni aux lèvres, ni aux gestes, ni à l'expression choisie : il s'AJOUTE par-dessus.
   Seule exception volontaire : les clignements et le regard (yeux) sont repris par ce module tant qu'il est actif,
   pour remplacer les sauts brusques d'origine ; désactivé, avatar.js retrouve ses propres clignements.

   Repère du modèle (lu dans avatar.js) : il regarde vers +Z ; une rotation POSITIVE autour de X baisse la tête / le regard.
   Les os que avatar.js remet à zéro à chaque image (Spine1, Neck, Head, yeux, épaules) reçoivent des rotations ajoutées ;
   les autres (Spine, Spine2) sont réécrits depuis la pose de repos à chaque image, pour ne jamais s'accumuler. */

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const rnd = (a, b) => a + Math.random() * (b - a);
const sstep = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

/* Comportement par expression : rythme respiratoire (Hz), amplitude, fréquence des clignements,
   part de clignements lents, durée de regard tenu avant de le détourner, penchant vers le bas / vers le haut. */
const MOODS = {
  neutre:     { rate: 0.22, depth: 1.0, blink: 1.0, slow: 0.05, hold: 1.0, down: 0.25, up: 0.20 },
  surprise:   { rate: 0.35, depth: 1.2, blink: 0.4, slow: 0.00, hold: 1.8, down: 0.10, up: 0.10 },
  tristesse:  { rate: 0.18, depth: 0.9, blink: 0.8, slow: 0.25, hold: 0.7, down: 0.80, up: 0.05 },
  joie:       { rate: 0.26, depth: 1.1, blink: 1.1, slow: 0.05, hold: 1.2, down: 0.20, up: 0.25 },
  colere:     { rate: 0.36, depth: 1.3, blink: 0.6, slow: 0.00, hold: 1.8, down: 0.15, up: 0.10 },
  peur:       { rate: 0.50, depth: 1.2, blink: 1.5, slow: 0.00, hold: 0.6, down: 0.30, up: 0.20 },
  degout:     { rate: 0.24, depth: 1.0, blink: 1.0, slow: 0.05, hold: 0.8, down: 0.30, up: 0.10 },
  doute:      { rate: 0.22, depth: 1.0, blink: 1.2, slow: 0.05, hold: 0.8, down: 0.10, up: 0.60 },
  fatigue:    { rate: 0.16, depth: 0.9, blink: 0.7, slow: 0.60, hold: 0.8, down: 0.60, up: 0.05 },
  douleur:    { rate: 0.40, depth: 1.1, blink: 1.3, slow: 0.05, hold: 0.7, down: 0.50, up: 0.05 },
  anxieux:    { rate: 0.45, depth: 1.1, blink: 1.8, slow: 0.00, hold: 0.5, down: 0.30, up: 0.20 },
  presse:     { rate: 0.38, depth: 1.0, blink: 1.4, slow: 0.00, hold: 0.6, down: 0.20, up: 0.20 },
  bavard:     { rate: 0.26, depth: 1.0, blink: 1.1, slow: 0.05, hold: 1.0, down: 0.20, up: 0.25 },
  gene:       { rate: 0.30, depth: 1.0, blink: 1.3, slow: 0.05, hold: 0.5, down: 0.70, up: 0.05 },
  taquin:     { rate: 0.24, depth: 1.0, blink: 1.0, slow: 0.10, hold: 1.2, down: 0.15, up: 0.30 },
  seduisant:  { rate: 0.20, depth: 1.1, blink: 0.8, slow: 0.50, hold: 2.2, down: 0.30, up: 0.05 },
  desir:      { rate: 0.32, depth: 1.3, blink: 0.7, slow: 0.50, hold: 2.5, down: 0.30, up: 0.05 },
  plaisir:    { rate: 0.50, depth: 1.6, blink: 0.6, slow: 0.70, hold: 1.2, down: 0.40, up: 0.20 },
  timide:     { rate: 0.30, depth: 1.0, blink: 1.2, slow: 0.05, hold: 0.45, down: 0.90, up: 0.05 },
  rire:       { rate: 0.38, depth: 1.4, blink: 1.0, slow: 0.00, hold: 1.0, down: 0.25, up: 0.25 },
  tendre:     { rate: 0.21, depth: 1.0, blink: 0.9, slow: 0.40, hold: 1.6, down: 0.30, up: 0.05 },
  boude:      { rate: 0.24, depth: 1.0, blink: 0.9, slow: 0.05, hold: 0.7, down: 0.50, up: 0.10 },
  provocante: { rate: 0.24, depth: 1.0, blink: 0.9, slow: 0.30, hold: 2.0, down: 0.15, up: 0.10 },
};

/* petites variations d'expression : sourcils et plissement des yeux seulement (jamais la bouche pendant qu'elle parle) */
const MICRO = ['BrowsUp_Left', 'BrowsUp_Right', 'BrowsDown_Left', 'BrowsDown_Right', 'Squint_Left', 'Squint_Right', 'Smile_Left', 'Smile_Right'];

export function installLife(api, EMOTIONS, opts = {}) {
  const T = api.THREE, rig = api.rig;
  const AXX = new T.Vector3(1, 0, 0), AXY = new T.Vector3(0, 1, 0), AXZ = new T.Vector3(0, 0, 1);
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const L = { enabled: opts.enabled !== false, intensity: reduced ? 0.35 : 1 };

  // accès direct aux formes du visage utilisées (une entrée par maillage qui les possède)
  const slot = (name) => rig.morphs.map((mm) => ({ mm, ix: mm.morphTargetDictionary && mm.morphTargetDictionary[name] })).filter((s) => s.ix !== undefined);
  const slotOr = (a, b) => { const x = slot(a); return x.length ? x : slot(b); };   // [Humanoit] paupières ARKit (eyeBlinkLeft)
  const blinkSlots = { Left: slotOr('Blink_Left', 'eyeBlinkLeft'), Right: slotOr('Blink_Right', 'eyeBlinkRight') };
  const microSlots = MICRO.map((n) => ({ n, s: slot(n), ph: rnd(0, 6.28), f: rnd(0.15, 0.45), smile: /^Smile/.test(n) })).filter((m) => m.s.length);

  // état
  let blink = { t0: -9, dur: 0.2, amp: 1, slow: false }, nextBlink = 1.2, double = 0;
  const gaze = { y: 0, p: 0 }, goal = { y: 0, p: 0 }, micro = { y: 0, p: 0 }, microGoal = { y: 0, p: 0 };
  let away = false, awayUntil = 0, nextAway = rnd(3, 6), nextMicro = 0.5;
  let phase = rnd(0, 1), rate = 0.22, depth = 1;
  const lid = { Left: 0, Right: 0 };

  function startBlink(t, M, E) {
    const slow = Math.random() < M.slow;
    blink = { t0: t, dur: slow ? rnd(0.38, 0.55) : rnd(0.15, 0.24), amp: slow ? 1 : rnd(0.85, 1), slow };
    nextBlink = t + blink.dur + rnd(2.4, 5.8) / (M.blink * (E.blink || 1));
    double = !slow && Math.random() < 0.14 ? t + blink.dur + rnd(0.08, 0.16) : 0;
  }
  function blinkValue(t) {
    const x = (t - blink.t0) / blink.dur;
    if (x < 0 || x > 1) return 0;
    if (blink.slow) return x < 0.4 ? sstep(x / 0.4) : x < 0.55 ? 1 : 1 - sstep((x - 0.55) / 0.45);   // fermeture, pause, ouverture lente
    return (x < 0.35 ? sstep(x / 0.35) : 1 - sstep((x - 0.35) / 0.65)) * blink.amp;                  // fermeture rapide, ouverture plus lente
  }
  const breathWave = (p) => (p < 0.4 ? sstep(p / 0.4) : 1 - sstep((p - 0.4) / 0.6));               // inspiration plus courte que l'expiration

  function tick(t, dt) {
    if (!L.enabled) return;
    const I = L.intensity, E = EMOTIONS[api.emotion] || EMOTIONS.neutre || {}, M = MOODS[api.emotion] || MOODS.neutre, speaking = !!api.speaking;
    const kSlow = 1 - Math.exp(-dt * 1.5);

    /* ---- respiration : buste, épaules, un peu de cou ; plus rapide et plus ample selon l'état ---- */
    rate += (M.rate * (speaking ? 1.1 : 1) - rate) * kSlow; depth += (M.depth - depth) * kSlow;
    phase = (phase + dt * rate) % 1;
    const w = breathWave(phase), b = I * depth;
    rig.turn('Spine1', AXX, -w * 0.010 * b, true);
    rig.turn('Spine2', AXX, -w * 0.014 * b);                                          // os non remis à zéro par avatar.js : écriture directe
    rig.turn('Neck', AXX, -w * 0.003 * b, true);
    for (const s of ['Left', 'Right']) {
      if (!(rig.bones[s + 'Arm'] && rig.bones[s + 'ForeArm'] && rig.bones[s + 'Hand'])) continue;   // épaules remises à zéro seulement si le bras est piloté
      rig.turn(s + 'Shoulder', AXZ, (rig.out[s] || 1) * w * 0.008 * b, true);                        // les épaules montent légèrement à l'inspiration
    }

    /* ---- balancement lent du buste (poids d'un côté puis de l'autre) ---- */
    rig.turn('Spine', AXZ, Math.sin(t * 0.37 + 1.3) * 0.008 * I);
    rig.turn('Spine', AXY, Math.sin(t * 0.29) * 0.006 * I, true);

    /* ---- regard : fixé sur l'écran, avec de petits tremblements, puis détourné de temps en temps ---- */
    if (!away && t > nextAway) {
      const down = Math.random() < M.down / (M.down + M.up), dir = Math.random() < 0.5 ? -1 : 1;
      goal.y = dir * rnd(0.10, 0.26) * I; goal.p = (down ? rnd(0.05, 0.16) : -rnd(0.04, 0.11)) * I;
      away = true; awayUntil = t + rnd(0.5, 1.5) * (speaking ? 0.8 : 1);
      if (Math.random() < 0.45 && t - blink.t0 > 0.6) startBlink(t, M, E);                        // on cligne souvent en détournant le regard
    } else if (away && t > awayUntil) {
      away = false; goal.y = 0; goal.p = 0; nextAway = t + rnd(4, 9) * M.hold * (speaking ? 1.4 : 1);
      if (Math.random() < 0.3 && t - blink.t0 > 0.6) startBlink(t, M, E);
    }
    if (t > nextMicro) { microGoal.y = rnd(-0.012, 0.012) * I; microGoal.p = rnd(-0.008, 0.008) * I; nextMicro = t + rnd(0.35, 1.2); }
    const ks = 1 - Math.exp(-dt * 16), km = 1 - Math.exp(-dt * 9);
    gaze.y += (goal.y - gaze.y) * ks; gaze.p += (goal.p - gaze.p) * ks;
    micro.y += (microGoal.y - micro.y) * km; micro.p += (microGoal.p - micro.p) * km;
    for (const e of ['LeftEye', 'RightEye']) { rig.turn(e, AXY, gaze.y + micro.y); rig.turn(e, AXX, gaze.p + micro.p, true); }

    /* ---- tête : la tête suit un peu le regard, plus de petits mouvements naturels ---- */
    const sp = speaking ? 0.5 : 1;
    rig.turn('Head', AXY, (gaze.y * 0.28 + (Math.sin(t * 0.53) + 0.6 * Math.sin(t * 1.31 + 2)) * 0.006 * sp * I), true);
    rig.turn('Head', AXX, (gaze.p * 0.22 + (Math.sin(t * 0.71 + 1) + 0.6 * Math.sin(t * 1.7)) * 0.005 * sp * I), true);
    rig.turn('Head', AXZ, Math.sin(t * 0.43 + 0.5) * 0.004 * sp * I, true);

    /* ---- paupières : clignements naturels (rapides, lents, doubles), paupières qui baissent avec le regard ---- */
    if (t > nextBlink) startBlink(t, M, E);
    else if (double && t > double) { blink = { t0: t, dur: rnd(0.13, 0.2), amp: rnd(0.7, 0.95), slow: false }; double = 0; }
    const bv = blinkValue(t) * I, downLid = clamp(gaze.p, 0, 0.3) / 0.3 * 0.22 * I, kl = 1 - Math.exp(-dt * 5);
    for (const side of ['Left', 'Right']) {
      lid[side] += ((E.face && E.face['Blink_' + side] || 0) - lid[side]) * kl;                    // paupière de l'expression elle-même (désir, plaisir, fatigue…)
      if (api.manual && api.manual['Blink_' + side] > 0) continue;
      const v = clamp(Math.max(lid[side], bv, downLid), 0, 1);
      for (const { mm, ix } of blinkSlots[side]) mm.morphTargetInfluences[ix] = v;                // remplace le clignement d'origine
    }

    /* ---- micro-expressions : de petites variations qui évitent un visage figé ---- */
    for (const m of microSlots) {
      if (m.smile && speaking) continue;
      if (api.manual && api.manual[m.n] > 0) continue;
      const v = I * 0.06 * Math.max(0, Math.sin(t * m.f + m.ph) * Math.sin(t * m.f * 0.37 + m.ph * 2));
      if (v > 0.001) for (const { mm, ix } of m.s) mm.morphTargetInfluences[ix] = clamp(mm.morphTargetInfluences[ix] + v, 0, 1);
    }
  }
  api.extras.push(tick);

  return {
    get enabled() { return L.enabled; },
    set enabled(v) { L.enabled = !!v; },
    get intensity() { return L.intensity; },
    setIntensity(x) { L.intensity = clamp(+x || 0, 0, 1.5); },
    dispose() { const i = api.extras.indexOf(tick); if (i >= 0) api.extras.splice(i, 1); },
  };
}
