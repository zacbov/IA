import {
  isHighQuotaModel,
  resolveModelQuota,
  type QuotaSpec,
} from './quotaProfile';

export type InterfaceKind =
  | 'chat'
  | 'voice'
  | 'live'
  | 'image'
  | 'video'
  | 'music'
  | '3d'
  | 'other';

export type FreeTierLevel = 'free' | 'limited' | 'paid';

export type EndpointKind =
  | 'gemini-text'
  | 'gemini-image'
  | 'openai-chat'
  | 'claude'
  | 'fal-image'
  | 'flux-image'
  | 'tripo-3d'
  | 'musicgen'
  | 'hume-tts'
  | 'gemini-tts'
  | 'gemini-embed';

export type ModelTestStatus =
  | 'ok'
  | '404'
  | 'quota'
  | 'auth'
  | 'error'
  | 'unsupported';

export interface ModelTestResult {
  modelKey: string;
  status: ModelTestStatus;
  httpStatus?: number;
  latencyMs?: number;
  resolvedModel?: string;
  message: string;
  testedAt: number;
}

export type ModelStatusFilter =
  | 'all'
  | 'ok'
  | 'high-quota'
  | 'untested'
  | 'hide-errors'
  | 'errors';

export interface GeminiModelEntry {
  id: string;
  name: string;
  provider: string;
  proxyRoute: string;
  description: string;
  primaryInterface: InterfaceKind;
  compatibleInterfaces: InterfaceKind[];
  endpointKind: EndpointKind;
  freeTier: FreeTierLevel;
  freeQuotaNote: string;
  inputTokenLimit?: number;
  outputTokenLimit?: number;
  supportedMethods: string[];
  source: 'catalog' | 'worker';
  defaultPrompt: string;
  voiceModeHint?: 'tts' | 'stt' | 'conversation';
  liveModalityHint?: 'AUDIO' | 'TEXT';
  specialtyTag?: string;
  isDeprecated?: boolean;
  quota?: QuotaSpec | null;
}

export function getModelKey(entry: Pick<GeminiModelEntry, 'provider' | 'id'>): string {
  return `${entry.provider}::${entry.id}`;
}

export const INTERFACE_LABELS: Record<InterfaceKind, string> = {
  chat: 'Chat & Texte',
  voice: 'Vocal & Audio',
  live: '⚡ API Live (WS)',
  image: 'Image',
  video: 'Vidéo',
  music: 'Musique',
  '3d': '3D & Spatial',
  other: 'Spécialisé & API',
};

export const FREE_TIER_LABELS: Record<FreeTierLevel, string> = {
  free: 'Gratuit',
  limited: 'Gratuit (quota limité)',
  paid: 'Payant / Crédits',
};

export const PROVIDER_LABELS: Record<string, string> = {
  gemini: 'Google Gemini',
  groq: 'Groq',
  cerebras: 'Cerebras',
  mistral: 'Mistral',
  openrouter: 'OpenRouter',
  nvidia: 'NVIDIA NIM',
  hf: 'Hugging Face',
  zai: 'Z.ai',
  llm7: 'LLM7',
  claude: 'Anthropic Claude',
  anthropic: 'Anthropic Claude',
  fal: 'fal.ai',
  flux: 'FLUX (BFL)',
  bfl: 'FLUX (BFL)',
  tripo: 'Tripo3D',
  musicgen: 'MusicGen (HF)',
  hume: 'Hume AI',
  together: 'Together AI',
  fireworks: 'Fireworks',
  deepseek: 'DeepSeek',
  sambanova: 'SambaNova',
  cloudflare: 'Cloudflare AI',
};

