import { useState, useRef, type FormEvent, type ChangeEvent } from 'react';
import { Send, Paperclip, Trash2, X, Copy, Check } from 'lucide-react';
import type { GeminiModelEntry } from '../utils/modelCatalog';
import { resolveApiModelId } from '../utils/modelCatalog';
import {
  workerStreamProxyText,
  workerRequestJson,
  extractUniversalText,
  type WorkerCallMeta,
  type WorkerConfig,
  WorkerRequestError,
} from '../utils/workerClient';
import { WorkerTracePanel } from './WorkerTracePanel';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  attachmentName?: string;
}

interface ChatStudioProps {
  model: GeminiModelEntry;
  workerConfig: WorkerConfig;
  onOpenConfig: () => void;
  onRecordUsage?: () => void;
}

export function ChatStudio({ model, workerConfig, onOpenConfig, onRecordUsage }: ChatStudioProps) {
  const apiModelId = resolveApiModelId(model);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState(model.defaultPrompt);
  const [systemInstruction, setSystemInstruction] = useState('');
  const [useStreaming, setUseStreaming] = useState(true);
  const [jsonMode, setJsonMode] = useState(false);
  const [attachment, setAttachment] = useState<{
    name: string;
    mimeType: string;
    base64: string;
    dataUrl: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [meta, setMeta] = useState<WorkerCallMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rawResponse, setRawResponse] = useState<unknown>(undefined);
  const [lastPayload, setLastPayload] = useState<unknown>(undefined);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const base64 = result.split(',')[1] ?? '';
      setAttachment({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64,
        dataUrl: result,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if ((!trimmed && !attachment) || loading) return;

    setError(null);
    setLoading(true);

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed || '(Pièce jointe)',
      attachmentName: attachment?.name,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');

    const currentAttachment = attachment;
    setAttachment(null);

    let endpointPath = model.proxyRoute || '/proxy/gemini-text';
    let payload: Record<string, unknown>;

    if (model.endpointKind === 'openai-chat') {
      endpointPath = model.proxyRoute || `/proxy/${model.provider}`;
      const oaMessages: Array<{ role: string; content: unknown }> = [];
      if (systemInstruction.trim()) {
        oaMessages.push({ role: 'system', content: systemInstruction.trim() });
      }
      nextHistory.forEach((m, idx) => {
        const oaRole = m.role === 'model' ? 'assistant' : 'user';
        if (idx === nextHistory.length - 1 && currentAttachment?.mimeType.startsWith('image/')) {
          oaMessages.push({
            role: 'user',
            content: [
              { type: 'text', text: trimmed || 'Analyse cette image.' },
              { type: 'image_url', image_url: { url: currentAttachment.dataUrl } },
            ],
          });
        } else {
          oaMessages.push({ role: oaRole, content: m.text });
        }
      });

      payload = {
        model: apiModelId,
        messages: oaMessages,
        stream: useStreaming,
      };
      if (jsonMode) {
        payload.response_format = { type: 'json_object' };
      }
    } else if (model.endpointKind === 'claude') {
      endpointPath = '/proxy/claude';
      payload = {
        model: apiModelId === 'claude-auto' ? 'auto' : apiModelId,
        max_tokens: 2048,
        stream: useStreaming,
        messages: nextHistory.map((m) => ({
          role: m.role === 'model' ? 'assistant' : 'user',
          content: m.text,
        })),
      };
      if (systemInstruction.trim()) {
        payload.system = systemInstruction.trim();
      }
    } else {
      // Gemini via POST /proxy/gemini-text with __model
      endpointPath = '/proxy/gemini-text';
      const currentParts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [];
      if (currentAttachment) {
        currentParts.push({
          inlineData: {
            mimeType: currentAttachment.mimeType,
            data: currentAttachment.base64,
          },
        });
      }
      if (trimmed) {
        currentParts.push({ text: trimmed });
      }

      const contents = nextHistory.map((m, idx) => {
        if (idx === nextHistory.length - 1) {
          return { role: 'user', parts: currentParts };
        }
        return { role: m.role, parts: [{ text: m.text }] };
      });

      payload = {
        __model: apiModelId,
        contents,
      };
      if (systemInstruction.trim()) {
        payload.systemInstruction = { parts: [{ text: systemInstruction.trim() }] };
      }
      if (jsonMode) {
        payload.generationConfig = { responseMimeType: 'application/json' };
      }
    }

    setLastPayload(payload);
    onRecordUsage?.();

    const modelMsgId = `m-${Date.now() + 1}`;

    try {
      if (useStreaming) {
        setMessages((prev) => [...prev, { id: modelMsgId, role: 'model', text: '' }]);
        const res = await workerStreamProxyText(workerConfig, endpointPath, payload, {
          onMeta: (m) => setMeta(m),
          onChunkText: (delta) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === modelMsgId ? { ...m, text: m.text + delta } : m
              )
            );
          },
        });
        setMeta(res.meta);
        setRawResponse(res.rawResponse ?? { text: res.fullText });
      } else {
        const { data, meta: callMeta } = await workerRequestJson(
          workerConfig,
          endpointPath,
          { method: 'POST', body: payload }
        );
        setMeta(callMeta);
        setRawResponse(data);
        const text = extractUniversalText(data) || '(Réponse vide)';
        setMessages((prev) => [...prev, { id: modelMsgId, role: 'model', text }]);
      }
    } catch (err) {
      if (useStreaming) {
        setMessages((prev) => prev.filter((m) => m.id !== modelMsgId));
      }
      if (err instanceof WorkerRequestError) {
        setMeta(err.meta);
        setRawResponse(err.rawBody);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Erreur réseau inconnue.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  return (
    <div className="flex flex-col">
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="chat-system-instruction"
            className="block text-xs font-medium text-slate-700"
          >
            Instruction système (optionnel)
          </label>
          <input
            id="chat-system-instruction"
            type="text"
            value={systemInstruction}
            onChange={(e) => setSystemInstruction(e.target.value)}
            placeholder="Ex : Réponds de façon concise avec des exemples concrets."
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 pb-1.5">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={useStreaming}
                onChange={(e) => setUseStreaming(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              Streaming SSE
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={jsonMode}
                onChange={(e) => setJsonMode(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              Sortie JSON
            </label>
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setError(null);
                setMeta(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Effacer le fil
            </button>
          )}
        </div>
      </div>

      <div className="min-h-[320px] max-h-[460px] overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center text-center">
            <p className="text-sm font-medium text-slate-800">
              Prêt à converser avec {model.name}
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              Route worker : <code className="font-mono text-slate-700">{model.proxyRoute}</code>
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {[
                'Écris un script bash pour tester un worker HTTP.',
                'Compare JSON Schema et YAML en 3 critères.',
                'Donne 3 cas d’usage du modèle en français.',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setInput(sample)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div className="mb-1 flex items-center gap-2 text-[11px] text-slate-500">
                <span>{msg.role === 'user' ? 'Vous' : model.name}</span>
                {msg.attachmentName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{msg.attachmentName}</span>
                  </>
                )}
              </div>
              <div
                className={`group relative max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-900'
                }`}
              >
                {msg.text || (loading ? 'Génération en cours...' : '')}
                {msg.role === 'model' && msg.text && (
                  <button
                    type="button"
                    onClick={() => handleCopy(msg.id, msg.text)}
                    aria-label="Copier la réponse"
                    className="mt-2 inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900"
                  >
                    {copiedId === msg.id ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedId === msg.id ? 'Copié' : 'Copier'}
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <form onSubmit={handleSend} className="mt-3 space-y-2">
        {attachment && (
          <div className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs text-blue-900">
            <span className="truncate font-mono">
              Pièce jointe : {attachment.name} ({attachment.mimeType})
            </span>
            <button
              type="button"
              onClick={() => setAttachment(null)}
              aria-label="Retirer la pièce jointe"
              className="ml-2 rounded p-0.5 hover:bg-blue-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="flex gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,audio/*,text/*,application/pdf"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Joindre un fichier multimodal"
            title="Joindre une image, un audio ou un PDF"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
          >
            <Paperclip className="h-4 w-4" />
          </button>

          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSend(e);
              }
            }}
            placeholder="Saisissez votre message (Entrée pour envoyer, Maj+Entrée pour nouvelle ligne)..."
            aria-label="Message à envoyer au modèle"
            className="flex-1 resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />

          <button
            type="submit"
            disabled={loading || (!input.trim() && !attachment)}
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
          >
            <Send className="h-4 w-4" />
            {loading ? 'Envoi...' : 'Envoyer'}
          </button>
        </div>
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
