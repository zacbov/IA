import { ArrowUpRight, Play, Square, Search, RotateCcw } from 'lucide-react';
import {
  FREE_TIER_LABELS,
  INTERFACE_LABELS,
  PROVIDER_LABELS,
  getModelKey,
  type GeminiModelEntry,
  type InterfaceKind,
  type ModelStatusFilter,
  type ModelTestResult,
} from '../utils/modelCatalog';

import {
  getQuotaUsageStats,
  type QuotaUsageStore,
} from '../utils/quotaProfile';

interface ProviderOption {
  provider: string;
  label: string;
  count: number;
}

interface CatalogOverviewProps {
  models: GeminiModelEntry[];
  totalCount: number;
  search: string;
  interfaceFilter: InterfaceKind | 'all';
  providerFilter: string;
  statusFilter: ModelStatusFilter;
  freeOnly: boolean;
  providerOptions: ProviderOption[];
  testResults: Record<string, ModelTestResult>;
  quotaUsage: QuotaUsageStore;
  testingKeys: Record<string, boolean>;
  batchTesting: boolean;
  batchProgress: { completed: number; total: number } | null;
  onOpenModel: (model: GeminiModelEntry) => void;
  onTestSingleModel: (model: GeminiModelEntry) => void;
  onChangeSearch: (value: string) => void;
  onChangeInterfaceFilter: (value: InterfaceKind | 'all') => void;
  onChangeProviderFilter: (value: string) => void;
  onChangeStatusFilter: (value: ModelStatusFilter) => void;
  onToggleFreeOnly: (value: boolean) => void;
  onRunBatchTest: () => void;
  onStopBatchTest: () => void;
  onClearTestResults: () => void;
}

const INTERFACE_OPTIONS: Array<{ value: InterfaceKind | 'all'; label: string }> = [
  { value: 'all', label: 'Toutes interfaces' },
  { value: 'chat', label: 'Chat & Texte' },
  { value: 'voice', label: 'Vocal & Audio' },
  { value: 'live', label: '⚡ API Live (WS)' },
  { value: 'image', label: 'Image' },
  { value: 'video', label: 'Vidéo' },
  { value: 'music', label: 'Musique' },
  { value: '3d', label: '3D & Spatial' },
  { value: 'other', label: 'Spécialisé & API' },
];

