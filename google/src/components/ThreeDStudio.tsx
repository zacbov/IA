import { useEffect, useRef, useState, type FormEvent } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Box, Download, RotateCcw, Grid3X3, Eye, RefreshCw } from 'lucide-react';
import type { GeminiModelEntry } from '../utils/modelCatalog';
import { resolveApiModelId } from '../utils/modelCatalog';
import {
  STARTER_3D_SCENES,
  SCENE_3D_SYSTEM_PROMPT,
  parseScene3DResponse,
  sceneSpecToObj,
  type Scene3DSpec,
  type PrimitiveShape,
} from '../utils/scene3d';
import {
  workerRequestJson,
  extractUniversalText,
  type WorkerCallMeta,
  type WorkerConfig,
  WorkerRequestError,
} from '../utils/workerClient';
import { WorkerTracePanel } from './WorkerTracePanel';

interface ThreeDStudioProps {
  model: GeminiModelEntry;
  workerConfig: WorkerConfig;
  onOpenConfig: () => void;
  onRecordUsage?: () => void;
}

function createGeometryForShape(shape: PrimitiveShape): THREE.BufferGeometry {
  switch (shape) {
    case 'cylinder':
      return new THREE.CylinderGeometry(0.5, 0.5, 1, 24);
    case 'sphere':
      return new THREE.SphereGeometry(0.5, 24, 18);
    case 'cone':
      return new THREE.ConeGeometry(0.5, 1, 24);
    case 'torus':
      return new THREE.TorusGeometry(0.4, 0.12, 16, 32);
    case 'octahedron':
      return new THREE.OctahedronGeometry(0.5);
    case 'box':
    default:
      return new THREE.BoxGeometry(1, 1, 1);
  }
}

function disposeObject3D(obj: THREE.Object3D) {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    mesh.geometry?.dispose();
    if (Array.isArray(mesh.material)) {
      mesh.material.forEach((m) => m.dispose());
    } else {
      mesh.material?.dispose();
    }
  });
}

function extractTripoTaskId(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const obj = data as Record<string, unknown>;
  if (typeof obj.task_id === 'string') return obj.task_id;
  if (typeof obj.id === 'string') return obj.id;
  if (obj.data && typeof obj.data === 'object') {
    const inner = obj.data as Record<string, unknown>;
    if (typeof inner.task_id === 'string') return inner.task_id;
    if (typeof inner.id === 'string') return inner.id;
  }
  return null;
}

function extractTripoModelUrl(data: unknown): { url: string | null; status: string } {
  if (!data || typeof data !== 'object') return { url: null, status: 'inconnu' };
  const obj = data as Record<string, unknown>;
  const root =
    obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : obj;
  const status = String(root.status ?? obj.status ?? 'en cours');

  const output = root.output && typeof root.output === 'object' ? (root.output as Record<string, unknown>) : null;
  const result = root.result && typeof root.result === 'object' ? (root.result as Record<string, unknown>) : null;
  const resultModel = result?.model && typeof result.model === 'object' ? (result.model as Record<string, unknown>) : null;

  const candidates = [
    output?.pbr_model,
    output?.model,
    output?.base_model,
    resultModel?.url,
    root.model_url,
    obj.model_url,
  ];
  for (const cand of candidates) {
    if (typeof cand === 'string' && cand.startsWith('http')) {
      return { url: cand, status };
    }
  }
  return { url: null, status };
}

