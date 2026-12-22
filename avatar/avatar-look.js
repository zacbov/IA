/* avatar-look.js — l'apparence de l'avatar d'après le persona : couleur des cheveux et des sourcils, couleur des yeux,
   teint de la peau, et (si le modèle les possède) formes du corps.

   Principe, sans toucher à avatar.js ni au fichier .glb :
   - cheveux / sourcils : la texture est recolorée en gardant son relief et ses ombres (une base noire peut devenir blonde) ;
   - yeux : seuls les pixels colorés de l'iris changent de teinte, le blanc et la pupille restent intacts ;
   - peau : un simple multiplicateur de couleur du matériau (les lésions peintes par avatar.js restent intactes) ;
   - corps : formes (« morph targets ») trouvées par leur nom, réglées via api.manual comme les expressions.
   Les matériaux sont repérés par leur NOM : si un élément n'est pas reconnu, inspect() liste tout ce que contient le modèle. */

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const RX = {
  brow: /brow|sourcil/i,
  lash: /lash|\bcils?\b/i,
  hair: /hair|cheveu|chevel|wig|perruque|scalp/i,
  eye: /eye|oeil|œil|iris/i,
  eyeSkip: /lid|shadow|liner|cornea|cornée|occlusion|tear|larme|lens|wet/i,
  skin: /skin|peau|body|corps|head|tete|tête|face|visage|arm|bras|leg|jambe|torso|hand|main|foot|pied/i,
  skip: /shirt|pants|sweat|shoe|chauss|cloth|dress|robe|\bbra\b|soutien|culotte|panties|lingerie|teeth|dent|tongue|langue|gum|nail|ongle|tights|collant|stocking|cuticle|enamel/i,
};

/* teint : multiplicateur (espace linéaire) appliqué à la couleur du matériau de peau, par rapport au modèle d'origine */
export const SKIN_TONES = {
  'tres-claire': [1.12, 1.10, 1.10], claire: [1.05, 1.03, 1.02], 'olive-claire': [0.98, 0.92, 0.82], olive: [0.90, 0.80, 0.66],
  halee: [0.82, 0.68, 0.54], 'brune-doree': [0.70, 0.54, 0.40], brune: [0.56, 0.42, 0.32], foncee: [0.40, 0.30, 0.23], ebene: [0.26, 0.19, 0.15],
};

/* formes du corps cherchées par leur nom dans les morph targets du modèle */
const BODY = {
  bust: /bust|breast|boob|poitrine|sein/i, hips: /hip|hanche|glute|butt|fesse/i, waist: /waist|taille/i,
  weight: /weight|fat|obes|chubby|plump|poids|gros/i, slim: /slim|thin|skinny|mince|slender/i, muscle: /muscl|athl|tone/i,
};

/* ---------- couleurs ---------- */
const parse = (hex) => { const n = parseInt(String(hex).replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export function rgb2hsl(r, g, b) {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1)); let h;
  if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
  return [((h * 60) + 360) % 360, s, l];
}
export function hsl2rgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2; let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0]; else if (h < 120) [r, g, b] = [x, c, 0]; else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c]; else if (h < 300) [r, g, b] = [x, 0, c]; else [r, g, b] = [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

/* ---------- recoloration (fonctions pures sur des tableaux de pixels RGBA : testables sans navigateur) ---------- */
export function meanLum(data) {
  let s = 0, n = 0; for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 10) { s += (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255; n++; }
  return n ? s / n : 0.3;
}
export function colorizeData(src, dst, mean, rgb) {                     // couleur cible, relief et ombres de la texture conservés
  const [tr, tg, tb] = rgb, m = Math.max(mean, 0.02);
  for (let i = 0; i < src.length; i += 4) {
    dst[i + 3] = src[i + 3];
    if (!src[i + 3]) { dst[i] = src[i]; dst[i + 1] = src[i + 1]; dst[i + 2] = src[i + 2]; continue; }
    let f = ((0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2]) / 255) / m; f = clamp(f, 0.25, 2.2); f = 1 + (f - 1) * 0.85;
    let r = tr * f, g = tg * f, b = tb * f; const mx = Math.max(r, g, b);
    if (mx > 255) { const k = 255 / mx; r *= k; g *= k; b *= k; }                     // un reflet très clair garde sa teinte au lieu de virer au blanc
    dst[i] = r; dst[i + 1] = g; dst[i + 2] = b;
  }
}
const isIris = (s, l) => s > 0.22 && l > 0.06 && l < 0.88;
export function irisStats(data) {                                         // saturation et clarté moyennes des pixels colorés
  let ss = 0, sl = 0, n = 0;
  for (let i = 0; i < data.length; i += 28) { if (data[i + 3] < 10) continue; const [, s, l] = rgb2hsl(data[i], data[i + 1], data[i + 2]); if (isIris(s, l)) { ss += s; sl += l; n++; } }
  return { n, s: n ? ss / n : 0.5, l: n ? sl / n : 0.4 };
}
export function recolorIris(src, dst, stats, rgb) {                       // seuls les pixels colorés changent de teinte
  const [th, ts, tl] = rgb2hsl(rgb[0], rgb[1], rgb[2]);
  for (let i = 0; i < src.length; i += 4) {
    dst[i + 3] = src[i + 3];
    const [, s, l] = rgb2hsl(src[i], src[i + 1], src[i + 2]);
    if (src[i + 3] > 10 && isIris(s, l)) {
      const [r, g, b] = hsl2rgb(th, clamp(ts * (s / (stats.s || 0.5)), 0, 1), clamp(l * (tl / (stats.l || 0.4)), 0.03, 0.95));
      dst[i] = r; dst[i + 1] = g; dst[i + 2] = b;
    } else { dst[i] = src[i]; dst[i + 1] = src[i + 1]; dst[i + 2] = src[i + 2]; }
  }
}

