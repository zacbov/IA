export type PrimitiveShape =
  | 'box'
  | 'cylinder'
  | 'sphere'
  | 'cone'
  | 'torus'
  | 'octahedron';

export interface Scene3DPart {
  name: string;
  shape: PrimitiveShape;
  position: [number, number, number];
  rotation?: [number, number, number]; // degrees
  scale: [number, number, number];
  color: string;
  roughness?: number;
  metalness?: number;
  emissive?: string;
}

export interface Scene3DSpec {
  title: string;
  description: string;
  background?: string;
  parts: Scene3DPart[];
}

export const STARTER_3D_SCENES: Scene3DSpec[] = [
  {
    title: 'Observatoire astronomique',
    description: 'Coupole fendue, télescope incliné et socle minéral en gradins.',
    background: '#f1f5f9',
    parts: [
      {
        name: 'Socle granit',
        shape: 'cylinder',
        position: [0, 0.25, 0],
        scale: [2.6, 0.5, 2.6],
        color: '#64748b',
        roughness: 0.85,
        metalness: 0.05,
      },
      {
        name: 'Anneau terrasse',
        shape: 'cylinder',
        position: [0, 0.65, 0],
        scale: [2.1, 0.3, 2.1],
        color: '#94a3b8',
        roughness: 0.75,
        metalness: 0.1,
      },
      {
        name: 'Fût principal',
        shape: 'cylinder',
        position: [0, 1.8, 0],
        scale: [1.55, 2.0, 1.55],
        color: '#f8fafc',
        roughness: 0.55,
        metalness: 0.05,
      },
      {
        name: 'Bandeau mécanique',
        shape: 'torus',
        position: [0, 2.8, 0],
        rotation: [90, 0, 0],
        scale: [1.62, 1.62, 0.4],
        color: '#1e293b',
        roughness: 0.3,
        metalness: 0.8,
      },
      {
        name: 'Coupole',
        shape: 'sphere',
        position: [0, 2.85, 0],
        scale: [1.55, 1.35, 1.55],
        color: '#e2e8f0',
        roughness: 0.28,
        metalness: 0.6,
      },
      {
        name: 'Tube télescope',
        shape: 'cylinder',
        position: [0, 3.35, 0.55],
        rotation: [45, 0, 0],
        scale: [0.34, 1.8, 0.34],
        color: '#0f172a',
        roughness: 0.22,
        metalness: 0.88,
      },
      {
        name: 'Lentille frontale',
        shape: 'cylinder',
        position: [0, 3.98, 1.18],
        rotation: [45, 0, 0],
        scale: [0.38, 0.12, 0.38],
        color: '#2563eb',
        roughness: 0.1,
        metalness: 0.2,
        emissive: '#1d4ed8',
      },
    ],
  },
  {
    title: 'Bras robotique 4 axes',
    description: 'Manipulateur industriel articulé sur platine rotative.',
    background: '#f1f5f9',
    parts: [
      {
        name: 'Platine sol',
        shape: 'cylinder',
        position: [0, 0.15, 0],
        scale: [1.8, 0.3, 1.8],
        color: '#334155',
        roughness: 0.45,
        metalness: 0.75,
      },
      {
        name: 'Tourelle',
        shape: 'cylinder',
        position: [0, 0.65, 0],
        scale: [0.95, 0.7, 0.95],
        color: '#0f172a',
        roughness: 0.3,
        metalness: 0.85,
      },
      {
        name: 'Bras inférieur',
        shape: 'box',
        position: [0, 1.7, 0.15],
        rotation: [-18, 0, 0],
        scale: [0.42, 1.7, 0.42],
        color: '#2563eb',
        roughness: 0.35,
        metalness: 0.4,
      },
      {
        name: 'Articulation coude',
        shape: 'cylinder',
        position: [0, 2.45, 0.42],
        rotation: [0, 0, 90],
        scale: [0.38, 0.64, 0.38],
        color: '#94a3b8',
        roughness: 0.25,
        metalness: 0.9,
      },
      {
        name: 'Avant-bras',
        shape: 'box',
        position: [0, 2.65, 1.25],
        rotation: [72, 0, 0],
        scale: [0.32, 1.65, 0.32],
        color: '#e2e8f0',
        roughness: 0.32,
        metalness: 0.55,
      },
      {
        name: 'Pince droite',
        shape: 'box',
        position: [0.16, 2.86, 2.15],
        scale: [0.08, 0.18, 0.45],
        color: '#dc2626',
        roughness: 0.4,
        metalness: 0.6,
      },
      {
        name: 'Pince gauche',
        shape: 'box',
        position: [-0.16, 2.86, 2.15],
        scale: [0.08, 0.18, 0.45],
        color: '#dc2626',
        roughness: 0.4,
        metalness: 0.6,
      },
    ],
  },
];

const VALID_SHAPES = new Set<PrimitiveShape>([
  'box',
  'cylinder',
  'sphere',
  'cone',
  'torus',
  'octahedron',
]);

function clampVec3(
  input: unknown,
  fallback: [number, number, number],
  min = -50,
  max = 50
): [number, number, number] {
  if (!Array.isArray(input) || input.length < 3) return fallback;
  return [
    Math.min(max, Math.max(min, Number(input[0]) || fallback[0])),
    Math.min(max, Math.max(min, Number(input[1]) || fallback[1])),
    Math.min(max, Math.max(min, Number(input[2]) || fallback[2])),
  ];
}

