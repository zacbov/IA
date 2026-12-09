import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { SlidersHorizontal, Menu, X, Play, CheckCircle2, AlertTriangle } from 'lucide-react';
import {
  DEFAULT_CATALOG_MODELS,
  FREE_TIER_LABELS,
  INTERFACE_LABELS,
  PROVIDER_LABELS,
  filterModels,
  getModelKey,
  getProviderSummary,
  mergeProxyCatalogModels,
  parseProxyCatalogResponse,
  type GeminiModelEntry,
  type InterfaceKind,
  type ModelStatusFilter,
  type ModelTestResult,
} from './utils/modelCatalog';
import {
  DEFAULT_WORKER_URL,
  fetchProxyCatalog,
  probeModelHealth,
  proxyActive,
  runBatchModelTests,
  type WorkerConfig,
} from './utils/workerClient';
import {
  getQuotaUsageStats,
  loadQuotaUsageStore,
  recordQuotaUsageInStore,
  saveQuotaUsageStore,
  type QuotaUsageStore,
} from './utils/quotaProfile';
import { buildStandaloneHtmlExport } from './utils/htmlExporter';
import { ModelSidebar } from './components/ModelSidebar';
import { WorkerAuthBar } from './components/WorkerAuthBar';
import { WorkerConfigModal } from './components/WorkerConfigModal';
import { ChatStudio } from './components/ChatStudio';
import { VoiceStudio } from './components/VoiceStudio';
import { LiveStudio } from './components/LiveStudio';
import { ImageStudio } from './components/ImageStudio';
import { VideoStudio } from './components/VideoStudio';
import { MusicStudio } from './components/MusicStudio';
import { ThreeDStudio } from './components/ThreeDStudio';
import { OtherStudio } from './components/OtherStudio';
import { CatalogOverview } from './components/CatalogOverview';

const STORAGE_KEY = 'routeur-ia-worker-config-v1';
const TEST_RESULTS_KEY = 'routeur-ia-model-tests-v1';

function loadInitialWorkerConfig(): WorkerConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WorkerConfig>;
      return {
        baseUrl: parsed.baseUrl || DEFAULT_WORKER_URL,
        appSecret: parsed.appSecret || '',
      };
    }
    const altRaw = localStorage.getItem('routeur-ia-keys');
    if (altRaw) {
      const parsedAlt = JSON.parse(altRaw) as { proxy_url?: string; proxy_secret?: string };
      return {
        baseUrl: parsedAlt.proxy_url || DEFAULT_WORKER_URL,
        appSecret: parsedAlt.proxy_secret || '',
      };
    }
  } catch {
    // ignore storage errors
  }
  return { baseUrl: DEFAULT_WORKER_URL, appSecret: '' };
}