export const DEFAULT_CATALOG_MODELS: GeminiModelEntry[] = [
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash Lite',
    provider: 'gemini',
    proxyRoute: '/proxy/gemini-text',
    description:
      'Modèle Gemini recommandé pour les tests quotidiens (500 RPD · 15 RPM · 250K TPM).',
    primaryInterface: 'chat',
    compatibleInterfaces: ['chat', 'voice', 'video', '3d', 'other'],
    endpointKind: 'gemini-text',
    freeTier: 'free',
    freeQuotaNote: '15 RPM · 500/j · /proxy/gemini-text',
    quota: resolveModelQuota('gemini', 'gemini-3.5-flash-lite', 'Gemini 3.5 Flash Lite'),
    inputTokenLimit: 1048576,
    supportedMethods: ['generateContent', 'streamGenerateContent'],
    source: 'catalog',
    defaultPrompt:
      'Explique clairement en 4 points comment fonctionne le routage multi-clés sur un Cloudflare Worker.',
  },
  {
    id: 'gemini-3.1-flash-lite',
    name: 'Gemini 3.1 Flash Lite',
    provider: 'gemini',
    proxyRoute: '/proxy/gemini-text',
    description:
      'Modèle rapide haute capacité gratuite (500 RPD · 15 RPM · 250K TPM).',
    primaryInterface: 'chat',
    compatibleInterfaces: ['chat', 'voice', 'video', '3d', 'other'],
    endpointKind: 'gemini-text',
    freeTier: 'free',
    freeQuotaNote: '15 RPM · 500/j · /proxy/gemini-text',
    quota: resolveModelQuota('gemini', 'gemini-3.1-flash-lite', 'Gemini 3.1 Flash Lite'),
    inputTokenLimit: 1048576,
    supportedMethods: ['generateContent', 'streamGenerateContent'],
    source: 'catalog',
    defaultPrompt:
      'Génère un objet JSON contenant 3 idées de prototypes web réalisables en une après-midi.',
  },
  {
    id: 'gemma-4-31b-it',
    name: 'Gemma 4 31B',
    provider: 'gemini',
    proxyRoute: '/proxy/gemini-text',
    description: 'Modèle ouvert Gemma 4 31B avec quota journalier très élevé (14.4K RPD · 30 RPM).',
    primaryInterface: 'chat',
    compatibleInterfaces: ['chat', '3d', 'other'],
    endpointKind: 'gemini-text',
    freeTier: 'free',
    freeQuotaNote: '30 RPM · 14.4K/j · /proxy/gemini-text',
    quota: resolveModelQuota('gemini', 'gemma-4-31b-it', 'Gemma 4 31B'),
    inputTokenLimit: 131072,
    supportedMethods: ['generateContent'],
    source: 'catalog',
    defaultPrompt:
      'Écris une fonction Python pure qui valide une adresse IPv4 sans regex.',
  },
  {
    id: 'gemma-4-26b-it',
    name: 'Gemma 4 26B',
    provider: 'gemini',
    proxyRoute: '/proxy/gemini-text',
    description: 'Modèle ouvert Gemma 4 26B ultra-rapide (14.4K RPD · 30 RPM · 16K TPM).',
    primaryInterface: 'chat',
    compatibleInterfaces: ['chat', '3d', 'other'],
    endpointKind: 'gemini-text',
    freeTier: 'free',
    freeQuotaNote: '30 RPM · 14.4K/j · /proxy/gemini-text',
    quota: resolveModelQuota('gemini', 'gemma-4-26b-it', 'Gemma 4 26B'),
    inputTokenLimit: 131072,
    supportedMethods: ['generateContent'],
    source: 'catalog',
    defaultPrompt: 'Donne 4 bonnes pratiques pour économiser ses quotas API.',
  },
  {
    id: 'gemini-3.8-flash',
    name: 'Gemini 3.8 Flash',
    provider: 'gemini',
    proxyRoute: '/proxy/gemini-text',
    description:
      'Modèle polyvalent avancé — quota serré (5 RPM · 20 req/jour).',
    primaryInterface: 'chat',
    compatibleInterfaces: ['chat', 'voice', 'video', '3d', 'other'],
    endpointKind: 'gemini-text',
    freeTier: 'limited',
    freeQuotaNote: '5 RPM · 20/j · /proxy/gemini-text',
    quota: resolveModelQuota('gemini', 'gemini-3.8-flash', 'Gemini 3.8 Flash'),
    inputTokenLimit: 1048576,
    supportedMethods: ['generateContent', 'streamGenerateContent'],
    source: 'catalog',
    defaultPrompt:
      'Propose une architecture TypeScript concise pour un limiteur de débit par fenêtre glissante.',
  },
  {
    id: 'gemini-2.5-flash-lite',
    name: 'Gemini 2.5 Flash Lite',
    provider: 'gemini',
    proxyRoute: '/proxy/gemini-text',
    description:
      'Variante légère (10 RPM · 20 req/jour). Préférez 3.5 Flash Lite pour les tests en volume.',
    primaryInterface: 'chat',
    compatibleInterfaces: ['chat', 'voice', '3d', 'other'],
    endpointKind: 'gemini-text',
    freeTier: 'limited',
    freeQuotaNote: '10 RPM · 20/j · /proxy/gemini-text',
    quota: resolveModelQuota('gemini', 'gemini-2.5-flash-lite', 'Gemini 2.5 Flash Lite'),
    inputTokenLimit: 1048576,
    supportedMethods: ['generateContent'],
    source: 'catalog',
    defaultPrompt:
      'Liste 3 différences entre SSE et WebSockets.',
  },
  {
    id: 'llama-3.3-70b-versatile',
    name: 'Llama 3.3 70B (Groq)',
    provider: 'groq',
    proxyRoute: '/proxy/groq',
    description: 'Inférence ultra-rapide en streaming SSE via /proxy/groq.',
    primaryInterface: 'chat',
    compatibleInterfaces: ['chat', '3d', 'other'],
    endpointKind: 'openai-chat',
    freeTier: 'free',
    freeQuotaNote: 'Gratuit · SSE · /proxy/groq',
    supportedMethods: ['chat.completions'],
    source: 'catalog',
    defaultPrompt:
      'Résume en 3 phrases l’intérêt d’un proxy Cloudflare Workers pour protéger des clés IA.',
  },
  {
    id: 'llama3.1-8b',
    name: 'Llama 3.1 8B (Cerebras)',
    provider: 'cerebras',
    proxyRoute: '/proxy/cerebras',
    description: 'Inférence temps réel très faible latence via /proxy/cerebras.',
    primaryInterface: 'chat',
    compatibleInterfaces: ['chat', 'other'],
    endpointKind: 'openai-chat',
    freeTier: 'free',
    freeQuotaNote: 'Gratuit · SSE · /proxy/cerebras',
    supportedMethods: ['chat.completions'],
    source: 'catalog',
    defaultPrompt: 'Donne 5 commandes curl utiles pour inspecter des en-têtes HTTP.',
  },
  {
    id: 'mistral-small-latest',
    name: 'Mistral Small',
    provider: 'mistral',
    proxyRoute: '/proxy/mistral',
    description: 'Modèle européen polyvalent en streaming SSE via /proxy/mistral.',
    primaryInterface: 'chat',
    compatibleInterfaces: ['chat', 'other'],
    endpointKind: 'openai-chat',
    freeTier: 'free',
    freeQuotaNote: 'Gratuit · SSE · /proxy/mistral',
    supportedMethods: ['chat.completions'],
    source: 'catalog',
    defaultPrompt: 'Rédige une courte présentation technique en français impeccable.',
  },
  {
    id: 'openrouter/free',
    name: 'OpenRouter Free Router',
    provider: 'openrouter',
    proxyRoute: '/proxy/openrouter',
    description: 'Routeur automatique :free via /proxy/openrouter en streaming SSE.',
    primaryInterface: 'chat',
    compatibleInterfaces: ['chat', 'other'],
    endpointKind: 'openai-chat',
    freeTier: 'free',
    freeQuotaNote: 'Gratuit (:free) · /proxy/openrouter',
    supportedMethods: ['chat.completions'],
    source: 'catalog',
    defaultPrompt: 'Compare brièvement SSE et WebSockets pour un chat IA.',
  },
  {
    id: 'nvidia/llama-3.1-nemotron-70b-instruct',
    name: 'NVIDIA NIM Nemotron 70B',
    provider: 'nvidia',
    proxyRoute: '/proxy/nvidia',
    description: 'Modèle hébergé sur NVIDIA NIM via /proxy/nvidia.',
    primaryInterface: 'chat',
    compatibleInterfaces: ['chat', 'other'],
    endpointKind: 'openai-chat',
    freeTier: 'free',
    freeQuotaNote: 'Crédits gratuits · /proxy/nvidia',
    supportedMethods: ['chat.completions'],
    source: 'catalog',
    defaultPrompt: 'Explique la différence entre quantization INT8 et FP16.',
  },
  {
    id: 'Qwen/Qwen2.5-72B-Instruct',
    name: 'Hugging Face Qwen 2.5 72B',
    provider: 'hf',
    proxyRoute: '/proxy/hf',
    description: 'Inférence Hugging Face OpenAI-compatible via /proxy/hf.',
    primaryInterface: 'chat',
    compatibleInterfaces: ['chat', 'other'],
    endpointKind: 'openai-chat',
    freeTier: 'free',
    freeQuotaNote: 'Gratuit · /proxy/hf',
    supportedMethods: ['chat.completions'],
    source: 'catalog',
    defaultPrompt: 'Écris un exemple de schéma JSON pour décrire une scène 3D.',
  },
  {
    id: 'llm7-auto',
    name: 'LLM7 Auto',
    provider: 'llm7',
    proxyRoute: '/proxy/llm7',
    description: 'Passerelle gratuite compatible OpenAI via /proxy/llm7.',
    primaryInterface: 'chat',
    compatibleInterfaces: ['chat', 'other'],
    endpointKind: 'openai-chat',
    freeTier: 'free',
    freeQuotaNote: 'Gratuit · /proxy/llm7',
    supportedMethods: ['chat.completions'],
    source: 'catalog',
    defaultPrompt: 'Donne une checklist de 4 points pour sécuriser un worker Cloudflare.',
  },
  {
    id: 'claude-auto',
    name: 'Anthropic Claude (auto)',
    provider: 'claude',
    proxyRoute: '/proxy/claude',
    description: 'Routage Anthropic Claude via /proxy/claude (model: auto).',
    primaryInterface: 'chat',
    compatibleInterfaces: ['chat', 'other'],
    endpointKind: 'claude',
    freeTier: 'limited',
    freeQuotaNote: 'Selon clé configurée · /proxy/claude',
    supportedMethods: ['messages'],
    source: 'catalog',
    defaultPrompt: 'Analyse la lisibilité d’une API REST et propose 3 améliorations.',
  },
  {
    id: 'hume-tts',
    name: 'Hume AI TTS',
    provider: 'hume',
    proxyRoute: '/proxy/hume-tts',
    description: 'Synthèse vocale expressive via POST /proxy/hume-tts.',
    primaryInterface: 'voice',
    compatibleInterfaces: ['voice'],
    endpointKind: 'hume-tts',
    freeTier: 'free',
    freeQuotaNote: 'Vocal TTS · /proxy/hume-tts',
    voiceModeHint: 'tts',
    supportedMethods: ['tts'],
    source: 'catalog',
    defaultPrompt:
      'Bonjour ! Ceci est un test de synthèse vocale expressive routée par le worker Cloudflare.',
  },
  {
    id: 'gemini-3.8-flash-tts',
    name: 'Gemini 3.8 Flash TTS',
    provider: 'gemini',
    proxyRoute: '/proxy/gemini-text',
    description: 'Synthèse vocale Gemini via /proxy/gemini-text (quota serré : 3 RPM · 10/j).',
    primaryInterface: 'voice',
    compatibleInterfaces: ['voice'],
    endpointKind: 'gemini-tts',
    freeTier: 'limited',
    freeQuotaNote: '3 RPM · 10/j · /proxy/gemini-text',
    quota: resolveModelQuota('gemini', 'gemini-3.8-flash-tts', 'Gemini 3.8 Flash TTS'),
    voiceModeHint: 'tts',
    supportedMethods: ['generateContent'],
    source: 'catalog',
    defaultPrompt:
      'Bienvenue sur Routeur IA Lab. Ce test vérifie la synthèse vocale Gemini.',
  },
  {
    id: 'gemini-3.5-flash-lite-voice',
    name: 'Gemini 3.5 Flash Lite (Micro & Transcription)',
    provider: 'gemini',
    proxyRoute: '/proxy/gemini-text',
    description: 'Capture micro, conversation vocale et transcription audio (500/j · 15 RPM).',
    primaryInterface: 'voice',
    compatibleInterfaces: ['voice', 'chat'],
    endpointKind: 'gemini-text',
    freeTier: 'free',
    freeQuotaNote: '15 RPM · 500/j · /proxy/gemini-text',
    quota: resolveModelQuota('gemini', 'gemini-3.5-flash-lite', 'Gemini 3.5 Flash Lite'),
    voiceModeHint: 'conversation',
    supportedMethods: ['generateContent'],
    source: 'catalog',
    defaultPrompt: 'Transcris et résume cet enregistrement vocal en français.',
  },
  {
    id: 'gemini-2.0-flash-exp-image-generation',
    name: 'Gemini Image / Nano Banana (Quota 0/0/0)',
    provider: 'gemini',
    proxyRoute: '/proxy/gemini-image',
    description: 'Génération d’images Gemini — quota 0/0/0 sur votre palier gratuit Google.',
    primaryInterface: 'image',
    compatibleInterfaces: ['image'],
    endpointKind: 'gemini-image',
    freeTier: 'paid',
    freeQuotaNote: 'Quota 0/0/0 · /proxy/gemini-image',
    quota: resolveModelQuota('gemini', 'gemini-2.0-flash-exp-image-generation', 'Nano Banana'),
    supportedMethods: ['generateContent'],
    source: 'catalog',
    defaultPrompt:
      'Une maquette architecturale minimaliste en bois clair et béton sur une table de studio lumineuse.',
  },
  {
    id: 'fal-ai/flux/schnell',
    name: 'fal.ai FLUX Schnell',
    provider: 'fal',
    proxyRoute: '/proxy/fal',
    description: 'Génération d’images rapide via POST /proxy/fal (__model).',
    primaryInterface: 'image',
    compatibleInterfaces: ['image'],
    endpointKind: 'fal-image',
    freeTier: 'free',
    freeQuotaNote: 'Selon crédits fal.ai · /proxy/fal',
    supportedMethods: ['fal'],
    source: 'catalog',
    defaultPrompt:
      'Un phare côtier minimaliste au lever du soleil, photographie argentique 35mm.',
  },
  {
    id: 'flux-bfl',
    name: 'Black Forest Labs (FLUX)',
    provider: 'flux',
    proxyRoute: '/proxy/flux-submit',
    description: 'Soumission asynchrone /proxy/flux-submit + sondage /proxy/flux-status.',
    primaryInterface: 'image',
    compatibleInterfaces: ['image'],
    endpointKind: 'flux-image',
    freeTier: 'limited',
    freeQuotaNote: 'Asynchrone · /proxy/flux-submit',
    supportedMethods: ['flux'],
    source: 'catalog',
    defaultPrompt:
      'Serre botanique en verre et acier sous une lumière matinale douce, rendu éditorial.',
  },
  {
    id: 'gemini-3.5-flash-lite-video',
    name: 'Gemini 3.5 Flash Lite (Analyse Vidéo)',
    provider: 'gemini',
    proxyRoute: '/proxy/gemini-text',
    description: 'Analyse de clips vidéo MP4/WebM via /proxy/gemini-text (500 RPD).',
    primaryInterface: 'video',
    compatibleInterfaces: ['video', 'chat'],
    endpointKind: 'gemini-text',
    freeTier: 'free',
    freeQuotaNote: '15 RPM · 500/j · /proxy/gemini-text',
    quota: resolveModelQuota('gemini', 'gemini-3.5-flash-lite', 'Gemini 3.5 Flash Lite'),
    supportedMethods: ['generateContent'],
    source: 'catalog',
    defaultPrompt:
      'Décris chronologiquement les scènes clés de cette vidéo et relève les éléments importants.',
  },
  {
    id: 'lyria-realtime',
    name: 'Lyria Realtime (Google)',
    provider: 'gemini',
    proxyRoute: '/proxy/gemini-text',
    description: 'Génération musicale temps réel Google (15 RPM · 1.5K req/jour).',
    primaryInterface: 'music',
    compatibleInterfaces: ['music'],
    endpointKind: 'musicgen',
    freeTier: 'free',
    freeQuotaNote: '15 RPM · 1.5K/j · Lyria Realtime',
    quota: resolveModelQuota('gemini', 'lyria-realtime', 'Lyria Realtime'),
    supportedMethods: ['musicgen'],
    source: 'catalog',
    defaultPrompt:
      'Warm ambient electronic track at 100 BPM with analog synth pads and soft electric piano.',
  },
  {
    id: 'musicgen',
    name: 'MusicGen (Hugging Face)',
    provider: 'musicgen',
    proxyRoute: '/proxy/musicgen',
    description: 'Génération musicale audio via POST /proxy/musicgen.',
    primaryInterface: 'music',
    compatibleInterfaces: ['music'],
    endpointKind: 'musicgen',
    freeTier: 'free',
    freeQuotaNote: 'Gratuit HF · /proxy/musicgen',
    supportedMethods: ['musicgen'],
    source: 'catalog',
    defaultPrompt:
      'Warm ambient electronic track at 100 BPM with analog synth pads and soft electric piano.',
  },
  {
    id: 'tripo3d',
    name: 'Tripo3D (Modèle 3D GLB)',
    provider: 'tripo',
    proxyRoute: '/proxy/tripo-submit',
    description:
      'Génération de vrais maillages 3D (.glb) via /proxy/tripo-submit et /proxy/tripo-status/<id>.',
    primaryInterface: '3d',
    compatibleInterfaces: ['3d'],
    endpointKind: 'tripo-3d',
    freeTier: 'free',
    freeQuotaNote: 'Asynchrone · /proxy/tripo-submit',
    supportedMethods: ['tripo'],
    source: 'catalog',
    defaultPrompt: 'A minimalist wooden and ceramic desk lamp, clean studio lighting',
  },
  {
    id: 'gemini-3.5-flash-lite-3d',
    name: 'Gemini 3.5 Flash Lite (Studio 3D JSON)',
    provider: 'gemini',
    proxyRoute: '/proxy/gemini-text',
    description: 'Assemblage procédural 3D Three.js via /proxy/gemini-text avec export .OBJ (500 RPD).',
    primaryInterface: '3d',
    compatibleInterfaces: ['3d', 'chat'],
    endpointKind: 'gemini-text',
    freeTier: 'free',
    freeQuotaNote: '15 RPM · 500/j · /proxy/gemini-text',
    quota: resolveModelQuota('gemini', 'gemini-3.5-flash-lite', 'Gemini 3.5 Flash Lite'),
    supportedMethods: ['generateContent'],
    source: 'catalog',
    defaultPrompt:
      'Un phare côtier minimaliste sur un socle rocheux avec lanterne vitrée.',
  },
  {
    id: 'gemini-4-live',
    name: 'Gemini 4 Live',
    provider: 'gemini',
    proxyRoute: '/proxy/gemini-live',
    description:
      'Dialogue vocal bidirectionnel WebSocket temps réel (PCM 16kHz/24kHz · RPM/RPD illimités).',
    primaryInterface: 'live',
    compatibleInterfaces: ['live', 'voice'],
    endpointKind: 'gemini-text',
    freeTier: 'free',
    freeQuotaNote: 'Live ∞ · 65K TPM · /proxy/gemini-live',
    quota: resolveModelQuota('gemini', 'gemini-4-live', 'Gemini 4 Live'),
    liveModalityHint: 'AUDIO',
    specialtyTag: 'API Live (WS)',
    supportedMethods: ['bidiGenerateContent'],
    source: 'catalog',
    defaultPrompt: 'Bonjour, peux-tu me répondre à voix haute en français en temps réel ?',
  },
  {
    id: 'gemini-3.8-live',
    name: 'Gemini 3.8 Live',
    provider: 'gemini',
    proxyRoute: '/proxy/gemini-live',
    description:
      'Modèle WebSocket temps réel haute fluidité (RPM/RPD illimités · 65K TPM).',
    primaryInterface: 'live',
    compatibleInterfaces: ['live', 'voice'],
    endpointKind: 'gemini-text',
    freeTier: 'free',
    freeQuotaNote: 'Live ∞ · 65K TPM · /proxy/gemini-live',
    quota: resolveModelQuota('gemini', 'gemini-3.8-live', 'Gemini 3.8 Live'),
    liveModalityHint: 'AUDIO',
    specialtyTag: 'API Live (WS)',
    supportedMethods: ['bidiGenerateContent'],
    source: 'catalog',
    defaultPrompt: 'Discutons en direct de la météo et du développement web.',
  },
  {
    id: 'gemini-4-live-translate',
    name: 'Gemini 4 Live Translate',
    provider: 'gemini',
    proxyRoute: '/proxy/gemini-live',
    description:
      'Traduction simultanée WebSocket (modalité TEXT · RPM/RPD illimités · 20K TPM).',
    primaryInterface: 'live',
    compatibleInterfaces: ['live', 'voice'],
    endpointKind: 'gemini-text',
    freeTier: 'free',
    freeQuotaNote: 'Live ∞ · 20K TPM · /proxy/gemini-live',
    quota: resolveModelQuota('gemini', 'gemini-4-live-translate', 'Gemini 4 Live Translate'),
    liveModalityHint: 'TEXT',
    specialtyTag: 'Traduction Live',
    supportedMethods: ['bidiGenerateContent'],
    source: 'catalog',
    defaultPrompt: 'Traduis instantanément en anglais tout ce que je dis ou écris.',
  },
  {
    id: 'gemini-3.5-transcribe-live',
    name: 'Gemini 3.5 Transcribe Live',
    provider: 'gemini',
    proxyRoute: '/proxy/gemini-live',
    description:
      'Transcription audio temps réel en continu via WebSocket (modalité TEXT · RPM/RPD illimités).',
    primaryInterface: 'live',
    compatibleInterfaces: ['live', 'voice'],
    endpointKind: 'gemini-text',
    freeTier: 'free',
    freeQuotaNote: 'Live ∞ · 20K TPM · /proxy/gemini-live',
    quota: resolveModelQuota('gemini', 'gemini-3.5-transcribe-live', 'Gemini 3.5 Transcribe Live'),
    liveModalityHint: 'TEXT',
    specialtyTag: 'Transcription Live',
    supportedMethods: ['bidiGenerateContent'],
    source: 'catalog',
    defaultPrompt: 'Transcris fidèlement ma voix en direct avec la ponctuation.',
  },
  {
    id: 'gemini-2.5-flash-native-audio-dialog',
    name: 'Gemini 2.5 Flash Native Audio Dialog',
    provider: 'gemini',
    proxyRoute: '/proxy/gemini-live',
    description:
      'Dialogue vocal natif ultra-faible latence (RPM/RPD illimités · 1M TPM).',
    primaryInterface: 'live',
    compatibleInterfaces: ['live', 'voice'],
    endpointKind: 'gemini-text',
    freeTier: 'free',
    freeQuotaNote: 'Live ∞ · 1M TPM · /proxy/gemini-live',
    quota: resolveModelQuota(
      'gemini',
      'gemini-2.5-flash-native-audio-dialog',
      'Gemini 2.5 Flash Native Audio Dialog'
    ),
    liveModalityHint: 'AUDIO',
    specialtyTag: 'API Live (WS)',
    supportedMethods: ['bidiGenerateContent'],
    source: 'catalog',
    defaultPrompt: 'Parlons de façon naturelle, interromps-toi si je reprends la parole.',
  },
  {
    id: 'gemini-embedding-001',
    name: 'Gemini Embedding 1 / API Brute',
    provider: 'gemini',
    proxyRoute: '/proxy/gemini-embed',
    description:
      'Calcul de vecteurs sémantiques, similarité cosinus (100 RPM · 1K/j) et explorateur JSON brut.',
    primaryInterface: 'other',
    compatibleInterfaces: ['other'],
    endpointKind: 'gemini-embed',
    freeTier: 'free',
    freeQuotaNote: '100 RPM · 1K/j · /proxy/gemini-embed',
    quota: resolveModelQuota('gemini', 'gemini-embedding-001', 'Gemini Embedding 1'),
    specialtyTag: 'Embeddings',
    supportedMethods: ['embedContent', 'raw'],
    source: 'catalog',
    defaultPrompt: 'Comment déployer un proxy sécurisé sur Cloudflare Workers ?',
  },
  {
    id: 'gemini-decision-1',
    name: 'Gemini Decision 1',
    provider: 'gemini',
    proxyRoute: '/proxy/gemini-text',
    description:
      'Classification calibrée oui/non, choix multiple et notation sur grille (200 RPM · 10K/j).',
    primaryInterface: 'other',
    compatibleInterfaces: ['other', 'chat'],
    endpointKind: 'gemini-text',
    freeTier: 'free',
    freeQuotaNote: '200 RPM · 10K/j · /proxy/gemini-text',
    quota: resolveModelQuota('gemini', 'gemini-decision-1', 'Gemini Decision 1'),
    specialtyTag: 'API Decisions',
    supportedMethods: ['generateContent'],
    source: 'catalog',
    defaultPrompt: 'Le client demande un remboursement après 45 jours : accepter ou refuser ?',
  },
];

