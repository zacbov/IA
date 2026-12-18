/* st-import.js — import des fiches de personnage SillyTavern (Character Card V1 / V2 / V3).
   Formats acceptés :
   - PNG ou WebP… en pratique PNG : la fiche est cachée dans un bloc texte « chara » (V2) ou « ccv3 » (V3), en base64 ;
   - JSON : la fiche elle-même ({ spec: 'chara_card_v2', data: {…} }, V3, ou l'ancien format V1 à plat).
   Sortie : un profil prêt pour le chat (prompt système, description physique, premier message, lorebook).
   Fonctions pures (sauf readFile) : testables sans navigateur. */

/* ---------- PARAMÈTRES MODIFIABLES ---------- */
export const ST_OPTIONS = {
  // Ajoute une consigne « réponds en français » au prompt système (les fiches sont souvent en anglais).
  // true (recommandé) | false = la langue de la fiche est conservée.
  forceFrench: true,
  // Longueur maximale de la description physique extraite (caractères). 300 à 900 ; plus long = prompts d'image chargés.
  physicalMax: 600,
  // Nom utilisé pour {{user}} si tu n'en donnes pas.
  defaultUser: 'toi',
};

/* ---------- lecture des fichiers ---------- */
const PNG_SIG = [137, 80, 78, 71, 13, 10, 26, 10];
function b64ToUtf8(b64) {
  const bin = atob(String(b64).replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}
const latin1 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return s; };

/* Blocs texte d'un PNG (tEXt, et iTXt non compressé) -> { motClé: texte } */
export function pngTextChunks(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  for (let i = 0; i < 8; i++) if (u8[i] !== PNG_SIG[i]) throw new Error('ce fichier n\'est pas un PNG');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), out = {};
  let p = 8;
  while (p + 8 <= u8.length) {
    const len = dv.getUint32(p), type = latin1(u8.subarray(p + 4, p + 8)), data = u8.subarray(p + 8, p + 8 + len);
    if (type === 'tEXt') {
      const z = data.indexOf(0);
      if (z > 0) out[latin1(data.subarray(0, z))] = latin1(data.subarray(z + 1));
    } else if (type === 'iTXt') {                      // motClé\0 compression(1) méthode(1) langue\0 motTraduit\0 texte
      const z = data.indexOf(0);
      if (z > 0 && data[z + 1] === 0) {
        let q = z + 3; q = data.indexOf(0, q) + 1; q = data.indexOf(0, q) + 1;
        if (q > 0) out[latin1(data.subarray(0, z))] = new TextDecoder('utf-8').decode(data.subarray(q));
      }
    } else if (type === 'IEND') break;
    p += 12 + len;
  }
  return out;
}

