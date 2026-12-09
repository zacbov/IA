import { useState } from 'react';
import { Copy, Check, ChevronDown, ChevronUp, Terminal, AlertCircle } from 'lucide-react';
import type { WorkerCallMeta, WorkerConfig } from '../utils/workerClient';
import { buildCurlSnippet } from '../utils/workerClient';

interface WorkerTracePanelProps {
  meta: WorkerCallMeta | null;
  error: string | null;
  rawResponse?: unknown;
  curlPayload?: unknown;
  workerConfig: WorkerConfig;
  onOpenConfig: () => void;
}

export function WorkerTracePanel({
  meta,
  error,
  rawResponse,
  curlPayload,
  workerConfig,
  onOpenConfig,
}: WorkerTracePanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);

  if (!meta && !error) return null;

  const isAuthError = meta?.status === 401 || meta?.status === 403;
  const isGetEndpoint =
    meta?.endpointPath === '/models' ||
    meta?.endpointPath.startsWith('/models?') ||
    meta?.endpointPath.startsWith('/proxy/flux-status') ||
    meta?.endpointPath.startsWith('/proxy/tripo-status');

  const curlText = meta
    ? buildCurlSnippet(
        workerConfig,
        meta.endpointPath,
        isGetEndpoint ? 'GET' : 'POST',
        curlPayload
      )
    : '';

  const handleCopyCurl = async () => {
    if (!curlText) return;
    await navigator.clipboard.writeText(curlText);
    setCopiedCurl(true);
    setTimeout(() => setCopiedCurl(false), 1800);
  };

  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-white">
      {error && (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-red-100 bg-red-50/70 px-4 py-3 text-sm text-red-900">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <div>
              <p className="font-medium">Échec de l’appel au worker</p>
              <p className="mt-0.5 text-red-800">{error}</p>
            </div>
          </div>
          {isAuthError && (
            <button
              type="button"
              onClick={onOpenConfig}
              className="shrink-0 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-900 transition-colors hover:bg-red-50 whitespace-nowrap"
            >
              Configurer X-App-Secret
            </button>
          )}
        </div>
      )}

      {meta && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span
              className={`font-mono font-semibold tabular-nums ${
                meta.status >= 200 && meta.status < 300
                  ? 'text-emerald-700'
                  : 'text-red-700'
              }`}
            >
              HTTP {meta.status}
            </span>
            <span className="font-mono tabular-nums text-slate-700">
              {meta.latencyMs} ms
            </span>
            {meta.headers.resolvedModel && (
              <span>
                Modèle résolu :{' '}
                <strong className="font-mono font-medium text-slate-900">
                  {meta.headers.resolvedModel}
                </strong>
              </span>
            )}
            {meta.headers.keySlot && (
              <span>
                Slot :{' '}
                <strong className="font-mono font-medium text-slate-900">
                  {meta.headers.keySlot}
                </strong>
              </span>
            )}
            {meta.headers.keyTried && (
              <span>
                Essais :{' '}
                <strong className="font-mono font-medium text-slate-900">
                  {meta.headers.keyTried}
                </strong>
              </span>
            )}
            {meta.headers.fallback && (
              <span>
                Fallback :{' '}
                <strong className="font-mono font-medium text-amber-700">
                  {meta.headers.fallback}
                </strong>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {curlText && (
              <button
                type="button"
                onClick={handleCopyCurl}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                {copiedCurl ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedCurl ? 'cURL copié' : 'Copier cURL'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Terminal className="h-3.5 w-3.5" />
              Détails
              {expanded ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      )}

      {expanded && meta && (
        <div className="border-t border-slate-200 bg-slate-950 p-4 text-xs text-slate-100 rounded-b-xl">
          <div className="mb-2 font-mono text-slate-400">
            Endpoint : {meta.endpointPath}
          </div>
          {curlText && (
            <pre className="mb-3 overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-200">
              {curlText}
            </pre>
          )}
          {rawResponse !== undefined && (
            <pre className="max-h-64 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-300">
              {typeof rawResponse === 'string'
                ? rawResponse
                : JSON.stringify(rawResponse, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
