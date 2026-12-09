import { Search, Play, Square, RotateCcw } from 'lucide-react';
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

interface ProviderOption {
  provider: string;
  label: string;
  count: number;
}

interface ModelSidebarProps {
  models: GeminiModelEntry[];
  totalCount: number;
  selectedModelKey: string;
  search: string;
  interfaceFilter: InterfaceKind | 'all';
  providerFilter: string;
  statusFilter: ModelStatusFilter;
  freeOnly: boolean;
  providerOptions: ProviderOption[];
  testResults: Record<string, ModelTestResult>;
  batchTesting: boolean;
  batchProgress: { completed: number; total: number } | null;
  onSelectModel: (model: GeminiModelEntry) => void;
  onChangeSearch: (value: string) => void;
  onChangeInterfaceFilter: (value: InterfaceKind | 'all') => void;
  onChangeProviderFilter: (value: string) => void;
  onChangeStatusFilter: (value: ModelStatusFilter) => void;
  onToggleFreeOnly: (value: boolean) => void;
  onRunBatchTest: () => void;
  onStopBatchTest: () => void;
  onClearTestResults: () => void;
}

const FILTER_OPTIONS: Array<{ value: InterfaceKind | 'all'; label: string }> = [
  { value: 'all', label: 'Tous' },
  { value: 'chat', label: 'Chat' },
  { value: 'voice', label: 'Vocal' },
  { value: 'live', label: 'API Live' },
  { value: 'image', label: 'Image' },
  { value: 'video', label: 'Vidéo' },
  { value: 'music', label: 'Musique' },
  { value: '3d', label: '3D' },
  { value: 'other', label: 'Autre' },
];

function renderTestBadge(result?: ModelTestResult) {
  if (!result) return null;
  switch (result.status) {
    case 'ok':
      return (
        <span className="font-mono font-semibold text-emerald-700 tabular-nums">
          OK{result.latencyMs !== undefined ? ` ${result.latencyMs}ms` : ''}
        </span>
      );
    case '404':
      return <span className="font-mono font-semibold text-red-700">404</span>;
    case 'quota':
      return <span className="font-mono font-semibold text-amber-700">Quota</span>;
    case 'auth':
      return <span className="font-mono font-semibold text-red-700">401</span>;
    case 'unsupported':
      return <span className="font-medium text-slate-500">Manuel</span>;
    default:
      return (
        <span className="font-mono font-semibold text-red-700">
          Err{result.httpStatus ? ` ${result.httpStatus}` : ''}
        </span>
      );
  }
}