/* Fiche brute (objet JSON) depuis le contenu d'un fichier */
export function cardFromBytes(buf, fileName = '') {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (u8[0] === 137 && u8[1] === 80) {
    const t = pngTextChunks(u8), raw = t.ccv3 || t.chara;   // V3 prioritaire si les deux sont présents
    if (!raw) throw new Error('aucune fiche de personnage dans ce PNG (bloc « chara » absent)');
    return JSON.parse(b64ToUtf8(raw));
  }
  const txt = new TextDecoder('utf-8').decode(u8).replace(/^\uFEFF/, '');
  if (/^\s*[{[]/.test(txt)) return JSON.parse(txt);
  throw new Error('format non reconnu' + (fileName ? ' : ' + fileName : '') + ' (PNG ou JSON attendu ; .charx non pris en charge)');
}

/* ---------- normalisation V1 / V2 / V3 ---------- */
export function normalizeCard(raw) {
  const d = (raw && raw.data && /chara_card_v[23]/.test(raw.spec || '')) ? raw.data : (raw && raw.data && raw.data.name ? raw.data : raw) || {};
  const s = (v) => (typeof v === 'string' ? v : '').trim();
  const card = {
    spec: raw && raw.spec || 'v1',
    name: s(d.name) || s(d.char_name) || 'Personnage',
    description: s(d.description) || s(d.char_persona),
    personality: s(d.personality),
    scenario: s(d.scenario) || s(d.world_scenario),
    firstMessage: s(d.first_mes) || s(d.char_greeting),
    examples: s(d.mes_example) || s(d.example_dialogue),
    systemPrompt: s(d.system_prompt),
    postHistory: s(d.post_history_instructions),
    creatorNotes: s(d.creator_notes),
    alternates: Array.isArray(d.alternate_greetings) ? d.alternate_greetings.map(s).filter(Boolean) : [],
    tags: Array.isArray(d.tags) ? d.tags.slice(0, 30) : [],
    creator: s(d.creator),
    book: null,
  };
  const b = d.character_book;
  if (b && Array.isArray(b.entries) && b.entries.length) {
    card.book = {
      name: s(b.name), scanDepth: +b.scan_depth || 4, budget: +b.token_budget || 1024,
      entries: b.entries.filter((e) => e && e.enabled !== false && s(e.content)).map((e) => ({
        keys: (e.keys || e.key || []).map(String).map((k) => k.trim()).filter(Boolean),
        secondary: (e.secondary_keys || []).map(String).map((k) => k.trim()).filter(Boolean),
        selective: !!e.selective, constant: !!e.constant, caseSensitive: !!e.case_sensitive,
        order: +e.insertion_order || 100, content: s(e.content), comment: s(e.comment || e.name),
      })),
    };
  }
  return card;
}

/* ---------- macros et nettoyage ---------- */
export function macros(text, char, user) {
  return String(text || '')
    .replace(/\{\{\s*char\s*\}\}|<BOT>/gi, char)
    .replace(/\{\{\s*user\s*\}\}|<USER>/gi, user)
    .replace(/\{\{\s*original\s*\}\}/gi, '')
    .replace(/\{\{\/\/[\s\S]*?\}\}/g, '')                       // commentaires {{// …}}
    .replace(/\{\{\s*(random|pick)\s*:([^}]*)\}\}/gi, (_, __, l) => { const o = l.split(/,|::/).map((x) => x.trim()).filter(Boolean); return o[Math.floor(Math.random() * o.length)] || ''; })
    .replace(/\n{3,}/g, '\n\n').trim();
}
const cleanExamples = (t) => t.replace(/<START>/gi, '---').replace(/^\s*---\s*/, '').trim();

/* Phrases qui décrivent l'apparence (pour les prompts d'image et l'avatar). Gère aussi le format W++ : Appearance("…" + "…") */
const LOOK_RX = /appearance|apparence|physique|body|corps|hair|cheveu|eyes?\b|yeux|skin|peau|breast|bust|chest|poitrine|sein|hips?\b|hanche|waist|taille\b|height|tall|short\b|petite|curvy|slender|slim|thick|figure|silhouette|freckle|tache de rousseur|tattoo|tatou|piercing|lips|lèvres|face|visage|wear|outfit|dress|tenue|vêt|blonde|brunette|redhead|rousse|brune/i;
export function physicalFrom(card, max = ST_OPTIONS.physicalMax) {
  const src = [card.description, card.personality].filter(Boolean).join('\n');
  const parts = [];
  // W++ / listes « Clé: valeur »
  for (const m of src.matchAll(/(Appearance|Body|Hair|Eyes|Features|Clothes|Clothing|Outfit|Height|Skin)\s*[(:=]\s*([^\n)]+)\)?/gi)) parts.push(m[1] + ': ' + m[2].replace(/["“”]/g, '').replace(/\s*\+\s*/g, ', '));
  if (!parts.length) {
    for (const sent of src.split(/(?<=[.!?])\s+|\n+/)) if (LOOK_RX.test(sent) && sent.length < 260) parts.push(sent.trim());
  }
  let out = [...new Set(parts)].join(' ').replace(/\s+/g, ' ').trim();
  if (out.length > max) out = out.slice(0, max).replace(/[,;\s][^,;\s]*$/, '') + '…';
  return out;
}

/* ---------- fiche -> profil du chat ---------- */
export function cardToProfile(card, opts = {}) {
  const o = { ...ST_OPTIONS, ...opts }, user = (o.user || o.defaultUser).trim() || o.defaultUser, M = (t) => macros(t, card.name, user);
  const sec = (title, body) => (body ? `[${title}]\n${body}` : '');
  const sys = [
    card.systemPrompt ? M(card.systemPrompt) : `Tu incarnes ${card.name} dans un jeu de rôle avec ${user}. Reste toujours dans le personnage ; n'écris jamais les répliques ni les actions de ${user}.`,
    sec('Personnage', M(card.description)),
    sec('Personnalité', M(card.personality)),
    sec('Scénario', M(card.scenario)),
    sec('Exemples de dialogue (style à imiter, pas à répéter)', cleanExamples(M(card.examples))),
    sec('Consignes', M(card.postHistory)),
    o.forceFrench ? 'Réponds toujours en français correct et naturel, même si cette fiche est rédigée dans une autre langue.' : '',
  ].filter(Boolean).join('\n\n');
  const book = card.book ? { ...card.book, entries: card.book.entries.map((e) => ({ ...e, content: M(e.content) })) } : null;
  return {
    name: card.name,
    systemPrompt: sys,
    physicalDescription: physicalFrom({ ...card, description: M(card.description), personality: M(card.personality) }, o.physicalMax),
    firstMessage: M(card.firstMessage),
    alternates: card.alternates.map(M),
    lorebook: book,
    meta: { source: 'SillyTavern', spec: card.spec, creator: card.creator, tags: card.tags, notes: card.creatorNotes.slice(0, 2000) },
  };
}

/* ---------- lorebook : entrées activées par mots-clés dans les derniers messages ---------- */
export function loreFor(book, texts) {
  if (!book || !book.entries || !book.entries.length) return '';
  const hay = texts.slice(-(book.scanDepth || 4)).join('\n'), low = hay.toLowerCase();
  const hit = (k, cs) => { if (!k) return false; if (/^\/.+\/[a-z]*$/.test(k)) { try { const m = k.match(/^\/(.+)\/([a-z]*)$/); return new RegExp(m[1], m[2]).test(hay); } catch (e) { return false; } } return cs ? hay.includes(k) : low.includes(k.toLowerCase()); };
  const on = book.entries.filter((e) => e.constant || (e.keys.some((k) => hit(k, e.caseSensitive)) && (!e.selective || !e.secondary.length || e.secondary.some((k) => hit(k, e.caseSensitive)))));
  on.sort((a, b) => a.order - b.order);
  const maxChars = (book.budget || 1024) * 4; let out = '';
  for (const e of on) { if (out.length + e.content.length > maxChars) break; out += (out ? '\n' : '') + e.content; }
  return out;
}

/* ---------- navigateur : fichier choisi -> { profile, imageBlob } ---------- */
export async function readFile(file, opts = {}) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const card = normalizeCard(cardFromBytes(buf, file.name));
  const profile = cardToProfile(card, opts);
  const imageBlob = buf[0] === 137 && buf[1] === 80 ? new Blob([buf], { type: 'image/png' }) : null;
  return { card, profile, imageBlob };
}