export function parseScene3DResponse(rawText: string): Scene3DSpec {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  const jsonSlice =
    firstBrace !== -1 && lastBrace > firstBrace
      ? cleaned.slice(firstBrace, lastBrace + 1)
      : cleaned;

  const parsed = JSON.parse(jsonSlice) as Partial<Scene3DSpec>;
  if (!parsed || !Array.isArray(parsed.parts) || parsed.parts.length === 0) {
    throw new Error('La réponse JSON ne contient aucune pièce 3D valide (parts).');
  }

  const normalizedParts: Scene3DPart[] = parsed.parts.slice(0, 48).map((p, idx) => {
    const rawShape = String(p?.shape ?? 'box').toLowerCase() as PrimitiveShape;
    const shape: PrimitiveShape = VALID_SHAPES.has(rawShape) ? rawShape : 'box';
    const color =
      typeof p?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.color)
        ? p.color
        : '#64748b';
    const emissive =
      typeof p?.emissive === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.emissive)
        ? p.emissive
        : undefined;

    return {
      name: typeof p?.name === 'string' && p.name.trim() ? p.name.trim() : `Part_${idx + 1}`,
      shape,
      position: clampVec3(p?.position, [0, 0.5, 0], -30, 30),
      rotation: p?.rotation ? clampVec3(p.rotation, [0, 0, 0], -360, 360) : [0, 0, 0],
      scale: clampVec3(p?.scale, [1, 1, 1], 0.05, 25),
      color,
      roughness:
        typeof p?.roughness === 'number'
          ? Math.min(1, Math.max(0.05, p.roughness))
          : 0.5,
      metalness:
        typeof p?.metalness === 'number'
          ? Math.min(1, Math.max(0, p.metalness))
          : 0.2,
      emissive,
    };
  });

  return {
    title:
      typeof parsed.title === 'string' && parsed.title.trim()
        ? parsed.title.trim()
        : 'Scène 3D générée',
    description:
      typeof parsed.description === 'string' && parsed.description.trim()
        ? parsed.description.trim()
        : `${normalizedParts.length} éléments assemblés.`,
    background: '#f1f5f9',
    parts: normalizedParts,
  };
}

/**
 * Generates a lightweight Wavefront .OBJ export from bounding boxes/prisms of the scene spec
 * so users can export their generated 3D composition without external dependencies.
 */
export function sceneSpecToObj(spec: Scene3DSpec): string {
  const lines: string[] = [
    `# Routeur IA Lab - Export OBJ`,
    `# Titre: ${spec.title}`,
    ``,
  ];

  let vertexOffset = 1;

  for (const part of spec.parts) {
    const [cx, cy, cz] = part.position;
    const [sx, sy, sz] = part.scale;
    const hx = sx / 2;
    const hy = sy / 2;
    const hz = sz / 2;

    const safeName = part.name.replace(/\s+/g, '_');
    lines.push(`o ${safeName}`);

    const verts: [number, number, number][] = [
      [cx - hx, cy - hy, cz - hz],
      [cx + hx, cy - hy, cz - hz],
      [cx + hx, cy + hy, cz - hz],
      [cx - hx, cy + hy, cz - hz],
      [cx - hx, cy - hy, cz + hz],
      [cx + hx, cy - hy, cz + hz],
      [cx + hx, cy + hy, cz + hz],
      [cx - hx, cy + hy, cz + hz],
    ];

    for (const [vx, vy, vz] of verts) {
      lines.push(`v ${vx.toFixed(4)} ${vy.toFixed(4)} ${vz.toFixed(4)}`);
    }

    const faces = [
      [0, 1, 2, 3],
      [4, 5, 6, 7],
      [0, 1, 5, 4],
      [2, 3, 7, 6],
      [1, 2, 6, 5],
      [0, 3, 7, 4],
    ];

    for (const [a, b, c, d] of faces) {
      lines.push(
        `f ${vertexOffset + a} ${vertexOffset + b} ${vertexOffset + c} ${vertexOffset + d}`
      );
    }

    vertexOffset += 8;
    lines.push('');
  }

  return lines.join('\n');
}

export const SCENE_3D_SYSTEM_PROMPT = `Tu es un architecte 3D procédural. Retourne UNIQUEMENT un JSON valide (sans texte autour) décrivant un assemblage 3D composite réaliste composé de 4 à 14 pièces distinctes.
Format exact attendu :
{
  "title": "Nom court du modèle",
  "description": "Description en 1 phrase",
  "parts": [
    {
      "name": "Nom de la pièce",
      "shape": "box" | "cylinder" | "sphere" | "cone" | "torus" | "octahedron",
      "position": [x, y, z],
      "rotation": [rxDeg, ryDeg, rzDeg],
      "scale": [sx, sy, sz],
      "color": "#RRGGBB",
      "roughness": 0.4,
      "metalness": 0.2
    }
  ]
}
Règles spatiales : y=0 est le sol. Pose chaque pièce de base à y = scale[1] / 2 afin que rien ne flotte dans le vide. Varie les formes, les proportions et roughness/metalness entre les pièces.`;
