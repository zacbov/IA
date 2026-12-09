import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CATALOG_MODELS,
  parseProxyCatalogResponse,
  mergeProxyCatalogModels,
  filterModels,
  getProviderSummary,
  getModelKey,
  resolveApiModelId,
} from './modelCatalog';
import {
  buildWavHeader,
  hasRiffWavHeader,
  ensurePlayableAudioDataUrl,
  cosineSimilarity,
  uint8ArrayToBase64,
} from './audioCodec';
import { parseScene3DResponse, sceneSpecToObj } from './scene3d';
import {
  normalizeWorkerUrl,
  proxyActive,
  proxyTarget,
  buildWorkerHeaders,
  parseUniversalSseLine,
  extractUniversalText,
  formatFriendlyWorkerError,
  classifyHttpOutcome,
  probeModelHealth,
} from './workerClient';
import {
  resolveModelQuota,
  isHighQuotaModel,
  recordQuotaUsageInStore,
  getQuotaUsageStats,
} from './quotaProfile';
import { buildStandaloneHtmlExport } from './htmlExporter';
import {
  downsampleFloat32ToInt16Pcm,
  int16PcmToBase64,
  pcm16Base64ToFloat32,
  buildLiveWebSocketUrl,
  buildLiveSetupMessage,
  parseLiveServerMessage,
  extractEmbeddingVector,
} from './liveAudio';

test('parseProxyCatalogResponse parses and accurately categorizes 589-style multi-provider catalogs', () => {
  const parsed = parseProxyCatalogResponse({
    providers: {
      groq: [
        'llama-3.3-70b-versatile',
        'whisper-large-v3-turbo',
        'playai-tts',
        'llama-guard-3-8b',
      ],
      gemini: [
        'gemini-2.5-flash',
        'gemini-2.0-flash-exp-image-generation',
        'imagen-3.0-generate-002',
        'veo-2.0-generate-001',
        'text-embedding-004',
      ],
      openrouter: [
        'meta-llama/llama-3.3-70b-instruct:free',
        { id: 'openai/gpt-4o', pricing: { prompt: '0.0000025', completion: '0.00001' } },
        { id: 'google/gemma-3-27b-it:free', context_length: 131072 },
      ],
      hf: [
        { id: 'black-forest-labs/FLUX.1-schnell', pipeline_tag: 'text-to-image' },
        { id: 'BAAI/bge-large-en-v1.5', pipeline_tag: 'feature-extraction' },
      ],
      tripo: ['tripo3d'],
      musicgen: ['musicgen-small'],
      hume: ['hume-tts'],
      fal: ['fal-ai/flux/schnell'],
      claude: ['claude-3-5-haiku-latest'],
    },
  });

  // Groq split cleanly across chat, STT, TTS, and moderation ('other')
  assert.equal(parsed.find((m) => m.id === 'llama-3.3-70b-versatile')?.primaryInterface, 'chat');
  assert.equal(parsed.find((m) => m.id === 'whisper-large-v3-turbo')?.primaryInterface, 'voice');
  assert.equal(parsed.find((m) => m.id === 'whisper-large-v3-turbo')?.voiceModeHint, 'stt');
  assert.equal(parsed.find((m) => m.id === 'playai-tts')?.primaryInterface, 'voice');
  assert.equal(parsed.find((m) => m.id === 'playai-tts')?.voiceModeHint, 'tts');
  assert.equal(parsed.find((m) => m.id === 'llama-guard-3-8b')?.primaryInterface, 'other');

  // Gemini Imagen -> image, Veo -> video, text-embedding -> other
  assert.equal(parsed.find((m) => m.id === 'imagen-3.0-generate-002')?.primaryInterface, 'image');
  assert.equal(parsed.find((m) => m.id === 'veo-2.0-generate-001')?.primaryInterface, 'video');
  assert.equal(parsed.find((m) => m.id === 'text-embedding-004')?.primaryInterface, 'other');

  // OpenRouter separates :free from paid models cleanly
  assert.equal(parsed.find((m) => m.id === 'meta-llama/llama-3.3-70b-instruct:free')?.freeTier, 'free');
  assert.equal(parsed.find((m) => m.id === 'openai/gpt-4o')?.freeTier, 'paid');
  assert.equal(parsed.find((m) => m.id === 'google/gemma-3-27b-it:free')?.inputTokenLimit, 131072);

  // HF pipeline tags & specialized models
  assert.equal(parsed.find((m) => m.id === 'black-forest-labs/FLUX.1-schnell')?.primaryInterface, 'image');
  assert.equal(parsed.find((m) => m.id === 'BAAI/bge-large-en-v1.5')?.primaryInterface, 'other');

  assert.equal(parsed.find((m) => m.provider === 'tripo')?.primaryInterface, '3d');
  assert.equal(parsed.find((m) => m.provider === 'musicgen')?.primaryInterface, 'music');
  assert.equal(parsed.find((m) => m.provider === 'hume')?.primaryInterface, 'voice');
  assert.equal(parsed.find((m) => m.provider === 'claude')?.endpointKind, 'claude');
});