/* ---------- matériaux ---------- */
function classify(mesh, mat, skinMeshes) {
  const nm = (mesh.name || '') + ' ' + (mat.name || '');
  if (RX.lash.test(nm)) return null;
  if (RX.brow.test(nm)) return 'brow';
  if (RX.hair.test(nm)) return 'hair';
  if (RX.eye.test(nm)) return RX.eyeSkip.test(nm) ? null : 'eye';
  if (RX.skip.test(nm)) return null;
  if (skinMeshes.has(mesh) || RX.skin.test(nm)) return 'skin';
  return null;
}
function parts(api) {
  const skinMeshes = new Set(((api._skin && api._skin.skins) || []));
  const out = { hair: new Set(), brow: new Set(), eye: new Set(), skin: new Set(), other: [] };
  api.root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    for (const mat of [].concat(o.material)) {
      const k = classify(o, mat, skinMeshes);
      if (k) out[k].add(mat); else out.other.push((o.name || '?') + ' / ' + (mat.name || '?'));
    }
  });
  return out;
}
const orig = (mat) => (mat.userData._look = mat.userData._look || { color: mat.color ? mat.color.clone() : null, map: mat.map || null });

function textureState(api, mat, mode) {                                    // copie de la texture dans un canvas, créée une seule fois
  const o = orig(mat); if (!o.map || !o.map.image) return null;
  if (o.st && o.st.mode === mode) return o.st;
  const img = o.map.image, w0 = img.width || img.naturalWidth, h0 = img.height || img.naturalHeight; if (!w0 || !h0) return null;
  const k = Math.min(1, 2048 / Math.max(w0, h0)), w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
  const origData = g.getImageData(0, 0, w, h), out = g.createImageData(w, h);
  const tx = new api.THREE.CanvasTexture(c); const m = o.map;
  tx.flipY = m.flipY; tx.colorSpace = m.colorSpace; tx.wrapS = m.wrapS; tx.wrapT = m.wrapT; tx.channel = m.channel;
  if (o.st && o.st.tex) o.st.tex.dispose();
  o.st = { mode, c, g, orig: origData, out, tx, mean: meanLum(origData.data), iris: mode === 'iris' ? irisStats(origData.data) : null };
  return o.st;
}
function paint(api, mat, hex, mode, dark = 1) {
  const o = orig(mat), rgb = parse(hex).map((v) => v * dark);
  const st = textureState(api, mat, mode);
  if (!st) { if (!mat.color) return false; mat.color.set('rgb(' + rgb.map((v) => Math.round(clamp(v, 0, 255))).join(',') + ')'); mat.needsUpdate = true; return true; }   // pas de texture : on teinte directement
  if (mode === 'iris') { if (st.iris.n < 50) return false; recolorIris(st.orig.data, st.out.data, st.iris, rgb); }
  else colorizeData(st.orig.data, st.out.data, st.mean, rgb);
  st.g.putImageData(st.out, 0, 0); st.tx.needsUpdate = true;
  if (mat.map !== st.tx) { mat.map = st.tx; if (mat.color) mat.color.setRGB(1, 1, 1); mat.needsUpdate = true; }
  return true;
}
function restore(mat) {
  const o = mat.userData._look; if (!o) return;
  if (o.st) { mat.map = o.map; if (o.color && mat.color) mat.color.copy(o.color); mat.needsUpdate = true; o.st.tx.dispose(); o.st = null; }
  else if (o.color && mat.color) mat.color.copy(o.color);
}

