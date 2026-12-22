/* avatar-anatomy.js — détails intimes et vêtements gardés, pour le modèle Humanoit (corps lisse, sans détails).

   Corps (peint dans le shader de la peau, sans toucher au fichier .glb) :
   - aréoles et tétons : couleur + relief (le téton sort vraiment de la peau), taille selon le persona (Aréoles, Tétons) ;
   - vulve : lèvres et fente (couleur + relief simulé par la lumière) ;
   - pilosité du pubis selon le persona (Rasée, Léger duvet, Taillée, Naturelle, Poilue, Dense) : poils dessinés un par un,
     couleur tirée de la couleur des cheveux ;
   - porte-jarretelles peint (ceinture en dentelle + jarretelles jusqu'au haut des bas).
   Jambes : le seul vêtement du modèle (« Sheer tights ») est découpé à la demande : collants, collants ouverts, bas, bas résille,
   chaussettes hautes, chaussettes (blanches). « Auto » suit la tenue de la fiche de scène, puis le persona (Bas / Collants).

   Tout est calculé dans le repère du modèle AU REPOS (A-pose, mètres, +Y haut, +Z devant) : les détails suivent la peau
   dans toutes les poses et avec le rebond (#18). Si quelque chose manque dans le modèle, le module ne s'installe pas. */

/* ---------- PARAMÈTRES MODIFIABLES ---------- */
export const ANATOMY_OPTS = {
  enabled: true,                       // false = corps d'origine, sans détails
  areolaTint: [0.80, 0.60, 0.58],      // couleur des aréoles = peau × cette teinte (plus bas = plus foncé)
  nippleTint: [0.70, 0.47, 0.46],      // téton
  vulvaTint: [0.86, 0.58, 0.60],       // intérieur des lèvres
  bump: 1.0,                           // force du relief (0 = plat, 2 = très marqué)
  pubicColor: null,                    // null = d'après la couleur des cheveux du persona ; sinon '#3a2416'
};
/* tailles (m) : r = rayon de l'aréole, n = rayon du téton, h = hauteur du téton, puff = aréole bombée */
export const AREOLAS = { 'small areolas': 0.015, 'medium areolas': 0.021, 'large areolas': 0.029, 'large puffy areolas': 0.031, 'huge areolas': 0.038 };
export const NIPPLES = { 'small nipples': [0.0045, 0.003], 'medium nipples': [0.0055, 0.0045], 'long prominent nipples': [0.006, 0.0095], 'upturned erect nipples': [0.0055, 0.0075],
  'upturned erect nipples with rings': [0.0055, 0.0075], 'thick hard nipples': [0.0075, 0.0075], 'puffy nipples': [0.0065, 0.004] };
/* pilosité : [densité 0–1, largeur en haut (m), hauteur (m), 1 = ticket de métro] */
export const PUBIC = { 'shaved pussy': [0, 0, 0, 0], 'light pubic hair': [0.3, 0.035, 0.045, 0], 'neatly trimmed pubic hair': [0.7, 0.012, 0.05, 1],
  'thick natural pubic hair': [0.75, 0.06, 0.07, 0], 'hairy pussy': [0.85, 0.07, 0.08, 0], 'thick bushy pubic hair': [0.95, 0.085, 0.095, 0] };
/* jambes : mode du shader (0 collants, 1 ouverts, 2 bas, 3 résille, 4 chaussettes), haut (fraction entre cheville et vulve, 0 = jusqu'à la taille), couleur, opacité, bande du haut (m) */
export const LEGWEAR = {
  none:       { label: 'Nue (rien)' },
  collants:   { label: 'Collants', mode: 0, top: 0, color: '#1b1716', alpha: 0.55, band: 0 },
  ouverts:    { label: 'Collants ouverts', mode: 1, top: 0, color: '#1b1716', alpha: 0.55, band: 0 },
  bas:        { label: 'Bas', mode: 2, top: 0.78, color: '#1b1716', alpha: 0.5, band: 0.055 },
  resille:    { label: 'Bas résille', mode: 3, top: 0.78, color: '#0d0d0d', alpha: 1, band: 0.045 },
  jarretelles:{ label: 'Porte-jarretelles + bas', mode: 2, top: 0.78, color: '#1b1716', alpha: 0.5, band: 0.055, garter: true },
  hautes:     { label: 'Chaussettes hautes', mode: 4, top: 0.56, color: '#f3f1ee', alpha: 1, band: 0.035 },
  chaussettes:{ label: 'Chaussettes', mode: 4, top: 0.26, color: '#f3f1ee', alpha: 1, band: 0.03 },
};
/* tenue de la scène (texte en anglais) ou du persona -> jambes */
export function legwearFromText(t) {
  const s = String(t || '').toLowerCase();
  if (!s) return '';
  if (/bare legs|jambes nues/.test(s)) return 'none';
  if (/fishnet|résille/.test(s)) return 'resille';
  if (/garter|jarretelle/.test(s)) return 'jarretelles';
  if (/thigh-?high socks|knee-?high socks|over-the-knee socks|chaussettes hautes/.test(s)) return 'hautes';
  if (/stocking|thigh-?highs?\b|\bbas\b/.test(s)) return 'bas';
  if (/\bsocks\b|chaussette/.test(s)) return 'chaussettes';
  if (/crotchless|ripped (tights|pantyhose)|torn (tights|pantyhose)/.test(s)) return 'ouverts';
  if (/tights|pantyhose|collant/.test(s)) return 'collants';
  return '';
}

