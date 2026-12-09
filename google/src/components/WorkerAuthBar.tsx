import { useState, type FormEvent } from 'react';
import { Lock, Eye, EyeOff, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import type { WorkerConfig } from '../utils/workerClient';

interface WorkerAuthBarProps {
  config: WorkerConfig;
  syncedCount: number | null;
  connecting: boolean;
  connectionError: string | null;
  onConnectWithPassword: (password: string) => Promise<void>;
}

export function WorkerAuthBar({
  config,
  syncedCount,
  connecting,
  connectionError,
  onConnectWithPassword,
}: WorkerAuthBarProps) {
  const [password, setPassword] = useState(config.appSecret);
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await onConnectWithPassword(password);
  };

  return (
    <section
      aria-label="Authentification au worker Cloudflare"
      className="border-b border-slate-200 bg-slate-100/70 px-4 py-2.5 lg:px-6"
    >
      <form
        onSubmit={handleSubmit}
        className="mx-auto flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <label
            htmlFor="inline-worker-password"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 whitespace-nowrap"
          >
            <Lock className="h-3.5 w-3.5 text-slate-600" />
            Mot de passe du worker
          </label>

          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <input
              id="inline-worker-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Entrez le mot de passe (X-App-Secret)..."
              autoComplete="current-password"
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-3 pr-9 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={
                showPassword
                  ? 'Masquer le mot de passe du worker'
                  : 'Afficher le mot de passe du worker'
              }
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              {showPassword ? (
                <EyeOff className="h-3.5 w-3.5" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          <button
            type="submit"
            disabled={connecting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${connecting ? 'animate-spin' : ''}`} />
            {connecting ? 'Connexion...' : 'Envoyer et connecter'}
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {connectionError ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-red-700">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              {connectionError}
            </span>
          ) : syncedCount !== null ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              Connecté · {syncedCount} modèles synchronisés
            </span>
          ) : (
            <span className="text-slate-600">
              Worker :{' '}
              <span className="font-mono text-slate-800">
                {config.baseUrl.replace(/^https?:\/\//, '')}
              </span>
            </span>
          )}
        </div>
      </form>
    </section>
  );
}
