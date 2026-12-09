import { useState, type FormEvent } from 'react';
import { Music, Download, Play } from 'lucide-react';
import type { GeminiModelEntry } from '../utils/modelCatalog';
import { ensurePlayableAudioDataUrl } from '../utils/audioCodec';
import {
  workerRequestBinaryOrJson,
  type WorkerCallMeta,
  type WorkerConfig,
  WorkerRequestError,
} from '../utils/workerClient';
import { WorkerTracePanel } from './WorkerTracePanel';

interface MusicStudioProps {
  model: GeminiModelEntry;
  workerConfig: WorkerConfig;
  onOpenConfig: () => void;
  onRecordUsage?: () => void;
}

const PRESETS = [
  'Warm ambient electronic track at 100 BPM with analog synth pads',
  'Acoustic lo-fi chill beat with nylon guitar and soft Rhodes piano, 85 BPM',
  'Cinematic orchestral theme with strings and French horns, 120 BPM',
];

export function MusicStudio({ model, workerConfig, onOpenConfig, onRecordUsage }: MusicStudioProps) {
  const [prompt, setPrompt] = useState(model.defaultPrompt);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioMime, setAudioMime] = useState<string>('audio/wav');
  const [loading, setLoading] = useState(false);
  const [meta, setMeta] = useState<WorkerCallMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rawResponse, setRawResponse] = useState<unknown>(undefined);
  const [lastPayload, setLastPayload] = useState<unknown>(undefined);

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || loading) return;

    setLoading(true);
    setError(null);
    setAudioUrl(null);

    const payload = { inputs: prompt.trim() };
    setLastPayload(payload);
    onRecordUsage?.();

    try {
      const res = await workerRequestBinaryOrJson(
        workerConfig,
        model.proxyRoute || '/proxy/musicgen',
        payload
      );
      setMeta(res.meta);
      setRawResponse(res.json ?? { kind: res.kind, mimeType: res.mimeType });

      if (res.dataUrl) {
        setAudioUrl(res.dataUrl);
        setAudioMime(res.mimeType ?? 'audio/wav');
        return;
      }

      const jsonObj = (res.json ?? {}) as {
        audio?: string;
        data?: string;
        url?: string;
      };
      const b64 = jsonObj.audio ?? jsonObj.data;
      if (b64) {
        const playable = ensurePlayableAudioDataUrl(b64, 'audio/wav');
        setAudioUrl(playable.dataUrl);
        setAudioMime(playable.mimeType);
      } else if (jsonObj.url) {
        setAudioUrl(jsonObj.url);
      } else {
        setError('Aucun flux audio musical retourné par /proxy/musicgen.');
      }
    } catch (err) {
      if (err instanceof WorkerRequestError) {
        setMeta(err.meta);
        setRawResponse(err.rawBody);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Erreur de génération musicale.');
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
          <label htmlFor="music-prompt" className="block text-xs font-medium text-slate-700">
            Description musicale ({model.proxyRoute})
          </label>
          <textarea
            id="music-prompt"
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setPrompt(preset)}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            Route : <code className="font-mono text-slate-700">{model.proxyRoute}</code>
          </span>
          <button
            type="submit"
            disabled={loading || !prompt.trim()}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
          >
            <Play className="h-4 w-4" />
            {loading ? 'Composition...' : 'Générer la musique'}
          </button>
        </div>
      </form>

      {audioUrl ? (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Music className="h-4 w-4 text-blue-600" />
              Piste générée
            </div>
            <a
              href={audioUrl}
              download={`musique-musicgen.${audioMime.includes('mpeg') ? 'mp3' : audioMime.includes('flac') ? 'flac' : 'wav'}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Télécharger
            </a>
          </div>
          <audio controls src={audioUrl} className="w-full" />
        </div>
      ) : (
        <div className="flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center">
          <Music className="h-7 w-7 text-slate-400" />
          <p className="mt-2 text-sm font-medium text-slate-800">
            Studio Audio ({model.name})
          </p>
          <p className="mt-1 max-w-md text-xs text-slate-500">
            Interroge <code className="font-mono">{model.proxyRoute}</code> et lit directement la piste audio retournée.
          </p>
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