const hex = (h, T) => new T.Color(h || '#000');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

const GLSL_COMMON = /* glsl */`
uniform vec3 anNip[2]; uniform vec4 anNipP; uniform vec3 anV; uniform vec4 anPub; uniform vec3 anPubCol; uniform vec4 anGar; uniform float anOn;
uniform vec3 anAreT; uniform vec3 anNipT; uniform vec3 anVulT; uniform float anBump;
float anHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float anNipH(vec3 p) {                                   // relief (m) : aréole bombée + téton
  float h = 0.0;
  for (int i = 0; i < 2; i++) {
    float d = distance(p, anNip[i]), x = clamp(d / anNipP.y, 0.0, 1.0);
    h += anNipP.w * smoothstep(anNipP.x, anNipP.x * 0.3, d) + anNipP.z * pow(1.0 - x * x, 0.6) * smoothstep(1.0, 0.8, x);   // téton en dôme arrondi
  }
  return h * anOn;
}`;
const GLSL_FRAG = /* glsl */`
varying vec3 vAnPos; varying vec3 vAnNor;
float anVulva(vec3 p, vec3 n, out float slit) {         // zone des lèvres (0–1) et fente
  float t = p.y - anV.y, ax = abs(p.x);
  float win = smoothstep(-0.042, -0.03, t) * smoothstep(0.027, 0.017, t) * step(n.y, 0.55) * step(anV.z - 0.07, p.z);
  slit = win * smoothstep(0.0024, 0.0007, ax);
  return win * smoothstep(0.017, 0.009, ax);
}
float anHair(vec2 q, float dens) {                       // poils courts et frisés, dessinés cellule par cellule
  float s = 0.0;
  for (int L = 0; L < 2; L++) {
    vec2 g = q * (L == 0 ? 300.0 : 410.0) + float(L) * 17.3;   // cellules de 2,5 à 3,3 mm : un poil par cellule
    vec2 c = floor(g), f = fract(g) - 0.5;
    if (anHash(c) > dens) continue;
    float a = anHash(c + 7.1) * 6.2832, k = anHash(c + 3.7) * 6.2832; vec2 d = vec2(cos(a), sin(a)), nn = vec2(-d.y, d.x);
    vec2 ff = f + nn * 0.16 * sin(dot(f, d) * 7.0 + k);
    s = max(s, smoothstep(0.1, 0.03, abs(dot(ff, nn))) * smoothstep(0.62, 0.4, abs(dot(ff, d))));
  }
  float fw = fwidth(q.x * 300.0);                          // de loin : teinte moyenne (pas de scintillement)
  return mix(s, dens * 0.35, smoothstep(0.3, 0.8, fw));
}
float anPubMask(vec3 p, vec3 n) {
  if (anPub.x <= 0.0) return 0.0;
  float t = p.y - (anV.y + 0.012), H = anPub.z;
  float front = smoothstep(0.05, 0.25, n.z) * step(anV.z - 0.01, p.z);
  float w = anPub.w > 0.5 ? 0.011 : mix(0.012, anPub.y, clamp(t / H, 0.0, 1.0));
  float ed = (anHash(floor(p.xy * 140.0)) - 0.5) * 0.35;   // bord irrégulier
  float m = smoothstep(w * (1.0 + ed), w * (0.6 + ed), abs(p.x)) * smoothstep(-0.004, 0.008, t) * smoothstep(H * (1.0 + ed * 0.4), H * (0.72 + ed * 0.4), t) * front;
  float ax = abs(p.x), tv = p.y - anV.y;
  float side = anPub.x > 0.6 && anPub.w < 0.5 ? smoothstep(0.034, 0.016, ax) * smoothstep(0.008, 0.016, ax) * smoothstep(-0.036, -0.018, tv) * smoothstep(0.02, 0.0, t) : 0.0;
  return max(m, side * 0.55);
}
float anGarter(vec3 p, vec3 n) {                         // porte-jarretelles peint
  if (anGar.x < 0.5) return 0.0;
  float belt = smoothstep(anGar.y - 0.002, anGar.y + 0.002, p.y) * smoothstep(anGar.z + 0.002, anGar.z - 0.002, p.y);
  float lace = 0.72 + 0.28 * step(0.42, fract(p.x * 240.0 + sin(p.y * 820.0) * 0.35));
  float strap = 0.0;
  if (p.y < anGar.y && p.y > anGar.w - 0.012 && abs(p.x) > 0.03) {
    float lx = abs(abs(p.x) - 0.095);
    strap = smoothstep(0.0062, 0.004, lx) * max(step(0.3, n.z), step(0.3, -n.z));
  }
  return max(belt * lace, strap);
}
vec3 anPerturb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float fd) {
  vec3 sx = dFdx(surf_pos), sy = dFdy(surf_pos), R1 = cross(sy, surf_norm), R2 = cross(surf_norm, sx);
  float det = dot(sx, R1) * fd; vec3 grad = sign(det) * (dHdxy.x * R1 + dHdxy.y * R2);
  return normalize(abs(det) * surf_norm - grad);
}`;