function loadInitialTestResults(): Record<string, ModelTestResult> {
  try {
    const raw = localStorage.getItem(TEST_RESULTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, ModelTestResult>;
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore
  }
  return {};
}

type TopView = 'studio' | 'catalog';

export default function App() {
  const [workerConfig, setWorkerConfig] = useState<WorkerConfig>(loadInitialWorkerConfig);
  const [models, setModels] = useState<GeminiModelEntry[]>(DEFAULT_CATALOG_MODELS);
  const [selectedModelKey, setSelectedModelKey] = useState<string>(
    getModelKey(DEFAULT_CATALOG_MODELS[0])
  );
  const [activeInterface, setActiveInterface] = useState<InterfaceKind>(
    DEFAULT_CATALOG_MODELS[0].primaryInterface
  );

  const [topView, setTopView] = useState<TopView>('studio');
  const [search, setSearch] = useState('');
  const [interfaceFilter, setInterfaceFilter] = useState<InterfaceKind | 'all'>('all');
  const [providerFilter, setProviderFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<ModelStatusFilter>('all');
  const [freeOnly, setFreeOnly] = useState(true);

  const [testResults, setTestResults] =
    useState<Record<string, ModelTestResult>>(loadInitialTestResults);
  const [quotaUsage, setQuotaUsage] = useState<QuotaUsageStore>(loadQuotaUsageStore);
  const [testingKeys, setTestingKeys] = useState<Record<string, boolean>>({});
  const [batchTesting, setBatchTesting] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{
    completed: number;
    total: number;
  } | null>(null);
  const batchAbortRef = useRef<AbortController | null>(null);

  const [configOpen, setConfigOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [syncedCount, setSyncedCount] = useState<number | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const mainRef = useRef<HTMLElement>(null);

  const providerOptions = useMemo(() => {
    const scope = freeOnly ? models.filter((m) => m.freeTier !== 'paid') : models;
    return getProviderSummary(scope);
  }, [models, freeOnly]);

  const filteredModels = useMemo(
    () =>
      filterModels(models, {
        search,
        interfaceFilter,
        providerFilter,
        statusFilter,
        freeOnly,
        testResults,
      }),
    [models, search, interfaceFilter, providerFilter, statusFilter, freeOnly, testResults]
  );

  const selectedModel = useMemo(
    () => models.find((m) => getModelKey(m) === selectedModelKey) ?? models[0],
    [models, selectedModelKey]
  );

  const saveTestResult = useCallback((result: ModelTestResult) => {
    setTestResults((prev) => {
      const next = { ...prev, [result.modelKey]: result };
      try {
        localStorage.setItem(TEST_RESULTS_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  }, []);

  const handleClearTestResults = useCallback(() => {
    setTestResults({});
    try {
      localStorage.removeItem(TEST_RESULTS_KEY);
    } catch {
      // ignore
    }
  }, []);

  const handleRecordModelUsage = useCallback((model: GeminiModelEntry) => {
    const bucketKey = model.quota?.bucketKey ?? getModelKey(model);
    setQuotaUsage((prev) => {
      const next = recordQuotaUsageInStore(prev, bucketKey);
      saveQuotaUsageStore(next);
      return next;
    });
  }, []);

  const handleTestSingleModel = useCallback(
    async (model: GeminiModelEntry) => {
      const key = getModelKey(model);
      setTestingKeys((prev) => ({ ...prev, [key]: true }));
      try {
        const result = await probeModelHealth(workerConfig, model, {
          allowHeavyMedia: true,
          allowScarceQuota: true,
          onQuotaConsumed: handleRecordModelUsage,
        });
        saveTestResult(result);
      } finally {
        setTestingKeys((prev) => ({ ...prev, [key]: false }));
      }
    },
    [workerConfig, saveTestResult, handleRecordModelUsage]
  );

  const handleRunBatchTest = useCallback(async () => {
    if (batchTesting || filteredModels.length === 0) return;
    const targets = filteredModels.slice(0, 40);
    const controller = new AbortController();
    batchAbortRef.current = controller;
    setBatchTesting(true);
    setBatchProgress({ completed: 0, total: targets.length });

    try {
      await runBatchModelTests(workerConfig, targets, {
        concurrency: 2,
        allowHeavyMedia: targets.length <= 8,
        allowScarceQuota: false,
        signal: controller.signal,
        onQuotaConsumed: handleRecordModelUsage,
        onResult: (result, completed, total) => {
          saveTestResult(result);
          setBatchProgress({ completed, total });
        },
      });
    } finally {
      setBatchTesting(false);
      batchAbortRef.current = null;
    }
  }, [batchTesting, filteredModels, workerConfig, saveTestResult, handleRecordModelUsage]);

  const handleStopBatchTest = useCallback(() => {
    batchAbortRef.current?.abort();
  }, []);

  const handleSaveWorkerConfig = useCallback((next: WorkerConfig) => {
    setWorkerConfig(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      localStorage.setItem(
        'routeur-ia-keys',
        JSON.stringify({ proxy_url: next.baseUrl, proxy_secret: next.appSecret })
      );
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleModelsSynced = useCallback(
    (syncedModels: GeminiModelEntry[], fromCache = false) => {
      setSyncedCount(syncedModels.length);
      setConnectionError(null);
      setModels((prev) => mergeProxyCatalogModels(prev, syncedModels));
      if (!fromCache) {
        setSyncNotice({
          ok: true,
          text: `${syncedModels.length} modèles synchronisés depuis GET /models.`,
        });
      }
    },
    []
  );

  useEffect(() => {
    if (!proxyActive(workerConfig)) return;
    let cancelled = false;
    fetchProxyCatalog(workerConfig, false)
      .then(({ raw, fromCache }) => {
        if (cancelled) return;
        const parsed = parseProxyCatalogResponse(raw);
        if (parsed.length > 0) {
          handleModelsSynced(parsed, fromCache);
        }
      })
      .catch(() => {
        // Silent initial boot attempt
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleConnectWithPassword = async (password: string) => {
    const nextConfig: WorkerConfig = {
      ...workerConfig,
      appSecret: password,
    };
    handleSaveWorkerConfig(nextConfig);
    setConnecting(true);
    setConnectionError(null);
    setSyncNotice(null);

    try {
      const { raw } = await fetchProxyCatalog(nextConfig, true);
      const parsed = parseProxyCatalogResponse(raw);
      handleModelsSynced(parsed, false);
    } catch (err) {
      setConnectionError(
        err instanceof Error ? err.message : 'Erreur de connexion au worker.'
      );
    } finally {
      setConnecting(false);
    }
  };

  const handleQuickSync = async () => {
    setSyncNotice(null);
    setConnecting(true);
    setConnectionError(null);
    try {
      const { raw } = await fetchProxyCatalog(workerConfig, true);
      const parsed = parseProxyCatalogResponse(raw);
      handleModelsSynced(parsed, false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur de synchronisation.';
      setConnectionError(msg);
      setSyncNotice({
        ok: false,
        text: msg,
      });
    } finally {
      setConnecting(false);
    }
  };

  const handleSelectModel = (model: GeminiModelEntry) => {
    setSelectedModelKey(getModelKey(model));
    setActiveInterface(model.primaryInterface);
    setTopView('studio');
    setMobileMenuOpen(false);
    mainRef.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  };

  const handleExportHtml = () => {
    const html = buildStandaloneHtmlExport(workerConfig, models);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'routeur-ia-testeur.html';
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderAdaptedStudio = () => {
    const studioKey = `${getModelKey(selectedModel)}-${activeInterface}`;
    const recordUsage = () => handleRecordModelUsage(selectedModel);
    switch (activeInterface) {
      case 'voice':
        return (
          <VoiceStudio
            key={studioKey}
            model={selectedModel}
            workerConfig={workerConfig}
            onOpenConfig={() => setConfigOpen(true)}
            onRecordUsage={recordUsage}
          />
        );
      case 'live':
        return (
          <LiveStudio
            key={studioKey}
            model={selectedModel}
            workerConfig={workerConfig}
            onOpenConfig={() => setConfigOpen(true)}
            onRecordUsage={recordUsage}
          />
        );
      case 'image':
        return (
          <ImageStudio
            key={studioKey}
            model={selectedModel}
            workerConfig={workerConfig}
            onOpenConfig={() => setConfigOpen(true)}
            onRecordUsage={recordUsage}
          />
        );
      case 'video':
        return (
          <VideoStudio
            key={studioKey}
            model={selectedModel}
            workerConfig={workerConfig}
            onOpenConfig={() => setConfigOpen(true)}
            onRecordUsage={recordUsage}
          />
        );
      case 'music':
        return (
          <MusicStudio
            key={studioKey}
            model={selectedModel}
            workerConfig={workerConfig}
            onOpenConfig={() => setConfigOpen(true)}
            onRecordUsage={recordUsage}
          />
        );
      case '3d':
        return (
          <ThreeDStudio
            key={studioKey}
            model={selectedModel}
            workerConfig={workerConfig}
            onOpenConfig={() => setConfigOpen(true)}
            onRecordUsage={recordUsage}
          />
        );
      case 'other':
        return (
          <OtherStudio
            key={studioKey}
            model={selectedModel}
            workerConfig={workerConfig}
            onOpenConfig={() => setConfigOpen(true)}
            onRecordUsage={recordUsage}
          />
        );
      case 'chat':
      default:
        return (
          <ChatStudio
            key={studioKey}
            model={selectedModel}
            workerConfig={workerConfig}
            onOpenConfig={() => setConfigOpen(true)}
            onRecordUsage={recordUsage}
          />
        );
    }
  };

  const activeKey = getModelKey(selectedModel);
  const activeTestResult = testResults[activeKey];
  const isTestingActive = Boolean(testingKeys[activeKey]);
  const providerLabel = PROVIDER_LABELS[selectedModel.provider] ?? selectedModel.provider;
  const activeQuota = selectedModel.quota;
  const activeQuotaStats = activeQuota
    ? getQuotaUsageStats(quotaUsage, activeQuota.bucketKey)
    : null;
  const recommendedAlt = activeQuota?.recommendedAlternative
    ? models.find(
        (m) =>
          m.id === activeQuota.recommendedAlternative ||
          m.id.includes(activeQuota.recommendedAlternative!)
      )
    : undefined;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 lg:h-screen lg:overflow-hidden">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-8 border-b border-slate-200 bg-white px-4 lg:px-6">
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Afficher ou masquer la liste des modèles"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
          <a
            href="#studio"
            onClick={(e) => {
              e.preventDefault();
              setTopView('studio');
            }}
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Routeur IA Lab
          </a>
        </div>

        <nav
          aria-label="Navigation principale"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
        >
          <button
            type="button"
            onClick={() => setTopView('studio')}
            className={`transition-colors whitespace-nowrap shrink-0 hover:text-slate-900 ${
              topView === 'studio' ? 'text-slate-900 underline underline-offset-4' : ''
            }`}
          >
            Banc d’essai
          </button>
          <button
            type="button"
            onClick={() => setTopView('catalog')}
            className={`transition-colors whitespace-nowrap shrink-0 hover:text-slate-900 ${
              topView === 'catalog' ? 'text-slate-900 underline underline-offset-4' : ''
            }`}
          >
            Catalogue
          </button>
          <button
            type="button"
            onClick={handleQuickSync}
            className="transition-colors whitespace-nowrap shrink-0 hover:text-slate-900"
          >
            Synchroniser
          </button>
          <button
            type="button"
            onClick={handleExportHtml}
            className="transition-colors whitespace-nowrap shrink-0 hover:text-slate-900"
          >
            Exporter HTML
          </button>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setConfigOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Proxy Worker
          </button>
        </div>
      </header>

      <WorkerAuthBar
        config={workerConfig}
        syncedCount={syncedCount}
        connecting={connecting}
        connectionError={connectionError}
        onConnectWithPassword={handleConnectWithPassword}
      />

      {syncNotice && (
        <div
          className={`flex items-center justify-between border-b px-6 py-2 text-xs ${
            syncNotice.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <span>{syncNotice.text}</span>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            className="font-medium underline"
          >
            Masquer
          </button>
        </div>
      )}

      {topView === 'catalog' ? (
        <main className="flex-1 overflow-y-auto">
          <CatalogOverview
            models={filteredModels}
            totalCount={models.length}
            search={search}
            interfaceFilter={interfaceFilter}
            providerFilter={providerFilter}
            statusFilter={statusFilter}
            freeOnly={freeOnly}
            providerOptions={providerOptions}
            testResults={testResults}
            quotaUsage={quotaUsage}
            testingKeys={testingKeys}
            batchTesting={batchTesting}
            batchProgress={batchProgress}
            onOpenModel={handleSelectModel}
            onTestSingleModel={(m) => void handleTestSingleModel(m)}
            onChangeSearch={setSearch}
            onChangeInterfaceFilter={setInterfaceFilter}
            onChangeProviderFilter={setProviderFilter}
            onChangeStatusFilter={setStatusFilter}
            onToggleFreeOnly={setFreeOnly}
            onRunBatchTest={() => void handleRunBatchTest()}
            onStopBatchTest={handleStopBatchTest}
            onClearTestResults={handleClearTestResults}
          />
        </main>
      ) : (
        <div className="flex flex-1 min-h-0 lg:overflow-hidden">
          {/* Desktop Sidebar */}
          <div className="hidden lg:flex lg:h-full">
            <ModelSidebar
              models={filteredModels}
              totalCount={models.length}
              selectedModelKey={activeKey}
              search={search}
              interfaceFilter={interfaceFilter}
              providerFilter={providerFilter}
              statusFilter={statusFilter}
              freeOnly={freeOnly}
              providerOptions={providerOptions}
              testResults={testResults}
              batchTesting={batchTesting}
              batchProgress={batchProgress}
              onSelectModel={handleSelectModel}
              onChangeSearch={setSearch}
              onChangeInterfaceFilter={setInterfaceFilter}
              onChangeProviderFilter={setProviderFilter}
              onChangeStatusFilter={setStatusFilter}
              onToggleFreeOnly={setFreeOnly}
              onRunBatchTest={() => void handleRunBatchTest()}
              onStopBatchTest={handleStopBatchTest}
              onClearTestResults={handleClearTestResults}
            />
          </div>

          <main ref={mainRef} className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
            <div className="mx-auto max-w-4xl">
              {/* Model Summary Header */}
              <div className="mb-6 border-b border-slate-200 pb-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-900 text-balance">
                      {selectedModel.name}
                    </h1>
                    <p className="mt-1 text-sm text-slate-600">
                      {selectedModel.description}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isTestingActive}
                    onClick={() => void handleTestSingleModel(selectedModel)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-medium text-blue-800 transition-colors hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {isTestingActive ? 'Test en cours...' : 'Tester ce modèle'}
                  </button>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                  <span className="font-medium text-slate-800">{providerLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-600">{selectedModel.id}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-medium ${
                      selectedModel.freeTier === 'free'
                        ? 'text-emerald-700'
                        : selectedModel.freeTier === 'limited'
                          ? 'text-amber-700'
                          : 'text-red-700'
                    }`}
                  >
                    {activeQuota ? activeQuota.label : FREE_TIER_LABELS[selectedModel.freeTier]}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-700">{selectedModel.proxyRoute}</span>
                  {selectedModel.inputTokenLimit && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {Math.round(selectedModel.inputTokenLimit / 1024)}k tokens
                      </span>
                    </>
                  )}
                </div>

                {activeQuota && (
                  <div
                    className={`mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3.5 py-2 text-xs ${
                      activeQuota.status === 'zero'
                        ? 'border-red-200 bg-red-50 text-red-900'
                        : activeQuota.status === 'scarce'
                          ? 'border-amber-200 bg-amber-50 text-amber-900'
                          : 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-semibold">Quota AI Studio :</span>
                      <span>{activeQuota.detail}</span>
                      {activeQuotaStats && activeQuota.status !== 'zero' && (
                        <span className="font-mono text-[11px] opacity-90 tabular-nums">
                          · Session : {activeQuotaStats.rpdUsed}
                          {typeof activeQuota.rpd === 'number' ? `/${activeQuota.rpd}` : ''} auj.
                          {typeof activeQuota.rpm === 'number'
                            ? ` (${activeQuotaStats.rpmUsed}/${activeQuota.rpm} rpm)`
                            : ''}
                        </span>
                      )}
                    </div>
                    {recommendedAlt && (
                      <button
                        type="button"
                        onClick={() => handleSelectModel(recommendedAlt)}
                        className="rounded-md border border-current/25 bg-white/80 px-2.5 py-1 text-xs font-medium hover:bg-white whitespace-nowrap"
                      >
                        Passer sur {recommendedAlt.name}
                      </button>
                    )}
                  </div>
                )}

                {activeTestResult && (
                  <div
                    className={`mt-3 flex items-start gap-2 rounded-lg border px-3.5 py-2 text-xs ${
                      activeTestResult.status === 'ok'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : activeTestResult.status === 'quota'
                          ? 'border-amber-200 bg-amber-50 text-amber-900'
                          : activeTestResult.status === 'unsupported'
                            ? 'border-slate-200 bg-slate-100 text-slate-700'
                            : 'border-red-200 bg-red-50 text-red-900'
                    }`}
                  >
                    {activeTestResult.status === 'ok' ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    )}
                    <div className="flex-1">
                      <span className="font-semibold">
                        {activeTestResult.status === 'ok'
                          ? 'Test réussi'
                          : activeTestResult.status === '404'
                            ? 'Introuvable (404)'
                            : activeTestResult.status === 'quota'
                              ? 'Quota / Limite atteinte'
                              : activeTestResult.status === 'auth'
                                ? 'Authentification requise'
                                : activeTestResult.status === 'unsupported'
                                  ? 'Test interactif requis'
                                  : 'Échec du test'}
                      </span>{' '}
                      <span>— {activeTestResult.message}</span>
                      {activeTestResult.resolvedModel && (
                        <span className="ml-2 font-mono text-[11px]">
                          (modèle résolu : {activeTestResult.resolvedModel})
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Adapted Interface Switcher */}
                {selectedModel.compatibleInterfaces.length > 1 && (
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-slate-500">
                      Interface adaptée :
                    </span>
                    <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
                      {selectedModel.compatibleInterfaces.map((kind) => {
                        const active = activeInterface === kind;
                        return (
                          <button
                            key={kind}
                            type="button"
                            onClick={() => setActiveInterface(kind)}
                            className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                              active
                                ? 'bg-white text-slate-900 shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {INTERFACE_LABELS[kind]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {renderAdaptedStudio()}
            </div>
          </main>
        </div>
      )}

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 top-14 z-40 flex lg:hidden">
          <div className="flex w-80 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="grid grid-cols-2 gap-1.5 border-b border-slate-200 p-3 md:hidden">
              <button
                type="button"
                onClick={() => {
                  setTopView('studio');
                  setMobileMenuOpen(false);
                }}
                className={`rounded-lg border px-2.5 py-2 text-xs font-medium ${
                  topView === 'studio'
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 text-slate-700'
                }`}
              >
                Banc d’essai
              </button>
              <button
                type="button"
                onClick={() => {
                  setTopView('catalog');
                  setMobileMenuOpen(false);
                }}
                className={`rounded-lg border px-2.5 py-2 text-xs font-medium ${
                  topView === 'catalog'
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 text-slate-700'
                }`}
              >
                Catalogue
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void handleQuickSync();
                }}
                className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-700"
              >
                Synchroniser
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleExportHtml();
                }}
                className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-700"
              >
                Exporter HTML
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden">
              <ModelSidebar
                models={filteredModels}
                totalCount={models.length}
                selectedModelKey={activeKey}
                search={search}
                interfaceFilter={interfaceFilter}
                providerFilter={providerFilter}
                statusFilter={statusFilter}
                freeOnly={freeOnly}
                providerOptions={providerOptions}
                testResults={testResults}
                batchTesting={batchTesting}
                batchProgress={batchProgress}
                onSelectModel={handleSelectModel}
                onChangeSearch={setSearch}
                onChangeInterfaceFilter={setInterfaceFilter}
                onChangeProviderFilter={setProviderFilter}
                onChangeStatusFilter={setStatusFilter}
                onToggleFreeOnly={setFreeOnly}
                onRunBatchTest={() => void handleRunBatchTest()}
                onStopBatchTest={handleStopBatchTest}
                onClearTestResults={handleClearTestResults}
              />
            </div>
          </div>
          <button
            type="button"
            aria-label="Fermer le menu"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-slate-900/30"
          />
        </div>
      )}

      <WorkerConfigModal
        isOpen={configOpen}
        config={workerConfig}
        syncedCount={syncedCount}
        onClose={() => setConfigOpen(false)}
        onSaveConfig={handleSaveWorkerConfig}
        onModelsSynced={handleModelsSynced}
      />
    </div>
  );
}