test('mergeProxyCatalogModels merges synced entries cleanly without losing compatibility tabs', () => {
  const synced = parseProxyCatalogResponse({
    gemini: ['gemini-2.5-flash'],
    groq: ['gemma2-9b-it'],
  });
  const merged = mergeProxyCatalogModels(DEFAULT_CATALOG_MODELS, synced);
  const gem = merged.find((m) => m.id === 'gemini-2.5-flash');
  assert.equal(gem?.source, 'worker');
  assert.ok(gem?.compatibleInterfaces.includes('3d'));

  const added = merged.find((m) => m.id === 'gemma2-9b-it');
  assert.ok(added);
  assert.equal(added?.proxyRoute, '/proxy/groq');
});

test('filterModels applies strict primaryInterface, providerFilter, and statusFilter cleanly', () => {
  const models = parseProxyCatalogResponse({
    providers: {
      groq: ['llama-3.3-70b-versatile', 'whisper-large-v3'],
      openrouter: ['openai/gpt-4o', 'qwen/qwen-2.5-72b:free'],
      tripo: ['tripo3d'],
    },
  });

  // Clicking 3D filter must NOT leak chat models
  const only3d = filterModels(models, {
    search: '',
    interfaceFilter: '3d',
    freeOnly: true,
  });
  assert.equal(only3d.length, 1);
  assert.equal(only3d[0].provider, 'tripo');

  // Filtering OpenRouter + freeOnly excludes paid gpt-4o
  const freeOpenRouter = filterModels(models, {
    search: '',
    interfaceFilter: 'all',
    providerFilter: 'openrouter',
    freeOnly: true,
  });
  assert.equal(freeOpenRouter.length, 1);
  assert.equal(freeOpenRouter[0].id, 'qwen/qwen-2.5-72b:free');

  // Status filter hides 404 & quota errors
  const groqKey = getModelKey(models.find((m) => m.id === 'llama-3.3-70b-versatile')!);
  const withoutErrors = filterModels(models, {
    search: '',
    interfaceFilter: 'all',
    freeOnly: true,
    statusFilter: 'hide-errors',
    testResults: {
      [groqKey]: {
        modelKey: groqKey,
        status: '404',
        httpStatus: 404,
        message: 'Not found',
        testedAt: Date.now(),
      },
    },
  });
  assert.ok(!withoutErrors.some((m) => m.id === 'llama-3.3-70b-versatile'));

  const providers = getProviderSummary(models);
  assert.ok(providers.length === 3);
  assert.equal(
    resolveApiModelId(DEFAULT_CATALOG_MODELS.find((m) => m.id === 'gemini-3.5-flash-lite-3d')!),
    'gemini-3.5-flash-lite'
  );
});

test('classifyHttpOutcome distinguishes OK, 404, Quota 429/402, and Auth 401/403', () => {
  assert.equal(classifyHttpOutcome(200, { ok: true }), 'ok');
  assert.equal(classifyHttpOutcome(401, { error: 'Non autorisé' }), 'auth');
  assert.equal(classifyHttpOutcome(404, { error: 'Model not found' }), '404');
  assert.equal(classifyHttpOutcome(400, { error: 'This model does not exist' }), '404');
  assert.equal(classifyHttpOutcome(429, { error: 'Rate limit exceeded' }), 'quota');
  assert.equal(classifyHttpOutcome(402, { error: 'Insufficient credits' }), 'quota');
  assert.equal(classifyHttpOutcome(500, { error: 'RESOURCE_EXHAUSTED quota' }), 'quota');
});

