import { useState, useRef, useEffect, useCallback, type FormEvent } from 'react';
import {
  Radio,
  Mic,
  MicOff,
  Send,
  Plug,
  Unplug,
  Copy,
  Check,
  Volume2,
  Code2,
  AlertTriangle,
} from 'lucide-react';
import type { GeminiModelEntry } from '../utils/modelCatalog';
import { resolveApiModelId } from '../utils/modelCatalog';
import {
  buildLiveSetupMessage,
  buildLiveWebSocketUrl,
  computeRmsLevel,
  downsampleFloat32ToInt16Pcm,
  int16PcmToBase64,
  parseLiveServerMessage,
  pcm16Base64ToFloat32,
  WORKER_LIVE_WS_SNIPPET,
  type LiveConnectionMode,
  type LiveModality,
} from '../utils/liveAudio';
import { proxyActive, type WorkerConfig } from '../utils/workerClient';

interface LiveStudioProps {
  model: GeminiModelEntry;
  workerConfig: WorkerConfig;
  onOpenConfig: () => void;
  onRecordUsage?: () => void;
}

interface LiveLogEntry {
  id: string;
  role: 'user-text' | 'input-transcript' | 'output-transcript' | 'model-text' | 'system' | 'error';
  text: string;
  timestamp: string;
}

const VOICE_OPTIONS = ['Aoede', 'Puck', 'Charon', 'Kore', 'Fenrir'];