export function ModelSidebar({
  models,
  totalCount,
  selectedModelKey,
  search,
  interfaceFilter,
  providerFilter,
  statusFilter,
  freeOnly,
  providerOptions,
  testResults,
  batchTesting,
  batchProgress,
  onSelectModel,
  onChangeSearch,
  onChangeInterfaceFilter,
  onChangeProviderFilter,
  onChangeStatusFilter,
  onToggleFreeOnly,
  onRunBatchTest,
  onStopBatchTest,
  onClearTestResults,
}: ModelSidebarProps) {
  const allResults = Object.values(testResults);
  const okCount = allResults.filter((r) => r.status === 'ok').length;
  const err404Count = allResults.filter((r) => r.status === '404').length;
  const quotaCount = allResults.filter((r) => r.status === 'quota').length;

  return (
    <aside className="flex h-full w-full flex-col border-r border-slate-200 bg-white lg:w-80 shrink-0">
      <div className="space-y-2.5 border-b border-slate-200 p-3.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => onChangeSearch(e.target.value)}
            placeholder={`Rechercher (${totalCount} modèles)...`}
            aria-label="Filtrer les modèles"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <select
            aria-label="Filtrer par fournisseur"
            value={providerFilter}
            onChange={(e) => onChangeProviderFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">Tous fournisseurs ({totalCount})</option>
            {providerOptions.map((opt) => (
              <option key={opt.provider} value={opt.provider}>
                {opt.label} ({opt.count})
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrer par résultat de test"
            value={statusFilter}
            onChange={(e) => onChangeStatusFilter(e.target.value as ModelStatusFilter)}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">Tous les états</option>
            <option value="high-quota">Quota généreux (≥ 100/j)</option>
            <option value="ok">Fonctionnels (OK)</option>
            <option value="hide-errors">Masquer 404 & Quota</option>
            <option value="untested">Non testés</option>
            <option value="errors">Erreurs uniquement</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-2">
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={freeOnly}
              onChange={(e) => onToggleFreeOnly(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
            Gratuits uniquement
          </label>
          <span className="font-mono text-xs tabular-nums text-slate-500">
            {models.length} affiché{models.length > 1 ? 's' : ''}
          </span>
        </div>

        <div className="flex flex-wrap gap-1">
          {FILTER_OPTIONS.map((opt) => {
            const active = interfaceFilter === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangeInterfaceFilter(opt.value)}
                className={`rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
          {batchTesting ? (
            <button
              type="button"
              onClick={onStopBatchTest}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-red-700 whitespace-nowrap"
            >
              <Square className="h-3.5 w-3.5" />
              Arrêter ({batchProgress?.completed ?? 0}/{batchProgress?.total ?? 0})
            </button>
          ) : (
            <button
              type="button"
              disabled={models.length === 0}
              onClick={onRunBatchTest}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-800 transition-colors hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" />
              Tester les affichés ({Math.min(models.length, 40)})
            </button>
          )}
          {allResults.length > 0 && !batchTesting && (
            <button
              type="button"
              onClick={onClearTestResults}
              title="Réinitialiser les résultats de test"
              aria-label="Réinitialiser les résultats de test"
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {allResults.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-2 text-[11px] tabular-nums text-slate-600">
            <span className="font-medium text-emerald-700">{okCount} OK</span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-red-700">{err404Count} 404</span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-amber-700">{quotaCount} Quota</span>
          </div>
        )}
        <p className="text-[11px] text-slate-500">
          Test groupé sécurisé : ignore les quotas ≤ 25/j et 0/0.
        </p>
      </div>

      <nav aria-label="Liste des modèles IA" className="flex-1 overflow-y-auto p-2">
        {models.length === 0 ? (
          <div className="px-3 py-8 text-center text-sm text-slate-500">
            Aucun modèle ne correspond à ce filtre.
          </div>
        ) : (
          <ul className="space-y-1">
            {models.map((model) => {
              const key = getModelKey(model);
              const selected = key === selectedModelKey;
              const tierColor =
                model.freeTier === 'free'
                  ? 'text-emerald-700'
                  : model.freeTier === 'limited'
                    ? 'text-amber-700'
                    : 'text-slate-500';
              const providerLabel = PROVIDER_LABELS[model.provider] ?? model.provider;
              const testRes = testResults[key];

              return (
                <li key={key}>
                  <button
                    type="button"
                    onClick={() => onSelectModel(model)}
                    aria-current={selected ? 'true' : undefined}
                    className={`w-full rounded-lg border px-3 py-2 text-left transition-colors ${
                      selected
                        ? 'border-blue-600 bg-blue-50/70'
                        : 'border-transparent hover:border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900">
                        {model.name}
                      </span>
                      {testRes && (
                        <span className="shrink-0 text-[11px]">
                          {renderTestBadge(testRes)}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                      {providerLabel} · {model.id}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-600">
                      <span className={`font-medium ${tierColor}`}>
                        {model.quota ? model.quota.label : FREE_TIER_LABELS[model.freeTier]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {model.specialtyTag || INTERFACE_LABELS[model.primaryInterface]}
                      </span>
                      {model.isDeprecated && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-700">Déprécié</span>
                        </>
                      )}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </nav>
    </aside>
  );
}