test('audioCodec wraps raw L16 PCM into a valid RIFF WAV header and keeps MP3 intact', () => {
  const rawPcm = new Uint8Array(100);
  const rawBase64 = uint8ArrayToBase64(rawPcm);
  const wavResult = ensurePlayableAudioDataUrl(rawBase64, 'audio/L16;rate=24000');

  assert.equal(wavResult.mimeType, 'audio/wav');
  assert.equal(wavResult.byteLength, 144);
  assert.equal(hasRiffWavHeader(buildWavHeader(100, 24000, 1, 16)), true);

  const mp3Result = ensurePlayableAudioDataUrl(rawBase64, 'audio/mpeg');
  assert.equal(mp3Result.mimeType, 'audio/mpeg');
  assert.equal(mp3Result.byteLength, 100);
});

test('cosineSimilarity computes exact similarity scores', () => {
  assert.equal(Math.round(cosineSimilarity([1, 0], [1, 0]) * 1000), 1000);
  assert.equal(Math.round(cosineSimilarity([1, 0], [0, 1]) * 1000), 0);
});

test('parseScene3DResponse parses fenced JSON and exports valid Wavefront OBJ', () => {
  const spec = parseScene3DResponse(`\`\`\`json
  {
    "title": "Tour Test",
    "description": "Tour simple",
    "parts": [
      { "name": "Base", "shape": "cylinder", "position": [0, 0.5, 0], "scale": [2, 1, 2], "color": "#334155" }
    ]
  }
  \`\`\``);
  assert.equal(spec.parts.length, 1);
  assert.ok(sceneSpecToObj(spec).includes('o Base'));
});

test('workerClient handles proxyActive, proxyTarget, multi-provider SSE, and universal JSON extraction', () => {
  assert.equal(
    normalizeWorkerUrl('https://routeur-ia-proxy.zacharybov.workers.dev///'),
    'https://routeur-ia-proxy.zacharybov.workers.dev'
  );
  assert.equal(
    proxyActive({ baseUrl: 'https://routeur-ia-proxy.zacharybov.workers.dev', appSecret: 'abc' }),
    true
  );
  assert.equal(
    proxyActive({ baseUrl: 'https://routeur-ia-proxy.zacharybov.workers.dev', appSecret: '' }),
    false
  );
  assert.equal(
    proxyTarget({ baseUrl: 'https://routeur-ia-proxy.zacharybov.workers.dev/', appSecret: 'x' }, 'groq'),
    'https://routeur-ia-proxy.zacharybov.workers.dev/proxy/groq'
  );
  assert.equal(buildWorkerHeaders('secret')['X-App-Secret'], 'secret');

  assert.equal(
    parseUniversalSseLine('data: {"choices":[{"delta":{"content":"Salut"}}]}')?.text,
    'Salut'
  );
  assert.equal(
    parseUniversalSseLine('data: {"candidates":[{"content":{"parts":[{"text":"Bonjour"}]}}]}')?.text,
    'Bonjour'
  );
  assert.equal(
    parseUniversalSseLine('data: {"delta":{"text":"Claude"}}')?.text,
    'Claude'
  );
  assert.equal(
    extractUniversalText({ content: [{ type: 'text', text: 'Réponse Claude' }] }),
    'Réponse Claude'
  );

  const msg401 = formatFriendlyWorkerError(401, { error: 'Non autorisé' }, false);
  assert.ok(msg401.includes('Envoyer et connecter'));
});

test('buildStandaloneHtmlExport generates valid self-contained HTML using /models and /proxy/* routes', () => {
  const html = buildStandaloneHtmlExport(
    { baseUrl: 'https://routeur-ia-proxy.zacharybov.workers.dev/', appSecret: '' },
    DEFAULT_CATALOG_MODELS
  );
  assert.ok(html.includes('<!DOCTYPE html>'));
  assert.ok(html.includes('/models'));
  assert.ok(html.includes('/proxy/gemini-text'));
  assert.ok(html.includes('__model'));
});