function formatTime(): string {
  return new Date().toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function getDefaultInstruction(model: GeminiModelEntry, modality: LiveModality): string {
  const lower = model.id.toLowerCase();
  if (lower.includes('translate')) {
    return 'Tu es un interprète temps réel. Traduis fidèlement en anglais (ou en français si la source est anglaise) tout ce que tu reçois.';
  }
  if (lower.includes('transcribe')) {
    return 'Tu es un moteur de transcription en direct. Transcris avec précision et ponctuation sans commenter.';
  }
  if (modality === 'TEXT') {
    return 'Réponds de façon concise en français dans cette session Live temps réel.';
  }
  return 'Tu es un assistant vocal temps réel. Réponds naturellement et brièvement en français.';
}

export function LiveStudio({
  model,
  workerConfig,
  onOpenConfig,
  onRecordUsage,
}: LiveStudioProps) {
  const apiModelId = resolveApiModelId(model);
  const initialModality: LiveModality = model.liveModalityHint ?? 'AUDIO';

  const [connectionMode, setConnectionMode] = useState<LiveConnectionMode>('worker');
  const [directApiKey, setDirectApiKey] = useState('');
  const [modality, setModality] = useState<LiveModality>(initialModality);
  const [voiceName, setVoiceName] = useState('Aoede');
  const [systemInstruction, setSystemInstruction] = useState(() =>
    getDefaultInstruction(model, initialModality)
  );
  const [textInput, setTextInput] = useState(model.defaultPrompt || '');

  const [wsStatus, setWsStatus] = useState<'disconnected' | 'connecting' | 'connected'>(
    'disconnected'
  );
  const [setupReady, setSetupReady] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [vuLevel, setVuLevel] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [logs, setLogs] = useState<LiveLogEntry[]>([]);
  const [wsError, setWsError] = useState<string | null>(null);
  const [showWorkerGuide, setShowWorkerGuide] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const playCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const logCounterRef = useRef(0);

  const appendLog = useCallback(
    (role: LiveLogEntry['role'], text: string) => {
      if (!text.trim()) return;
      logCounterRef.current += 1;
      const entry: LiveLogEntry = {
        id: `${Date.now()}-${logCounterRef.current}`,
        role,
        text: text.trim(),
        timestamp: formatTime(),
      };
      setLogs((prev) => [...prev.slice(-80), entry]);
    },
    []
  );

  const flushPlaybackQueue = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    }
    activeSourcesRef.current.clear();
    if (playCtxRef.current) {
      nextPlayTimeRef.current = playCtxRef.current.currentTime;
    } else {
      nextPlayTimeRef.current = 0;
    }
    setSpeaking(false);
  }, []);

  const schedulePcmPlayback = useCallback((base64Data: string) => {
    const floatSamples = pcm16Base64ToFloat32(base64Data);
    if (floatSamples.length === 0) return;

    if (!playCtxRef.current || playCtxRef.current.state === 'closed') {
      playCtxRef.current = new AudioContext({ sampleRate: 24000 });
      nextPlayTimeRef.current = playCtxRef.current.currentTime;
    }
    const ctx = playCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const buffer = ctx.createBuffer(1, floatSamples.length, 24000);
    buffer.getChannelData(0).set(floatSamples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const startTime = Math.max(ctx.currentTime, nextPlayTimeRef.current);
    source.start(startTime);
    nextPlayTimeRef.current = startTime + buffer.duration;
    activeSourcesRef.current.add(source);
    setSpeaking(true);

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setSpeaking(false);
      }
    };
  }, []);

  const stopMicrophone = useCallback(() => {
    if (micProcessorRef.current) {
      try {
        micProcessorRef.current.disconnect();
      } catch {
        // ignore
      }
      micProcessorRef.current.onaudioprocess = null;
      micProcessorRef.current = null;
    }
    if (micCtxRef.current) {
      void micCtxRef.current.close().catch(() => {});
      micCtxRef.current = null;
    }
    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }
    setMicActive(false);
    setVuLevel(0);
  }, []);

  const disconnectLive = useCallback(() => {
    stopMicrophone();
    flushPlaybackQueue();
    if (wsRef.current) {
      try {
        wsRef.current.close(1000, 'Session terminée');
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    if (playCtxRef.current) {
      void playCtxRef.current.close().catch(() => {});
      playCtxRef.current = null;
    }
    setWsStatus('disconnected');
    setSetupReady(false);
  }, [flushPlaybackQueue, stopMicrophone]);

  useEffect(() => {
    return () => {
      disconnectLive();
    };
  }, [disconnectLive]);

  const handleConnect = () => {
    if (wsStatus !== 'disconnected') return;
    setWsError(null);

    if (connectionMode === 'worker' && !proxyActive(workerConfig)) {
      setWsError(
        'Renseignez le mot de passe X-App-Secret dans la barre supérieure avant de vous connecter via le Worker.'
      );
      return;
    }
    if (connectionMode === 'direct' && !directApiKey.trim()) {
      setWsError('Saisissez une clé API Google AI Studio pour la connexion WebSocket directe.');
      return;
    }

    const wsUrl = buildLiveWebSocketUrl({
      mode: connectionMode,
      workerConfig,
      directApiKey,
    });

    setWsStatus('connecting');
    setSetupReady(false);
    onRecordUsage?.();

    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl);
    } catch (err) {
      setWsStatus('disconnected');
      setWsError(err instanceof Error ? err.message : 'Impossible d’ouvrir le WebSocket.');
      return;
    }

    wsRef.current = ws;

    ws.onopen = () => {
      setWsStatus('connected');
      appendLog(
        'system',
        `WebSocket connecté (${connectionMode === 'worker' ? 'Worker' : 'Direct AI Studio'}) — initialisation de ${apiModelId}...`
      );
      const setupMsg = buildLiveSetupMessage({
        modelId: apiModelId,
        modality,
        voiceName: modality === 'AUDIO' ? voiceName : undefined,
        systemInstruction,
        enableInputTranscription: true,
        enableOutputTranscription: modality === 'AUDIO',
      });
      ws.send(JSON.stringify(setupMsg));
    };

    ws.onmessage = async (event) => {
      let rawText = '';
      if (typeof event.data === 'string') {
        rawText = event.data;
      } else if (event.data instanceof Blob) {
        rawText = await event.data.text();
      } else if (event.data instanceof ArrayBuffer) {
        rawText = new TextDecoder().decode(event.data);
      }

      const parsed = parseLiveServerMessage(rawText);

      if (parsed.errorMessage) {
        setWsError(parsed.errorMessage);
        appendLog('error', parsed.errorMessage);
      }
      if (parsed.setupComplete) {
        setSetupReady(true);
        appendLog('system', `Session Live prête (${modality}). Parlez au micro ou écrivez un message.`);
      }
      if (parsed.interrupted) {
        flushPlaybackQueue();
        appendLog('system', 'Réponse interrompue par votre prise de parole.');
      }
      if (parsed.inputTranscript) {
        appendLog('input-transcript', parsed.inputTranscript);
      }
      if (parsed.outputTranscript) {
        appendLog('output-transcript', parsed.outputTranscript);
      }
      for (const txt of parsed.textParts) {
        appendLog('model-text', txt);
      }
      for (const chunk of parsed.audioChunks) {
        schedulePcmPlayback(chunk.data);
      }
    };

    ws.onerror = () => {
      const workerHint =
        connectionMode === 'worker'
          ? 'La route WebSocket /proxy/gemini-live n’est peut-être pas encore ajoutée à votre Worker Cloudflare (voir le guide ci-dessous), ou le secret est refusé.'
          : 'Erreur WebSocket directe vers Google AI Studio. Vérifiez votre clé API et le nom du modèle.';
      setWsError(workerHint);
      if (connectionMode === 'worker') {
        setShowWorkerGuide(true);
      }
    };

    ws.onclose = (ev) => {
      stopMicrophone();
      flushPlaybackQueue();
      wsRef.current = null;
      setWsStatus('disconnected');
      setSetupReady(false);
      if (ev.code !== 1000) {
        appendLog(
          'error',
          `Connexion fermée (code ${ev.code}${ev.reason ? ` — ${ev.reason}` : ''}).`
        );
        if (connectionMode === 'worker') {
          setShowWorkerGuide(true);
        }
      } else {
        appendLog('system', 'Session Live fermée.');
      }
    };
  };

  const handleToggleMic = async () => {
    if (micActive) {
      stopMicrophone();
      return;
    }

    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setWsError('Connectez d’abord la session WebSocket avant d’activer le micro.');
      return;
    }

    setWsError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micStreamRef.current = stream;

      const ctx = new AudioContext();
      micCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      micProcessorRef.current = processor;

      processor.onaudioprocess = (ev) => {
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
        const input = ev.inputBuffer.getChannelData(0);
        setVuLevel(computeRmsLevel(input));
        const pcm16 = downsampleFloat32ToInt16Pcm(input, ctx.sampleRate, 16000);
        if (pcm16.length === 0) return;
        const base64 = int16PcmToBase64(pcm16);
        wsRef.current.send(
          JSON.stringify({
            realtimeInput: {
              mediaChunks: [
                {
                  mimeType: 'audio/pcm;rate=16000',
                  data: base64,
                },
              ],
            },
          })
        );
      };

      // Connect through muted gain so ScriptProcessor runs without echo feedback
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);
      setMicActive(true);
      appendLog('system', 'Micro actif (streaming PCM 16 kHz mono).');
    } catch (err) {
      stopMicrophone();
      setWsError(
        err instanceof Error
          ? `Accès micro refusé : ${err.message}`
          : 'Impossible d’accéder au microphone.'
      );
    }
  };

  const handleSendText = (e: FormEvent) => {
    e.preventDefault();
    const content = textInput.trim();
    if (!content) return;
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setWsError('Ouvrez d’abord la connexion WebSocket.');
      return;
    }

    onRecordUsage?.();
    wsRef.current.send(
      JSON.stringify({
        clientContent: {
          turns: [{ role: 'user', parts: [{ text: content }] }],
          turnComplete: true,
        },
      })
    );
    appendLog('user-text', content);
    setTextInput('');
  };

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(WORKER_LIVE_WS_SNIPPET);
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const resolvedWsPreview = buildLiveWebSocketUrl({
    mode: connectionMode,
    workerConfig: { ...workerConfig, appSecret: workerConfig.appSecret ? '••••••' : '' },
    directApiKey: directApiKey ? '••••••' : '',
  });

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <Radio
              className={`h-5 w-5 ${
                wsStatus === 'connected'
                  ? 'text-emerald-600'
                  : wsStatus === 'connecting'
                    ? 'text-amber-600'
                    : 'text-slate-500'
              }`}
            />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Studio API Live (WebSocket temps réel)
              </h2>
              <p className="text-xs text-slate-500">
                Pipeline bidirectionnel PCM 16 kHz (micro) / 24 kHz (haut-parleurs) avec interruption vocale.
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium ${
              wsStatus === 'connected' && setupReady
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : wsStatus === 'connected'
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : wsStatus === 'connecting'
                    ? 'border-blue-200 bg-blue-50 text-blue-800'
                    : 'border-slate-200 bg-slate-50 text-slate-600'
            }`}
          >
            {wsStatus === 'connected' && setupReady
              ? 'Session active'
              : wsStatus === 'connected'
                ? 'Négociation setup...'
                : wsStatus === 'connecting'
                  ? 'Connexion WS...'
                  : 'Déconnecté'}
          </span>
        </div>

        {/* Connection Mode & Modality */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">
              Mode de connexion WebSocket
            </span>
            <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                disabled={wsStatus !== 'disconnected'}
                onClick={() => setConnectionMode('worker')}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  connectionMode === 'worker'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                } disabled:opacity-60`}
              >
                Via Worker Cloudflare
              </button>
              <button
                type="button"
                disabled={wsStatus !== 'disconnected'}
                onClick={() => setConnectionMode('direct')}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  connectionMode === 'direct'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                } disabled:opacity-60`}
              >
                Direct Google AI Studio
              </button>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">
              Modalité de réponse (auto-adaptée au modèle)
            </span>
            <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                disabled={wsStatus !== 'disconnected'}
                onClick={() => setModality('AUDIO')}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  modality === 'AUDIO'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                } disabled:opacity-60`}
              >
                AUDIO (Dialogue vocal)
              </button>
              <button
                type="button"
                disabled={wsStatus !== 'disconnected'}
                onClick={() => setModality('TEXT')}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  modality === 'TEXT'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                } disabled:opacity-60`}
              >
                TEXT (Traduction / Transcribe)
              </button>
            </div>
          </div>
        </div>

        {connectionMode === 'direct' ? (
          <div>
            <label htmlFor="live-direct-key" className="block text-xs font-medium text-slate-700">
              Clé API Google AI Studio (session en mémoire uniquement, jamais enregistrée)
            </label>
            <input
              id="live-direct-key"
              type="password"
              disabled={wsStatus !== 'disconnected'}
              value={directApiKey}
              onChange={(e) => setDirectApiKey(e.target.value)}
              placeholder="AIza..."
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-50"
            />
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <span className="font-mono truncate">Endpoint : {resolvedWsPreview}</span>
            {!proxyActive(workerConfig) && (
              <button
                type="button"
                onClick={onOpenConfig}
                className="font-medium text-blue-700 underline shrink-0"
              >
                Configurer le mot de passe
              </button>
            )}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-[200px_1fr]">
          <div>
            <label htmlFor="live-voice" className="block text-xs font-medium text-slate-700">
              Voix de sortie {modality === 'TEXT' ? '(inactive en TEXT)' : ''}
            </label>
            <select
              id="live-voice"
              disabled={wsStatus !== 'disconnected' || modality === 'TEXT'}
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="live-system" className="block text-xs font-medium text-slate-700">
              Instruction système
            </label>
            <input
              id="live-system"
              type="text"
              disabled={wsStatus !== 'disconnected'}
              value={systemInstruction}
              onChange={(e) => setSystemInstruction(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
            />
          </div>
        </div>

        {/* Action Controls: Connect + Mic + VU Meter */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          {wsStatus === 'disconnected' ? (
            <button
              type="button"
              onClick={handleConnect}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap"
            >
              <Plug className="h-4 w-4" />
              Connecter Live (WS)
            </button>
          ) : (
            <button
              type="button"
              onClick={disconnectLive}
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700 whitespace-nowrap"
            >
              <Unplug className="h-4 w-4" />
              Déconnecter
            </button>
          )}

          <button
            type="button"
            disabled={wsStatus !== 'connected'}
            onClick={() => void handleToggleMic()}
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap disabled:opacity-50 ${
              micActive
                ? 'border-red-300 bg-red-50 text-red-800 hover:bg-red-100'
                : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
            }`}
          >
            {micActive ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            {micActive ? 'Couper le micro' : 'Activer le micro (16 kHz)'}
          </button>

          {/* Live VU Meter */}
          <div className="flex flex-1 min-w-[160px] items-center gap-2">
            <span className="text-[11px] font-medium text-slate-500">Micro</span>
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100 border border-slate-200">
              <div
                className="h-full bg-emerald-500 transition-all duration-75"
                style={{ width: `${Math.round(vuLevel * 100)}%` }}
              />
            </div>
            {speaking && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700">
                <Volume2 className="h-3.5 w-3.5" />
                Audio 24 kHz
              </span>
            )}
          </div>
        </div>

        {wsError && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>{wsError}</span>
          </div>
        )}
      </div>

      {/* Live Transcript & Chat Input */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            Flux temps réel (transcriptions & messages)
          </h3>
          {logs.length > 0 && (
            <button
              type="button"
              onClick={() => setLogs([])}
              className="text-xs text-slate-500 hover:text-slate-900"
            >
              Effacer le journal
            </button>
          )}
        </div>

        <div className="min-h-[180px] max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
          {logs.length === 0 ? (
            <p className="text-xs text-slate-500">
              Cliquez sur « Connecter Live (WS) », puis activez votre micro ou envoyez un message texte ci-dessous.
            </p>
          ) : (
            logs.map((entry) => {
              const badge =
                entry.role === 'input-transcript'
                  ? 'Micro (transcription)'
                  : entry.role === 'output-transcript'
                    ? 'Audio modèle (transcription)'
                    : entry.role === 'model-text'
                      ? 'Modèle (texte)'
                      : entry.role === 'user-text'
                        ? 'Vous'
                        : entry.role === 'error'
                          ? 'Erreur'
                          : 'Système';

              const colorClass =
                entry.role === 'error'
                  ? 'border-red-200 bg-red-50 text-red-900'
                  : entry.role === 'user-text' || entry.role === 'input-transcript'
                    ? 'border-blue-200 bg-blue-50/70 text-slate-900'
                    : entry.role === 'system'
                      ? 'border-slate-200 bg-white text-slate-600'
                      : 'border-emerald-200 bg-emerald-50/60 text-slate-900';

              return (
                <div key={entry.id} className={`rounded-lg border px-3 py-2 text-xs ${colorClass}`}>
                  <div className="mb-0.5 flex items-center justify-between text-[11px] opacity-75">
                    <span className="font-semibold">{badge}</span>
                    <span className="font-mono tabular-nums">{entry.timestamp}</span>
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed">{entry.text}</p>
                </div>
              );
            })
          )}
        </div>

        <form onSubmit={handleSendText} className="flex gap-2">
          <input
            type="text"
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder="Envoyer un message texte (clientContent) pendant la session Live..."
            className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
          <button
            type="submit"
            disabled={wsStatus !== 'connected' || !textInput.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <Send className="h-3.5 w-3.5" />
            Envoyer
          </button>
        </form>
      </div>

      {/* Cloudflare Worker WebSocket Activation Guide */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowWorkerGuide((v) => !v)}
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 hover:text-blue-700"
          >
            <Code2 className="h-4 w-4 text-blue-600" />
            Comment activer le relais WebSocket /proxy/gemini-live sur votre Cloudflare Worker ?
          </button>
          <button
            type="button"
            onClick={() => void handleCopySnippet()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            {copiedSnippet ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedSnippet ? 'Code copié' : 'Copier le code Worker'}
          </button>
        </div>

        {showWorkerGuide && (
          <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
            <p className="text-xs text-slate-600">
              Votre Worker gère déjà les appels REST (<code className="font-mono">/proxy/gemini-text</code>), mais l’API Live nécessite un tunnel <code className="font-mono">WebSocketPair</code>. Ajoutez ce bloc dans votre Worker <code className="font-mono">routeur-ia-proxy</code> (vérifiez que votre secret s’appelle <code className="font-mono">env.APP_SECRET</code> et votre clé <code className="font-mono">env.GEMINI_KEY</code>) :
            </p>
            <pre className="max-h-64 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] text-slate-100">
              {WORKER_LIVE_WS_SNIPPET}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