export function CatalogOverview({
  models,
  totalCount,
  search,
  interfaceFilter,
  providerFilter,
  statusFilter,
  freeOnly,
  providerOptions,
  testResults,
  quotaUsage,
  testingKeys,
  batchTesting,
  batchProgress,
  onOpenModel,
  onTestSingleModel,
  onChangeSearch,
  onChangeInterfaceFilter,
  onChangeProviderFilter,
  onChangeStatusFilter,
  onToggleFreeOnly,
  onRunBatchTest,
  onStopBatchTest,
  onClearTestResults,
}: CatalogOverviewProps) {
  const allResults = Object.values(testResults);
  const okCount = allResults.filter((r) => r.status === 'ok').length;
  const err404Count = allResults.filter((r) => r.status === '404').length;
  const quotaCount = allResults.filter((r) => r.status === 'quota').length;

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Catalogue complet des modèles ({totalCount})
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Filtrez par fournisseur, type d’interface ou disponibilité réelle, puis testez en lot pour repérer les 404 et quotas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {batchTesting ? (
            <button
              type="button"
              onClick={onStopBatchTest}
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap"
            >
              <Square className="h-3.5 w-3.5" />
              Arrêter ({batchProgress?.completed ?? 0}/{batchProgress?.total ?? 0})
            </button>
          ) : (
            <button
              type="button"
              disabled={models.length === 0}
              onClick={onRunBatchTest}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" />
              Tester les affichés ({Math.min(models.length, 40)})
            </button>
          )}
          {allResults.length > 0 && !batchTesting && (
            <button
              type="button"
              onClick={onClearTestResults}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Effacer tests
            </button>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="mb-4 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => onChangeSearch(e.target.value)}
            placeholder="Filtrer par ID, nom, spécialité..."
            aria-label="Filtrer le catalogue"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
        </div>

        <select
          aria-label="Fournisseur"
          value={providerFilter}
          onChange={(e) => onChangeProviderFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
        >
          <option value="all">Tous fournisseurs ({totalCount})</option>
          {providerOptions.map((opt) => (
            <option key={opt.provider} value={opt.provider}>
              {opt.label} ({opt.count})
            </option>
          ))}
        </select>

        <select
          aria-label="Catégorie d’interface"
          value={interfaceFilter}
          onChange={(e) => onChangeInterfaceFilter(e.target.value as InterfaceKind | 'all')}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
        >
          {INTERFACE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          aria-label="État de test"
          value={statusFilter}
          onChange={(e) => onChangeStatusFilter(e.target.value as ModelStatusFilter)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
        >
          <option value="all">Tous les états</option>
          <option value="high-quota">Quota généreux (≥ 100/j)</option>
          <option value="ok">Fonctionnels (OK)</option>
          <option value="hide-errors">Masquer 404 & Quota</option>
          <option value="untested">Non testés</option>
          <option value="errors">Erreurs uniquement</option>
        </select>

        <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2 lg:col-span-5 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
          <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
            <input
              type="checkbox"
              checked={freeOnly}
              onChange={(e) => onToggleFreeOnly(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            Gratuits uniquement (masque OpenRouter payant et modèles Gemini à quota 0/0/0)
          </label>
          <div className="flex flex-wrap items-center gap-x-3 tabular-nums">
            <span className="font-mono text-slate-700">
              {models.length} affiché{models.length > 1 ? 's' : ''}
            </span>
            {allResults.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-emerald-700">{okCount} OK</span>
                <span className="font-medium text-red-700">{err404Count} 404</span>
                <span className="font-medium text-amber-700">{quotaCount} Quota</span>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="px-4 py-3">Modèle</th>
              <th className="px-4 py-3">Fournisseur</th>
              <th className="px-4 py-3">Catégorie</th>
              <th className="px-4 py-3">Accès & Quota</th>
              <th className="px-4 py-3">État du test</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {models.slice(0, 250).map((m) => {
              const key = getModelKey(m);
              const res = testResults[key];
              const isTesting = Boolean(testingKeys[key]);
              const usage = m.quota
                ? getQuotaUsageStats(quotaUsage, m.quota.bucketKey)
                : null;

              return (
                <tr key={key} className="transition-colors hover:bg-slate-50/80">
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{m.name}</div>
                    <div className="font-mono text-xs text-slate-500">
                      {m.id} · {m.proxyRoute}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                    {PROVIDER_LABELS[m.provider] ?? m.provider}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                    {INTERFACE_LABELS[m.primaryInterface]}
                    {m.specialtyTag ? ` · ${m.specialtyTag}` : ''}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-xs">
                    <span
                      title={m.quota?.detail}
                      className={`font-medium ${
                        m.freeTier === 'free'
                          ? 'text-emerald-700'
                          : m.freeTier === 'limited'
                            ? 'text-amber-700'
                            : 'text-red-700'
                      }`}
                    >
                      {m.quota ? m.quota.label : FREE_TIER_LABELS[m.freeTier]}
                    </span>
                    {usage && usage.rpdUsed > 0 && (
                      <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {usage.rpdUsed} utilisé{usage.rpdUsed > 1 ? 's' : ''} auj.
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs whitespace-nowrap">
                    {isTesting ? (
                      <span className="font-mono text-blue-700">Test...</span>
                    ) : !res ? (
                      <span className="text-slate-400">Non testé</span>
                    ) : res.status === 'ok' ? (
                      <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                        OK · {res.latencyMs ?? 0} ms
                      </span>
                    ) : res.status === '404' ? (
                      <span className="font-mono font-semibold text-red-700" title={res.message}>
                        404 Introuvable
                      </span>
                    ) : res.status === 'quota' ? (
                      <span className="font-mono font-semibold text-amber-700" title={res.message}>
                        Quota {res.httpStatus ?? 429}
                      </span>
                    ) : res.status === 'unsupported' ? (
                      <span className="text-slate-500" title={res.message}>
                        Test manuel
                      </span>
                    ) : (
                      <span className="font-mono font-semibold text-red-700" title={res.message}>
                        Err {res.httpStatus ?? ''}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isTesting}
                        onClick={() => onTestSingleModel(m)}
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-50"
                      >
                        <Play className="h-3 w-3" />
                        Tester
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenModel(m)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100"
                      >
                        Ouvrir
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {models.length > 250 && (
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
            Affichage limité aux 250 premiers résultats sur {models.length}. Affinez via la recherche ou le fournisseur.
          </div>
        )}
      </div>
    </div>
  );
}
