import { useState, useRef, useEffect, type FormEvent, type ChangeEvent } from 'react';
import { Upload, Play } from 'lucide-react';
import type { GeminiModelEntry } from '../utils/modelCatalog';
import { resolveApiModelId } from '../utils/modelCatalog';
import {
  workerRequestJson,
  extractUniversalText,
  type WorkerCallMeta,
  type WorkerConfig,
  WorkerRequestError,
} from '../utils/workerClient';
import { WorkerTracePanel } from './WorkerTracePanel';

interface VideoStudioProps {
  model: GeminiModelEntry;
  workerConfig: WorkerConfig;
  onOpenConfig: () => void;
  onRecordUsage?: () => void;
}

export function VideoStudio({ model, workerConfig, onOpenConfig, onRecordUsage }: VideoStudioProps) {
  const apiModelId = resolveApiModelId(model);
  const defaultVideoPrompt =
    model.primaryInterface === 'video'
      ? model.defaultPrompt
      : 'Décris chronologiquement les scènes clés de cette vidéo et relève les éléments importants.';

  const [prompt, setPrompt] = useState(defaultVideoPrompt);
  const [uploadedVideo, setUploadedVideo] = useState<{
    name: string;
    mimeType: string;
    base64: string;
    previewUrl: string;
  } | null>(null);
  const [analysisOutput, setAnalysisOutput] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [meta, setMeta] = useState<WorkerCallMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rawResponse, setRawResponse] = useState<unknown>(undefined);
  const [lastPayload, setLastPayload] = useState<unknown>(undefined);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setPrompt(defaultVideoPrompt);
    setError(null);
  }, [model.id, defaultVideoPrompt]);

  const handleVideoFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const previewUrl = URL.createObjectURL(file);
    const reader = new FileReader();
    reader.onload = () => {
      const b64 = String(reader.result ?? '').split(',')[1] ?? '';
      setUploadedVideo({
        name: file.name,
        mimeType: file.type || 'video/mp4',
        base64: b64,
        previewUrl,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAnalyzeVideo = async (e: FormEvent) => {
    e.preventDefault();
    if (!uploadedVideo || loading) return;
    setLoading(true);
    setError(null);
    setAnalysisOutput('');

    const payload = {
      __model: apiModelId,
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: uploadedVideo.mimeType,
                data: uploadedVideo.base64,
              },
            },
            { text: prompt.trim() || 'Décris le contenu de cette vidéo.' },
          ],
        },
      ],
    };
    setLastPayload(payload);
    onRecordUsage?.();

    try {
      const { data, meta: callMeta } = await workerRequestJson(
        workerConfig,
        '/proxy/gemini-text',
        { method: 'POST', body: payload }
      );
      setMeta(callMeta);
      setRawResponse(data);
      setAnalysisOutput(extractUniversalText(data) || '(Réponse vide)');
    } catch (err) {
      if (err instanceof WorkerRequestError) {
        setMeta(err.meta);
        setRawResponse(err.rawBody);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Erreur lors de l’analyse vidéo.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleAnalyzeVideo}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Analyse vidéo multimodale ({apiModelId} · /proxy/gemini-text)
            </h3>
            <p className="text-xs text-slate-500">
              Importez un court clip MP4/WebM (&lt; 15 Mo recommandé en inlineData).
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*"
            onChange={handleVideoFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            Choisir une vidéo
          </button>
        </div>

        {uploadedVideo && (
          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="font-mono text-xs text-slate-700">{uploadedVideo.name}</div>
            <video
              controls
              src={uploadedVideo.previewUrl}
              className="max-h-64 w-full rounded bg-black"
            />
          </div>
        )}

        <div>
          <label htmlFor="video-analysis-prompt" className="block text-xs font-medium text-slate-700">
            Question d’analyse
          </label>
          <textarea
            id="video-analysis-prompt"
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={loading || !uploadedVideo}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
          >
            <Play className="h-4 w-4" />
            {loading ? 'Analyse en cours...' : 'Analyser la vidéo'}
          </button>
        </div>

        {analysisOutput && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-900 whitespace-pre-wrap">
            {analysisOutput}
          </div>
        )}
      </form>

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
