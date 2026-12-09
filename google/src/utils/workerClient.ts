import { uint8ArrayToBase64 } from './audioCodec';
import {
  getModelKey,
  resolveApiModelId,
  type GeminiModelEntry,
  type ModelTestResult,
  type ModelTestStatus,
} from './modelCatalog';
import { getBatchPacingDelayMs, resolveModelQuota } from './quotaProfile';

export const DEFAULT_WORKER_URL = 'https://routeur-ia-proxy.zacharybov.workers.dev';
export const PROXY_CATALOG_CACHE_KEY = 'routeur-ia-proxy-catalog';
export const PROXY_CATALOG_TTL_MS = 6 * 60 * 60 * 1000;

export interface WorkerConfig {
  baseUrl: string;
  appSecret: string;
}

export interface WorkerTraceHeaders {
  keySlot?: string;
  keyTried?: string;
  resolvedModel?: string;
  fallback?: string;
}

export interface WorkerCallMeta {
  status: number;
  latencyMs: number;
  endpointPath: string;
  headers: WorkerTraceHeaders;
}

export class WorkerRequestError extends Error {
  status: number;
  meta: WorkerCallMeta;
  rawBody: unknown;

  constructor(message: string, meta: WorkerCallMeta, rawBody?: unknown) {
    super(message);
    this.name = 'WorkerRequestError';
    this.status = meta.status;
    this.meta = meta;
    this.rawBody = rawBody;
  }
}

export function normalizeWorkerUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return DEFAULT_WORKER_URL;
  return trimmed.replace(/\/+$/, '');
}

export function proxyActive(config: WorkerConfig): boolean {
  return Boolean(config.baseUrl.trim() && config.appSecret.trim());
}

export function proxyTarget(config: WorkerConfig, providerOrPath: string): string {
  const base = normalizeWorkerUrl(config.baseUrl);
  if (providerOrPath.startsWith('/')) {
    return `${base}${providerOrPath}`;
  }
  return `${base}/proxy/${providerOrPath}`;
}

export function buildWorkerHeaders(
  appSecret: string,
  extra: Record<string, string> = {}
): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extra,
  };
  const secret = appSecret.trim();
  if (secret) {
    headers['X-App-Secret'] = secret;
  }
  return headers;
}

export function extractWorkerTraceHeaders(headers: Headers): WorkerTraceHeaders {
  const get = (name: string) =>
    headers.get(name) ?? headers.get(name.toLowerCase()) ?? undefined;
  return {
    keySlot: get('X-Key-Slot'),
    keyTried: get('X-Key-Tried'),
    resolvedModel: get('X-Resolved-Model') ?? get('x-resolved-model'),
    fallback: get('X-Fallback'),
  };
}

export function formatFriendlyWorkerError(
  status: number,
  rawBody: unknown,
  hasSecret: boolean
): string {
  const bodyObj =
    rawBody && typeof rawBody === 'object'
      ? (rawBody as { error?: unknown; message?: unknown; detail?: unknown })
      : null;

  let serverMessage = '';
  if (typeof bodyObj?.error === 'string') {
    serverMessage = bodyObj.error;
  } else if (
    bodyObj?.error &&
    typeof bodyObj.error === 'object' &&
    'message' in bodyObj.error &&
    typeof (bodyObj.error as { message?: unknown }).message === 'string'
  ) {
    serverMessage = (bodyObj.error as { message: string }).message;
  } else if (typeof bodyObj?.message === 'string') {
    serverMessage = bodyObj.message;
  } else if (typeof bodyObj?.detail === 'string') {
    serverMessage = bodyObj.detail;
  } else if (typeof rawBody === 'string' && rawBody.trim()) {
    serverMessage = rawBody.trim();
  }

  if (status === 401 || status === 403) {
    return hasSecret
      ? `Accès refusé par le worker (${status}${serverMessage ? ` : ${serverMessage}` : ''}). Vérifiez le mot de passe X-App-Secret.`
      : `Mot de passe requis (${status} : ${serverMessage || 'Non autorisé'}). Entrez votre mot de passe ci-dessus puis cliquez sur « Envoyer et connecter ».`;
  }
  if (status === 429) {
    return `Quota gratuit atteint ou limite de requêtes dépassée (429)${serverMessage ? ` : ${serverMessage}` : ''}.`;
  }
  if (status === 404) {
    return `Route ou modèle introuvable sur le worker (404)${serverMessage ? ` : ${serverMessage}` : ''}.`;
  }
  return `Erreur HTTP ${status}${serverMessage ? ` : ${serverMessage}` : ''}.`;
}

