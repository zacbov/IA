import { useState, useRef, type FormEvent, type ChangeEvent } from 'react';
import { Image as ImageIcon, Upload, Download, X, Sparkles, RefreshCw } from 'lucide-react';
import type { GeminiModelEntry } from '../utils/modelCatalog';
import { resolveApiModelId } from '../utils/modelCatalog';
import {
  workerRequestJson,
  workerRequestBinaryOrJson,
  extractInlineMediaParts,
  extractUniversalText,
  type WorkerCallMeta,
  type WorkerConfig,
  WorkerRequestError,
} from '../utils/workerClient';
import { WorkerTracePanel } from './WorkerTracePanel';

interface ImageStudioProps {
  model: GeminiModelEntry;
  workerConfig: WorkerConfig;
  onOpenConfig: () => void;
  onRecordUsage?: () => void;
}

interface GeneratedImageItem {
  id: string;
  dataUrl: string;
  prompt: string;
}

const RATIOS = ['1:1', '16:9', '9:16', '4:3', '3:4'] as const;

export function ImageStudio({ model, workerConfig, onOpenConfig, onRecordUsage }: ImageStudioProps) {
  const apiModelId = resolveApiModelId(model);
  const [prompt, setPrompt] = useState(model.defaultPrompt);
  const [aspectRatio, setAspectRatio] = useState<string>('1:1');
  const [refImage, setRefImage] = useState<{
    name: string;
    mimeType: string;
    base64: string;
    previewUrl: string;
  } | null>(null);
  const [gallery, setGallery] = useState<GeneratedImageItem[]>([]);
  const [fluxPollingUrl, setFluxPollingUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [meta, setMeta] = useState<WorkerCallMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rawResponse, setRawResponse] = useState<unknown>(undefined);
  const [lastPayload, setLastPayload] = useState<unknown>(undefined);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      setRefImage({
        name: file.name,
        mimeType: file.type || 'image/png',
        base64: dataUrl.split(',')[1] ?? '',
        previewUrl: dataUrl,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const extractImageUrlFromJson = (data: unknown): string | null => {
    if (!data || typeof data !== 'object') return null;
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.images) && obj.images[0] && typeof obj.images[0] === 'object') {
      const first = obj.images[0] as { url?: string };
      if (first.url) return first.url;
    }
    if (obj.image && typeof obj.image === 'object' && 'url' in obj.image) {
      return String((obj.image as { url: string }).url);
    }
    if (Array.isArray(obj.data) && obj.data[0] && typeof obj.data[0] === 'object') {
      const first = obj.data[0] as { url?: string; b64_json?: string };
      if (first.url) return first.url;
      if (first.b64_json) return `data:image/png;base64,${first.b64_json}`;
    }
    if (obj.result && typeof obj.result === 'object' && 'sample' in obj.result) {
      return String((obj.result as { sample: string }).sample);
    }
    return null;
  };

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || loading) return;

    setLoading(true);
    setError(null);
    setFluxPollingUrl(null);

    try {
      if (model.endpointKind === 'fal-image') {
        const sizeMap: Record<string, string> = {
          '1:1': 'square_hd',
          '16:9': 'landscape_16_9',
          '9:16': 'portrait_16_9',
          '4:3': 'landscape_4_3',
          '3:4': 'portrait_4_3',
        };
        const payload = {
          __model: apiModelId,
          prompt: prompt.trim(),
          image_size: sizeMap[aspectRatio] ?? 'square_hd',
        };
        setLastPayload(payload);
        onRecordUsage?.();

        const res = await workerRequestBinaryOrJson(workerConfig, '/proxy/fal', payload);
        setMeta(res.meta);
        setRawResponse(res.json ?? { kind: res.kind });

        const url = res.dataUrl ?? extractImageUrlFromJson(res.json);
        if (!url) {
          setError('Aucune image retournée par /proxy/fal.');
          return;
        }
        setGallery((prev) => [
          { id: `fal-${Date.now()}`, dataUrl: url, prompt: prompt.trim() },
          ...prev,
        ]);
      } else if (model.endpointKind === 'flux-image') {
        const dimMap: Record<string, { width: number; height: number }> = {
          '1:1': { width: 1024, height: 1024 },
          '16:9': { width: 1280, height: 720 },
          '9:16': { width: 720, height: 1280 },
          '4:3': { width: 1024, height: 768 },
          '3:4': { width: 768, height: 1024 },
        };
        const dims = dimMap[aspectRatio] ?? { width: 1024, height: 1024 };
        const payload = {
          prompt: prompt.trim(),
          width: dims.width,
          height: dims.height,
        };
        setLastPayload(payload);
        onRecordUsage?.();

        const { data, meta: callMeta } = await workerRequestJson<{
          polling_url?: string;
          id?: string;
          result?: { sample?: string };
        }>(workerConfig, '/proxy/flux-submit', { method: 'POST', body: payload });
        setMeta(callMeta);
        setRawResponse(data);

        const directUrl = extractImageUrlFromJson(data);
        if (directUrl) {
          setGallery((prev) => [
            { id: `flux-${Date.now()}`, dataUrl: directUrl, prompt: prompt.trim() },
            ...prev,
          ]);
        } else if (data.polling_url) {
          setFluxPollingUrl(data.polling_url);
        } else {
          setError('Réponse FLUX inattendue (aucun polling_url retourné).');
        }
      } else {
        // Gemini Image via POST /proxy/gemini-image with __model
        const parts: Array<
          { text: string } | { inlineData: { mimeType: string; data: string } }
        > = [];
        if (refImage) {
          parts.push({
            inlineData: { mimeType: refImage.mimeType, data: refImage.base64 },
          });
        }
        parts.push({ text: prompt.trim() });

        const payload = {
          __model: apiModelId,
          contents: [{ role: 'user', parts }],
          generationConfig: {
            responseModalities: ['TEXT', 'IMAGE'],
            imageConfig: { aspectRatio },
          },
        };
        setLastPayload(payload);
        onRecordUsage?.();

        const { data, meta: callMeta } = await workerRequestJson(
          workerConfig,
          '/proxy/gemini-image',
          { method: 'POST', body: payload }
        );
        setMeta(callMeta);
        setRawResponse(data);

        const mediaParts = extractInlineMediaParts(data).filter((p) =>
          p.mimeType.startsWith('image/')
        );
        const fallbackUrl = extractImageUrlFromJson(data);
        if (mediaParts.length === 0 && !fallbackUrl) {
          const textReply = extractUniversalText(data);
          setError(
            textReply
              ? `Le modèle a répondu uniquement en texte : ${textReply}`
              : 'Aucune image retournée par /proxy/gemini-image.'
          );
          return;
        }
        const newItems =
          mediaParts.length > 0
            ? mediaParts.map((m, idx) => ({
                id: `img-${Date.now()}-${idx}`,
                dataUrl: `data:${m.mimeType};base64,${m.data}`,
                prompt: prompt.trim(),
              }))
            : [{ id: `img-${Date.now()}`, dataUrl: fallbackUrl!, prompt: prompt.trim() }];
        setGallery((prev) => [...newItems, ...prev]);
      }
    } catch (err) {
      if (err instanceof WorkerRequestError) {
        setMeta(err.meta);
        setRawResponse(err.rawBody);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Erreur lors de la génération.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handlePollFlux = async () => {
    if (!fluxPollingUrl || loading) return;
    setLoading(true);
    setError(null);
    try {
      const { data, meta: callMeta } = await workerRequestJson<{
        status?: string;
        result?: { sample?: string };
      }>(workerConfig, `/proxy/flux-status?url=${encodeURIComponent(fluxPollingUrl)}`, {
        method: 'GET',
      });
      setMeta(callMeta);
      setRawResponse(data);

      const url = extractImageUrlFromJson(data);
      if (url) {
        setGallery((prev) => [
          { id: `flux-${Date.now()}`, dataUrl: url, prompt: prompt.trim() },
          ...prev,
        ]);
        setFluxPollingUrl(null);
      } else {
        setError(`Statut FLUX : ${data.status || 'en cours'}. Réessayez dans un instant.`);
      }
    } catch (err) {
      if (err instanceof WorkerRequestError) {
        setMeta(err.meta);
        setRawResponse(err.rawBody);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Erreur de sondage FLUX.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleGenerate}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5"
      >
        <div>
          <label htmlFor="image-prompt" className="block text-xs font-medium text-slate-700">
            Description de l’image ({model.proxyRoute})
          </label>
          <textarea
            id="image-prompt"
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-700">Format :</span>
            {RATIOS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setAspectRatio(r)}
                className={`rounded-md border px-2.5 py-1 font-mono text-xs transition-colors ${
                  aspectRatio === r
                    ? 'border-blue-600 bg-blue-50 text-blue-700 font-semibold'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {model.endpointKind === 'gemini-image' && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Image source (édition)
                </button>
              </>
            )}

            <button
              type="submit"
              disabled={loading || !prompt.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4" />
              {loading ? 'Génération...' : 'Générer l’image'}
            </button>
          </div>
        </div>

        {fluxPollingUrl && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
            <span className="truncate font-mono">Tâche FLUX soumise · {fluxPollingUrl}</span>
            <button
              type="button"
              onClick={handlePollFlux}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-white px-3 py-1.5 font-medium text-blue-900 hover:bg-blue-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Récupérer l’image FLUX
            </button>
          </div>
        )}

        {refImage && (
          <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            <img
              src={refImage.previewUrl}
              alt="Source de retouche"
              className="h-12 w-12 rounded object-cover"
            />
            <span className="flex-1 truncate font-mono text-xs text-slate-700">
              {refImage.name}
            </span>
            <button
              type="button"
              onClick={() => setRefImage(null)}
              aria-label="Retirer l’image source"
              className="rounded p-1 text-slate-500 hover:bg-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </form>

      {gallery.length === 0 ? (
        <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center">
          <ImageIcon className="h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-medium text-slate-800">
            Galerie de test {model.name}
          </p>
          <p className="mt-1 max-w-md text-xs text-slate-500">
            Route utilisée : <code className="font-mono text-slate-700">{model.proxyRoute}</code>
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {gallery.map((item) => (
            <div
              key={item.id}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white"
            >
              <img
                src={item.dataUrl}
                alt={item.prompt}
                className="w-full bg-slate-100 object-contain max-h-96"
              />
              <div className="flex items-center justify-between gap-3 border-t border-slate-200 p-3">
                <p className="line-clamp-2 text-xs text-slate-600">{item.prompt}</p>
                <a
                  href={item.dataUrl}
                  download={`${item.id}.png`}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  PNG
                </a>
              </div>
            </div>
          ))}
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
