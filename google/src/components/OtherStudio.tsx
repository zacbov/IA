import { useState, type FormEvent } from 'react';
import {
  Braces,
  Play,
  Sparkles,
  Scale,
  Code2,
  Copy,
  Check,
  AlertTriangle,
} from 'lucide-react';
import type { GeminiModelEntry } from '../utils/modelCatalog';
import { resolveApiModelId } from '../utils/modelCatalog';
import { cosineSimilarity } from '../utils/audioCodec';
import {
  extractEmbeddingVector,
  WORKER_EMBED_SNIPPET,
} from '../utils/liveAudio';
import {
  workerRequestJson,
  type WorkerCallMeta,
  type WorkerConfig,
  WorkerRequestError,
} from '../utils/workerClient';
import { WorkerTracePanel } from './WorkerTracePanel';

interface OtherStudioProps {
  model: GeminiModelEntry;
  workerConfig: WorkerConfig;
  onOpenConfig: () => void;
  onRecordUsage?: () => void;
}

type OtherTab = 'embed' | 'decision' | 'raw';

const EMBED_TASK_TYPES = [
  { value: 'SEMANTIC_SIMILARITY', label: 'Similarité sémantique' },
  { value: 'RETRIEVAL_DOCUMENT', label: 'Document à indexer' },
  { value: 'RETRIEVAL_QUERY', label: 'Requête de recherche' },
  { value: 'CLASSIFICATION', label: 'Classification' },
  { value: 'CLUSTERING', label: 'Regroupement (Clustering)' },
];

function detectInitialTab(model: GeminiModelEntry): OtherTab {
  const id = model.id.toLowerCase();
  if (
    model.endpointKind === 'gemini-embed' ||
    id.includes('embed') ||
    id.includes('bge-') ||
    id.includes('e5-') ||
    id.includes('gte-') ||
    id.includes('voyage')
  ) {
    return 'embed';
  }
  if (
    id.includes('decision') ||
    id.includes('guard') ||
    id.includes('moderation') ||
    id.includes('rerank') ||
    id.includes('robotics') ||
    id.includes('computer-use') ||
    id.includes('deep-research')
  ) {
    return 'decision';
  }
  return 'raw';
}

function getDefaultRawPayload(model: GeminiModelEntry): string {
  const apiModelId = resolveApiModelId(model);
  if (model.endpointKind === 'gemini-embed' || apiModelId.includes('embed')) {
    return JSON.stringify(
      {
        __model: apiModelId,
        content: {
          parts: [{ text: model.defaultPrompt }],
        },
        taskType: 'SEMANTIC_SIMILARITY',
      },
      null,
      2
    );
  }
  switch (model.endpointKind) {
    case 'openai-chat':
      return JSON.stringify(
        {
          model: apiModelId,
          messages: [{ role: 'user', content: model.defaultPrompt }],
          stream: false,
        },
        null,
        2
      );
    case 'claude':
      return JSON.stringify(
        {
          model: apiModelId === 'claude-auto' ? 'auto' : apiModelId,
          max_tokens: 1024,
          messages: [{ role: 'user', content: model.defaultPrompt }],
        },
        null,
        2
      );
    case 'fal-image':
      return JSON.stringify(
        {
          __model: apiModelId,
          prompt: model.defaultPrompt,
          image_size: 'square_hd',
        },
        null,
        2
      );
    case 'flux-image':
      return JSON.stringify(
        {
          prompt: model.defaultPrompt,
          width: 1024,
          height: 1024,
        },
        null,
        2
      );
    case 'tripo-3d':
      return JSON.stringify(
        {
          type: 'text_to_model',
          prompt: model.defaultPrompt,
        },
        null,
        2
      );
    case 'musicgen':
      return JSON.stringify({ inputs: model.defaultPrompt }, null, 2);
    case 'hume-tts':
      return JSON.stringify({ utterances: [{ text: model.defaultPrompt }] }, null, 2);
    case 'gemini-image':
      return JSON.stringify(
        {
          __model: apiModelId,
          contents: [{ role: 'user', parts: [{ text: model.defaultPrompt }] }],
          generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
        },
        null,
        2
      );
    default:
      return JSON.stringify(
        {
          __model: apiModelId === 'gemini-embedding-001' ? 'gemini-3.5-flash-lite' : apiModelId,
          contents: [{ role: 'user', parts: [{ text: model.defaultPrompt }] }],
        },
        null,
        2
      );
  }
}