export async function workerRequestJson<T = unknown>(
  config: WorkerConfig,
  path: string,
  init: { method?: 'GET' | 'POST' | 'DELETE'; body?: unknown } = {}
): Promise<{ data: T; meta: WorkerCallMeta }> {
  const cleanPath = path.startsWith('/') ? path : `/proxy/${path}`;
  const fullUrl = proxyTarget(config, cleanPath);
  const method = init.method ?? 'GET';
  const startedAt = performance.now();

  const headers = buildWorkerHeaders(config.appSecret);
  if (method === 'GET') {
    delete headers['Content-Type'];
  }

  const response = await fetch(fullUrl, {
    method,
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });

  const latencyMs = Math.round(performance.now() - startedAt);
  const trace = extractWorkerTraceHeaders(response.headers);
  const meta: WorkerCallMeta = {
    status: response.status,
    latencyMs,
    endpointPath: cleanPath,
    headers: trace,
  };

  const text = await response.text();
  let parsed: unknown = text;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!response.ok) {
    throw new WorkerRequestError(
      formatFriendlyWorkerError(response.status, parsed, Boolean(config.appSecret.trim())),
      meta,
      parsed
    );
  }

  return { data: parsed as T, meta };
}

export interface BinaryOrJsonResult {
  kind: 'audio' | 'image' | 'json';
  dataUrl?: string;
  mimeType?: string;
  base64?: string;
  json?: unknown;
  meta: WorkerCallMeta;
}

export async function workerRequestBinaryOrJson(
  config: WorkerConfig,
  path: string,
  body: unknown
): Promise<BinaryOrJsonResult> {
  const cleanPath = path.startsWith('/') ? path : `/proxy/${path}`;
  const fullUrl = proxyTarget(config, cleanPath);
  const startedAt = performance.now();

  const response = await fetch(fullUrl, {
    method: 'POST',
    headers: buildWorkerHeaders(config.appSecret),
    body: JSON.stringify(body),
  });

  const latencyMs = Math.round(performance.now() - startedAt);
  const meta: WorkerCallMeta = {
    status: response.status,
    latencyMs,
    endpointPath: cleanPath,
    headers: extractWorkerTraceHeaders(response.headers),
  };

  const contentType = (response.headers.get('Content-Type') ?? '').toLowerCase();

  if (!response.ok) {
    const errText = await response.text();
    let parsed: unknown = errText;
    try {
      parsed = JSON.parse(errText);
    } catch {
      // keep raw
    }
    throw new WorkerRequestError(
      formatFriendlyWorkerError(response.status, parsed, Boolean(config.appSecret.trim())),
      meta,
      parsed
    );
  }

  if (
    contentType.startsWith('audio/') ||
    contentType.startsWith('image/') ||
    contentType.includes('octet-stream')
  ) {
    const buf = await response.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const base64 = uint8ArrayToBase64(bytes);
    const resolvedMime =
      contentType.includes('octet-stream') ? 'audio/wav' : contentType.split(';')[0];
    return {
      kind: resolvedMime.startsWith('image/') ? 'image' : 'audio',
      mimeType: resolvedMime,
      base64,
      dataUrl: `data:${resolvedMime};base64,${base64}`,
      meta,
    };
  }

  const text = await response.text();
  let json: unknown = text;
  try {
    json = JSON.parse(text);
  } catch {
    // keep text
  }
  return { kind: 'json', json, meta };
}