test('quotaProfile matches user AI Studio quotas (generous, scarce, zero, Live API) and filters high-quota models', async () => {
  const q35Lite = resolveModelQuota('gemini', 'gemini-3.5-flash-lite');
  assert.equal(q35Lite?.status, 'generous');
  assert.equal(q35Lite?.rpm, 15);
  assert.equal(q35Lite?.rpd, 500);

  const qGemma4 = resolveModelQuota('gemini', 'gemma-4-31b-it');
  assert.equal(qGemma4?.status, 'generous');
  assert.equal(qGemma4?.rpd, 14400);

  const q38Flash = resolveModelQuota('gemini', 'gemini-3.8-flash');
  assert.equal(q38Flash?.status, 'scarce');
  assert.equal(q38Flash?.rpm, 5);
  assert.equal(q38Flash?.rpd, 20);
  assert.equal(q38Flash?.skipInBatch, true);

  const qTts = resolveModelQuota('gemini', 'gemini-3.8-flash-tts');
  assert.equal(qTts?.status, 'scarce');
  assert.equal(qTts?.rpm, 3);
  assert.equal(qTts?.rpd, 10);

  const qImgZero = resolveModelQuota('gemini', 'gemini-2.5-flash-preview-image', 'Nano Banana');
  assert.equal(qImgZero?.status, 'zero');
  assert.equal(qImgZero?.rpd, 0);

  const qGem2Zero = resolveModelQuota('gemini', 'gemini-2.0-flash');
  assert.equal(qGem2Zero?.status, 'zero');

  const qLive = resolveModelQuota('gemini', 'gemini-4-live');
  assert.equal(qLive?.isLiveApi, true);
  assert.equal(qLive?.rpd, 'unlimited');

  // OpenRouter gemini model is NOT limited by user's Gemini AI Studio quota
  assert.equal(resolveModelQuota('openrouter', 'google/gemini-2.0-flash-exp:free'), null);

  // Parsed catalog sets freeTier='paid' for 0/0/0 models so freeOnly hides them automatically
  const catalog = parseProxyCatalogResponse({
    gemini: [
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
      'gemini-2.0-flash',
      'gemini-3.1-pro',
      'lyria-realtime',
      'lyria-3-pro',
    ],
  });
  const freeOnly = filterModels(catalog, {
    search: '',
    interfaceFilter: 'all',
    freeOnly: true,
  });
  assert.ok(freeOnly.some((m) => m.id === 'gemini-3.5-flash-lite'));
  assert.ok(freeOnly.some((m) => m.id === 'gemini-3.8-flash'));
  assert.ok(!freeOnly.some((m) => m.id === 'gemini-2.0-flash'));
  assert.ok(!freeOnly.some((m) => m.id === 'gemini-3.1-pro'));
  assert.ok(!freeOnly.some((m) => m.id === 'lyria-3-pro'));

  const highQuotaOnly = filterModels(catalog, {
    search: '',
    interfaceFilter: 'all',
    freeOnly: true,
    statusFilter: 'high-quota',
  });
  assert.ok(highQuotaOnly.some((m) => m.id === 'gemini-3.5-flash-lite'));
  assert.ok(highQuotaOnly.some((m) => m.id === 'lyria-realtime'));
  assert.ok(!highQuotaOnly.some((m) => m.id === 'gemini-3.8-flash'));
  assert.equal(isHighQuotaModel('gemini', 'limited', q38Flash), false);

  // probeModelHealth skips 0/0/0 and scarce models cleanly without network requests
  const zeroProbe = await probeModelHealth(
    { baseUrl: 'https://example.invalid', appSecret: 'test' },
    catalog.find((m) => m.id === 'gemini-2.0-flash')!
  );
  assert.equal(zeroProbe.status, 'quota');

  const scarceBatchProbe = await probeModelHealth(
    { baseUrl: 'https://example.invalid', appSecret: 'test' },
    catalog.find((m) => m.id === 'gemini-3.8-flash')!,
    { allowScarceQuota: false }
  );
  assert.equal(scarceBatchProbe.status, 'unsupported');

  // Local usage counter tracks rolling RPM (60s) and daily RPD
  const t0 = new Date('2026-12-09T10:00:00Z').getTime();
  let store = recordQuotaUsageInStore({}, 'gemini-3.5-flash-lite', t0);
  store = recordQuotaUsageInStore(store, 'gemini-3.5-flash-lite', t0 + 10_000);
  const statsWithinMin = getQuotaUsageStats(store, 'gemini-3.5-flash-lite', t0 + 20_000);
  assert.equal(statsWithinMin.rpmUsed, 2);
  assert.equal(statsWithinMin.rpdUsed, 2);
  const statsAfterMin = getQuotaUsageStats(store, 'gemini-3.5-flash-lite', t0 + 90_000);
  assert.equal(statsAfterMin.rpmUsed, 0);
  assert.equal(statsAfterMin.rpdUsed, 2);
});

