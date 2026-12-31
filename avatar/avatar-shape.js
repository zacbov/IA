/* avatar-shape.js — morphologie : taille, poitrine, fesses, hanches, taille de guêpe, cuisses, épaules.

   Le modèle n'a pas de « morphs » de corps : on agit donc sur deux leviers qui marchent sur n'importe quel modèle.
   1) POITRINE et FESSES : le module de rebond (avatar-jiggle.js) a déjà repéré ces quatre zones sur le maillage ;
      on s'en sert pour écarter les sommets de leur centre — la poitrine gonfle ou s'aplatit, les fesses aussi.
   2) LE RESTE : on élargit ou on affine des os en X et Z (hanches, buste, cuisses, bras, épaules). Comme un os
      entraîne ses enfants, on compense sur l'os suivant pour que seule la partie voulue change.
   La taille générale, elle, se règle sur la racine du modèle.

   Les valeurs viennent du persona (fiche « Apparence ») : bust, hips, weight, slim, muscle, de 0 à 1. */

/* ---------- PARAMÈTRES MODIFIABLES : de combien chaque réglage agit, au maximum ---------- */
export const SHAPE_GAIN = {
  bust: 0.85,        // poitrine : 1 = très marqué (0.85 = une forte poitrine reste crédible)
  butt: 0.6,         // fesses
  hips: 0.3,         // largeur du bassin
  waist: 0.18,       // creux de la taille (plus la silhouette est en sablier, plus la taille est fine)
  thigh: 0.26,       // cuisses
  arm: 0.18,         // bras
  shoulder: 0.14,    // épaules
  belly: 0.22,       // ventre et buste (embonpoint)
  height: 1,         // taille générale (1 = on applique la valeur du persona telle quelle)
  min: 0.6, max: 1.8, // garde-fous
};
/* Pour chaque os : de quoi dépend sa largeur, et quel os compense derrière (pour ne pas déformer la suite) */
const CHAIN = {
  Hips: 'Spine', Spine: 'Spine1', Spine1: 'Spine2', Spine2: 'Neck',
  LeftUpLeg: 'LeftLeg', RightUpLeg: 'RightLeg', LeftLeg: 'LeftFoot', RightLeg: 'RightFoot',
  LeftArm: 'LeftForeArm', RightArm: 'RightForeArm', LeftShoulder: 'LeftArm', RightShoulder: 'RightArm',
};

export function installShape(api, jiggleApi, opts = {}) {
  const T = api.THREE, rig = api.rig, root = api.root;
  const G = { ...SHAPE_GAIN, ...opts };
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const base = new Map();                                              // échelles d'origine, pour pouvoir tout remettre
  const rootBase = root.scale.clone();
  let cur = {};

  function remember(n) {
    const b = rig.bones[n]; if (!b) return null;
    if (!base.has(n)) base.set(n, b.scale.clone());
    return b;
  }
  function setWide(n, f) {                                             // largeur d'un os (X et Z), compensée sur l'os suivant
    const b = remember(n); if (!b) return;
    const s = base.get(n);
    b.scale.set(s.x * f, s.y, s.z * f);
    const child = CHAIN[n], cb = child && remember(child);
    if (cb) { const cs = base.get(child); cb.scale.set(cs.x / f, cs.y, cs.z / f); }   // l'enfant garde sa largeur d'origine
  }
  function reset() {
    for (const [n, s] of base) if (rig.bones[n]) rig.bones[n].scale.copy(s);
    root.scale.copy(rootBase);
    if (jiggleApi && jiggleApi.size) jiggleApi.size(0, 0);
    cur = {};
  }

  /* b : { bust, hips, weight, slim, muscle } de 0 à 1 ; height : 0.9 à 1.1 */
  function set(b = {}, height = 1) {
    const v = (k) => clamp(+b[k] || 0, 0, 1);
    const bust = v('bust'), hips = v('hips'), weight = v('weight'), slim = v('slim'), muscle = v('muscle');
    const fat = weight - slim * 0.8;                                   // corpulence : positive = ronde, négative = mince
    cur = { bust, hips, weight, slim, muscle, height };
    if (jiggleApi && jiggleApi.size) jiggleApi.size(bust * G.bust + fat * 0.12, (hips * 0.75 + fat * 0.5) * G.butt);
    const w = (x) => clamp(1 + x, G.min, G.max);
    setWide('Hips', w(hips * G.hips + fat * 0.12 + muscle * 0.03));
    setWide('Spine', w(fat * G.belly - slim * 0.1 - hips * G.waist * 0.5 + muscle * 0.04));   // taille : fine si silhouette en sablier
    setWide('Spine1', w(fat * G.belly * 0.8 - slim * 0.08 + muscle * 0.06));
    setWide('Spine2', w(fat * 0.1 + muscle * 0.08 + bust * 0.04));
    for (const s of ['Left', 'Right']) {
      setWide(s + 'UpLeg', w(hips * 0.4 * G.thigh + fat * G.thigh - slim * 0.12 + muscle * 0.1));
      setWide(s + 'Leg', w(fat * 0.1 - slim * 0.06 + muscle * 0.06));
      setWide(s + 'Arm', w(fat * G.arm - slim * 0.1 + muscle * 0.12));
      setWide(s + 'Shoulder', w(muscle * G.shoulder + fat * 0.06));
    }
    const h = clamp(1 + (height - 1) * G.height, 0.85, 1.15);
    root.scale.set(rootBase.x * h, rootBase.y * h, rootBase.z * h);
    return describe();
  }
  function describe() {                                                // résumé lisible, pour vérifier ce qui a été appliqué
    const pct = (x) => Math.round(x * 100) + ' %';
    return { poitrine: pct(cur.bust || 0), hanches: pct(cur.hips || 0), rondeur: pct(cur.weight || 0), minceur: pct(cur.slim || 0), muscle: pct(cur.muscle || 0), taille: (cur.height || 1).toFixed(2) };
  }
  return { set, reset, get state() { return describe(); }, gains: G, dispose: reset };
}
