# SOURCES — ressources externes utilisées

Ajouts de décembre 2026 : pseudo-vidéo locale, import SillyTavern, avatar VRM.

| Nom & lien | Type | Licence | Rôle dans le projet | Dépendances |
|---|---|---|---|---|
| [@pixiv/three-vrm 3.5.5](https://github.com/pixiv/three-vrm) | Bibliothèque (npm, CDN jsDelivr) | MIT ✅ vérifiée (npm) | Chargement des modèles `.vrm`, expressions, regard, ressorts (cheveux, poitrine) — `avatar/avatar-vrm.js` | three.js ≥ 0.137 (la page utilise 0.160.0) |
| [VRM1_Constraint_Twist_Sample.vrm](https://github.com/pixiv/three-vrm/tree/dev/packages/three-vrm/examples/models) (pixiv Inc.) | Modèle 3D | [VRM Public License 1.0](https://vrm.dev/licenses/1.0/) ✅ vérifiée dans les métadonnées du fichier : redistribution et modification autorisées, crédit non obligatoire, usage « excessivement sexuel » autorisé | Modèle VRM par défaut (`avatar/perso.vrm`), à remplacer par le tien | — |
| [Depth Anything V2 Small — onnx-community/depth-anything-v2-small](https://huggingface.co/onnx-community/depth-anything-v2-small) | Modèle Hugging Face (ONNX) | Apache-2.0 ✅ vérifiée (fiche HF). ⚠️ Les variantes Base/Large sont CC-BY-NC-4.0 (non commercial) | Carte de profondeur de l'image pour la pseudo-vidéo — `video/depth-worker.js` | transformers.js |
| [@huggingface/transformers 3.8.1](https://github.com/huggingface/transformers.js) | Bibliothèque (CDN jsDelivr) | Apache-2.0 ✅ vérifiée (npm) | Exécute le modèle de profondeur dans le navigateur (WebGPU ou WASM) | onnxruntime-web (inclus) |
| [Character Card V2](https://github.com/malfoyslastname/character-card-spec-v2) / [V3](https://github.com/kwaroran/character-card-spec-v3) | Spécifications de format | Licence à vérifier (spécifications publiques, aucun code copié) | Lecture des fiches SillyTavern (PNG `chara` / `ccv3`, JSON) — `outils/st-import.js` | — |
| [VRoid Studio](https://vroid.com/en/studio) / [VRoid Hub](https://hub.vroid.com/) | Logiciel gratuit / bibliothèque de modèles | Conditions propres à chaque modèle (à vérifier modèle par modèle : champ « usage sexuel ») | Pour créer ou trouver des modèles `.vrm` à charger avec 📂 .vrm | — |

Écarté à ta demande : Spaces Hugging Face ZeroGPU (Wan 2.2, LTX-Video) pour la vraie vidéo, car le quota est limité.

## Fonctionnement des ajouts

```mermaid
flowchart TD
  subgraph Import
    F[Fiche PNG / JSON] --> ST[outils/st-import.js]
    ST --> P[Profil : prompt système, description physique, 1er message, lorebook]
  end
  P -->|description physique| LT[lookFromText - avatar-look.js]
  PE[Éditeur de persona] -->|traits| PL[personaLookFrom]
  LT --> LOOK[Apparence : cheveux, yeux, peau, poitrine, taille]
  PL --> LOOK
  LOOK --> VRM[avatar/avatar-vrm.js]
  M[.vrm du profil ou perso.vrm] --> VRM
  R[Réponse du chat] -->|émotion + voix| VRM
  P -->|lorebook| BM[buildMessages : entrées activées par mots-clés]
  IMG[Image de la galerie] -->|bouton 🎞️| PV[video/pseudo-video.js]
  PV --> DW[depth-worker.js : Depth Anything V2 Small]
  DW --> PV
  PV -->|WebGL + MediaRecorder| VID[.webm dans la galerie / le chat]
```