export function parseUniversalSseLine(line: string): {
  text: string;
  usageMetadata?: unknown;
} | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('data:')) return null;
  const jsonStr = trimmed.slice(5).trim();
  if (!jsonStr || jsonStr === '[DONE]') return null;

  try {
    const obj = JSON.parse(jsonStr) as Record<string, unknown>;

    // 1. OpenAI Chat Completions SSE: choices[0].delta.content
    const choices = obj.choices as
      | Array<{ delta?: { content?: string }; message?: { content?: string } }>
      | undefined;
    if (Array.isArray(choices) && choices.length > 0) {
      const deltaText = choices[0]?.delta?.content ?? choices[0]?.message?.content ?? '';
      return { text: deltaText, usageMetadata: obj.usage };
    }

    // 2. Gemini SSE: candidates[0].content.parts[].text
    const candidates = obj.candidates as
      | Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>
      | undefined;
    if (Array.isArray(candidates) && candidates.length > 0) {
      const parts = candidates[0]?.content?.parts ?? [];
      const text = parts
        .filter((p) => !p.thought && typeof p.text === 'string')
        .map((p) => p.text)
        .join('');
      return { text, usageMetadata: obj.usageMetadata };
    }

    // 3. Claude SSE: delta.text or content_block.text
    const delta = obj.delta as { text?: string } | undefined;
    if (typeof delta?.text === 'string') {
      return { text: delta.text };
    }
    const contentBlock = obj.content_block as { text?: string } | undefined;
    if (typeof contentBlock?.text === 'string') {
      return { text: contentBlock.text };
    }
    if (typeof obj.text === 'string') {
      return { text: obj.text };
    }

    return null;
  } catch {
    return null;
  }
}

export function extractUniversalText(data: unknown): string {
  if (!data || typeof data !== 'object') {
    return typeof data === 'string' ? data : '';
  }
  const obj = data as Record<string, unknown>;

  // OpenAI Chat Completions JSON
  const choices = obj.choices as
    | Array<{ message?: { content?: string }; text?: string }>
    | undefined;
  if (Array.isArray(choices) && choices.length > 0) {
    return choices[0]?.message?.content ?? choices[0]?.text ?? '';
  }

  // Claude JSON: content: [{ type: 'text', text: '...' }]
  const contentArr = obj.content as Array<{ type?: string; text?: string }> | undefined;
  if (Array.isArray(contentArr)) {
    return contentArr
      .filter((c) => typeof c.text === 'string')
      .map((c) => c.text)
      .join('');
  }

  // Gemini JSON: candidates[0].content.parts
  const gemText = extractTextFromCandidates(data);
  if (gemText) return gemText;

  if (typeof obj.text === 'string') return obj.text;
  if (typeof obj.response === 'string') return obj.response;
  return '';
}

export async function workerStreamProxyText(
  config: WorkerConfig,
  endpointPath: string,
  payload: unknown,
  callbacks: {
    onChunkText: (deltaText: string) => void;
    onMeta?: (meta: WorkerCallMeta) => void;
  }
): Promise<{ fullText: string; meta: WorkerCallMeta; rawResponse?: unknown }> {
  const cleanPath = endpointPath.startsWith('/') ? endpointPath : `/proxy/${endpointPath}`;
  const fullUrl = proxyTarget(config, cleanPath);
  const startedAt = performance.now();

  const response = await fetch(fullUrl, {
    method: 'POST',
    headers: buildWorkerHeaders(config.appSecret),
    body: JSON.stringify(payload),
  });

  const meta: WorkerCallMeta = {
    status: response.status,
    latencyMs: Math.round(performance.now() - startedAt),
    endpointPath: cleanPath,
    headers: extractWorkerTraceHeaders(response.headers),
  };

  if (!response.ok) {
    const errText = await response.text();
    let parsed: unknown = errText;
    try {
      parsed = JSON.parse(errText);
    } catch {
      // keep raw
    }
    throw new WorkerRequestError(
      formatFriendlyWorkerError(response.status, parsed, Boolean(config.appSecret.trim())),
      meta,
      parsed
    );
  }

  callbacks.onMeta?.(meta);

  const contentType = (response.headers.get('Content-Type') ?? '').toLowerCase();
  if (!response.body || contentType.includes('application/json')) {
    const text = await response.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // keep raw
    }
    const extracted = extractUniversalText(parsed) || (typeof parsed === 'string' ? parsed : '');
    if (extracted) callbacks.onChunkText(extracted);
    meta.latencyMs = Math.round(performance.now() - startedAt);
    return { fullText: extracted, meta, rawResponse: parsed };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';
  let rawLines = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const decoded = decoder.decode(value, { stream: true });
    rawLines += decoded;
    buffer += decoded;

    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const parsedChunk = parseUniversalSseLine(line);
      if (parsedChunk?.text) {
        fullText += parsedChunk.text;
        callbacks.onChunkText(parsedChunk.text);
      }
    }
  }

  // Fallback if upstream returned plain JSON without SSE `data:` prefix
  if (!fullText && rawLines.trim().startsWith('{')) {
    try {
      const jsonObj = JSON.parse(rawLines);
      const extracted = extractUniversalText(jsonObj);
      if (extracted) {
        fullText = extracted;
        callbacks.onChunkText(extracted);
      }
      meta.latencyMs = Math.round(performance.now() - startedAt);
      return { fullText, meta, rawResponse: jsonObj };
    } catch {
      // ignore
    }
  }

  meta.latencyMs = Math.round(performance.now() - startedAt);
  return { fullText, meta, rawResponse: { text: fullText } };
}