/* ---------- API ---------- */
export function inspect(api) {
  const rows = [];
  api.root.traverse((o) => { if (o.isMesh && o.material) for (const m of [].concat(o.material)) rows.push({ maillage: o.name, materiau: m.name, texture: !!m.map, type: m.type }); });
  const p = parts(api);
  return { materiaux: rows, reconnus: { cheveux: [...p.hair].map((m) => m.name), sourcils: [...p.brow].map((m) => m.name), yeux: [...p.eye].map((m) => m.name), peau: [...p.skin].map((m) => m.name) }, morphs: api.names || [] };
}

export function applyLook(api, look = {}) {
  const p = parts(api), rep = { cheveux: 0, sourcils: 0, yeux: 0, peau: 0, corps: [], absent: [] };
  // cheveux et sourcils
  for (const m of p.hair) { if (look.hair) { if (paint(api, m, look.hair, 'hair')) rep.cheveux++; } else restore(m); }
  for (const m of p.brow) { if (look.hair) { if (paint(api, m, look.hair, 'hair', 0.8)) rep.sourcils++; } else restore(m); }
  // yeux
  for (const m of p.eye) { if (look.eyes) { if (paint(api, m, look.eyes, 'iris')) rep.yeux++; } else restore(m); }
  // peau : multiplicateur de couleur, à partir de la couleur d'origine
  const tone = SKIN_TONES[look.skin];
  for (const m of p.skin) {
    const o = orig(m); if (!m.color || !o.color) continue;
    if (tone) { m.color.setRGB(o.color.r * tone[0], o.color.g * tone[1], o.color.b * tone[2]); rep.peau++; } else m.color.copy(o.color);
    m.needsUpdate = true;
  }
  // corps : on remet à zéro ce qu'on avait réglé, puis on applique
  const prev = api._lookBody || {}; for (const n in prev) api.manual[n] = 0; api._lookBody = {};
  for (const [key, val] of Object.entries(look.body || {})) {
    if (!(val > 0) || !BODY[key]) continue;
    const name = (api.names || []).find((n) => BODY[key].test(n));
    if (name) { api.manual[name] = clamp(val, 0, 1); api._lookBody[name] = 1; rep.corps.push(name); } else rep.absent.push(key);
  }
  if (look.hair && !rep.cheveux) rep.absent.push('cheveux');
  if (look.eyes && !rep.yeux) rep.absent.push('yeux');
  if (look.skin && !rep.peau) rep.absent.push('peau');
  return rep;
}

/* ---------- apparence lue dans un texte libre (description physique, fiche SillyTavern, prompt) ----------
   Anglais et français. Renvoie le même format que applyLook : { hair:'#hex', eyes:'#hex', skin:'clé SKIN_TONES', body:{…} }.
   PARAMÈTRES : couleurs ci-dessous (ajoute des mots si tes personas en utilisent d'autres). */
