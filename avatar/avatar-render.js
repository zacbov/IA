/* avatar-render.js — rendu « jeu AAA » : éclairage d'ambiance, ombres, lumière de contour, post-traitement.

   Tout est fait avec three.js seul (rien à télécharger, rien à payer) :
   - ÉCLAIRAGE D'AMBIANCE (IBL) : une petite pièce virtuelle (RoomEnvironment) est transformée en carte
     d'environnement. C'est elle qui donne la peau « vivante », les reflets doux dans les yeux et sur les
     cheveux. Sans elle, un modèle PBR reste plat.
   - TROIS LUMIÈRES de studio : principale (qui porte l'ombre), remplissage, et CONTRE-JOUR qui dessine le
     contour des corps et les détache du fond.
   - OMBRES PORTÉES douces, dont la zone suit les corps (ombre nette même en gros plan).
   - COURBE DE RENDU cinéma (ACES) : plus de blancs brûlés, des noirs qui tiennent.
   - POST-TRAITEMENT (qualité « Haut ») : occlusion ambiante (les creux et les contacts entre les corps
     s'assombrissent), floraison douce sur les reflets, vignetage et grain de film.
   - MATIÈRES : peau moins plastique, cheveux aux bords propres (seuil alpha au lieu de transparence),
     yeux brillants.
   Trois niveaux : bas (comme avant, pour les petits appareils), moyen (éclairage + ombres), haut (tout).
   Si une pièce manque (vieux navigateur, module non chargé), on redescend d'un cran sans jamais planter. */

/* ---------- PARAMÈTRES MODIFIABLES ---------- */
export const RENDER_OPTS = {
  quality: 'auto',      // 'auto' | 'bas' | 'moyen' | 'haut'  (auto : haut sur ordinateur, moyen sur mobile)
  exposure: 0.82,       // exposition générale (0.7 = sombre, 1.1 = clair)
  env: 0.5,             // force de l'éclairage d'ambiance
  key: 1.5,             // lumière principale
  fill: 0.3,            // lumière de remplissage (adoucit les ombres)
  rim: 1.5,             // contre-jour : c'est lui qui donne le « liseré » sur la peau
  rimColor: '#ffd9c0',  // couleur du contre-jour (chaude = peau)
  keyColor: '#fff2e2',
  shadows: true,
  shadowSize: 1536,     // finesse de l'ombre (768 = rapide, 2048 = net)
  shadowSoft: 2.2,      // flou du bord de l'ombre
  bloom: { strength: 0.16, radius: 0.5, threshold: 1 },      // floraison : seulement sur les reflets vifs
  ao: { on: false, intensity: 0.6, radius: 0.25, scale: 1 },  // occlusion ambiante (expérimentale : la passe GTAO de three.js recadre l'image sur certains appareils)
  fabric: 1,            // relief du tissu sur le matelas / le drap (0 = lisse)
  ground: '#1b1620',    // grand sol sombre sous la scène ('' = aucun)
  bedColor: '#bdb5c2',  // couleur du drap sous les lumières de studio ('' = celle du module partenaire)
  vignette: 0.32,       // coins assombris (0 = coupé)
  grain: 0.018,         // grain de film (0 = coupé)
  warmth: 0.06,         // étalonnage : 0 = neutre, 0.1 = chaud (peau)
  skin: { roughness: 0.58, env: 0.6 },   // peau : 0.45 = humide, 0.75 = mate
  hairAlpha: 0,         // 0 = on ne touche pas aux cheveux (recommandé) ; 0.3 = bords nets mais mèches plus fines
  white: 0.72,          // les grandes surfaces blanches (matelas, sol) sont assombries pour ne pas brûler
  bg: ['#4a3c50', '#17121d'],            // dégradé du fond (milieu, bords)
  floor: '#2a2430',     // couleur du sol
  shake: 0,             // secousse de caméra au choc : coupée par défaut (0.4 = discrète, 1 = marquée)
  autoDrop: true,       // si ça rame, on redescend d'un cran tout seul
};