export function ThreeDStudio({ model, workerConfig, onOpenConfig, onRecordUsage }: ThreeDStudioProps) {
  const apiModelId = resolveApiModelId(model);
  const isTripo = model.endpointKind === 'tripo-3d';

  const [sceneSpec, setSceneSpec] = useState<Scene3DSpec>(STARTER_3D_SCENES[0]);
  const [prompt, setPrompt] = useState(
    model.primaryInterface === '3d'
      ? model.defaultPrompt
      : 'Un phare côtier minimaliste sur un socle rocheux avec lanterne vitrée.'
  );
  const [tripoTaskId, setTripoTaskId] = useState<string | null>(null);
  const [tripoStatus, setTripoStatus] = useState<string | null>(null);
  const [glbUrl, setGlbUrl] = useState<string | null>(null);
  const [wireframe, setWireframe] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [loading, setLoading] = useState(false);
  const [meta, setMeta] = useState<WorkerCallMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rawResponse, setRawResponse] = useState<unknown>(undefined);
  const [lastPayload, setLastPayload] = useState<unknown>(undefined);

  const mountRef = useRef<HTMLDivElement>(null);
  const sceneGroupRef = useRef<THREE.Group | null>(null);
  const glbGroupRef = useRef<THREE.Group | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});
  const resetCameraRef = useRef<() => void>(() => {});

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 420;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
    });
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererString = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoftwareGl = /swiftshader|llvmpipe|software/i.test(rendererString);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#f1f5f9');
    scene.fog = new THREE.Fog('#f1f5f9', 16, 42);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(5.5, 4.2, 6.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 1.4, 0);
    controls.update();

    const hemi = new THREE.HemisphereLight(0xe2e8f0, 0x64748b, 0.7);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.0);
    keyLight.position.set(6, 10, 6);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.8);
    rimLight.position.set(-6, 5, -5);
    scene.add(rimLight);

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(14, 48),
      new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        roughness: 0.92,
        metalness: 0.02,
      })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.005;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(14, 14, 0x94a3b8, 0xcbd5e1);
    grid.position.y = 0.002;
    scene.add(grid);
    gridRef.current = grid;

    const group = new THREE.Group();
    scene.add(group);
    sceneGroupRef.current = group;

    const glbGroup = new THREE.Group();
    scene.add(glbGroup);
    glbGroupRef.current = glbGroup;

    let renderDirty = false;
    let renderBusy = false;
    let frameId = 0;

    const afterDraw = (cb: () => void) => {
      requestAnimationFrame(() => requestAnimationFrame(cb));
    };

    const requestRender = () => {
      renderDirty = true;
      if (renderBusy) return;
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        const moving = controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty || moving) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    requestRenderRef.current = requestRender;
    resetCameraRef.current = () => {
      camera.position.set(5.5, 4.2, 6.2);
      controls.target.set(0, 1.4, 0);
      controls.update();
      requestRender();
    };

    controls.addEventListener('change', requestRender);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 720;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    requestRender();

    return () => {
      cancelAnimationFrame(frameId);
      ro.disconnect();
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      disposeObject3D(group);
      disposeObject3D(glbGroup);
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Load GLB model when Tripo3D completes
  useEffect(() => {
    const glbGroup = glbGroupRef.current;
    const procGroup = sceneGroupRef.current;
    if (!glbGroup || !procGroup) return;

    while (glbGroup.children.length > 0) {
      const child = glbGroup.children[0];
      glbGroup.remove(child);
      disposeObject3D(child);
    }

    if (!glbUrl) {
      procGroup.visible = true;
      requestRenderRef.current();
      return;
    }

    procGroup.visible = false;
    const loader = new GLTFLoader();
    loader.load(
      glbUrl,
      (gltf) => {
        const loaded = gltf.scene;
        const box = new THREE.Box3().setFromObject(loaded);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const scaleFactor = 2.8 / maxDim;
        loaded.scale.setScalar(scaleFactor);
        loaded.position.set(
          -center.x * scaleFactor,
          -box.min.y * scaleFactor,
          -center.z * scaleFactor
        );
        loaded.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = true;
            mesh.receiveShadow = true;
          }
        });
        glbGroup.add(loaded);
        resetCameraRef.current();
      },
      undefined,
      () => {
        procGroup.visible = true;
        setError('Le fichier .GLB a été généré mais son chargement direct CORS a été bloqué ; utilisez le lien de téléchargement.');
      }
    );
  }, [glbUrl]);

  // Rebuild procedural 3D parts when sceneSpec or wireframe changes
  useEffect(() => {
    const group = sceneGroupRef.current;
    if (!group) return;

    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      disposeObject3D(child);
    }

    for (const part of sceneSpec.parts) {
      const geom = createGeometryForShape(part.shape);
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(part.color),
        roughness: part.roughness ?? 0.5,
        metalness: part.metalness ?? 0.2,
        emissive: part.emissive ? new THREE.Color(part.emissive) : new THREE.Color(0x000000),
        emissiveIntensity: part.emissive ? 0.5 : 0,
        wireframe,
      });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.name = part.name;
      mesh.position.set(part.position[0], part.position[1], part.position[2]);
      const rot = part.rotation ?? [0, 0, 0];
      mesh.rotation.set(
        THREE.MathUtils.degToRad(rot[0]),
        THREE.MathUtils.degToRad(rot[1]),
        THREE.MathUtils.degToRad(rot[2])
      );
      mesh.scale.set(part.scale[0], part.scale[1], part.scale[2]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }

    requestRenderRef.current();
  }, [sceneSpec, wireframe]);

  useEffect(() => {
    if (gridRef.current) {
      gridRef.current.visible = showGrid;
      requestRenderRef.current();
    }
  }, [showGrid]);

  const handleGenerate3D = async (e: FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || loading) return;

    setLoading(true);
    setError(null);
    setGlbUrl(null);
    setTripoTaskId(null);
    setTripoStatus(null);

    try {
      if (isTripo) {
        const payload = {
          type: 'text_to_model',
          prompt: prompt.trim(),
        };
        setLastPayload(payload);
        onRecordUsage?.();

        const { data, meta: callMeta } = await workerRequestJson(
          workerConfig,
          '/proxy/tripo-submit',
          { method: 'POST', body: payload }
        );
        setMeta(callMeta);
        setRawResponse(data);

        const taskId = extractTripoTaskId(data);
        if (taskId) {
          setTripoTaskId(taskId);
          setTripoStatus('Tâche soumise. Actualisez le statut pour récupérer le .GLB.');
        } else {
          const { url } = extractTripoModelUrl(data);
          if (url) {
            setGlbUrl(url);
            setTripoStatus('Modèle prêt');
          } else {
            setError('Réponse /proxy/tripo-submit reçue sans task_id.');
          }
        }
      } else if (model.endpointKind === 'openai-chat') {
        const payload = {
          model: apiModelId,
          messages: [
            { role: 'system', content: SCENE_3D_SYSTEM_PROMPT },
            {
              role: 'user',
              content: `Construis un modèle 3D composite JSON pour : ${prompt.trim()}`,
            },
          ],
          response_format: { type: 'json_object' },
        };
        setLastPayload(payload);
        onRecordUsage?.();

        const { data, meta: callMeta } = await workerRequestJson(
          workerConfig,
          model.proxyRoute || `/proxy/${model.provider}`,
          { method: 'POST', body: payload }
        );
        setMeta(callMeta);
        setRawResponse(data);

        const text = extractUniversalText(data);
        const parsedScene = parseScene3DResponse(text);
        setSceneSpec(parsedScene);
        resetCameraRef.current();
      } else {
        const payload = {
          __model: apiModelId,
          systemInstruction: { parts: [{ text: SCENE_3D_SYSTEM_PROMPT }] },
          contents: [
            {
              role: 'user',
              parts: [{ text: `Construis un modèle 3D composite pour : ${prompt.trim()}` }],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
          },
        };
        setLastPayload(payload);
        onRecordUsage?.();

        const { data, meta: callMeta } = await workerRequestJson(
          workerConfig,
          '/proxy/gemini-text',
          { method: 'POST', body: payload }
        );
        setMeta(callMeta);
        setRawResponse(data);

        const text = extractUniversalText(data);
        const parsedScene = parseScene3DResponse(text);
        setSceneSpec(parsedScene);
        resetCameraRef.current();
      }
    } catch (err) {
      if (err instanceof WorkerRequestError) {
        setMeta(err.meta);
        setRawResponse(err.rawBody);
        setError(err.message);
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Impossible de générer ou interpréter la géométrie 3D.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handlePollTripo = async () => {
    if (!tripoTaskId || loading) return;
    setLoading(true);
    setError(null);
    try {
      const { data, meta: callMeta } = await workerRequestJson(
        workerConfig,
        `/proxy/tripo-status/${encodeURIComponent(tripoTaskId)}`,
        { method: 'GET' }
      );
      setMeta(callMeta);
      setRawResponse(data);
      const { url, status } = extractTripoModelUrl(data);
      setTripoStatus(`Statut : ${status}`);
      if (url) {
        setGlbUrl(url);
      }
    } catch (err) {
      if (err instanceof WorkerRequestError) {
        setMeta(err.meta);
        setRawResponse(err.rawBody);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Erreur de suivi Tripo3D.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadObj = () => {
    const objContent = sceneSpecToObj(sceneSpec);
    const blob = new Blob([objContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sceneSpec.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.obj`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(sceneSpec, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sceneSpec.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleGenerate3D}
        className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="scene-3d-prompt" className="text-xs font-medium text-slate-700">
            {isTripo
              ? 'Prompt 3D Tripo3D (/proxy/tripo-submit → .GLB)'
              : `Objet ou scène 3D à modéliser via ${model.name} (${model.proxyRoute})`}
          </label>
          {!isTripo && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500">Exemples :</span>
              {STARTER_3D_SCENES.map((preset) => (
                <button
                  key={preset.title}
                  type="button"
                  onClick={() => {
                    setGlbUrl(null);
                    setSceneSpec(preset);
                    resetCameraRef.current();
                  }}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  {preset.title}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="scene-3d-prompt"
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={
              isTripo
                ? 'Ex : A detailed vintage brass telescope on wooden tripod'
                : 'Ex : Une fusée spatiale à 3 étages posée sur un pas de tir...'
            }
            className="flex-1 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !prompt.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
          >
            <Box className="h-4 w-4" />
            {loading
              ? 'Modélisation...'
              : isTripo
                ? 'Générer via Tripo3D'
                : 'Générer en 3D'}
          </button>
        </div>

        {tripoTaskId && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-950">
            <div>
              <div className="font-mono font-medium">Tâche Tripo3D : {tripoTaskId}</div>
              {tripoStatus && <div className="mt-0.5 text-blue-800">{tripoStatus}</div>}
            </div>
            <button
              type="button"
              onClick={handlePollTripo}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-white px-3 py-1.5 font-medium text-blue-900 hover:bg-blue-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Vérifier le statut
            </button>
          </div>
        )}
      </form>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-2.5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {glbUrl ? 'Modèle Tripo3D (.GLB)' : sceneSpec.title}
            </h3>
            <p className="text-xs text-slate-500">
              {glbUrl ? (
                'Chargé dans Three.js (glisser pour pivoter, molette pour zoomer)'
              ) : (
                <>
                  {sceneSpec.description} ·{' '}
                  <span className="font-mono tabular-nums">{sceneSpec.parts.length} pièces</span>
                </>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {glbUrl && (
              <a
                href={glbUrl}
                target="_blank"
                rel="noreferrer"
                download="tripo3d-model.glb"
                className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-800 hover:bg-blue-100"
              >
                <Download className="h-3.5 w-3.5" />
                Télécharger .GLB
              </a>
            )}
            <button
              type="button"
              onClick={() => setWireframe((w) => !w)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium ${
                wireframe
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              Filaire
            </button>
            <button
              type="button"
              onClick={() => setShowGrid((g) => !g)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium ${
                showGrid
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Grid3X3 className="h-3.5 w-3.5" />
              Grille
            </button>
            <button
              type="button"
              onClick={() => resetCameraRef.current()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Recentrer
            </button>
            <button
              type="button"
              onClick={handleDownloadObj}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              .OBJ
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              .JSON
            </button>
          </div>
        </div>

        <div
          ref={mountRef}
          data-testid="threejs-viewport"
          className="h-[380px] w-full cursor-grab active:cursor-grabbing bg-slate-100"
        />
      </div>

      <WorkerTracePanel
        meta={meta}
        error={error}
        rawResponse={rawResponse}
        curlPayload={lastPayload}
        workerConfig={workerConfig}
        onOpenConfig={onOpenConfig}
      />
    </div>
  );
}
