import { useState, useRef, useEffect, type FormEvent, type ChangeEvent } from 'react';
import { Mic, Square, Volume2, Upload, Download, Play } from 'lucide-react';
import type { GeminiModelEntry } from '../utils/modelCatalog';
import { resolveApiModelId } from '../utils/modelCatalog';
import { ensurePlayableAudioDataUrl } from '../utils/audioCodec';
import {
  workerRequestJson,
  workerRequestBinaryOrJson,
  extractUniversalText,
  extractInlineMediaParts,
  type WorkerCallMeta,
  type WorkerConfig,
  WorkerRequestError,
} from '../utils/workerClient';
import { WorkerTracePanel } from './WorkerTracePanel';

interface VoiceStudioProps {
  model: GeminiModelEntry;
  workerConfig: WorkerConfig;
  onOpenConfig: () => void;
  onRecordUsage?: () => void;
}

type VoiceMode = 'tts' | 'conversation' | 'transcribe';

const VOICES = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr', 'Aoede', 'Leda', 'Orus'];

export function VoiceStudio({ model, workerConfig, onOpenConfig, onRecordUsage }: VoiceStudioProps) {
  const apiModelId = resolveApiModelId(model);
  const isHume = model.endpointKind === 'hume-tts';
  const initialMode: VoiceMode =
    isHume || model.endpointKind === 'gemini-tts' || model.voiceModeHint === 'tts'
      ? 'tts'
      : model.voiceModeHint === 'stt' || model.id.toLowerCase().includes('transcribe') || model.id.toLowerCase().includes('whisper')
        ? 'transcribe'
        : 'conversation';

  const [mode, setMode] = useState<VoiceMode>(initialMode);
  const [ttsText, setTtsText] = useState(
    model.primaryInterface === 'voice'
      ? model.defaultPrompt
      : 'Bonjour ! Voici un test de voix générée via votre worker Cloudflare.'
  );
  const [voiceName, setVoiceName] = useState('Kore');
  const [stylePrompt, setStylePrompt] = useState('Ton clair, posé et naturel');
  const [generatedAudioUrl, setGeneratedAudioUrl] = useState<string | null>(null);
  const [generatedMime, setGeneratedMime] = useState<string>('audio/wav');

  // Recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordedAudio, setRecordedAudio] = useState<{
    url: string;
    base64: string;
    mimeType: string;
    name: string;
  } | null>(null);
  const [promptInstruction, setPromptInstruction] = useState(
    initialMode === 'transcribe'
      ? 'Transcris fidèlement cet enregistrement audio en français.'
      : 'Réponds naturellement en français à ce message vocal.'
  );
  const [autoSpeakReply, setAutoSpeakReply] = useState(true);
  const [transcriptResult, setTranscriptResult] = useState<string>('');

  const [loading, setLoading] = useState(false);
  const [meta, setMeta] = useState<WorkerCallMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rawResponse, setRawResponse] = useState<unknown>(undefined);
  const [lastPayload, setLastPayload] = useState<unknown>(undefined);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMode(
      model.endpointKind === 'hume-tts' ||
        model.endpointKind === 'gemini-tts' ||
        model.voiceModeHint === 'tts'
        ? 'tts'
        : model.voiceModeHint === 'stt' ||
            model.id.toLowerCase().includes('transcribe') ||
            model.id.toLowerCase().includes('whisper')
          ? 'transcribe'
          : 'conversation'
    );
  }, [model.id, model.endpointKind, model.voiceModeHint]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioCtxRef.current) void audioCtxRef.current.close();
    };
  }, []);

  const startRecording = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        const url = URL.createObjectURL(blob);
        const reader = new FileReader();
        reader.onload = () => {
          const b64 = String(reader.result ?? '').split(',')[1] ?? '';
          setRecordedAudio({
            url,
            base64: b64,
            mimeType: blob.type || 'audio/webm',
            name: 'capture-micro.webm',
          });
        };
        reader.readAsDataURL(blob);
      };

      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const drawWave = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        analyser.getByteTimeDomainData(dataArray);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#2563eb';
        ctx.beginPath();
        const sliceWidth = canvas.width / dataArray.length;
        let x = 0;
        for (let i = 0; i < dataArray.length; i++) {
          const v = dataArray[i] / 128.0;
          const y = (v * canvas.height) / 2;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          x += sliceWidth;
        }
        ctx.lineTo(canvas.width, canvas.height / 2);
        ctx.stroke();
        rafRef.current = requestAnimationFrame(drawWave);
      };
      drawWave();

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setError(
        'Accès au microphone refusé ou indisponible. Vous pouvez importer un fichier audio (.mp3, .wav, .webm).'
      );
    }
  };

  const stopRecording = () => {
    mediaRecorderRef.current?.stop();
    setIsRecording(false);
  };

  const handleUploadAudio = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const reader = new FileReader();
    reader.onload = () => {
      const b64 = String(reader.result ?? '').split(',')[1] ?? '';
      setRecordedAudio({
        url,
        base64: b64,
        mimeType: file.type || 'audio/mp3',
        name: file.name,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleGenerateTts = async (e: FormEvent) => {
    e.preventDefault();
    if (!ttsText.trim() || loading) return;

    setLoading(true);
    setError(null);
    setGeneratedAudioUrl(null);

    try {
      if (isHume) {
        const payload = {
          utterances: [
            {
              text: ttsText.trim(),
              description: stylePrompt.trim() || undefined,
            },
          ],
        };
        setLastPayload(payload);
        onRecordUsage?.();

        const res = await workerRequestBinaryOrJson(
          workerConfig,
          '/proxy/hume-tts',
          payload
        );
        setMeta(res.meta);
        setRawResponse(res.json ?? { kind: res.kind, mimeType: res.mimeType });

        if (res.dataUrl) {
          setGeneratedAudioUrl(res.dataUrl);
          setGeneratedMime(res.mimeType ?? 'audio/wav');
          return;
        }

        const jsonObj = (res.json ?? {}) as {
          generations?: Array<{ audio?: string }>;
          audio?: string;
        };
        const b64 = jsonObj.generations?.[0]?.audio ?? jsonObj.audio;
        if (!b64) {
          setError('Aucun flux audio retourné par /proxy/hume-tts.');
          return;
        }
        const playable = ensurePlayableAudioDataUrl(b64, 'audio/mp3');
        setGeneratedAudioUrl(playable.dataUrl);
        setGeneratedMime(playable.mimeType);
      } else {
        const ttsModel =
          model.endpointKind === 'gemini-tts' ? apiModelId : 'gemini-3.8-flash-tts';
        const payload = {
          __model: ttsModel,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: stylePrompt.trim()
                    ? `${stylePrompt.trim()} : ${ttsText.trim()}`
                    : ttsText.trim(),
                },
              ],
            },
          ],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        };
        setLastPayload(payload);
        onRecordUsage?.();

        const { data, meta: callMeta } = await workerRequestJson(
          workerConfig,
          '/proxy/gemini-text',
          { method: 'POST', body: payload }
        );
        setMeta(callMeta);
        setRawResponse(data);

        const mediaParts = extractInlineMediaParts(data);
        const audioPart =
          mediaParts.find((p) => p.mimeType.startsWith('audio/')) ?? mediaParts[0];
        if (!audioPart) {
          setError('Le modèle n’a pas retourné de flux audio dans sa réponse.');
          return;
        }
        const playable = ensurePlayableAudioDataUrl(audioPart.data, audioPart.mimeType);
        setGeneratedAudioUrl(playable.dataUrl);
        setGeneratedMime(playable.mimeType);
      }
    } catch (err) {
      if (err instanceof WorkerRequestError) {
        setMeta(err.meta);
        setRawResponse(err.rawBody);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Erreur lors de la synthèse vocale.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSendAudioToModel = async (e: FormEvent) => {
    e.preventDefault();
    if (!recordedAudio || loading) return;

    setLoading(true);
    setError(null);
    setTranscriptResult('');

    const payload = {
      __model: apiModelId === 'hume-tts' ? 'gemini-3.5-flash-lite' : apiModelId,
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: recordedAudio.mimeType,
                data: recordedAudio.base64,
              },
            },
            { text: promptInstruction.trim() || 'Analyse cet audio.' },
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

      const text = extractUniversalText(data);
      setTranscriptResult(text || '(Aucune sortie texte retournée)');

      if (mode === 'conversation' && autoSpeakReply && text && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'fr-FR';
        window.speechSynthesis.speak(utterance);
      }
    } catch (err) {
      if (err instanceof WorkerRequestError) {
        setMeta(err.meta);
        setRawResponse(err.rawBody);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Erreur lors du traitement audio.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        {(
          [
            { id: 'tts', label: isHume ? 'Synthèse vocale (Hume TTS)' : 'Synthèse vocale (TTS)' },
            { id: 'conversation', label: 'Discussion vocale' },
            { id: 'transcribe', label: 'Transcription audio' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMode(tab.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              mode === tab.id
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {mode === 'tts' ? (
        <form onSubmit={handleGenerateTts} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            {!isHume && (
              <div>
                <label htmlFor="tts-voice" className="block text-xs font-medium text-slate-700">
                  Voix prédéfinie (Gemini TTS)
                </label>
                <select
                  id="tts-voice"
                  value={voiceName}
                  onChange={(e) => setVoiceName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {VOICES.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className={isHume ? 'sm:col-span-2' : ''}>
              <label htmlFor="tts-style" className="block text-xs font-medium text-slate-700">
                Direction vocale / intonation
              </label>
              <input
                id="tts-style"
                type="text"
                value={stylePrompt}
                onChange={(e) => setStylePrompt(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="tts-text" className="block text-xs font-medium text-slate-700">
              Texte à vocaliser ({isHume ? '/proxy/hume-tts' : '/proxy/gemini-text'})
            </label>
            <textarea
              id="tts-text"
              rows={4}
              value={ttsText}
              onChange={(e) => setTtsText(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              Route utilisée : <code className="font-mono text-slate-700">{isHume ? '/proxy/hume-tts' : '/proxy/gemini-text'}</code>
            </span>
            <button
              type="submit"
              disabled={loading || !ttsText.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Volume2 className="h-4 w-4" />
              {loading ? 'Génération audio...' : 'Générer la voix'}
            </button>
          </div>

          {generatedAudioUrl && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3">
              <audio controls src={generatedAudioUrl} className="h-10 flex-1 min-w-[220px]" />
              <a
                href={generatedAudioUrl}
                download={`voix-${isHume ? 'hume' : voiceName.toLowerCase()}.${generatedMime.includes('mpeg') ? 'mp3' : 'wav'}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Télécharger
              </a>
            </div>
          )}
        </form>
      ) : (
        <form onSubmit={handleSendAudioToModel} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center gap-3">
            {!isRecording ? (
              <button
                type="button"
                onClick={startRecording}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
              >
                <Mic className="h-4 w-4" />
                Enregistrer au micro
              </button>
            ) : (
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-red-700 whitespace-nowrap"
              >
                <Square className="h-4 w-4" />
                Arrêter l’enregistrement
              </button>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              onChange={handleUploadAudio}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Upload className="h-4 w-4" />
              Importer un fichier audio
            </button>

            {mode === 'conversation' && (
              <label className="ml-auto flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={autoSpeakReply}
                  onChange={(e) => setAutoSpeakReply(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                Lire la réponse à voix haute
              </label>
            )}
          </div>

          <canvas
            ref={canvasRef}
            width={640}
            height={72}
            aria-label="Visualiseur audio du microphone"
            className="h-18 w-full rounded-lg border border-slate-200 bg-slate-50"
          />

          {recordedAudio && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs font-mono text-slate-700">
                {recordedAudio.name} ({recordedAudio.mimeType})
              </div>
              <audio controls src={recordedAudio.url} className="h-9 flex-1 min-w-[200px]" />
            </div>
          )}

          <div>
            <label htmlFor="voice-prompt-inst" className="block text-xs font-medium text-slate-700">
              Consigne envoyée avec l’audio (/proxy/gemini-text)
            </label>
            <input
              id="voice-prompt-inst"
              type="text"
              value={promptInstruction}
              onChange={(e) => setPromptInstruction(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={loading || !recordedAudio}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="h-4 w-4" />
              {loading ? 'Traitement...' : 'Envoyer l’audio au modèle'}
            </button>
          </div>

          {transcriptResult && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-900 whitespace-pre-wrap">
              {transcriptResult}
            </div>
          )}
        </form>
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
