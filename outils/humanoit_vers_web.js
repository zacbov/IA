/* humanoit_vers_web.js — convertit un export Humanoit (.glb « game ») en modèle utilisable sur le web.
   Un export brut fait 150 à 200 Mo : trop lourd pour GitHub Pages (100 Mo par fichier) et très long à charger.
   Ce script descend autour de 45 Mo sans abîmer le corps ni le visage.

   Installation (une fois) :
     npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer sharp
   Utilisation :
     node humanoit_vers_web.js Perfect-game.glb perfect.glb [1 mèche sur N, défaut 2]

   Ce qu'il fait, dans l'ordre :
   1. supprime les vêtements et le duvet corporel (l'outil peint les vêtements lui-même) ;
   2. supprime les attributs que three.js n'utilise pas (_OCCLUSION, _STRAIN, _LAYERCONTACT, 2e UV)
      et les normales des formes de visage (three.js les recalcule) — on GARDE COLOR_0 : cils et sourcils en dépendent ;
   3. allège les dents (trop denses pour du temps réel) ;
   4. garde 1 mèche de cheveux sur N, ENTIÈRE : on ne simplifie pas les mèches, sinon elles partent en pics ;
   5. convertit les textures en WebP 2048.

   PARAMÈTRES MODIFIABLES ci-dessous. */
const DROP_NODES = /denim|tie top|boots|chain|frames|peach fuzz|jean|short|top|dress|skirt/i;  // maillages à jeter
const DROP_ATTR = ['_OCCLUSION', '_STRAIN', '_LAYERCONTACT', 'TEXCOORD_1'];                    // attributs inutiles ici
const TEETH_RATIO = 0.25;      // dents : part de triangles gardés
const TEX_SIZE = 2048;         // taille maximale des textures
const TEX_QUALITY = 86;        // qualité WebP

const { NodeIO } = require('@gltf-transform/core');
const { ALL_EXTENSIONS } = require('@gltf-transform/extensions');
const { prune, dedup, simplify, textureCompress, compactPrimitive } = require('@gltf-transform/functions');
const { MeshoptSimplifier } = require('meshoptimizer');
const sharp = require('sharp');

(async () => {
  const [, , src, dst, keepArg] = process.argv;
  if (!src || !dst) { console.error('usage : node humanoit_vers_web.js entree.glb sortie.glb [1 mèche sur N]'); process.exit(1); }
  const keep = parseInt(keepArg || '2', 10);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(src);
  const root = doc.getRoot();
  await MeshoptSimplifier.ready;

  for (const n of root.listNodes()) if (DROP_NODES.test(n.getName() || '')) { console.log('jeté :', n.getName()); n.dispose(); }

  for (const m of root.listMeshes()) {
    const keepTangent = /body/i.test(m.getName() || '');
    for (const p of m.listPrimitives()) {
      for (const a of DROP_ATTR) if (p.getAttribute(a)) p.setAttribute(a, null);
      if (!keepTangent && p.getAttribute('TANGENT')) p.setAttribute('TANGENT', null);
      for (const t of p.listTargets()) if (t.getAttribute('NORMAL')) t.setAttribute('NORMAL', null);
    }
  }

  for (const n of root.listNodes()) {
    const m = n.getMesh(); if (!m) continue;
    const nm = (n.getName() || '').toLowerCase();
    if (/teeth|dent/.test(nm)) {
      await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: TEETH_RATIO, error: 0.002, lockBorder: true }));
      console.log('dents allégées');
    }
    if (/hair|cheveu/.test(nm) && keep > 1) {
      for (const p of m.listPrimitives()) {
        const idx = p.getIndices(), a = idx.getArray(), nv = p.getAttribute('POSITION').getCount();
        const par = new Int32Array(nv); for (let i = 0; i < nv; i++) par[i] = i;
        const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
        const uni = (x, y) => { x = find(x); y = find(y); if (x !== y) par[y] = x; };
        for (let i = 0; i < a.length; i += 3) { uni(a[i], a[i + 1]); uni(a[i], a[i + 2]); }   // une mèche = un morceau connecté
        const id = new Map(), out = [];
        for (let i = 0; i < a.length; i += 3) {
          const r = find(a[i]); let s = id.get(r); if (s === undefined) { s = id.size; id.set(r, s); }
          if (s % keep === 0) out.push(a[i], a[i + 1], a[i + 2]);
        }
        console.log('cheveux : mèches', id.size, '-> gardées', Math.ceil(id.size / keep));
        idx.setArray(new Uint32Array(out));
        compactPrimitive(p);
      }
    }
  }

  await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [TEX_SIZE, TEX_SIZE], quality: TEX_QUALITY }), prune(), dedup());
  await io.write(dst, doc);
  console.log('écrit :', dst);
})();