export async function fetchProxyCatalog(
  config: WorkerConfig,
  forceRefresh = false
): Promise<{ raw: unknown; meta: WorkerCallMeta; fromCache: boolean }> {
  if (!forceRefresh && typeof localStorage !== 'undefined') {
    try {
      const cachedStr = localStorage.getItem(PROXY_CATALOG_CACHE_KEY);
      if (cachedStr) {
        const cached = JSON.parse(cachedStr) as { ts: number; data: unknown };
        if (Date.now() - cached.ts < PROXY_CATALOG_TTL_MS && cached.data) {
          return {
            raw: cached.data,
            fromCache: true,
            meta: {
              status: 200,
              latencyMs: 0,
              endpointPath: '/models (cache)',
              headers: {},
            },
          };
        }
      }
    } catch {
      // ignore cache errors
    }
  }

  const path = forceRefresh ? '/models?refresh=1' : '/models';
  const { data, meta } = await workerRequestJson(config, path, { method: 'GET' });

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(
        PROXY_CATALOG_CACHE_KEY,
        JSON.stringify({ ts: Date.now(), data })
      );
    } catch {
      // ignore cache write failure
    }
  }

  return { raw: data, meta, fromCache: false };
}

export function extractTextFromCandidates(data: unknown): string {
  const obj = data as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    }>;
  };
  const parts = obj?.candidates?.[0]?.content?.parts ?? [];
  return parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('');
}

export function extractInlineMediaParts(data: unknown): Array<{
  mimeType: string;
  data: string;
}> {
  const obj = data as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          thought?: boolean;
          inlineData?: { mimeType?: string; data?: string };
        }>;
      };
    }>;
  };
  const parts = obj?.candidates?.[0]?.content?.parts ?? [];
  const results: Array<{ mimeType: string; data: string }> = [];
  for (const part of parts) {
    if (part.thought) continue;
    if (part.inlineData?.data) {
      results.push({
        mimeType: part.inlineData.mimeType ?? 'application/octet-stream',
        data: part.inlineData.data,
      });
    }
  }
  return results;
}

export function buildCurlSnippet(
  config: WorkerConfig,
  endpointPath: string,
  method: 'GET' | 'POST' = 'POST',
  body?: unknown
): string {
  const fullUrl = proxyTarget(config, endpointPath);
  const secretPart = config.appSecret.trim()
    ? ` \\\n  -H "X-App-Secret: ${config.appSecret.trim()}"`
    : ` \\\n  -H "X-App-Secret: VOTRE_MOT_DE_PASSE"`;

  if (method === 'GET') {
    return `curl -i "${fullUrl}"${secretPart}`;
  }

  return `curl -i -X POST "${fullUrl}" \\
  -H "Content-Type: application/json"${secretPart} \\
  -d '${JSON.stringify(body ?? {}, null, 2)}'`;
}

