import { useState, useEffect, type FormEvent } from 'react';
import { X, RefreshCw, CheckCircle2, AlertTriangle, Server } from 'lucide-react';
import type { WorkerConfig } from '../utils/workerClient';
import { DEFAULT_WORKER_URL, fetchProxyCatalog } from '../utils/workerClient';
import { parseProxyCatalogResponse, type GeminiModelEntry } from '../utils/modelCatalog';

interface WorkerConfigModalProps {
  isOpen: boolean;
  config: WorkerConfig;
  syncedCount: number | null;
  onClose: () => void;
  onSaveConfig: (next: WorkerConfig) => void;
  onModelsSynced: (remoteModels: GeminiModelEntry[], fromCache?: boolean) => void;
}

export function WorkerConfigModal({
  isOpen,
  config,
  syncedCount,
  onClose,
  onSaveConfig,
  onModelsSynced,
}: WorkerConfigModalProps) {
  const [baseUrl, setBaseUrl] = useState(config.baseUrl);
  const [appSecret, setAppSecret] = useState(config.appSecret);
  const [forceRefresh, setForceRefresh] = useState(true);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setBaseUrl(config.baseUrl);
      setAppSecret(config.appSecret);
    }
  }, [isOpen, config.baseUrl, config.appSecret]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const nextConfig: WorkerConfig = {
      baseUrl: baseUrl.trim() || DEFAULT_WORKER_URL,
      appSecret,
    };
    onSaveConfig(nextConfig);
    setTesting(true);
    setTestResult(null);

    try {
      const { raw, meta, fromCache } = await fetchProxyCatalog(nextConfig, forceRefresh);
      const parsedModels = parseProxyCatalogResponse(raw);
      onModelsSynced(parsedModels, fromCache);
      setTestResult({
        ok: true,
        message: `Connexion réussie (${meta.endpointPath}, HTTP ${meta.status} en ${meta.latencyMs} ms). ${parsedModels.length} modèles détectés dans le catalogue.`,
      });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Impossible de joindre le worker.',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="worker-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Server className="h-5 w-5 text-blue-600" />
            <h2 id="worker-modal-title" className="text-base font-semibold text-slate-900">
              Configuration du Proxy Cloudflare
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre de configuration"
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div>
            <label
              htmlFor="worker-base-url"
              className="block text-sm font-medium text-slate-800"
            >
              URL du Worker Cloudflare
            </label>
            <input
              id="worker-base-url"
              type="url"
              required
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder={DEFAULT_WORKER_URL}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
            <p className="mt-1.5 text-xs text-slate-500">
              Les requêtes sont relayées vers <code className="font-mono">/models</code>,{' '}
              <code className="font-mono">/proxy/*</code>, <code className="font-mono">/proxy/gemini-embed</code> et{' '}
              <code className="font-mono">WS /proxy/gemini-live</code> sans exposer les clés API.
            </p>
          </div>

          <div>
            <label
              htmlFor="worker-app-secret"
              className="block text-sm font-medium text-slate-800"
            >
              Mot de passe d’accès (<code className="font-mono">X-App-Secret</code>)
            </label>
            <input
              id="worker-app-secret"
              type="password"
              value={appSecret}
              onChange={(e) => setAppSecret(e.target.value)}
              placeholder="Saisissez le secret d’accès au proxy..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
            <p className="mt-1.5 text-xs text-slate-500">
              Stocké uniquement dans le <code className="font-mono">localStorage</code> de votre navigateur.
            </p>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={forceRefresh}
              onChange={(e) => setForceRefresh(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            Forcer la mise à jour du catalogue (<code className="font-mono">GET /models?refresh=1</code>)
          </label>

          {syncedCount !== null && !testResult && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
              Catalogue synchronisé : <strong className="tabular-nums">{syncedCount}</strong> modèles distants détectés.
            </div>
          )}

          {testResult && (
            <div
              className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm ${
                testResult.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              )}
              <span>{testResult.message}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              Fermer
            </button>
            <button
              type="submit"
              disabled={testing}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`h-4 w-4 ${testing ? 'animate-spin' : ''}`} />
              {testing ? 'Synchronisation...' : 'Enregistrer et synchroniser'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