export function resolveApiModelId(entry: GeminiModelEntry): string {
  if (
    entry.id === 'gemini-3.5-flash-lite-video' ||
    entry.id === 'gemini-3.5-flash-lite-3d' ||
    entry.id === 'gemini-3.5-flash-lite-voice'
  ) {
    return 'gemini-3.5-flash-lite';
  }
  if (
    entry.id === 'gemini-2.5-flash-video-analysis' ||
    entry.id === 'gemini-2.5-flash-3d' ||
    entry.id === 'gemini-2.5-flash-voice'
  ) {
    return 'gemini-2.5-flash';
  }
  return entry.id;
}

function detectPricingFreeTier(
  provider: string,
  lowerId: string,
  obj: Record<string, unknown> | null
): FreeTierLevel | null {
  if (!obj) return null;

  if (typeof obj.free === 'boolean') {
    return obj.free ? 'free' : 'paid';
  }
  if (typeof obj.is_free === 'boolean') {
    return obj.is_free ? 'free' : 'paid';
  }
  if (typeof obj.isFree === 'boolean') {
    return obj.isFree ? 'free' : 'paid';
  }
  if (typeof obj.tier === 'string') {
    const t = obj.tier.toLowerCase();
    if (t === 'free') return 'free';
    if (t === 'limited') return 'limited';
    if (t === 'paid' || t === 'pro') return 'paid';
  }

  const pricing =
    obj.pricing && typeof obj.pricing === 'object'
      ? (obj.pricing as Record<string, unknown>)
      : null;
  if (pricing) {
    const pPrompt = Number(pricing.prompt ?? 0);
    const pComp = Number(pricing.completion ?? 0);
    if (!Number.isNaN(pPrompt) && !Number.isNaN(pComp)) {
      if (pPrompt === 0 && pComp === 0) {
        return 'free';
      }
      if (pPrompt > 0 || pComp > 0) {
        return 'paid';
      }
    }
  }

  if (provider === 'openrouter') {
    if (
      lowerId.includes(':free') ||
      lowerId === 'openrouter/free' ||
      lowerId === 'openrouter-free-auto'
    ) {
      return 'free';
    }
    return 'paid';
  }

  return null;
}

function extractStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val.map((v) => String(v).toLowerCase());
}

export function buildEntryFromProviderAndModel(
  providerRaw: string,
  item: unknown
): GeminiModelEntry {
  const provider = providerRaw.toLowerCase().trim();
  const obj = item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
  const rawId =
    typeof item === 'string'
      ? item
      : String(obj?.id ?? obj?.model ?? obj?.name ?? 'auto');
  const id = rawId.replace(/^models\//, '').trim();
  const displayName =
    typeof obj?.displayName === 'string' && obj.displayName.trim()
      ? obj.displayName.trim()
      : typeof obj?.name === 'string' && obj.name.trim()
        ? obj.name.trim()
        : id;
  const lowerId = id.toLowerCase();
  const providerLabel = PROVIDER_LABELS[provider] ?? provider;

  const pipelineTag = String(
    obj?.pipeline_tag ?? obj?.task ?? obj?.type ?? obj?.category ?? ''
  ).toLowerCase();
  const arch =
    obj?.architecture && typeof obj.architecture === 'object'
      ? (obj.architecture as Record<string, unknown>)
      : null;
  const modalityStr = String(arch?.modality ?? obj?.modality ?? '').toLowerCase();
  const outputModalities = extractStringArray(
    arch?.output_modalities ?? obj?.output_modalities
  );
  const inputModalities = extractStringArray(
    arch?.input_modalities ?? obj?.input_modalities
  );
  const supportedMethods = extractStringArray(
    obj?.supportedGenerationMethods ?? obj?.supported_methods
  );

  const contextLengthRaw = Number(
    obj?.context_length ?? obj?.max_context_length ?? obj?.inputTokenLimit ?? 0
  );
  const inputTokenLimit =
    Number.isFinite(contextLengthRaw) && contextLengthRaw > 0
      ? contextLengthRaw
      : undefined;

  const customRoute =
    typeof obj?.proxyRoute === 'string'
      ? obj.proxyRoute
      : typeof obj?.route === 'string'
        ? obj.route
        : undefined;

  let primaryInterface: InterfaceKind = 'chat';
  let compatibleInterfaces: InterfaceKind[] = ['chat', 'other'];
  let endpointKind: EndpointKind = 'openai-chat';
  let proxyRoute = customRoute || `/proxy/${provider}`;
  let freeTier: FreeTierLevel = 'free';
  let voiceModeHint: 'tts' | 'stt' | 'conversation' | undefined;
  let liveModalityHint: 'AUDIO' | 'TEXT' | undefined;
  let specialtyTag: string | undefined;
  let isDeprecated = false;
  let defaultPrompt =
    'Présente brièvement tes capacités et réponds en français.';

  const isEmbeddingOrRerankOrGuard =
    lowerId.includes('embed') ||
    lowerId.includes('bge-') ||
    lowerId.includes('/bge') ||
    lowerId.includes('e5-') ||
    lowerId.includes('gte-') ||
    lowerId.includes('voyage') ||
    lowerId.includes('rerank') ||
    lowerId.includes('moderation') ||
    lowerId.includes('llama-guard') ||
    lowerId.includes('guard-') ||
    lowerId.includes('shieldgemma') ||
    lowerId.includes('safeguard') ||
    lowerId === 'aqa' ||
    lowerId.includes('deplot') ||
    lowerId.includes('nebius-ocr') ||
    lowerId.includes('-ocr') ||
    pipelineTag === 'feature-extraction' ||
    pipelineTag === 'sentence-similarity' ||
    (supportedMethods.length > 0 &&
      supportedMethods.every((m) => m.includes('embed')) &&
      !supportedMethods.some((m) => m.includes('generate')));

  const is3D =
    provider === 'tripo' ||
    provider === 'tripo3d' ||
    provider === 'meshy' ||
    lowerId.includes('tripo') ||
    lowerId.includes('meshy') ||
    lowerId.includes('shap-e') ||
    lowerId.includes('point-e') ||
    lowerId.includes('instantmesh') ||
    lowerId.includes('hunyuan3d') ||
    pipelineTag.includes('3d');

  const isMusic =
    provider === 'musicgen' ||
    provider === 'lyria' ||
    lowerId.includes('musicgen') ||
    lowerId.includes('audiogen') ||
    lowerId.includes('lyria') ||
    lowerId.includes('riffusion') ||
    pipelineTag.includes('music');

  const isVideo =
    lowerId.startsWith('veo') ||
    lowerId.includes('/veo') ||
    lowerId.includes('sora') ||
    lowerId.includes('kling') ||
    lowerId.includes('cogvideo') ||
    lowerId.includes('hunyuan-video') ||
    lowerId.includes('wan2') ||
    lowerId.includes('wan-') ||
    lowerId.includes('mochi') ||
    lowerId.includes('ltx-video') ||
    lowerId.includes('video-analysis') ||
    lowerId.includes('video-gen') ||
    pipelineTag.includes('video') ||
    outputModalities.includes('video') ||
    modalityStr.endsWith('->video');

  const isImageGen =
    provider === 'fal' ||
    provider === 'flux' ||
    provider === 'bfl' ||
    lowerId.includes('gemini-image') ||
    lowerId.includes('image-generation') ||
    lowerId.includes('image-preview') ||
    lowerId.includes('imagen') ||
    lowerId.includes('nano-banana') ||
    lowerId.includes('flux') ||
    lowerId.includes('stable-diffusion') ||
    lowerId.includes('sdxl') ||
    lowerId.includes('sd3') ||
    lowerId.includes('dall-e') ||
    lowerId.includes('recraft') ||
    lowerId.includes('ideogram') ||
    lowerId.includes('playground-v') ||
    lowerId.includes('kandinsky') ||
    lowerId.includes('kolors') ||
    lowerId.includes('gpt-image') ||
    pipelineTag === 'text-to-image' ||
    pipelineTag === 'image-to-image' ||
    (outputModalities.includes('image') && !outputModalities.includes('text')) ||
    modalityStr === 'text->image';

  const isLiveWebsocketModel =
    (provider === 'gemini' || provider === 'google') &&
    (lowerId.includes('-live') ||
      lowerId.endsWith('live') ||
      lowerId.includes('native-audio') ||
      supportedMethods.includes('bidigeneratecontent'));

  const isVoiceOrAudio =
    provider === 'hume' ||
    provider === 'hume-tts' ||
    provider === 'elevenlabs' ||
    lowerId.includes('whisper') ||
    lowerId.includes('tts') ||
    lowerId.includes('-stt') ||
    lowerId.includes('transcribe') ||
    lowerId.includes('parler') ||
    lowerId.includes('kokoro') ||
    lowerId.includes('orpheus') ||
    lowerId.includes('playai') ||
    lowerId.includes('voxtral') ||
    lowerId.includes('audio-preview') ||
    lowerId.includes('realtime-preview') ||
    pipelineTag === 'text-to-speech' ||
    pipelineTag === 'automatic-speech-recognition' ||
    pipelineTag === 'audio-to-audio' ||
    (outputModalities.includes('audio') && !outputModalities.includes('text'));

  const isSpecialAgentOrDecision =
    lowerId.includes('decision') ||
    lowerId.includes('robotics') ||
    lowerId.includes('computer-use') ||
    lowerId.includes('deep-research');

  // Determine provider endpoint & adapted interface
  if (provider === 'gemini' || provider === 'google') {
    proxyRoute = customRoute || '/proxy/gemini-text';
    if (
      lowerId.includes('1.0') ||
      lowerId.includes('1.5-pro-001') ||
      lowerId.includes('1.5-flash-001') ||
      lowerId.includes('palm') ||
      lowerId.includes('bison')
    ) {
      isDeprecated = true;
    }

    if (isLiveWebsocketModel) {
      primaryInterface = 'live';
      compatibleInterfaces = ['live', 'voice'];
      endpointKind = 'gemini-text';
      proxyRoute = customRoute || '/proxy/gemini-live';
      const isTextOnlyLive =
        lowerId.includes('translate') || lowerId.includes('transcribe');
      liveModalityHint = isTextOnlyLive ? 'TEXT' : 'AUDIO';
      specialtyTag = lowerId.includes('translate')
        ? 'Traduction Live'
        : lowerId.includes('transcribe')
          ? 'Transcription Live'
          : 'API Live (WS)';
      defaultPrompt = isTextOnlyLive
        ? 'Traduis ou transcris mon flux audio en direct.'
        : 'Bonjour ! Réponds-moi à voix haute en temps réel.';
    } else if (isEmbeddingOrRerankOrGuard || isSpecialAgentOrDecision) {
      primaryInterface = 'other';
      compatibleInterfaces = ['other'];
      const isEmbed = lowerId.includes('embed');
      endpointKind = isEmbed ? 'gemini-embed' : 'gemini-text';
      if (isEmbed) {
        proxyRoute = customRoute || '/proxy/gemini-embed';
      }
      specialtyTag = isEmbed
        ? 'Embeddings'
        : lowerId.includes('decision')
          ? 'API Decisions'
          : 'Spécialisé';
    } else if (isMusic) {
      primaryInterface = 'music';
      compatibleInterfaces = ['music'];
      endpointKind = 'musicgen';
      specialtyTag = 'Musique (Lyria)';
      defaultPrompt = 'Warm ambient synth and acoustic piano loop at 95 BPM.';
    } else if (isVideo) {
      primaryInterface = 'video';
      compatibleInterfaces = ['video', 'other'];
      endpointKind = 'gemini-text';
      specialtyTag = 'Vidéo';
      defaultPrompt = 'Décris chronologiquement les scènes clés de cette vidéo.';
    } else if (isImageGen) {
      primaryInterface = 'image';
      compatibleInterfaces = ['image'];
      endpointKind = 'gemini-image';
      proxyRoute = customRoute || '/proxy/gemini-image';
      defaultPrompt =
        'Une maquette architecturale minimaliste en bois clair et béton sur une table lumineuse.';
    } else if (isVoiceOrAudio) {
      primaryInterface = 'voice';
      compatibleInterfaces = ['voice'];
      endpointKind = lowerId.includes('tts') ? 'gemini-tts' : 'gemini-text';
      const isStt = lowerId.includes('transcribe');
      voiceModeHint = lowerId.includes('tts') ? 'tts' : isStt ? 'stt' : 'conversation';
      specialtyTag = isStt ? 'Transcription' : lowerId.includes('tts') ? 'TTS' : 'Vocal';
      defaultPrompt = 'Bonjour ! Test vocal via le routeur Cloudflare.';
    } else {
      primaryInterface = 'chat';
      compatibleInterfaces = ['chat', 'voice', 'video', '3d', 'other'];
      endpointKind = 'gemini-text';
    }

    if (lowerId.includes('pro') && !lowerId.includes('flash')) {
      freeTier = 'limited';
    } else if (lowerId.includes('tts') || lowerId.includes('veo') || lowerId.includes('imagen')) {
      freeTier = 'limited';
    }
  } else if (provider === 'claude' || provider === 'anthropic') {
    primaryInterface = 'chat';
    compatibleInterfaces = ['chat', 'other'];
    endpointKind = 'claude';
    proxyRoute = customRoute || '/proxy/claude';
    freeTier = 'limited';
  } else if (is3D) {
    primaryInterface = '3d';
    compatibleInterfaces = ['3d'];
    endpointKind = 'tripo-3d';
    proxyRoute = customRoute || '/proxy/tripo-submit';
    defaultPrompt = 'A detailed ceramic and brass vintage compass, clean studio lighting';
  } else if (isMusic) {
    primaryInterface = 'music';
    compatibleInterfaces = ['music'];
    endpointKind = 'musicgen';
    proxyRoute = customRoute || '/proxy/musicgen';
    defaultPrompt = 'Warm ambient synth and acoustic piano loop at 95 BPM.';
  } else if (provider === 'hume' || provider === 'hume-tts') {
    primaryInterface = 'voice';
    compatibleInterfaces = ['voice'];
    endpointKind = 'hume-tts';
    proxyRoute = customRoute || '/proxy/hume-tts';
    voiceModeHint = 'tts';
    defaultPrompt = 'Bonjour ! Voici une démonstration vocale via Hume AI.';
  } else if (provider === 'fal') {
    primaryInterface = 'image';
    compatibleInterfaces = ['image'];
    endpointKind = 'fal-image';
    proxyRoute = customRoute || '/proxy/fal';
    defaultPrompt = 'A minimalist architectural pavilion in misty pine forest, 35mm photo.';
  } else if (provider === 'flux' || provider === 'bfl') {
    primaryInterface = 'image';
    compatibleInterfaces = ['image'];
    endpointKind = 'flux-image';
    proxyRoute = customRoute || '/proxy/flux-submit';
    freeTier = 'limited';
    defaultPrompt = 'A coastal lighthouse at dawn on basalt rocks, soft editorial lighting.';
  } else if (isEmbeddingOrRerankOrGuard) {
    primaryInterface = 'other';
    compatibleInterfaces = ['other'];
    endpointKind = 'openai-chat';
    proxyRoute = customRoute || `/proxy/${provider}`;
    specialtyTag = lowerId.includes('rerank')
      ? 'Reranker'
      : lowerId.includes('guard') || lowerId.includes('moderation') || lowerId.includes('shield')
        ? 'Modération / Sécurité'
        : lowerId.includes('ocr')
          ? 'OCR'
          : 'Embeddings';
  } else if (isVideo) {
    primaryInterface = 'video';
    compatibleInterfaces = ['video', 'other'];
    endpointKind = 'openai-chat';
    proxyRoute = customRoute || `/proxy/${provider}`;
    specialtyTag = 'Vidéo';
  } else if (isImageGen) {
    primaryInterface = 'image';
    compatibleInterfaces = ['image', 'other'];
    endpointKind = provider === 'fal' ? 'fal-image' : 'openai-chat';
    proxyRoute = customRoute || `/proxy/${provider}`;
    specialtyTag = 'Génération d’image';
    defaultPrompt = 'A minimalist architectural pavilion in misty pine forest, 35mm photo.';
  } else if (isVoiceOrAudio) {
    primaryInterface = 'voice';
    compatibleInterfaces = ['voice', 'other'];
    endpointKind = 'openai-chat';
    proxyRoute = customRoute || `/proxy/${provider}`;
    const isStt =
      lowerId.includes('whisper') ||
      lowerId.includes('stt') ||
      lowerId.includes('transcribe') ||
      pipelineTag === 'automatic-speech-recognition';
    voiceModeHint = isStt ? 'stt' : 'tts';
    specialtyTag = isStt ? 'Transcription (STT)' : 'Audio / Vocal';
  } else {
    primaryInterface = 'chat';
    compatibleInterfaces = ['chat', '3d', 'other'];
    endpointKind = 'openai-chat';
    proxyRoute = customRoute || `/proxy/${provider}`;
    if (
      lowerId.includes('vl') ||
      lowerId.includes('vision') ||
      lowerId.includes('pixtral') ||
      inputModalities.includes('image') ||
      modalityStr.includes('image')
    ) {
      specialtyTag = 'Vision + Chat';
    } else if (
      lowerId.includes('r1') ||
      lowerId.includes('qwq') ||
      lowerId.includes('thinking') ||
      lowerId.includes('reason')
    ) {
      specialtyTag = 'Raisonnement';
    } else if (lowerId.includes('coder') || lowerId.includes('codestral')) {
      specialtyTag = 'Code';
    }
  }

  // Override freeTier cleanly based on pricing/metadata, OpenRouter rules, or AI Studio quota profile
  const detectedTier = detectPricingFreeTier(provider, lowerId, obj);
  if (detectedTier) {
    freeTier = detectedTier;
  } else if (provider === 'openrouter') {
    freeTier =
      lowerId.includes(':free') ||
      lowerId === 'openrouter/free' ||
      lowerId === 'openrouter-free-auto'
        ? 'free'
        : 'paid';
  }

  const quota = resolveModelQuota(provider, id, displayName);
  if (quota) {
    if (quota.status === 'zero') {
      freeTier = 'paid';
    } else if (quota.status === 'scarce') {
      freeTier = 'limited';
    } else if (quota.status === 'generous') {
      freeTier = 'free';
    }
  }

  const noteParts = [providerLabel, proxyRoute];
  if (quota) noteParts.push(quota.label);
  if (specialtyTag) noteParts.push(specialtyTag);
  if (isDeprecated) noteParts.push('Déprécié');

  return {
    id,
    name: provider === 'gemini' ? displayName : `${displayName}`,
    provider,
    proxyRoute,
    description:
      typeof obj?.description === 'string' && obj.description.trim()
        ? obj.description.trim()
        : `Modèle ${providerLabel} accessible via ${proxyRoute}.`,
    primaryInterface,
    compatibleInterfaces,
    endpointKind,
    freeTier,
    freeQuotaNote: noteParts.join(' · '),
    inputTokenLimit,
    supportedMethods: supportedMethods.length > 0 ? supportedMethods : ['proxy'],
    source: 'worker',
    defaultPrompt,
    voiceModeHint,
    liveModalityHint,
    specialtyTag,
    isDeprecated,
    quota,
  };
}

/**
 * Parses GET /models responses from the user's Cloudflare Worker regardless of exact grouping shape:
 * - { providers: { groq: [...], gemini: [...] } }
 * - { models: { groq: [...], ... } } or { models: [...] }
 * - { groq: [...], cerebras: [...], ... }
 * - top-level array of { id, provider, ... }
 */
export function parseProxyCatalogResponse(raw: unknown): GeminiModelEntry[] {
  const results: GeminiModelEntry[] = [];
  const seen = new Set<string>();

  const pushEntry = (entry: GeminiModelEntry) => {
    const key = getModelKey(entry);
    if (seen.has(key)) return;
    seen.add(key);
    results.push(entry);
  };

  if (!raw || typeof raw !== 'object') return results;

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const provider = String(rec.provider ?? rec.owned_by ?? 'gemini');
      pushEntry(buildEntryFromProviderAndModel(provider, rec));
    }
    return results;
  }

  const root = raw as Record<string, unknown>;
  const container =
    root.providers && typeof root.providers === 'object'
      ? (root.providers as Record<string, unknown>)
      : root.models && typeof root.models === 'object' && !Array.isArray(root.models)
        ? (root.models as Record<string, unknown>)
        : root.data && typeof root.data === 'object' && !Array.isArray(root.data)
          ? (root.data as Record<string, unknown>)
          : Array.isArray(root.models)
            ? null
            : root;

  if (Array.isArray(root.models)) {
    for (const item of root.models) {
      if (typeof item === 'string') {
        pushEntry(buildEntryFromProviderAndModel('gemini', item));
      } else if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        const provider = String(rec.provider ?? rec.owned_by ?? 'gemini');
        pushEntry(buildEntryFromProviderAndModel(provider, rec));
      }
    }
  }

  if (container) {
    for (const [key, value] of Object.entries(container)) {
      if (
        key === 'ok' ||
        key === 'cached' ||
        key === 'timestamp' ||
        key === 'updatedAt' ||
        key === 'count' ||
        key === 'total' ||
        key === 'error'
      ) {
        continue;
      }
      if (Array.isArray(value)) {
        for (const item of value) {
          pushEntry(buildEntryFromProviderAndModel(key, item));
        }
      } else if (value && typeof value === 'object') {
        const nested = value as Record<string, unknown>;
        if (Array.isArray(nested.models)) {
          for (const item of nested.models) {
            pushEntry(buildEntryFromProviderAndModel(key, item));
          }
        } else if (Array.isArray(nested.data)) {
          for (const item of nested.data) {
            pushEntry(buildEntryFromProviderAndModel(key, item));
          }
        } else if (nested.enabled !== false && nested.available !== false) {
          pushEntry(
            buildEntryFromProviderAndModel(key, String(nested.defaultModel ?? key))
          );
        }
      } else if (value === true) {
        pushEntry(buildEntryFromProviderAndModel(key, key));
      }
    }
  }

  return results;
}