export function classifyHttpOutcome(
  httpStatus: number,
  rawBody: unknown
): ModelTestStatus {
  const text =
    typeof rawBody === 'string'
      ? rawBody.toLowerCase()
      : JSON.stringify(rawBody ?? '').toLowerCase();

  if (httpStatus >= 200 && httpStatus < 300) {
    return 'ok';
  }
  if (httpStatus === 401 || httpStatus === 403) {
    return 'auth';
  }
  if (
    httpStatus === 429 ||
    httpStatus === 402 ||
    text.includes('quota') ||
    text.includes('rate_limit') ||
    text.includes('rate limit') ||
    text.includes('resource_exhausted') ||
    text.includes('insufficient_quota') ||
    text.includes('credit') ||
    text.includes('exceeded')
  ) {
    return 'quota';
  }
  if (
    httpStatus === 404 ||
    text.includes('not found') ||
    text.includes('does not exist') ||
    text.includes('model_not_found') ||
    text.includes('unknown model') ||
    text.includes('not supported for generatecontent')
  ) {
    return '404';
  }
  return 'error';
}

export function isQuickTextTestable(model: GeminiModelEntry): boolean {
  return (
    (model.endpointKind === 'openai-chat' ||
      model.endpointKind === 'gemini-text' ||
      model.endpointKind === 'claude') &&
    model.primaryInterface === 'chat'
  );
}

