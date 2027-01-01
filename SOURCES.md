# SOURCES — ressources externes utilisées

Ajouts de décembre 2026 : pseudo-vidéo locale (fenêtre et automatique dans le chat), import SillyTavern, avatar VRM, voix Kokoro française, catalogue de positions.
Mise à jour du 22/12/2026 : modèle Humanoit, poses du corps entier, partenaire (homme réaliste sans visage ou mannequin), mouvement selon l'étape de la scène, rebond, détails intimes et vêtements gardés.

| Nom & lien | Type | Licence | Rôle dans le projet | Dépendances |
|---|---|---|---|---|
| [@pixiv/three-vrm 3.5.5](https://github.com/pixiv/three-vrm) | Bibliothèque (npm, CDN jsDelivr) | MIT ✅ vérifiée (npm) | Chargement des modèles `.vrm`, expressions, regard, ressorts (cheveux, poitrine) — `avatar/avatar-vrm.js` | three.js ≥ 0.137 (la page utilise 0.160.0) |
| [VRM1_Constraint_Twist_Sample.vrm](https://github.com/pixiv/three-vrm/tree/dev/packages/three-vrm/examples/models) (pixiv Inc.) | Modèle 3D | [VRM Public License 1.0](https://vrm.dev/licenses/1.0/) ✅ vérifiée dans les métadonnées du fichier : redistribution et modification autorisées, crédit non obligatoire, usage « excessivement sexuel » autorisé | Modèle VRM par défaut (`avatar/perso.vrm`), à remplacer par le tien | — |
| [Depth Anything V2 Small — onnx-community/depth-anything-v2-small](https://huggingface.co/onnx-community/depth-anything-v2-small) | Modèle Hugging Face (ONNX) | Apache-2.0 ✅ vérifiée (fiche HF). ⚠️ Les variantes Base/Large sont CC-BY-NC-4.0 (non commercial) | Carte de profondeur de l'image pour la pseudo-vidéo — `video/depth-worker.js` | transformers.js |
| [@huggingface/transformers 3.8.1](https://github.com/huggingface/transformers.js) | Bibliothèque (CDN jsDelivr) | Apache-2.0 ✅ vérifiée (npm) | Exécute le modèle de profondeur dans le navigateur (WebGPU ou WASM) | onnxruntime-web (inclus) |
| [kokoro-js 1.2.1](https://github.com/hexgrad/kokoro/tree/main/kokoro.js) | Bibliothèque (CDN jsDelivr) | Apache-2.0 ✅ vérifiée (npm) | Lecture de la voix Kokoro dans le navigateur — `voix/kokoro-worker.js` | transformers.js (inclus) |
| [onnx-community/Kokoro-82M-v1.0-ONNX](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) (voix `ff_siwis`) | Modèle Hugging Face | Apache-2.0 ✅ vérifiée (fiche HF) | Voix féminine française, ~90 Mo en 8 bits, téléchargée une fois | phonémiseur espeak-ng |
| [@diffusionstudio/piper-wasm 1.0.0](https://github.com/diffusion-studio/piper-wasm) | Bibliothèque (CDN, repli) | MIT ✅ (npm) ; ⚠️ contient les données d'espeak-ng, sous GPL-3.0 (sans gêne pour un usage personnel ; à respecter si tu redistribues) | Texte français → phonèmes pour Kokoro, si `voix/moteur/piper_phonemize.mjs` est absent | — |
| [Character Card V2](https://github.com/malfoyslastname/character-card-spec-v2) / [V3](https://github.com/kwaroran/character-card-spec-v3) | Spécifications de format | Licence à vérifier (spécifications publiques, aucun code copié) | Lecture des fiches SillyTavern (PNG `chara` / `ccv3`, JSON) — `outils/st-import.js` | — |
| [VRoid Studio](https://vroid.com/en/studio) / [VRoid Hub](https://hub.vroid.com/) | Logiciel gratuit / bibliothèque de modèles | Conditions propres à chaque modèle (à vérifier modèle par modèle : champ « usage sexuel ») | Pour créer ou trouver des modèles `.vrm` à charger avec 📂 .vrm | — |
| [Humanoit — azakhary/humanoit](https://github.com/azakhary/humanoit) (dépôt officiel uniquement) | Dépôt GitHub (outil de création du modèle) | Code : MIT ✅ vérifiée (LICENSES.md du dépôt). ⚠️ Les personnages exportés dérivent de données Epic/MetaHuman (conditions Unreal Engine) et la coiffure utilise SAFE-Hair (« recherche non commerciale, ne pas redistribuer ») | Ton modèle `Petite-01-animation_1.glb` (squelette Unreal, 51 formes ARKit). Chargé avec 📂 .glb et gardé dans le navigateur : **ne jamais le publier sur le site** | three.js GLTFLoader |
| Homme « Male bodybuilder project – body replacement TS4 » (archive Sketchfab que tu as fournie) | Modèle 3D (OBJ + textures) | **Licence à vérifier** (aucun fichier de licence dans l'archive). Le visage de la texture semble venir de la photo d'une vraie personne : il a été **effacé** (tête lisse, sans visage) | Converti en `homme.glb` (squelette + poids + tête anonyme, textures 2048) par `outils/obj2glb_homme.py` ; partenaire des positions à deux. **Ne pas publier** | numpy, Pillow (conversion, hors navigateur) |
| [three.js 0.160.0](https://github.com/mrdoob/three.js) — GLTFLoader, shaders des matériaux (`onBeforeCompile`) | Bibliothèque (CDN jsDelivr) | MIT ✅ | Détails intimes et vêtements dessinés dans le shader de la peau (`avatar-anatomy.js`), rebond (`avatar-jiggle.js`), partenaire (`avatar-partner.js`) | — |
| [numpy](https://numpy.org/) / [Pillow](https://python-pillow.org/) | Bibliothèques Python | BSD-3 ✅ / MIT-CMU (HPND) ✅ | Scripts de conversion : `outils/obj2glb_homme.py` (homme), `outils/glb_mobile.py` (copie allégée du modèle Humanoit) | Python 3 |
| Convention de squelette Mixamo / ARKit (noms d'os `Hips`, `Spine`…, formes `jawOpen`, `mouthSmileLeft`…) | Convention de nommage | — (aucun fichier utilisé) | Alias Unreal → Mixamo dans `avatar.js` (`UE_ALIAS`) et visage ARKit (`ARKIT_MAP`) | — |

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

## Avatar 3D : poses, partenaire, mouvement, rebond, détails (mise à jour du 22/12)

```mermaid
flowchart TD
  CHAT[Réponse du chat] --> SCN[Fiche de scène : position, étape, tenue, qui]
  SCN --> CAT[positionFor : catalogue POSITIONS]
  CAT --> RP[AvatarRP.scene]
  SEL[Choix manuel : Pose / position] --> RP
  RP --> POSE[avatar-pose.js : pose du corps + rythme selon l'étape]
  RP --> PAR[avatar-partner.js : homme sans visage placé, jambes et bras par IK]
  RP --> ANA[avatar-anatomy.js : collants, bas, chaussettes gardés]
  PERSO[Persona : aréoles, tétons, pilosité, bas] --> ANA
  POSE -->|phase, amplitude, poussée| PAR
  PAR -->|mains d'elle, regard, caméra de côté| POSE
  POSE --> JIG[avatar-jiggle.js : ressorts poitrine / fesses]
  GLB[Petite-01.glb Humanoit : squelette Unreal] --> ALIAS[avatar.js : alias Mixamo + visage ARKit]
  ALIAS --> POSE
  HOM[homme.glb converti] --> PAR
  CAST[Profil : Partenaire(s) avec pénis] -->|AvatarRP.setCast| PAR
  PAR -->|1 femme à pénis| CL[Copie du corps de la femme : SkeletonUtils + sexe procédural]
  PAR -->|2e partenaire| P2[2e instance : devant son visage ou derrière elle]
  POSE[avatar-pose.js : rythme, coup, choc] --> JIG[avatar-jiggle.js : la chair encaisse]
  POSE --> FACE[Visage : mimiques ARKit + bouche rythmée]
  POSE --> CAM[Caméra libre : tourner, zoomer, viser]
  PAR --> FLU[avatar-fluid.js : giclées, coulées sur la peau]
  RND[avatar-render.js : IBL, 3 lumières, ombres, post-traitement] --> OUT[Image]
```

Mise à jour du 31/12 (rendu) : nouveau fichier `avatar/avatar-render.js`, écrit pour ce projet.
Il n'utilise que des modules livrés avec three.js (MIT, déjà listé), chargés depuis le même CDN que three :
`environments/RoomEnvironment.js` (éclairage d'ambiance), `postprocessing/EffectComposer.js`, `RenderPass.js`,
`UnrealBloomPass.js`, `ShaderPass.js`, `OutputPass.js` et `GTAOPass.js` (occlusion ambiante, désactivée par défaut).
Aucune texture ni carte d'environnement n'est téléchargée : le fond, le tissu et le sol sont dessinés à la volée.

Mise à jour du 31/12 : nouveau fichier `avatar/avatar-fluid.js` (écrit pour ce projet, aucune dépendance ajoutée).
Il n'utilise que three.js (MIT, déjà listé) : un maillage instancié de sphères, pas de bibliothèque de particules.

Mise à jour du 26/12 : aucune nouvelle ressource externe. La copie de la femme utilise `SkeletonUtils.clone` de three.js (MIT, déjà listé).
Le modèle Humanoit reste soumis à ses restrictions (usage personnel, pas de redistribution) : la copie n'est faite qu'en mémoire, dans le navigateur.

## Prompts d'image : leçons de `Biblio_Prompt.xlsx` (27/12)

Source : ton classeur de tests (feuilles « Decocher prompt compact et coch », « Feuille 5 », « NSFWPose », « Images »). Pas de ressource externe.

```mermaid
flowchart LR
  ACT[Action du résumé de scène] --> PF[positionFor : 28 positions, actes précis d'abord]
  PF -->|action déjà détaillée| LBL[Nom seul : « Mating press: … »]
  PF -->|action pauvre| DESC[Nom + géométrie du catalogue]
  LBL --> LOOK[« she looks at the camera » / « over her shoulder »]
  DESC --> LOOK
  LOOK --> CAST{Combien de personnes ?}
  CAST -->|2| ONE[Phrase unique + « only two people »]
  CAST -->|3| BLK[Blocs : Act / setting / the woman / partenaires]
```

| Constat dans le classeur | Correction |
|---|---|
| 27 actions sur 71 reconnues (« Cowgirl: » devant un facesitting, « Facial: » devant une masturbation…) | Catalogue réordonné et élargi : 59/71 (les 12 restantes ne décrivaient pas la position voulue) |
| Mating press, bord du lit : « chair en bouillie », mieux en décochant | Plus de double description quand l'action place déjà les corps (`GEOMETRY_ENOUGH`) |
| « Parfait, en plus elle regarde la caméra » | `LOOK_AT_CAMERA` |
| « Parfois une femme en plus » | Nombre de personnes écrit dans le prompt |
| Texte français du chat dans le prompt | Remplacé par la position reconnue |
| Squat, cul en l'air, doigté absents | 3 positions ajoutées (+ cadrages POV / gros plan) |
| Cowgirl : « pas d'angle trop violent » | Cadrage auto adouci (cowgirl, cowgirl inversée) |
| Feuille 5 : format « Act: / setting: / the blonde: » réussi à plusieurs | `STRUCTURED_MULTI` pour les scènes à trois |
| NSFWPose (notes 5/5) | Exemples ajoutés au résumé de scène |
| Feuilles 5 et Images | Suffixes « Cinéma » et « Clair-obscur (Caravage) » |

## Image de référence Perchance (image-to-image)

| Ressource | Type | Licence | Rôle |
|---|---|---|---|
| Perchance `text-to-image-plugin` — option `referenceImage: { url, blur }` | Plugin Perchance (JS, dans le générateur) | Perchance — usage via la plateforme, pas de licence publiée | Ancrer le visage d'un personnage sur une image de référence |
| `user-uploads.perchance.org` (via `upload-plugin`) | Hébergement d'images | Service Perchance | Héberge la référence et renvoie l'adresse https rangée dans la fiche |

**Vérifié dans cette session** : l'option `referenceImage` est décrite par une
documentation tierce du plugin (skills.lc, fiche « perchance-plugin-image »), qui
donne `url` (https, Blob ou data:) et `blur` (0 à 1). La page officielle
perchance.org/text-to-image-plugin ne liste aucune option : tout y est construit
en JavaScript, donc illisible sans navigateur.

**À vérifier chez toi** : que le plugin accepte bien `referenceImage`. Le
générateur v11 le teste tout seul à la première image et écrit le résultat dans son
journal ; s'il est refusé, il refait l'image sans référence au lieu d'échouer.