const isMobile = () => /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export async function installRender(api, opts = {}) {
  const T = api.THREE, renderer = api.renderer, scene = api.scene, camera = api.camera, el = api.el;
  if (!renderer || !scene || !camera) throw new Error('rendu : contexte incomplet');
  const O = { ...RENDER_OPTS, ...opts, bloom: { ...RENDER_OPTS.bloom, ...(opts.bloom || {}) }, ao: { ...RENDER_OPTS.ao, ...(opts.ao || {}) }, skin: { ...RENDER_OPTS.skin, ...(opts.skin || {}) } };
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  const saved = { toneMapping: renderer.toneMapping, exposure: renderer.toneMappingExposure, shadows: renderer.shadowMap.enabled, env: scene.environment, bg: scene.background, pr: renderer.getPixelRatio() };

  /* ----- lumières d'origine (avatar.js) : on les garde sous la main ----- */
  const old = [];
  scene.traverse((o) => { if (o.isLight && !o.userData.rp) old.push({ l: o, i: o.intensity }); });

  /* ----- studio : principale (ombre), remplissage, contre-jour ----- */
  const key = new T.DirectionalLight(new T.Color(O.keyColor), O.key); key.position.set(1.6, 2.6, 2.2); key.userData.rp = 1;
  const fill = new T.DirectionalLight(0xbfd4ff, O.fill); fill.position.set(-2.2, 1.2, 1.4); fill.userData.rp = 1;
  const rim = new T.DirectionalLight(new T.Color(O.rimColor), O.rim); rim.position.set(-1.4, 1.9, -2.6); rim.userData.rp = 1;
  const amb = new T.HemisphereLight(0xdfe6ff, 0x3b3240, 0.35); amb.userData.rp = 1;
  scene.add(key, fill, rim, amb, key.target);

  /* ----- sol et tissu : textures dessinées à la volée (aucun fichier à charger) ----- */
  function noiseNormal(size = 256, scale = 7, strength = 1) {           // relief de tissu : bruit lissé transformé en carte de normales
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    const g = cv.getContext('2d'), im = g.createImageData(size, size);
    const h = new Float32Array(size * size);
    for (let i = 0; i < h.length; i++) h[i] = Math.random();
    const blur = new Float32Array(h.length);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {       // petit flou : des fibres, pas de la neige
      let a = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) a += h[((y + dy + size) % size) * size + ((x + dx + size) % size)];
      blur[y * size + x] = a / 9;
    }
    const at = (x, y) => blur[((y + size) % size) * size + ((x + size) % size)];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * scale * strength, dy = (at(x, y + 1) - at(x, y - 1)) * scale * strength;
      const n = [-dx, -dy, 1], l = Math.hypot(n[0], n[1], n[2]), i = (y * size + x) * 4;
      im.data[i] = (n[0] / l * 0.5 + 0.5) * 255; im.data[i + 1] = (n[1] / l * 0.5 + 0.5) * 255; im.data[i + 2] = (n[2] / l * 0.5 + 0.5) * 255; im.data[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    const tx = new T.CanvasTexture(cv); tx.wrapS = tx.wrapT = T.RepeatWrapping; tx.repeat.set(6, 6); return tx;
  }
  let fabricTex = null, ground = null, groundAlpha = null;
  function makeGround() {
    if (!O.ground || ground) return;
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;   // disque qui s'efface sur les bords : pas de ligne d'horizon
    const g = cv.getContext('2d'), gr = g.createRadialGradient(64, 64, 10, 64, 64, 64);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.45, '#fff'); gr.addColorStop(1, '#000');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    groundAlpha = new T.CanvasTexture(cv);
    ground = new T.Mesh(new T.PlaneGeometry(26, 26), new T.MeshStandardMaterial({ color: new T.Color(O.ground), roughness: 0.95, metalness: 0, transparent: true, alphaMap: groundAlpha, depthWrite: false }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.002; ground.receiveShadow = true; ground.renderOrder = -5; ground.userData.rp = 1; scene.add(ground);
  }
  const BED = /bed|matelas|drap|sheet|mattress/i;
  function tuneBed() {                                                  // le matelas : du tissu, pas du plastique blanc
    if (!O.fabric) return;
    if (!fabricTex) fabricTex = noiseNormal(256, 7, 1);
    scene.traverse((o) => {
      if (!o.isMesh || o.userData.rpBed) return;
      const n = (o.name || '') + ' ' + [].concat(o.material).map((m) => m && m.name).join(' ');
      const isBed = BED.test(n) || (o.geometry && o.geometry.type === 'BoxGeometry' && o.geometry.parameters && o.geometry.parameters.width > 1.5);
      if (!isBed) return;
      for (const m of [].concat(o.material)) {
        if (!m || !m.isMeshStandardMaterial) continue;
        m.normalMap = fabricTex; m.normalScale = new T.Vector2(0.6, 0.6).multiplyScalar(O.fabric); m.roughness = 0.95;
        if (O.bedColor) m.color.set(O.bedColor);                        // un drap blanc pur brûle sous les projecteurs
        m.needsUpdate = true;
      }
      o.userData.rpBed = 1; o.receiveShadow = true; o.castShadow = false;
    });
  }

  /* ----- fond : dégradé vertical ----- */
  const bgTex = (() => {                                              // image panoramique de 2 px de large : pas de géométrie, pas de raccord visible
    const cv = document.createElement('canvas'); cv.width = 4; cv.height = 512;
    const g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 512);
    gr.addColorStop(0, O.bg[1]); gr.addColorStop(0.42, O.bg[0]); gr.addColorStop(0.62, O.bg[0]); gr.addColorStop(1, O.bg[1]);   // dégradé doux : pas de ligne d'horizon
    g.fillStyle = gr; g.fillRect(0, 0, 4, 512);
    const tx = new T.CanvasTexture(cv); tx.mapping = T.EquirectangularReflectionMapping; tx.colorSpace = T.SRGBColorSpace; return tx;
  })();

  /* ----- éclairage d'ambiance : petite pièce virtuelle -> carte d'environnement ----- */
  let pmrem = null, envRT = null;
  try {
    const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
    pmrem = new T.PMREMGenerator(renderer); pmrem.compileEquirectangularShader();
    const room = new RoomEnvironment(T);
    envRT = pmrem.fromScene(room, 0.04);
    scene.environment = envRT.texture;
    room.dispose && room.dispose();
  } catch (e) { console.warn('[Avatar] éclairage d\'ambiance indisponible :', e); }

  /* ----- matières : peau, cheveux, yeux, ongles ----- */
  const mats = [];
  const SKIN = /skin|body|corps|peau|torso|head|face|visage|arm|leg|nipple|genital/i;
  const HAIR = /hair|cheveu|brow|sourcil|lash|cil|fuzz|beard/i;
  const EYE = /eye|iris|cornea|sclera|oeil|pupil/i;
  function tuneMaterials() {
    scene.traverse((o) => {
      if (!o.isMesh || o.userData.rp) return;
      for (const m of [].concat(o.material)) {
        if (!m || m.userData.rpTuned) continue;
        const name = (m.name || '') + ' ' + (o.name || '');
        mats.push({ m, r: m.roughness, e: m.envMapIntensity, at: m.alphaTest, tr: m.transparent, dw: m.depthWrite, ac: m.alphaToCoverage, side: m.side });
        if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) {
          m.envMapIntensity = O.env;
          if (EYE.test(name)) { m.roughness = Math.min(m.roughness ?? 0.3, 0.12); m.envMapIntensity = O.env * 2.4; }
          else if (HAIR.test(name)) {
            m.envMapIntensity = O.env * 1.1;
            if (O.hairAlpha > 0 && (m.map || m.alphaMap)) { m.alphaTest = O.hairAlpha; m.transparent = false; m.depthWrite = true; m.alphaToCoverage = true; }
          } else if (SKIN.test(name) || o === (api.rig && api.rig.body)) {
            m.roughness = clamp((m.roughness ?? 0.7) * 0.85 + O.skin.roughness * 0.15, 0.3, 0.95);
            m.envMapIntensity = O.env * O.skin.env;
          } else if (m.color && m.color.r > 0.8 && m.color.g > 0.8 && m.color.b > 0.8) {
            mats[mats.length - 1].c = m.color.clone(); m.color.multiplyScalar(O.white);   // matelas / sol tout blancs : ils brûlaient à l'image
          }
        }
        m.userData.rpTuned = 1; m.needsUpdate = true;
      }
      o.castShadow = true; o.receiveShadow = true;
    });
  }
  function untuneMaterials() {
    for (const s of mats) { const m = s.m; m.roughness = s.r; m.envMapIntensity = s.e; m.alphaTest = s.at; m.transparent = s.tr; m.depthWrite = s.dw; m.alphaToCoverage = s.ac; m.side = s.side; if (s.c) m.color.copy(s.c); delete m.userData.rpTuned; m.needsUpdate = true; }
    mats.length = 0;
  }

  /* ----- post-traitement ----- */
  let composer = null, renderPass = null, bloomPass = null, aoPass = null, gradePass = null, outPass = null, passesLoaded = false;
  const GRADE = {
    uniforms: { tDiffuse: { value: null }, vignette: { value: O.vignette }, grain: { value: O.grain }, warmth: { value: O.warmth }, time: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float vignette; uniform float grain; uniform float warmth; uniform float time; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        vec4 c = texture2D(tDiffuse, vUv);
        c.rgb *= mix(vec3(1.0), vec3(1.0 + warmth, 1.0, 1.0 - warmth * 0.7), 1.0);      // étalonnage chaud
        vec2 d = vUv - 0.5; float v = 1.0 - vignette * dot(d, d) * 2.2; c.rgb *= clamp(v, 0.0, 1.0);
        float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
        c.rgb += (hash(vUv * 1024.0 + time) - 0.5) * grain * (0.35 + 0.65 * lum);        // grain de film, discret dans les noirs
        gl_FragColor = c;
      }`,
  };
  async function buildComposer(withAO) {
    const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { ShaderPass }, { OutputPass }] = await Promise.all([
      import('three/addons/postprocessing/EffectComposer.js'), import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/UnrealBloomPass.js'), import('three/addons/postprocessing/ShaderPass.js'),
      import('three/addons/postprocessing/OutputPass.js'),
    ]);
    const size = renderer.getSize(new T.Vector2());
    composer = new EffectComposer(renderer);                            // il crée ses cibles à la bonne taille (densité d'écran comprise)
    if (renderer.capabilities.isWebGL2) for (const rt of [composer.renderTarget1, composer.renderTarget2]) { rt.samples = 4; rt.dispose(); }   // anticrénelage dans le post-traitement
    renderPass = new RenderPass(scene, camera); composer.addPass(renderPass);
    if (withAO && O.ao.on) {
      try {
        const { GTAOPass } = await import('three/addons/postprocessing/GTAOPass.js');
        aoPass = new GTAOPass(scene, camera, Math.max(2, size.x), Math.max(2, size.y));
        aoPass.output = 0; aoPass.blendIntensity = O.ao.intensity;
        aoPass.updateGtaoMaterial({ radius: O.ao.radius, distanceExponent: 1, thickness: 1, scale: O.ao.scale, samples: 12, screenSpaceRadius: false });
        composer.addPass(aoPass);
      } catch (e) { aoPass = null; console.warn('[Avatar] occlusion ambiante indisponible :', e); }
    }
    bloomPass = new UnrealBloomPass(new T.Vector2(size.x, size.y), O.bloom.strength, O.bloom.radius, O.bloom.threshold);
    composer.addPass(bloomPass);
    gradePass = new ShaderPass(GRADE); composer.addPass(gradePass);
    outPass = new OutputPass(); composer.addPass(outPass);
    passesLoaded = true;
  }
  function disposeComposer() {
    try { if (composer) { composer.passes.forEach((p) => p.dispose && p.dispose()); composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); } } catch (e) {}
    composer = renderPass = bloomPass = aoPass = gradePass = outPass = null; passesLoaded = false;
  }

  /* ----- niveaux de qualité ----- */
  const LEVELS = ['bas', 'moyen', 'haut'];
  let level = 'moyen', applying = null;
  function autoLevel() { return isMobile() ? 'moyen' : 'haut'; }
  async function setQuality(q) {
    const want = q === 'auto' || !q ? autoLevel() : (LEVELS.includes(q) ? q : 'moyen');
    if (applying) { try { await applying; } catch (e) {} }
    applying = (async () => {
      level = want;
      renderer.setPixelRatio(Math.min(want === 'bas' ? 1 : 2, devicePixelRatio || 1));
      renderer.toneMapping = want === 'bas' ? saved.toneMapping : T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = want === 'bas' ? saved.exposure : O.exposure;
      renderer.shadowMap.enabled = O.shadows && want !== 'bas';
      renderer.shadowMap.type = T.PCFSoftShadowMap;
      key.castShadow = O.shadows && want !== 'bas';
      key.shadow.mapSize.set(want === 'haut' ? O.shadowSize : 1024, want === 'haut' ? O.shadowSize : 1024);
      key.shadow.radius = O.shadowSoft; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.045;   // évite les bandes sombres sur les corps
      key.shadow.camera.near = 0.2; key.shadow.camera.far = 12;
      scene.environment = want === 'bas' ? saved.env : (envRT ? envRT.texture : saved.env);
      scene.background = want === 'bas' ? saved.bg : bgTex;
      scene.backgroundIntensity = 1;
      for (const s of old) s.l.intensity = want === 'bas' ? s.i : s.i * 0.18;                 // les lumières d'origine passent en appoint
      for (const [l, v] of [[key, O.key], [fill, O.fill], [rim, O.rim], [amb, 0.35]]) l.intensity = want === 'bas' ? 0 : v;
      if (want === 'bas') { untuneMaterials(); disposeComposer(); api.renderOverride = null; if (ground) ground.visible = false; return; }
      tuneMaterials(); tuneBed(); makeGround();
      if (ground) ground.visible = true;
      if (want === 'haut') {
        try { if (!passesLoaded) await buildComposer(true); if (composer) composer.setPixelRatio(renderer.getPixelRatio()); api.renderOverride = draw; }
        catch (e) { console.warn('[Avatar] post-traitement indisponible :', e); disposeComposer(); api.renderOverride = null; level = 'moyen'; }
      } else { disposeComposer(); api.renderOverride = null; }
    })();
    return applying;
  }

  /* ----- ombre portée : la zone suit les corps (sinon l'ombre est floue de loin) ----- */
  const box = new T.Box3(), c = V(), sz = V();
  function fitShadow() {
    if (!key.castShadow || !api.rig || !api.rig.bones.Hips) return;
    const h = api.rig.bones.Hips.getWorldPosition(c);
    box.setFromCenterAndSize(h, sz.set(2.4, 2.4, 2.4));
    const s = 1.3;
    const cam = key.shadow.camera;
    cam.left = -s; cam.right = s; cam.top = s; cam.bottom = -s; cam.updateProjectionMatrix();
    key.target.position.copy(h); key.target.updateMatrixWorld();
    key.position.copy(h).add(V(1.7, 2.4, 2.0));
    fill.position.copy(h).add(V(-2.2, 1.1, 1.6)); fill.target.position.copy(h); fill.target.updateMatrixWorld();
    rim.position.copy(h).add(V(-1.2, 1.7, -2.4)); rim.target.position.copy(h); rim.target.updateMatrixWorld();
  }
  scene.add(fill.target, rim.target);

  /* ----- secousse de caméra au choc ----- */
  const shakeV = V();
  function shake(dt) {
    const rh = api.rhythm;
    const k = O.shake * (rh ? (rh.hit || 0) * Math.min(1, (rh.m || 0) * 2) : 0);
    if (k < 0.002) { shakeV.set(0, 0, 0); return; }
    const t = performance.now() / 1000;
    shakeV.set(Math.sin(t * 61) * 0.5 + Math.sin(t * 97) * 0.5, Math.sin(t * 73 + 1) * 0.6, Math.sin(t * 53 + 2) * 0.3).multiplyScalar(0.012 * k);
  }

  /* ----- image par image ----- */
  let fps = 60, lowT = 0, dropped = false;
  function draw(t, dt) {
    if (!composer) { renderer.render(scene, camera); return; }
    if (gradePass) gradePass.uniforms.time.value = t % 1000;
    const w = (el.clientWidth || 300), h = (el.clientHeight || 400);
    if (composer._w !== w || composer._h !== h) { composer.setSize(w, h); composer._w = w; composer._h = h; }   // setSize prévient déjà toutes les passes (à la bonne densité d'écran)
    composer.render();
  }
  function tick(t, dt) {
    if (level !== 'bas') { fitShadow(); tuneMaterials(); tuneBed(); shake(dt); if (shakeV.lengthSq() > 0) camera.position.add(shakeV); }   // les nouveaux maillages (partenaire, fluide) sont réglés dès qu'ils arrivent
    if (!(dt > 0 && dt < 0.5)) return;
    fps += (1 / dt - fps) * 0.05;                                       // moyenne glissante
    if (O.autoDrop && !dropped && level === 'haut' && fps < 24) { lowT += dt; if (lowT > 3) { dropped = true; console.warn('[Avatar] rendu : trop lent, passage en qualité moyenne'); setQuality('moyen'); } } else lowT = 0;
  }
  api.extras.push(tick);                                                // avant le rendu : les lumières suivent les corps

  await setQuality(O.quality);

  return {
    get quality() { return level; },
    set quality(q) { dropped = false; setQuality(q); },
    setQuality,
    get fps() { return Math.round(fps); },
    opts: O,
    set exposure(v) { O.exposure = +v || 1; if (level !== 'bas') renderer.toneMappingExposure = O.exposure; },
    get exposure() { return O.exposure; },
    dispose() {
      const i = api.extras.indexOf(tick); if (i >= 0) api.extras.splice(i, 1);
      api.renderOverride = null; untuneMaterials(); disposeComposer();
      for (const s of old) s.l.intensity = s.i;
      for (const l of [key, fill, rim, amb, key.target, fill.target, rim.target]) l.removeFromParent();
      bgTex.dispose(); if (fabricTex) fabricTex.dispose();
      if (ground) { ground.removeFromParent(); ground.geometry.dispose(); ground.material.dispose(); ground = null; }
      if (groundAlpha) groundAlpha.dispose();
      if (envRT) envRT.dispose(); if (pmrem) pmrem.dispose();
      scene.environment = saved.env; scene.background = saved.bg;
      renderer.toneMapping = saved.toneMapping; renderer.toneMappingExposure = saved.exposure;
      renderer.shadowMap.enabled = saved.shadows; renderer.setPixelRatio(saved.pr);
    },
  };
}