export async function probeModelHealth(
  config: WorkerConfig,
  model: GeminiModelEntry,
  options: {
    allowHeavyMedia?: boolean;
    allowScarceQuota?: boolean;
    forceZeroQuota?: boolean;
    onQuotaConsumed?: (model: GeminiModelEntry) => void;
  } = {}
): Promise<ModelTestResult> {
  const modelKey = getModelKey(model);
  const apiId = resolveApiModelId(model);
  const quota = model.quota ?? resolveModelQuota(model.provider, apiId, model.name);

  if (quota?.status === 'zero' && !options.forceZeroQuota) {
    return {
      modelKey,
      status: 'quota',
      httpStatus: 429,
      message: quota.detail,
      testedAt: Date.now(),
    };
  }

  if (quota?.isLiveApi) {
    return {
      modelKey,
      status: 'unsupported',
      message: `${quota.detail} — non testable en REST POST.`,
      testedAt: Date.now(),
    };
  }

  if (model.voiceModeHint === 'stt' || model.primaryInterface === 'other') {
    return {
      modelKey,
      status: 'unsupported',
      message:
        'Modèle spécialisé (STT / Embeddings / API brute) — test direct via le studio dédié.',
      testedAt: Date.now(),
    };
  }

  if (!options.allowScarceQuota && quota?.status === 'scarce') {
    return {
      modelKey,
      status: 'unsupported',
      message: `Quota serré protégé en test groupé (${quota.label}). Utilisez « Tester ce modèle » individuellement.`,
      testedAt: Date.now(),
    };
  }

  if (!options.allowHeavyMedia && !isQuickTextTestable(model)) {
    return {
      modelKey,
      status: 'unsupported',
      message: `Modèle média (${model.proxyRoute}) ignoré en test rapide pour préserver vos quotas.`,
      testedAt: Date.now(),
    };
  }

  let endpointPath = model.proxyRoute || '/proxy/gemini-text';
  let payload: unknown;

  if (model.endpointKind === 'openai-chat') {
    endpointPath = model.proxyRoute || `/proxy/${model.provider}`;
    payload = {
      model: apiId,
      messages: [{ role: 'user', content: 'Réponds uniquement OK.' }],
      max_tokens: 8,
      stream: false,
    };
  } else if (model.endpointKind === 'claude') {
    endpointPath = '/proxy/claude';
    payload = {
      model: apiId === 'claude-auto' ? 'auto' : apiId,
      max_tokens: 8,
      messages: [{ role: 'user', content: 'Réponds uniquement OK.' }],
    };
  } else if (model.endpointKind === 'gemini-image') {
    endpointPath = '/proxy/gemini-image';
    payload = {
      __model: apiId,
      contents: [{ role: 'user', parts: [{ text: 'minimalist white square' }] }],
      generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
    };
  } else if (model.endpointKind === 'gemini-tts') {
    endpointPath = '/proxy/gemini-text';
    payload = {
      __model: apiId,
      contents: [{ role: 'user', parts: [{ text: 'Ok' }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
      },
    };
  } else if (model.endpointKind === 'hume-tts') {
    endpointPath = '/proxy/hume-tts';
    payload = { utterances: [{ text: 'Ok' }] };
  } else if (model.endpointKind === 'fal-image') {
    endpointPath = '/proxy/fal';
    payload = { __model: apiId, prompt: 'minimalist cube', image_size: 'square_hd' };
  } else if (model.endpointKind === 'flux-image') {
    endpointPath = '/proxy/flux-submit';
    payload = { prompt: 'minimalist cube', width: 512, height: 512 };
  } else if (model.endpointKind === 'tripo-3d') {
    endpointPath = '/proxy/tripo-submit';
    payload = { type: 'text_to_model', prompt: 'simple cube' };
  } else if (model.endpointKind === 'musicgen') {
    endpointPath = '/proxy/musicgen';
    payload = { inputs: 'short calm chord' };
  } else {
    endpointPath = '/proxy/gemini-text';
    payload = {
      __model: apiId,
      contents: [{ role: 'user', parts: [{ text: 'Réponds uniquement OK.' }] }],
      generationConfig: { maxOutputTokens: 12 },
    };
  }

  options.onQuotaConsumed?.(model);

  try {
    const useBinary =
      model.endpointKind === 'hume-tts' ||
      model.endpointKind === 'musicgen' ||
      model.endpointKind === 'fal-image';

    const meta = useBinary
      ? (await workerRequestBinaryOrJson(config, endpointPath, payload)).meta
      : (await workerRequestJson(config, endpointPath, { method: 'POST', body: payload })).meta;

    return {
      modelKey,
      status: 'ok',
      httpStatus: meta.status,
      latencyMs: meta.latencyMs,
      resolvedModel: meta.headers.resolvedModel,
      message: `Fonctionnel (HTTP ${meta.status} en ${meta.latencyMs} ms)`,
      testedAt: Date.now(),
    };
  } catch (err) {
    if (err instanceof WorkerRequestError) {
      const classified = classifyHttpOutcome(err.status, err.rawBody);
      return {
        modelKey,
        status: classified,
        httpStatus: err.status,
        latencyMs: err.meta.latencyMs,
        resolvedModel: err.meta.headers.resolvedModel,
        message: err.message,
        testedAt: Date.now(),
      };
    }
    return {
      modelKey,
      status: 'error',
      message: err instanceof Error ? err.message : 'Erreur réseau lors du test.',
      testedAt: Date.now(),
    };
  }
}

export async function runBatchModelTests(
  config: WorkerConfig,
  models: GeminiModelEntry[],
  options: {
    concurrency?: number;
    allowHeavyMedia?: boolean;
    allowScarceQuota?: boolean;
    signal?: AbortSignal;
    onQuotaConsumed?: (model: GeminiModelEntry) => void;
    onResult: (result: ModelTestResult, completed: number, total: number) => void;
  }
): Promise<void> {
  const concurrency = Math.max(1, options.concurrency ?? 2);
  const total = models.length;
  let index = 0;
  let completed = 0;

  const worker = async () => {
    while (index < total && !options.signal?.aborted) {
      const current = models[index++];
      if (!current) break;
      let madeHttpRequest = false;
      const result = await probeModelHealth(config, current, {
        allowHeavyMedia: options.allowHeavyMedia,
        allowScarceQuota: options.allowScarceQuota ?? false,
        onQuotaConsumed: (m) => {
          madeHttpRequest = true;
          options.onQuotaConsumed?.(m);
        },
      });
      completed += 1;
      options.onResult(result, completed, total);

      if (madeHttpRequest && index < total && !options.signal?.aborted) {
        const delayMs = getBatchPacingDelayMs(current.provider, current.quota);
        if (delayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, total) }, worker));
}
