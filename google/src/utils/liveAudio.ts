import { base64ToUint8Array, uint8ArrayToBase64 } from './audioCodec';
import { normalizeWorkerUrl, type WorkerConfig } from './workerClient';

export type LiveConnectionMode = 'worker' | 'direct';
export type LiveModality = 'AUDIO' | 'TEXT';

/**
 * Downsamples Float32 PCM audio (e.g. 48kHz or 44.1kHz from Web Audio)
 * to 16kHz signed 16-bit little-endian Int16 PCM for Gemini Live API.
 */
export function downsampleFloat32ToInt16Pcm(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate = 16000
): Int16Array {
  if (input.length === 0) return new Int16Array(0);
  if (inputSampleRate <= 0 || targetSampleRate <= 0) return new Int16Array(0);

  if (Math.round(inputSampleRate) === targetSampleRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const clamped = Math.max(-1, Math.min(1, input[i]));
      out[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    }
    return out;
  }

  const ratio = inputSampleRate / targetSampleRate;
  const newLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(newLength);

  for (let i = 0; i < newLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
    const sample = s0 + (s1 - s0) * frac;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
  }
  return out;
}

export function int16PcmToBase64(pcm: Int16Array): string {
  return uint8ArrayToBase64(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength));
}

export function pcm16Base64ToFloat32(base64: string): Float32Array {
  const bytes = base64ToUint8Array(base64);
  const sampleCount = Math.floor(bytes.length / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(i * 2, true);
    out[i] = int16 / 32768;
  }
  return out;
}

export function computeRmsLevel(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    sumSq += samples[i] * samples[i];
  }
  return Math.min(1, Math.sqrt(sumSq / samples.length) * 2.5);
}

export function buildLiveWebSocketUrl(params: {
  mode: LiveConnectionMode;
  workerConfig: WorkerConfig;
  directApiKey?: string;
}): string {
  if (params.mode === 'direct') {
    const key = (params.directApiKey ?? '').trim();
    const base =
      'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
    return key ? `${base}?key=${encodeURIComponent(key)}` : base;
  }

  const httpBase = normalizeWorkerUrl(params.workerConfig.baseUrl);
  const wsBase = httpBase.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://');
  const secret = params.workerConfig.appSecret.trim();
  return secret
    ? `${wsBase}/proxy/gemini-live?secret=${encodeURIComponent(secret)}`
    : `${wsBase}/proxy/gemini-live`;
}

export function buildLiveSetupMessage(params: {
  modelId: string;
  modality: LiveModality;
  systemInstruction?: string;
  voiceName?: string;
  enableInputTranscription?: boolean;
  enableOutputTranscription?: boolean;
}): Record<string, unknown> {
  const cleanId = params.modelId.replace(/^models\//, '').trim();
  const generationConfig: Record<string, unknown> = {
    responseModalities: [params.modality],
  };

  if (params.modality === 'AUDIO' && params.voiceName) {
    generationConfig.speechConfig = {
      voiceConfig: {
        prebuiltVoiceConfig: {
          voiceName: params.voiceName,
        },
      },
    };
  }

  const setup: Record<string, unknown> = {
    model: `models/${cleanId}`,
    generationConfig,
  };

  if (params.systemInstruction?.trim()) {
    setup.systemInstruction = {
      parts: [{ text: params.systemInstruction.trim() }],
    };
  }

  if (params.enableInputTranscription !== false) {
    setup.inputAudioTranscription = {};
  }
  if (params.modality === 'AUDIO' && params.enableOutputTranscription !== false) {
    setup.outputAudioTranscription = {};
  }

  return { setup };
}

export interface ParsedLiveServerEvent {
  setupComplete: boolean;
  interrupted: boolean;
  turnComplete: boolean;
  inputTranscript?: string;
  outputTranscript?: string;
  textParts: string[];
  audioChunks: Array<{ mimeType: string; data: string }>;
  errorMessage?: string;
}

export function parseLiveServerMessage(raw: unknown): ParsedLiveServerEvent {
  const result: ParsedLiveServerEvent = {
    setupComplete: false,
    interrupted: false,
    turnComplete: false,
    textParts: [],
    audioChunks: [],
  };

  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return result;
    }
  } else if (raw && typeof raw === 'object') {
    obj = raw as Record<string, unknown>;
  }

  if (!obj) return result;

  if (obj.error && typeof obj.error === 'object') {
    const err = obj.error as { message?: unknown };
    if (typeof err.message === 'string') {
      result.errorMessage = err.message;
    }
  }

  if ('setupComplete' in obj) {
    result.setupComplete = true;
  }

  const sc =
    obj.serverContent && typeof obj.serverContent === 'object'
      ? (obj.serverContent as Record<string, unknown>)
      : null;
  if (!sc) return result;

  if (sc.interrupted === true) {
    result.interrupted = true;
  }
  if (sc.turnComplete === true) {
    result.turnComplete = true;
  }

  const inTr = sc.inputTranscription as { text?: unknown } | undefined;
  if (typeof inTr?.text === 'string' && inTr.text) {
    result.inputTranscript = inTr.text;
  }

  const outTr = sc.outputTranscription as { text?: unknown } | undefined;
  if (typeof outTr?.text === 'string' && outTr.text) {
    result.outputTranscript = outTr.text;
  }

  const modelTurn = sc.modelTurn as
    | { parts?: Array<{ text?: string; thought?: boolean; inlineData?: { mimeType?: string; data?: string } }> }
    | undefined;
  const parts = modelTurn?.parts ?? [];
  for (const part of parts) {
    if (part.thought) continue;
    if (typeof part.text === 'string' && part.text) {
      result.textParts.push(part.text);
    }
    if (part.inlineData?.data) {
      const mime = part.inlineData.mimeType ?? 'audio/pcm;rate=24000';
      if (mime.toLowerCase().startsWith('audio/')) {
        result.audioChunks.push({ mimeType: mime, data: part.inlineData.data });
      }
    }
  }

  return result;
}