test('liveAudio handles PCM 16kHz downsampling, base64 roundtrip, WS URLs, setup payload, events, and embeddings', () => {
  // 48kHz -> 16kHz downsampling
  const input48k = new Float32Array(480);
  for (let i = 0; i < input48k.length; i++) {
    input48k[i] = Math.sin((i / 480) * Math.PI * 2) * 0.5;
  }
  const pcm16 = downsampleFloat32ToInt16Pcm(input48k, 48000, 16000);
  assert.equal(pcm16.length, 160);
  const b64 = int16PcmToBase64(pcm16);
  const decodedFloat = pcm16Base64ToFloat32(b64);
  assert.equal(decodedFloat.length, 160);
  assert.ok(Math.abs(decodedFloat[40] - 0.5) < 0.03);

  // WebSocket URLs (Worker vs Direct)
  assert.equal(
    buildLiveWebSocketUrl({
      mode: 'worker',
      workerConfig: { baseUrl: 'https://routeur-ia-proxy.zacharybov.workers.dev/', appSecret: 'sec 123' },
    }),
    'wss://routeur-ia-proxy.zacharybov.workers.dev/proxy/gemini-live?secret=sec%20123'
  );
  assert.equal(
    buildLiveWebSocketUrl({
      mode: 'direct',
      workerConfig: { baseUrl: 'https://routeur-ia-proxy.zacharybov.workers.dev', appSecret: '' },
      directApiKey: 'AIzaTestKey',
    }),
    'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=AIzaTestKey'
  );

  // Setup payloads (AUDIO vs TEXT)
  const audioSetup = buildLiveSetupMessage({
    modelId: 'gemini-4-live',
    modality: 'AUDIO',
    voiceName: 'Aoede',
  }) as { setup: Record<string, unknown> };
  assert.equal(audioSetup.setup.model, 'models/gemini-4-live');
  assert.deepEqual(
    (audioSetup.setup.generationConfig as { responseModalities: string[] }).responseModalities,
    ['AUDIO']
  );

  const textSetup = buildLiveSetupMessage({
    modelId: 'gemini-4-live-translate',
    modality: 'TEXT',
  }) as { setup: Record<string, unknown> };
  assert.deepEqual(
    (textSetup.setup.generationConfig as { responseModalities: string[] }).responseModalities,
    ['TEXT']
  );

  // Parse server events (setupComplete, interrupted, transcripts, audio chunk)
  const ev = parseLiveServerMessage(
    JSON.stringify({
      setupComplete: {},
      serverContent: {
        interrupted: true,
        inputTranscription: { text: 'Bonjour' },
        outputTranscription: { text: 'Salut !' },
        modelTurn: {
          parts: [
            { text: 'Réponse texte' },
            { inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAA' } },
          ],
        },
      },
    })
  );
  assert.equal(ev.setupComplete, true);
  assert.equal(ev.interrupted, true);
  assert.equal(ev.inputTranscript, 'Bonjour');
  assert.equal(ev.outputTranscript, 'Salut !');
  assert.deepEqual(ev.textParts, ['Réponse texte']);
  assert.equal(ev.audioChunks.length, 1);

  // Extract embeddings across Gemini & OpenAI formats
  assert.deepEqual(extractEmbeddingVector({ embedding: { values: [0.1, 0.2, 0.3] } }), [0.1, 0.2, 0.3]);
  assert.deepEqual(extractEmbeddingVector({ data: [{ embedding: [0.5, -0.5] }] }), [0.5, -0.5]);

  // Catalog categorizes *-live and native-audio models automatically
  const parsedLive = parseProxyCatalogResponse({
    gemini: [
      'gemini-4-live',
      'gemini-4-live-translate',
      'gemini-3.5-transcribe-live',
      'gemini-2.5-flash-native-audio-dialog',
      'gemini-embedding-001',
    ],
  });
  assert.equal(parsedLive.find((m) => m.id === 'gemini-4-live')?.primaryInterface, 'live');
  assert.equal(parsedLive.find((m) => m.id === 'gemini-4-live')?.liveModalityHint, 'AUDIO');
  assert.equal(parsedLive.find((m) => m.id === 'gemini-4-live-translate')?.primaryInterface, 'live');
  assert.equal(parsedLive.find((m) => m.id === 'gemini-4-live-translate')?.liveModalityHint, 'TEXT');
  assert.equal(parsedLive.find((m) => m.id === 'gemini-3.5-transcribe-live')?.liveModalityHint, 'TEXT');
  assert.equal(parsedLive.find((m) => m.id === 'gemini-2.5-flash-native-audio-dialog')?.primaryInterface, 'live');
  assert.equal(parsedLive.find((m) => m.id === 'gemini-embedding-001')?.endpointKind, 'gemini-embed');
});