export function installAnatomy(api, opts = {}) {
  const T = api.THREE, rig = api.rig;
  const O = { ...ANATOMY_OPTS, ...opts };
  const body = rig.body, sk = body && body.skeleton;
  if (!body || !sk || !body.geometry.attributes.normal) throw new Error('corps introuvable');
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  const restPos = (name) => { const b = rig.bones[name], i = b ? sk.bones.indexOf(b) : -1; return i >= 0 ? V().setFromMatrixPosition(sk.boneInverses[i].clone().invert()) : V(); };
  const hips = restPos('Hips'), knee = restPos('LeftLeg'), ankle = restPos('LeftFoot'), sh = restPos('LeftArm'), D = rig.D || {};

  /* ----- repères lus sur le maillage au repos ----- */
  const g = body.geometry, pos = g.attributes.position, nor = g.attributes.normal, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const armBone = sk.bones.map((b) => /upperarm|lowerarm|hand|wrist|thumb|index_|middle_|ring_|pinky|Arm|Hand/i.test(b.name));
  const comp = (at, i, c) => (c === 0 ? at.getX(i) : c === 1 ? at.getY(i) : c === 2 ? at.getZ(i) : at.getW(i));
  const p = V(), nn = V(), sumV = V(); let nV = 0; const tip = { L: null, R: null };
  const cy0 = (D.chestY || hips.y + 0.3) - 0.12, cy1 = sh.y - 0.02;
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    if (p.y > cy0 && p.y < cy1 && Math.abs(p.x) > 0.03 && Math.abs(p.x) < 0.2) {
      let a = 0; if (si && sw) for (let c = 0; c < 4; c++) if (armBone[comp(si, i, c)]) a += comp(sw, i, c);
      const s = p.x >= 0 ? 'L' : 'R'; if (a < 0.05 && (!tip[s] || p.z > tip[s].z)) tip[s] = p.clone();
    }
    if (Math.abs(p.x) < 0.012 && p.y < hips.y - 0.05 && p.y > hips.y - 0.22 && p.z > hips.z - 0.07 && p.z < hips.z + 0.09) {
      nn.fromBufferAttribute(nor, i); if (nn.y < -0.5) { sumV.add(p); nV++; }
    }
  }
  if (!tip.L || !tip.R) throw new Error('poitrine introuvable');
  const Vp = nV ? sumV.divideScalar(nV).add(V(0, 0.01, 0)) : hips.clone().add(V(0, -0.12, 0.02));

  /* ----- uniformes partagés par les matériaux ----- */
  const U = {
    anNip: { value: [tip.L.clone(), tip.R.clone()] }, anNipP: { value: new T.Vector4(0.021, 0.0055, 0.0045, 0) }, anV: { value: Vp.clone() },
    anPub: { value: new T.Vector4(0, 0, 0, 0) }, anPubCol: { value: hex('#3a2416', T) }, anGar: { value: new T.Vector4(0, 0, 0, 0) }, anOn: { value: O.enabled ? 1 : 0 },
    anAreT: { value: new T.Vector3(...O.areolaTint) }, anNipT: { value: new T.Vector3(...O.nippleTint) }, anVulT: { value: new T.Vector3(...O.vulvaTint) }, anBump: { value: O.bump },
    lgA: { value: new T.Vector4(0, 0, 0.55, 0) }, lgCol: { value: hex('#1b1716', T) },
  };
  const patched = [];
  function chain(m, key, fn) {
    const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : () => '';
    m.onBeforeCompile = (s, r) => { if (prev) prev(s, r); fn(s); };
    m.customProgramCacheKey = () => prevKey() + '|' + key;
    m.needsUpdate = true; patched.push(m);
  }
  /* peau : détails intimes + porte-jarretelles */
  for (const m of [].concat(body.material)) chain(m, 'anatomy1', (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = GLSL_COMMON + '\nvarying vec3 vAnPos; varying vec3 vAnNor;\n' + s.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvAnPos = position; vAnNor = normal;')
      .replace('#include <morphtarget_vertex>', '#include <morphtarget_vertex>\n\ttransformed += normal * anNipH(position);');
    s.fragmentShader = GLSL_COMMON + GLSL_FRAG + '\n' + s.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
	if (anOn > 0.5) {
		vec3 c = diffuseColor.rgb;
		for (int i = 0; i < 2; i++) {
			float d = distance(vAnPos, anNip[i]);
			float ar = smoothstep(anNipP.x, anNipP.x * 0.8, d), ni = smoothstep(anNipP.y * 1.15, anNipP.y * 0.6, d);
			float mg = step(0.9, anHash(floor(vAnPos.xy * 1100.0) + float(i))) * smoothstep(anNipP.x * 0.95, anNipP.x * 0.6, d) * smoothstep(anNipP.y * 1.6, anNipP.y * 2.6, d);   // petits reliefs de l'aréole
			c = mix(c, c * anAreT, ar * 0.85); c = mix(c, c * anAreT * 0.9, mg * 0.5); c = mix(c, c * anNipT, ni * 0.9);
		}
		float slit; float lab = anVulva(vAnPos, vAnNor, slit);
		c = mix(c, c * anVulT, lab * 0.55 * smoothstep(0.013, 0.003, abs(vAnPos.x))); c = mix(c, c * vec3(0.42, 0.26, 0.28), slit * 0.85);
		float pm = anPubMask(vAnPos, vAnNor);
		if (pm > 0.001) { float hr = anHair(vAnPos.xy, anPub.x); c = mix(c, c * mix(vec3(1.0), anPubCol * 1.6, 0.35), pm * anPub.x * 0.35); c = mix(c, anPubCol, pm * hr * 0.92); }
		float ga = anGarter(vAnPos, vAnNor); c = mix(c, vec3(0.025, 0.022, 0.024), ga * 0.95);
		diffuseColor.rgb = c;
	}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
	if (anOn > 0.5 && anBump > 0.0) {
		float sl; float lb = anVulva(vAnPos, vAnNor, sl);
		float h = anNipH(vAnPos) + (0.0016 * lb * smoothstep(0.0012, 0.006, abs(vAnPos.x)) - 0.0012 * sl);
		normal = anPerturb(-vViewPosition, normal, vec2(dFdx(h), dFdy(h)) * anBump, faceDirection);
	}`);
  });
  /* jambes : le maillage « tights » du modèle, découpé selon la tenue */
  const LEG_RX = /tights|stocking|collant/i;
  const tights = rig.meshes.filter((m) => LEG_RX.test(m.name) || (m.parent && LEG_RX.test(m.parent.name)));   // maillage à plusieurs matériaux : groupe « Sheer_tights » + enfants
  const showLegs = (on) => { for (const tm of tights) { tm.visible = on; if (tm.parent && LEG_RX.test(tm.parent.name)) tm.parent.visible = on; } };
  for (const tm of tights) for (const m of [].concat(tm.material)) {
    m.transparent = true; m.depthWrite = true;
    chain(m, 'legwear1', (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = 'varying vec3 vLgPos;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvLgPos = position;');
      s.fragmentShader = 'uniform vec4 lgA; uniform vec3 lgCol; uniform vec3 anV; varying vec3 vLgPos;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
	{
		float top = lgA.y, md = lgA.x, bw = lgA.w;
		if (top > 0.0 && vLgPos.y > top) discard;
		if (md > 0.5 && md < 1.5) { vec2 e = vec2(vLgPos.x / 0.068, (vLgPos.y - anV.y + 0.006) / 0.07); if (dot(e, e) < 1.0) discard; }   // ouverts à l'entrejambe (ovale, devant et derrière)
		float band = top > 0.0 ? smoothstep(top - bw - 0.002, top - bw, vLgPos.y) : 0.0;
		if (md > 2.5 && md < 3.5 && band < 0.5) {                     // résille : mailles en losange autour de la jambe
			float sd = vLgPos.x >= 0.0 ? 1.0 : -1.0, s2 = atan(vLgPos.z, vLgPos.x - sd * 0.1) * 0.07;
			float a = (vLgPos.y + s2) / 0.011, b = (vLgPos.y - s2) / 0.011;
			if (min(abs(fract(a) - 0.5), abs(fract(b) - 0.5)) > 0.085) discard;
		}
		float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
		vec3 col = lgCol * (0.82 + 0.3 * lum);
		if (md > 3.5) { float rib = 0.93 + 0.07 * step(0.5, fract(atan(vLgPos.z, vLgPos.x - (vLgPos.x >= 0.0 ? 0.1 : -0.1)) * 9.55)); col *= mix(1.0, rib, band); }   // côtes du revers
		diffuseColor.rgb = mix(col, col * 0.7, band * (md > 3.5 ? 0.15 : 0.6));
		diffuseColor.a = mix(lgA.z, 1.0, band * (md > 3.5 ? 1.0 : 0.85));
	}`);
    });
  }

  /* ----- réglages ----- */
  const st = { look: {}, legs: 'auto', sceneLegs: '', personaLegs: '', applied: '' };
  function applyPersona(look = {}) {
    st.look = look || {};
    const ar = AREOLAS[look.areolas] ?? 0.021, ni = NIPPLES[look.nipples] || [0.0055, 0.0045];
    U.anNipP.value.set(ar, ni[0], ni[1], /puffy/.test((look.areolas || '') + (look.nipples || '')) ? 0.0025 : 0);
    const up = /upturned/.test(look.nipples || '') ? 0.006 : 0;
    U.anNip.value[0].copy(tip.L).add(V(0, up, 0)); U.anNip.value[1].copy(tip.R).add(V(0, up, 0));
    const pb = PUBIC[look.pubic] || PUBIC['neatly trimmed pubic hair'];
    U.anPub.value.set(...pb);
    let col = O.pubicColor || look.pubicColor || null;
    if (!col && look.hair) { const c = hex(look.hair, T); const hsl = {}; c.getHSL(hsl); c.setHSL(hsl.h, Math.min(1, hsl.s * 0.9), Math.max(0.05, hsl.l * 0.55)); col = '#' + c.getHexString(); }   // un peu plus foncé que les cheveux
    U.anPubCol.value.copy(hex(col || '#2e1d12', T));
    st.personaLegs = legwearFromText(look.legs || '');
    applyLegs();
  }
  function legsId() { if (st.legs !== 'auto') return st.legs; return st.sceneLegs || st.personaLegs || 'none'; }
  function applyLegs() {
    const id = legsId(), L = LEGWEAR[id] || LEGWEAR.none;
    st.applied = id;
    const on = !!L.label && id !== 'none';
    showLegs(on);
    if (on) {
      const top = L.top ? ankle.y + (Vp.y - ankle.y) * L.top : 0;
      U.lgA.value.set(L.mode, top, L.alpha, L.band || 0); U.lgCol.value.copy(hex(L.color, T));
      U.anGar.value.set(L.garter ? 1 : 0, Vp.y + 0.1, Vp.y + 0.15, top);
    } else U.anGar.value.set(0, 0, 0, 0);
  }
  function tick() { const want = !!(legsId() !== 'none' && (LEGWEAR[legsId()] || {}).label); if (tights.some((tm) => tm.visible !== want || (tm.parent && LEG_RX.test(tm.parent.name) && tm.parent.visible !== want))) showLegs(want); }   // garde la tenue même si une autre fonction a tout réaffiché
  api.extras.push(tick);
  applyPersona({});
  return {
    LEGWEAR, legwearFromText,
    get enabled() { return U.anOn.value > 0.5; }, set enabled(v) { U.anOn.value = v ? 1 : 0; },
    setPersona: applyPersona,
    get legs() { return st.legs; }, set legs(v) { st.legs = v === 'auto' || LEGWEAR[v] ? v : 'auto'; applyLegs(); },
    get legsApplied() { return st.applied; },
    sceneOutfit(text) { st.sceneLegs = legwearFromText(text); applyLegs(); },
    hasLegwear: tights.length > 0,
    landmarks: { nipples: [tip.L.toArray(), tip.R.toArray()].map((a) => a.map((x) => +x.toFixed(3))), vulva: Vp.toArray().map((x) => +x.toFixed(3)) },
    dispose() { const i = api.extras.indexOf(tick); if (i >= 0) api.extras.splice(i, 1); U.anOn.value = 0; },
  };
}