export function extractEmbeddingVector(data: unknown): number[] | null {
  if (!data) return null;
  if (Array.isArray(data) && data.length > 0 && typeof data[0] === 'number') {
    return data as number[];
  }
  if (typeof data !== 'object') return null;

  const obj = data as Record<string, unknown>;

  // Gemini embedContent: { embedding: { values: [...] } }
  const gemSingle = obj.embedding as { values?: unknown } | undefined;
  if (Array.isArray(gemSingle?.values)) {
    return gemSingle.values.map(Number).filter(Number.isFinite);
  }

  // Gemini batchEmbedContents: { embeddings: [{ values: [...] }] }
  const gemBatch = obj.embeddings as Array<{ values?: unknown }> | undefined;
  if (Array.isArray(gemBatch) && Array.isArray(gemBatch[0]?.values)) {
    return gemBatch[0].values.map(Number).filter(Number.isFinite);
  }

  // OpenAI / HF / NVIDIA embeddings: { data: [{ embedding: [...] }] }
  const oaData = obj.data as Array<{ embedding?: unknown }> | undefined;
  if (Array.isArray(oaData) && Array.isArray(oaData[0]?.embedding)) {
    return oaData[0].embedding.map(Number).filter(Number.isFinite);
  }

  return null;
}

export const WORKER_LIVE_WS_SNIPPET = `// À ajouter dans votre Cloudflare Worker (routeur-ia-proxy)
if (url.pathname === '/proxy/gemini-live') {
  if (request.headers.get('Upgrade') !== 'websocket') {
    return new Response('Expected WebSocket', { status: 426 });
  }
  const secret = url.searchParams.get('secret') || request.headers.get('X-App-Secret');
  if (env.APP_SECRET && secret !== env.APP_SECRET) {
    return new Response('Unauthorized', { status: 401 });
  }

  const upstreamUrl =
    'https://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=' +
    encodeURIComponent(env.GEMINI_KEY);

  const upstreamResp = await fetch(upstreamUrl, {
    headers: { Upgrade: 'websocket' },
  });
  const upstreamWs = upstreamResp.webSocket;
  if (!upstreamWs) {
    return new Response('Upstream WebSocket failed', { status: 502 });
  }

  const pair = new WebSocketPair();
  const [clientWs, serverWs] = Object.values(pair);

  serverWs.accept();
  upstreamWs.accept();

  serverWs.addEventListener('message', (ev) => upstreamWs.send(ev.data));
  upstreamWs.addEventListener('message', (ev) => serverWs.send(ev.data));
  serverWs.addEventListener('close', (ev) => upstreamWs.close(ev.code, ev.reason));
  upstreamWs.addEventListener('close', (ev) => serverWs.close(ev.code, ev.reason));

  return new Response(null, { status: 101, webSocket: clientWs });
}`;

export const WORKER_EMBED_SNIPPET = `// À ajouter dans votre Cloudflare Worker (routeur-ia-proxy)
if (url.pathname === '/proxy/gemini-embed' && request.method === 'POST') {
  if (env.APP_SECRET && request.headers.get('X-App-Secret') !== env.APP_SECRET) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const body = await request.json();
  const model = String(body.__model || 'gemini-embedding-001').replace(/^models\\//, '');
  const { __model, ...payload } = body;

  const upstream = await fetch(
    \`https://generativelanguage.googleapis.com/v1beta/models/\${model}:embedContent?key=\${env.GEMINI_KEY}\`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    },
  });
}`;