export function mergeProxyCatalogModels(
  catalog: GeminiModelEntry[],
  synced: GeminiModelEntry[]
): GeminiModelEntry[] {
  if (synced.length === 0) return catalog;
  const byKey = new Map<string, GeminiModelEntry>();
  for (const item of catalog) {
    byKey.set(getModelKey(item), item);
  }
  for (const entry of synced) {
    const key = getModelKey(entry);
    const existing = byKey.get(key);
    if (existing) {
      byKey.set(key, {
        ...existing,
        ...entry,
        compatibleInterfaces:
          existing.compatibleInterfaces.length > entry.compatibleInterfaces.length
            ? existing.compatibleInterfaces
            : entry.compatibleInterfaces,
        source: 'worker',
      });
    } else {
      byKey.set(key, entry);
    }
  }
  return Array.from(byKey.values());
}

export function getProviderSummary(
  models: GeminiModelEntry[]
): Array<{ provider: string; label: string; count: number }> {
  const counts = new Map<string, number>();
  for (const m of models) {
    counts.set(m.provider, (counts.get(m.provider) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([provider, count]) => ({
      provider,
      label: PROVIDER_LABELS[provider] ?? provider,
      count,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function filterModels(
  models: GeminiModelEntry[],
  options: {
    search: string;
    interfaceFilter: InterfaceKind | 'all';
    providerFilter?: string;
    statusFilter?: ModelStatusFilter;
    freeOnly: boolean;
    testResults?: Record<string, ModelTestResult>;
  }
): GeminiModelEntry[] {
  const q = options.search.trim().toLowerCase();
  const providerFilter = options.providerFilter ?? 'all';
  const statusFilter = options.statusFilter ?? 'all';
  const testResults = options.testResults ?? {};

  return models.filter((m) => {
    if (options.freeOnly && m.freeTier === 'paid') {
      return false;
    }
    if (providerFilter !== 'all' && m.provider !== providerFilter) {
      return false;
    }
    if (
      options.interfaceFilter !== 'all' &&
      m.primaryInterface !== options.interfaceFilter
    ) {
      return false;
    }
    if (statusFilter !== 'all') {
      const res = testResults[getModelKey(m)];
      if (statusFilter === 'ok' && res?.status !== 'ok') return false;
      if (
        statusFilter === 'high-quota' &&
        !isHighQuotaModel(m.provider, m.freeTier, m.quota)
      ) {
        return false;
      }
      if (statusFilter === 'untested' && res !== undefined) return false;
      if (
        statusFilter === 'hide-errors' &&
        (m.quota?.status === 'zero' ||
          (res &&
            (res.status === '404' ||
              res.status === 'quota' ||
              res.status === 'error' ||
              res.status === 'auth')))
      ) {
        return false;
      }
      if (
        statusFilter === 'errors' &&
        (!res || res.status === 'ok' || res.status === 'unsupported')
      ) {
        return false;
      }
    }
    if (!q) return true;
    return (
      m.id.toLowerCase().includes(q) ||
      m.name.toLowerCase().includes(q) ||
      m.provider.toLowerCase().includes(q) ||
      m.proxyRoute.toLowerCase().includes(q) ||
      (m.specialtyTag?.toLowerCase().includes(q) ?? false) ||
      m.description.toLowerCase().includes(q)
    );
  });
}