const TXT_HAIR = [                                                         // [motif, couleur] : le premier qui correspond gagne
  [/platinum|platine/, '#e3d3a0'], [/white|blanc|silver|argent|gr[ae]y|gris/, '#cfd0d4'], [/strawberry blonde|blond vénitien/, '#d58a5a'],
  [/honey|miel|golden|doré|blonde?/, '#c8a24d'], [/auburn|copper|cuivr/, '#8b3a1e'], [/ginger|carrot|orange/, '#d2661f'],
  [/red|roux|rousse|rouge|burgundy|bordeaux/, '#a03a22'], [/chestnut|châtain|chatain/, '#6a3a22'],
  [/dark brown|brun foncé|chocolate|chocolat/, '#3a2416'], [/brown|brunette|brun|brune|marron/, '#5a3820'],
  [/black|noir|raven|jais|jet/, '#0d0d10'], [/pink|rose/, '#eaa8c4'], [/blue|bleu/, '#2e6fe0'],
  [/purple|violet|lavender|lavande/, '#9a6ad0'], [/green|vert|teal/, '#1f9a8a'],
];
const TXT_EYES = [
  [/hazel|noisette/, '#8a6a2a'], [/amber|ambre/, '#c58a20'], [/light blue|bleu clair|ice blue|azur/, '#7fb2e0'], [/blue|bleu/, '#3a6fc0'],
  [/green|vert|emerald|émeraude/, '#3f8a4a'], [/gr[ae]y|gris/, '#8a949c'], [/dark brown|brun foncé|black|noir/, '#2e1a0e'],
  [/brown|marron|brun|chocolate|chocolat/, '#5a3a1e'], [/violet|purple/, '#7a4ab0'], [/red|rouge/, '#a02020'],
];
const TXT_SKIN = [
  [/porcelain|porcelaine|very pale|très pâle|very fair|très claire/, 'tres-claire'], [/pale|pâle|fair|claire|light skin/, 'claire'],
  [/light olive|olive clair/, 'olive-claire'], [/olive|mediterranean|méditerran/, 'olive'], [/tan|tanned|bronzé|halée|sun-kissed|caramel/, 'halee'],
  [/golden brown|brun doré|bronze/, 'brune-doree'], [/dark brown|brun foncé|dark skin|peau foncée|peau noire|black skin/, 'foncee'],
  [/ebony|ébène|very dark/, 'ebene'], [/brown skin|peau brune|peau mate|mocha|moka/, 'brune'],
];
const near = (t, colorRx, nounRx, span = 28) => {                          // couleur à moins de « span » caractères du nom (avant ou après)
  const re = new RegExp(`(${colorRx.source})[^.,;\\n]{0,${span}}(${nounRx.source})|(${nounRx.source})[^.,;\\n]{0,${span}}(${colorRx.source})`, 'i');
  return re.test(t);
};
export function lookFromText(text) {
  const t = ' ' + String(text || '').toLowerCase() + ' ', look = {};
  const HAIR_N = /hair|cheveux|chevelure|locks|mane|ponytail|braid/, EYE_N = /eyes?\b|yeux|iris|regard/, SKIN_N = /skin|peau|teint|complexion/;
  for (const [rx, hex] of TXT_HAIR) if (near(t, rx, HAIR_N)) { look.hair = hex; break; }
  if (!look.hair) { if (/redhead|rousse|\broux\b/.test(t)) look.hair = '#a03a22'; else if (/\bblonde?\b/.test(t)) look.hair = '#c8a24d'; else if (/brunette|\bbrune\b/.test(t)) look.hair = '#4a2c1c'; }
  for (const [rx, hex] of TXT_EYES) if (near(t, rx, EYE_N, 18)) { look.eyes = hex; break; }
  for (const [rx, key] of TXT_SKIN) if (near(t, rx, SKIN_N, 22) || rx.test(t) && /skin|peau|ebony|ébène|porcelain/.test(rx.source)) { look.skin = key; break; }
  const body = {}, up = (k, x) => { body[k] = Math.max(body[k] || 0, x); };
  if (/huge|massive|enormous|énorme|gigantic/.test(t) && /breast|boob|tits|bust|poitrine|seins/.test(t)) up('bust', 0.9);
  else if (/(large|big|heavy|full|ample|generous|gros|forte|généreu)[^.,;]{0,15}(breast|boob|tits|bust|poitrine|seins)|(poitrine|seins)[^.,;]{0,8}(généreu|forte|lourd|gros|opulent)/.test(t)) up('bust', 0.6);
  else if (/(small|petite?s?|flat|menue?)[^.,;]{0,12}(breast|bust|poitrine|seins)/.test(t)) up('slim', 0.3);
  if (/wide hips|hanches larges|thick thighs|curvy|voluptu|hourglass|sablier|pulpeuse/.test(t)) up('hips', 0.6);
  if (/chubby|plump|plus-size|bbw|ronde|pulpeuse|potelée/.test(t)) up('weight', 0.6);
  if (/slender|skinny|slim|thin|mince|svelte|fine\b/.test(t)) up('slim', 0.6);
  if (/athletic|muscular|toned|sportive|musclée|athlétique/.test(t)) up('muscle', 0.6);
  if (/\b(petite|small|short)\b[^.,;]{0,10}(woman|girl|build|frame|stature)|petite taille/.test(t)) look.height = 0.95;
  else if (/\btall\b|grande taille|statuesque|élancée/.test(t)) look.height = 1.04;
  if (Object.keys(body).length) look.body = body;
  return look;
}