export function OtherStudio({
  model,
  workerConfig,
  onOpenConfig,
  onRecordUsage,
}: OtherStudioProps) {
  const apiModelId = resolveApiModelId(model);
  const [activeTab, setActiveTab] = useState<OtherTab>(() => detectInitialTab(model));

  // Shared trace state
  const [loading, setLoading] = useState(false);
  const [meta, setMeta] = useState<WorkerCallMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rawResponse, setRawResponse] = useState<unknown>(undefined);
  const [lastPayload, setLastPayload] = useState<unknown>(undefined);

  // Tab 1: Embeddings state
  const isGeminiProvider = model.provider === 'gemini' || model.provider === 'google';
  const [embedRoute, setEmbedRoute] = useState(
    isGeminiProvider ? '/proxy/gemini-embed' : model.proxyRoute || `/proxy/${model.provider}`
  );
  const [taskType, setTaskType] = useState('SEMANTIC_SIMILARITY');
  const [textA, setTextA] = useState(
    model.defaultPrompt || 'Comment sécuriser un Worker Cloudflare avec un secret partagé ?'
  );
  const [textB, setTextB] = useState(
    'Protéger une API serverless Cloudflare en vérifiant l’en-tête X-App-Secret.'
  );
  const [embedResult, setEmbedResult] = useState<{
    vectorA: number[];
    vectorB: number[] | null;
    similarity: number | null;
  } | null>(null);
  const [showEmbedGuide, setShowEmbedGuide] = useState(false);
  const [copiedEmbedCode, setCopiedEmbedCode] = useState(false);
  const [copiedVectors, setCopiedVectors] = useState(false);

  // Tab 2: Decision & Rubric state
  const [decisionInput, setDecisionInput] = useState(
    'Demande utilisateur : "Pouvez-vous me rembourser ma facture de 45€ suite à une panne de 2 heures ?"'
  );
  const [decisionOptions, setDecisionOptions] = useState(
    'Approuver automatiquement | Demander un justificatif | Transférer au support humain'
  );
  const [decisionOutput, setDecisionOutput] = useState('');

  // Tab 3: Raw JSON state
  const [method, setMethod] = useState<'POST' | 'GET'>('POST');
  const [rawPath, setRawPath] = useState(model.proxyRoute || '/proxy/gemini-text');
  const [rawBodyText, setRawBodyText] = useState(() => getDefaultRawPayload(model));
  const [rawJsonOutput, setRawJsonOutput] = useState<string>('');

  const handleRunEmbedding = async (e: FormEvent) => {
    e.preventDefault();
    if (loading || !textA.trim()) return;

    setLoading(true);
    setError(null);
    setEmbedResult(null);
    onRecordUsage?.();

    const buildEmbedBody = (text: string) => {
      if (embedRoute.includes('gemini-embed')) {
        return {
          __model: apiModelId.includes('embed') ? apiModelId : 'gemini-embedding-001',
          content: { parts: [{ text }] },
          taskType,
        };
      }
      return {
        model: apiModelId,
        input: text,
      };
    };

    try {
      const payloadA = buildEmbedBody(textA.trim());
      setLastPayload(payloadA);

      const resA = await workerRequestJson(workerConfig, embedRoute.trim(), {
        method: 'POST',
        body: payloadA,
      });
      setMeta(resA.meta);
      setRawResponse(resA.data);

      const vecA = extractEmbeddingVector(resA.data);
      if (!vecA || vecA.length === 0) {
        setError(
          'La réponse du Worker ne contient pas de vecteur exploitable (embedding.values ou data[0].embedding).'
        );
        setLoading(false);
        return;
      }

      let vecB: number[] | null = null;
      let similarity: number | null = null;

      if (textB.trim()) {
        onRecordUsage?.();
        const resB = await workerRequestJson(workerConfig, embedRoute.trim(), {
          method: 'POST',
          body: buildEmbedBody(textB.trim()),
        });
        setMeta(resB.meta);
        vecB = extractEmbeddingVector(resB.data);
        if (vecB && vecB.length > 0) {
          similarity = cosineSimilarity(vecA, vecB);
        }
      }

      setEmbedResult({ vectorA: vecA, vectorB: vecB, similarity });
    } catch (err) {
      if (err instanceof WorkerRequestError) {
        setMeta(err.meta);
        setRawResponse(err.rawBody);
        if (err.meta.status === 404 && embedRoute.includes('gemini-embed')) {
          setShowEmbedGuide(true);
          setError(
            'La route /proxy/gemini-embed a renvoyé 404 : elle n’est pas encore activée dans votre Cloudflare Worker (cliquez sur le guide ci-dessous pour copier le snippet).'
          );
        } else {
          setError(err.message);
        }
      } else {
        setError(err instanceof Error ? err.message : 'Erreur réseau.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRunDecision = async (e: FormEvent) => {
    e.preventDefault();
    if (loading || !decisionInput.trim()) return;

    setLoading(true);
    setError(null);
    setDecisionOutput('');
    onRecordUsage?.();

    const promptText = `Évalue la situation suivante et choisis exactement une décision parmi les options proposées, puis justifie brièvement en 2 phrases.\n\nOptions possibles : ${decisionOptions}\n\nContexte :\n${decisionInput}`;
    const route = isGeminiProvider ? '/proxy/gemini-text' : model.proxyRoute || `/proxy/${model.provider}`;
    const body = isGeminiProvider
      ? {
          __model: apiModelId,
          contents: [{ role: 'user', parts: [{ text: promptText }] }],
        }
      : {
          model: apiModelId,
          messages: [{ role: 'user', content: promptText }],
          stream: false,
        };

    setLastPayload(body);

    try {
      const { data, meta: callMeta } = await workerRequestJson(workerConfig, route, {
        method: 'POST',
        body,
      });
      setMeta(callMeta);
      setRawResponse(data);

      // Extract text response cleanly
      const obj = data as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        choices?: Array<{ message?: { content?: string } }>;
      };
      const extracted =
        obj?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? '')
          .join('')
          .trim() ||
        obj?.choices?.[0]?.message?.content?.trim() ||
        JSON.stringify(data, null, 2);

      setDecisionOutput(extracted);
    } catch (err) {
      if (err instanceof WorkerRequestError) {
        setMeta(err.meta);
        setRawResponse(err.rawBody);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Erreur réseau.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRunRaw = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;

    setLoading(true);
    setError(null);
    setRawJsonOutput('');

    let parsedBody: unknown;
    if (method === 'POST') {
      try {
        parsedBody = JSON.parse(rawBodyText);
      } catch {
        setError('Le corps JSON saisi est invalide.');
        setLoading(false);
        return;
      }
      setLastPayload(parsedBody);
    } else {
      setLastPayload(undefined);
    }

    onRecordUsage?.();

    try {
      const { data, meta: callMeta } = await workerRequestJson(
        workerConfig,
        rawPath.trim(),
        { method, body: method === 'POST' ? parsedBody : undefined }
      );
      setMeta(callMeta);
      setRawResponse(data);
      setRawJsonOutput(
        typeof data === 'string' ? data : JSON.stringify(data, null, 2)
      );
    } catch (err) {
      if (err instanceof WorkerRequestError) {
        setMeta(err.meta);
        setRawResponse(err.rawBody);
        if (err.meta.status === 404 && rawPath.includes('gemini-embed')) {
          setShowEmbedGuide(true);
        }
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Erreur réseau.');
      }
    } finally {
      setLoading(false);
    }
  };

  const applyQuickPreset = (preset: {
    m: 'GET' | 'POST';
    path: string;
    body?: unknown;
  }) => {
    setMethod(preset.m);
    setRawPath(preset.path);
    if (preset.body !== undefined) {
      setRawBodyText(JSON.stringify(preset.body, null, 2));
    }
  };

  const handleCopyEmbedCode = async () => {
    try {
      await navigator.clipboard.writeText(WORKER_EMBED_SNIPPET);
      setCopiedEmbedCode(true);
      setTimeout(() => setCopiedEmbedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleCopyVectors = async () => {
    if (!embedResult) return;
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          {
            model: apiModelId,
            dimensions: embedResult.vectorA.length,
            cosineSimilarity: embedResult.similarity,
            vectorA: embedResult.vectorA,
            vectorB: embedResult.vectorB,
          },
          null,
          2
        )
      );
      setCopiedVectors(true);
      setTimeout(() => setCopiedVectors(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-mode tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5">
        <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setActiveTab('embed')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'embed'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Embeddings & Similarité
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('decision')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'decision'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Scale className="h-3.5 w-3.5" />
            Décisions & Évaluation
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('raw')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'raw'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Braces className="h-3.5 w-3.5" />
            JSON Brut (API)
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowEmbedGuide((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline"
        >
          <Code2 className="h-3.5 w-3.5" />
          {showEmbedGuide ? 'Masquer l’aide Worker' : 'Comment l’activer sur mon Worker ?'}
        </button>
      </div>

      {/* Expandable Worker Activation Guide for Embeddings */}
      {showEmbedGuide && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-900">
                Activer <code className="font-mono">/proxy/gemini-embed</code> sur votre Cloudflare Worker
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Votre Worker relaie actuellement <code className="font-mono">/proxy/gemini-text</code> (:generateContent). Les embeddings utilisent la méthode Google <code className="font-mono">:embedContent</code>. Ajoutez ces quelques lignes dans votre Worker :
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyEmbedCode()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 shrink-0"
            >
              {copiedEmbedCode ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedEmbedCode ? 'Code copié' : 'Copier le snippet Worker'}
            </button>
          </div>
          <pre className="max-h-56 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] text-slate-100">
            {WORKER_EMBED_SNIPPET}
          </pre>
        </div>
      )}

      {/* TAB 1: GUIDED EMBEDDINGS & SIMILARITY */}
      {activeTab === 'embed' && (
        <form
          onSubmit={handleRunEmbedding}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Calcul d’Embeddings & Similarité cosinus
              </h2>
              <p className="text-xs text-slate-500">
                Convertit vos phrases en vecteurs numériques et mesure leur proximité sémantique (0% à 100%).
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setTextA('Comment sécuriser un Worker Cloudflare avec un secret partagé ?');
                  setTextB('Protéger une API serverless Cloudflare en vérifiant l’en-tête X-App-Secret.');
                }}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100"
              >
                Exemple : Sens proche
              </button>
              <button
                type="button"
                onClick={() => {
                  setTextA('Comment sécuriser un Worker Cloudflare avec un secret partagé ?');
                  setTextB('Recette traditionnelle de tarte aux pommes caramélisées au four.');
                }}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100"
              >
                Exemple : Sujets opposés
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="embed-route" className="block text-xs font-medium text-slate-700">
                Route du Worker
              </label>
              <input
                id="embed-route"
                type="text"
                value={embedRoute}
                onChange={(e) => setEmbedRoute(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="embed-task-type" className="block text-xs font-medium text-slate-700">
                Type de tâche (Gemini TaskType)
              </label>
              <select
                id="embed-task-type"
                value={taskType}
                onChange={(e) => setTaskType(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {EMBED_TASK_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label} ({t.value})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="embed-text-a" className="block text-xs font-medium text-slate-700">
                Texte principal (Vecteur A)
              </label>
              <textarea
                id="embed-text-a"
                rows={4}
                required
                value={textA}
                onChange={(e) => setTextA(e.target.value)}
                placeholder="Saisissez le premier texte à vectoriser..."
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="embed-text-b" className="block text-xs font-medium text-slate-700">
                Texte comparé (Vecteur B, optionnel)
              </label>
              <textarea
                id="embed-text-b"
                rows={4}
                value={textB}
                onChange={(e) => setTextB(e.target.value)}
                placeholder="Laissez vide pour calculer uniquement le vecteur A..."
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              Modèle envoyé : <code className="font-mono text-slate-700">{apiModelId}</code>
            </span>
            <button
              type="submit"
              disabled={loading || !textA.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="h-4 w-4" />
              {loading ? 'Calcul des vecteurs...' : 'Calculer les vecteurs'}
            </button>
          </div>

          {embedResult && (
            <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-4">
                  <div>
                    <div className="text-[11px] font-medium text-slate-500">Dimensions</div>
                    <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                      {embedResult.vectorA.length} floats
                    </div>
                  </div>
                  {embedResult.similarity !== null && (
                    <div>
                      <div className="text-[11px] font-medium text-slate-500">
                        Similarité cosinus (A ↔ B)
                      </div>
                      <div className="font-mono text-base font-bold text-emerald-700 tabular-nums">
                        {(embedResult.similarity * 100).toFixed(1)}% ({embedResult.similarity.toFixed(4)})
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopyVectors()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copiedVectors ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedVectors ? 'Vecteurs copiés' : 'Copier JSON complet'}
                </button>
              </div>

              {embedResult.similarity !== null && (
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-white border border-emerald-200">
                  <div
                    className="h-full bg-emerald-600 transition-all"
                    style={{
                      width: `${Math.max(0, Math.min(100, embedResult.similarity * 100))}%`,
                    }}
                  />
                </div>
              )}

              <div>
                <div className="mb-1 text-[11px] font-medium text-slate-600">
                  Aperçu des 12 premières composantes du vecteur A :
                </div>
                <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-white p-2.5 font-mono text-[11px] text-slate-800">
                  [
                  {embedResult.vectorA
                    .slice(0, 12)
                    .map((n) => n.toFixed(5))
                    .join(', ')}
                  , ...]
                </pre>
              </div>
            </div>
          )}
        </form>
      )}

      {/* TAB 2: GUIDED DECISIONS / GUARD / RERANK */}
      {activeTab === 'decision' && (
        <form
          onSubmit={handleRunDecision}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5"
        >
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Test guidé — Décisions, Modération & Évaluation
            </h2>
            <p className="text-xs text-slate-500">
              Formulaire structuré pour tester un modèle de classification, arbitrage ou modération sans écrire de JSON à la main.
            </p>
          </div>

          <div>
            <label htmlFor="decision-options" className="block text-xs font-medium text-slate-700">
              Verdicts ou catégories autorisées (séparés par |)
            </label>
            <input
              id="decision-options"
              type="text"
              value={decisionOptions}
              onChange={(e) => setDecisionOptions(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="decision-input" className="block text-xs font-medium text-slate-700">
              Situation ou texte à évaluer
            </label>
            <textarea
              id="decision-input"
              rows={4}
              value={decisionInput}
              onChange={(e) => setDecisionInput(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={loading || !decisionInput.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              {loading ? 'Évaluation...' : 'Évaluer la décision'}
            </button>
          </div>

          {decisionOutput && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-900 whitespace-pre-wrap">
              {decisionOutput}
            </div>
          )}
        </form>
      )}

      {/* TAB 3: RAW JSON EXPLORER */}
      {activeTab === 'raw' && (
        <form
          onSubmit={handleRunRaw}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-700">
              Raccourcis de routes du Worker :
            </span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => applyQuickPreset({ m: 'GET', path: '/models' })}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs text-slate-700 hover:bg-slate-100"
              >
                GET /models
              </button>
              <button
                type="button"
                onClick={() =>
                  applyQuickPreset({
                    m: 'POST',
                    path: '/proxy/gemini-embed',
                    body: {
                      __model: 'gemini-embedding-001',
                      content: { parts: [{ text: 'Texte de test pour embedding.' }] },
                      taskType: 'SEMANTIC_SIMILARITY',
                    },
                  })
                }
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs text-slate-700 hover:bg-slate-100"
              >
                POST /proxy/gemini-embed
              </button>
              <button
                type="button"
                onClick={() =>
                  applyQuickPreset({
                    m: 'POST',
                    path: '/proxy/gemini-text',
                    body: {
                      __model: 'gemini-3.5-flash-lite',
                      contents: [{ role: 'user', parts: [{ text: 'Dis bonjour en français.' }] }],
                    },
                  })
                }
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs text-slate-700 hover:bg-slate-100"
              >
                POST /proxy/gemini-text
              </button>
              <button
                type="button"
                onClick={() =>
                  applyQuickPreset({
                    m: 'POST',
                    path: '/proxy/groq',
                    body: {
                      model: 'llama-3.3-70b-versatile',
                      messages: [{ role: 'user', content: 'Bonjour !' }],
                      stream: false,
                    },
                  })
                }
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs text-slate-700 hover:bg-slate-100"
              >
                POST /proxy/groq
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-[120px_1fr]">
            <div>
              <label htmlFor="raw-method" className="block text-xs font-medium text-slate-700">
                Méthode
              </label>
              <select
                id="raw-method"
                value={method}
                onChange={(e) => setMethod(e.target.value as 'GET' | 'POST')}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="POST">POST</option>
                <option value="GET">GET</option>
              </select>
            </div>
            <div>
              <label htmlFor="raw-endpoint" className="block text-xs font-medium text-slate-700">
                Route du worker
              </label>
              <input
                id="raw-endpoint"
                type="text"
                value={rawPath}
                onChange={(e) => setRawPath(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          {method === 'POST' && (
            <div>
              <label htmlFor="raw-json-body" className="block text-xs font-medium text-slate-700">
                Payload JSON
              </label>
              <textarea
                id="raw-json-body"
                rows={8}
                value={rawBodyText}
                onChange={(e) => setRawBodyText(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-slate-100 focus:border-blue-600 focus:outline-none"
              />
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="h-4 w-4" />
              {loading ? 'Exécution...' : `Envoyer la requête ${method}`}
            </button>
          </div>

          {rawJsonOutput && (
            <div>
              <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <Braces className="h-3.5 w-3.5" />
                Réponse JSON
              </div>
              <pre className="max-h-72 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-slate-100">
                {rawJsonOutput}
              </pre>
            </div>
          )}
        </form>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>{error}</span>
        </div>
      )}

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
