export type QuotaTierStatus = 'generous' | 'scarce' | 'zero' | 'unknown';

export interface QuotaSpec {
  bucketKey: string;
  rpm: number | 'unlimited' | null;
  tpm: number | null;
  rpd: number | 'unlimited' | null;
  status: QuotaTierStatus;
  label: string;
  detail: string;
  skipInBatch: boolean;
  isLiveApi?: boolean;
  recommendedAlternative?: string;
}

export interface QuotaUsageRecord {
  day: string; // YYYY-MM-DD
  dayCount: number;
  recentTimestamps: number[];
}

export type QuotaUsageStore = Record<string, QuotaUsageRecord>;

export const QUOTA_USAGE_STORAGE_KEY = 'routeur-ia-quota-usage-v1';

interface GeminiQuotaRule {
  bucketKey: string;
  match: (normId: string, normName: string) => boolean;
  rpm: number | 'unlimited';
  tpm: number | null;
  rpd: number | 'unlimited';
  status: QuotaTierStatus;
  label: string;
  detail: string;
  isLiveApi?: boolean;
  recommendedAlternative?: string;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/^models\//, '')
    .replace(/[_\s]+/g, '-')
    .trim();
}

const GEMINI_QUOTA_RULES: GeminiQuotaRule[] = [
  // --- API Live (RPM / RPD illimités via WebSocket Live) ---
  {
    bucketKey: 'gemini-4-live-translate',
    match: (id, name) => id.includes('4-live-translate') || name.includes('4-live-translate'),
    rpm: 'unlimited',
    tpm: 20000,
    rpd: 'unlimited',
    status: 'generous',
    label: 'Live ∞ · 20K TPM',
    detail: 'API Live : RPM Illimité · 20K TPM · RPD Illimité (WebSocket temps réel)',
    isLiveApi: true,
  },
  {
    bucketKey: 'gemini-4-live',
    match: (id, name) => id.includes('4-live') || name.includes('4-live'),
    rpm: 'unlimited',
    tpm: 65000,
    rpd: 'unlimited',
    status: 'generous',
    label: 'Live ∞ · 65K TPM',
    detail: 'API Live : RPM Illimité · 65K TPM · RPD Illimité (WebSocket temps réel)',
    isLiveApi: true,
  },
  {
    bucketKey: 'gemini-3.8-live',
    match: (id, name) => id.includes('3.8-live') || name.includes('3.8-live'),
    rpm: 'unlimited',
    tpm: 65000,
    rpd: 'unlimited',
    status: 'generous',
    label: 'Live ∞ · 65K TPM',
    detail: 'API Live : RPM Illimité · 65K TPM · RPD Illimité (WebSocket temps réel)',
    isLiveApi: true,
  },
  {
    bucketKey: 'gemini-3.5-transcribe-live',
    match: (id, name) =>
      id.includes('3.5-transcribe-live') || name.includes('3.5-transcribe-live'),
    rpm: 'unlimited',
    tpm: 20000,
    rpd: 'unlimited',
    status: 'generous',
    label: 'Live ∞ · 20K TPM',
    detail: 'API Live : RPM Illimité · 20K TPM · RPD Illimité (Transcription temps réel)',
    isLiveApi: true,
  },
  {
    bucketKey: 'gemini-3.5-live-translate',
    match: (id, name) =>
      id.includes('3.5-live-translate') || name.includes('3.5-live-translate'),
    rpm: 'unlimited',
    tpm: 20000,
    rpd: 'unlimited',
    status: 'generous',
    label: 'Live ∞ · 20K TPM',
    detail: 'API Live : RPM Illimité · 20K TPM · RPD Illimité',
    isLiveApi: true,
  },
  {
    bucketKey: 'gemini-3-flash-live',
    match: (id, name) =>
      id.includes('3-flash-live') ||
      id.includes('3.0-flash-live') ||
      name.includes('3-flash-live'),
    rpm: 'unlimited',
    tpm: 65000,
    rpd: 'unlimited',
    status: 'generous',
    label: 'Live ∞ · 65K TPM',
    detail: 'API Live : RPM Illimité · 65K TPM · RPD Illimité',
    isLiveApi: true,
  },
  {
    bucketKey: 'gemini-2.5-flash-native-audio',
    match: (id, name) =>
      id.includes('native-audio') || name.includes('native-audio'),
    rpm: 'unlimited',
    tpm: 1000000,
    rpd: 'unlimited',
    status: 'generous',
    label: 'Live ∞ · 1M TPM',
    detail: 'API Live Native Audio : RPM Illimité · 1M TPM · RPD Illimité',
    isLiveApi: true,
  },

  // --- TTS Models (3 RPM · 10K TPM · 10 RPD) & Pro TTS (0/0/0) ---
  {
    bucketKey: 'gemini-2.5-pro-tts',
    match: (id, name) => id.includes('2.5-pro-tts') || name.includes('2.5-pro-tts'),
    rpm: 0,
    tpm: 0,
    rpd: 0,
    status: 'zero',
    label: 'Quota 0/0/0',
    detail: 'Quota 0 / 0 / 0 sur ce compte Google AI Studio.',
    recommendedAlternative: 'gemini-3.8-flash-tts',
  },
  {
    bucketKey: 'gemini-3.8-flash-lite-tts',
    match: (id, name) =>
      id.includes('3.8-flash-lite-tts') || name.includes('3.8-flash-lite-tts'),
    rpm: 3,
    tpm: 10000,
    rpd: 10,
    status: 'scarce',
    label: '3 RPM · 10/j',
    detail: 'Quota serré : 3 RPM · 10K TPM · 10 requêtes/jour.',
    recommendedAlternative: 'hume-tts',
  },
  {
    bucketKey: 'gemini-3.8-flash-tts',
    match: (id, name) =>
      id.includes('3.8-flash-tts') || name.includes('3.8-flash-tts'),
    rpm: 3,
    tpm: 10000,
    rpd: 10,
    status: 'scarce',
    label: '3 RPM · 10/j',
    detail: 'Quota serré : 3 RPM · 10K TPM · 10 requêtes/jour.',
    recommendedAlternative: 'hume-tts',
  },
  {
    bucketKey: 'gemini-3.1-flash-tts',
    match: (id, name) =>
      id.includes('3.1-flash-tts') || name.includes('3.1-flash-tts'),
    rpm: 3,
    tpm: 10000,
    rpd: 10,
    status: 'scarce',
    label: '3 RPM · 10/j',
    detail: 'Quota serré : 3 RPM · 10K TPM · 10 requêtes/jour.',
    recommendedAlternative: 'hume-tts',
  },
  {
    bucketKey: 'gemini-2.5-flash-tts',
    match: (id, name) =>
      (id.includes('2.5-flash') && id.includes('tts')) ||
      name.includes('2.5-flash-tts'),
    rpm: 3,
    tpm: 10000,
    rpd: 10,
    status: 'scarce',
    label: '3 RPM · 10/j',
    detail: 'Quota serré : 3 RPM · 10K TPM · 10 requêtes/jour.',
    recommendedAlternative: 'hume-tts',
  },

  // --- Image Generation Gemini / Nano Banana / Imagen (0 / 0 / 0) ---
  {
    bucketKey: 'gemini-image-zero',
    match: (id, name) =>
      id.includes('nano-banana') ||
      name.includes('nano-banana') ||
      id.includes('imagen') ||
      id.includes('-image') ||
      id.includes('image-generation') ||
      id.includes('image-preview'),
    rpm: 0,
    tpm: 0,
    rpd: 0,
    status: 'zero',
    label: 'Quota 0/0/0',
    detail:
      'Quota Image Gemini (Nano Banana / Imagen) à 0 / 0 / 0 sur votre palier gratuit. Utilisez fal.ai, FLUX ou Hugging Face.',
    recommendedAlternative: 'fal-ai/flux/schnell',
  },

  // --- Gemini 3.5 Transcribe (non-live) ---
  {
    bucketKey: 'gemini-3.5-transcribe',
    match: (id, name) =>
      id.includes('3.5-transcribe') || name.includes('3.5-transcribe'),
    rpm: 3,
    tpm: 10000,
    rpd: 25,
    status: 'scarce',
    label: '3 RPM · 25/j',
    detail: 'Quota serré : 3 RPM · 10K TPM · 25 requêtes/jour.',
  },

  // --- Generous Text Models (500 RPD) ---
  {
    bucketKey: 'gemini-3.5-flash-lite',
    match: (id, name) =>
      id.includes('3.5-flash-lite') || name.includes('3.5-flash-lite'),
    rpm: 15,
    tpm: 250000,
    rpd: 500,
    status: 'generous',
    label: '15 RPM · 500/j',
    detail: 'Quota généreux : 15 RPM · 250K TPM · 500 requêtes/jour.',
  },
  {
    bucketKey: 'gemini-3.1-flash-lite',
    match: (id, name) =>
      id.includes('3.1-flash-lite') || name.includes('3.1-flash-lite'),
    rpm: 15,
    tpm: 250000,
    rpd: 500,
    status: 'generous',
    label: '15 RPM · 500/j',
    detail: 'Quota généreux : 15 RPM · 250K TPM · 500 requêtes/jour.',
  },

  // --- Gemma Family (30 RPM · 14.4K RPD) ---
  {
    bucketKey: 'gemma-4-26b',
    match: (id, name) => id.includes('gemma-4-26b') || name.includes('gemma-4-26b'),
    rpm: 30,
    tpm: 16000,
    rpd: 14400,
    status: 'generous',
    label: '30 RPM · 14.4K/j',
    detail: 'Quota très élevé : 30 RPM · 16K TPM · 14 400 requêtes/jour.',
  },
  {
    bucketKey: 'gemma-4-31b',
    match: (id, name) => id.includes('gemma-4-31b') || name.includes('gemma-4-31b'),
    rpm: 30,
    tpm: 16000,
    rpd: 14400,
    status: 'generous',
    label: '30 RPM · 14.4K/j',
    detail: 'Quota très élevé : 30 RPM · 16K TPM · 14 400 requêtes/jour.',
  },
  {
    bucketKey: 'gemma-family',
    match: (id, name) => id.includes('gemma') || name.includes('gemma'),
    rpm: 30,
    tpm: 15000,
    rpd: 14400,
    status: 'generous',
    label: '30 RPM · 14.4K/j',
    detail: 'Famille Gemma : 30 RPM · ~15K-16K TPM · 14 400 requêtes/jour.',
  },

  // --- Decision / Agents / Embeddings / Lyria ---
  {
    bucketKey: 'gemini-decision-1',
    match: (id, name) => id.includes('decision-1') || name.includes('decision-1'),
    rpm: 200,
    tpm: 50000,
    rpd: 10000,
    status: 'generous',
    label: '200 RPM · 10K/j',
    detail: 'API Decisions : 200 RPM · 50K TPM · 10 000 requêtes/jour.',
  },
  {
    bucketKey: 'antigravity',
    match: (id, name) => id.includes('antigravity') || name.includes('antigravity'),
    rpm: 60,
    tpm: 100000,
    rpd: 100,
    status: 'generous',
    label: '60 RPM · 100/j',
    detail: 'Agents : 60 RPM · 100K TPM · 100 requêtes/jour.',
  },
  {
    bucketKey: 'gemini-embedding',
    match: (id, name) => id.includes('embedding') || name.includes('embedding'),
    rpm: 100,
    tpm: 30000,
    rpd: 1000,
    status: 'generous',
    label: '100 RPM · 1K/j',
    detail: 'Embeddings Gemini : 100 RPM · 30K TPM · 1 000 requêtes/jour.',
  },
  {
    bucketKey: 'lyria-realtime',
    match: (id, name) =>
      id.includes('lyria-realtime') || name.includes('lyria-realtime'),
    rpm: 15,
    tpm: null,
    rpd: 1500,
    status: 'generous',
    label: '15 RPM · 1.5K/j',
    detail: 'Lyria Realtime : 15 RPM · 1 500 requêtes/jour.',
  },
  {
    bucketKey: 'lyria-3-zero',
    match: (id, name) =>
      id.includes('lyria-3') || name.includes('lyria-3') || id === 'lyria',
    rpm: 0,
    tpm: 0,
    rpd: 0,
    status: 'zero',
    label: 'Quota 0/0/0',
    detail: 'Lyria 3 Pro / Clip a un quota de 0 / 0 / 0. Utilisez Lyria Realtime (1.5K/j) ou MusicGen.',
    recommendedAlternative: 'lyria-realtime',
  },

  // --- Scarce Text / Multimodal Models (20 RPD) ---
  {
    bucketKey: 'gemini-2.5-flash-lite',
    match: (id, name) =>
      id.includes('2.5-flash-lite') || name.includes('2.5-flash-lite'),
    rpm: 10,
    tpm: 250000,
    rpd: 20,
    status: 'scarce',
    label: '10 RPM · 20/j',
    detail: 'Quota serré : 10 RPM · 250K TPM · 20 requêtes/jour (préférez 3.5 Flash Lite · 500/j).',
    recommendedAlternative: 'gemini-3.5-flash-lite',
  },
  {
    bucketKey: 'gemini-3.8-flash',
    match: (id, name) => id.includes('3.8-flash') || name.includes('3.8-flash'),
    rpm: 5,
    tpm: 250000,
    rpd: 20,
    status: 'scarce',
    label: '5 RPM · 20/j',
    detail: 'Quota serré : 5 RPM · 250K TPM · 20 requêtes/jour.',
    recommendedAlternative: 'gemini-3.5-flash-lite',
  },
  {
    bucketKey: 'gemini-3.6-flash',
    match: (id, name) => id.includes('3.6-flash') || name.includes('3.6-flash'),
    rpm: 5,
    tpm: 250000,
    rpd: 20,
    status: 'scarce',
    label: '5 RPM · 20/j',
    detail: 'Quota serré : 5 RPM · 250K TPM · 20 requêtes/jour.',
    recommendedAlternative: 'gemini-3.5-flash-lite',
  },
  {
    bucketKey: 'gemini-3-flash',
    match: (id, name) =>
      id === 'gemini-3-flash' ||
      id.startsWith('gemini-3-flash-') ||
      id.startsWith('gemini-3.0-flash') ||
      name === 'gemini-3-flash',
    rpm: 5,
    tpm: 250000,
    rpd: 20,
    status: 'scarce',
    label: '5 RPM · 20/j',
    detail: 'Quota serré : 5 RPM · 250K TPM · 20 requêtes/jour.',
    recommendedAlternative: 'gemini-3.5-flash-lite',
  },
  {
    bucketKey: 'gemini-4-hydrogen',
    match: (id, name) => id.includes('4-hydrogen') || name.includes('4-hydrogen'),
    rpm: 5,
    tpm: 250000,
    rpd: 20,
    status: 'scarce',
    label: '5 RPM · 20/j',
    detail: 'Quota serré : 5 RPM · 250K TPM · 20 requêtes/jour.',
    recommendedAlternative: 'gemini-3.5-flash-lite',
  },
  {
    bucketKey: 'gemini-robotics-er-2',
    match: (id, name) => id.includes('robotics-er-2') || name.includes('robotics-er-2'),
    rpm: 5,
    tpm: 250000,
    rpd: 20,
    status: 'scarce',
    label: '5 RPM · 20/j',
    detail: 'Quota serré : 5 RPM · 250K TPM · 20 requêtes/jour.',
  },

  // --- Zero Quota (0 / 0 / 0) Models from user's screenshots ---
  {
    bucketKey: 'gemini-zero-misc',
    match: (id, name) =>
      id.includes('genie-4') ||
      name.includes('genie-4') ||
      id.includes('4-neon') ||
      id.includes('4-carbon') ||
      id.includes('4-argon') ||
      id.includes('gemini-omni') ||
      id.includes('deep-research') ||
      id.includes('computer-use') ||
      id.includes('3.1-pro') ||
      id.includes('2.5-pro') ||
      id.includes('2.0-flash') ||
      id.includes('2-flash') ||
      name.includes('gemini-2-flash'),
    rpm: 0,
    tpm: 0,
    rpd: 0,
    status: 'zero',
    label: 'Quota 0/0/0',
    detail:
      'Quota 0 / 0 / 0 sur ce compte Google AI Studio (indisponible sur le palier gratuit).',
    recommendedAlternative: 'gemini-3.5-flash-lite',
  },

  // --- Fallback for Gemini 2.5 Flash (limited RPD if still active) ---
  {
    bucketKey: 'gemini-2.5-flash',
    match: (id) => id.includes('2.5-flash'),
    rpm: 10,
    tpm: 250000,
    rpd: 20,
    status: 'scarce',
    label: '10 RPM · ~20/j',
    detail: 'Quota limité (~20/j). Préférez Gemini 3.5 Flash Lite ou 3.1 Flash Lite (500/j).',
    recommendedAlternative: 'gemini-3.5-flash-lite',
  },
];

export function resolveModelQuota(
  provider: string,
  modelId: string,
  modelName = ''
): QuotaSpec | null {
  const cleanProvider = provider.toLowerCase().trim();
  const isGoogle =
    cleanProvider === 'gemini' ||
    cleanProvider === 'google' ||
    cleanProvider === 'lyria';

  if (!isGoogle) {
    return null;
  }

  const normId = normalizeText(modelId);
  const normName = normalizeText(modelName);

  for (const rule of GEMINI_QUOTA_RULES) {
    if (rule.match(normId, normName)) {
      return {
        bucketKey: rule.bucketKey,
        rpm: rule.rpm,
        tpm: rule.tpm,
        rpd: rule.rpd,
        status: rule.status,
        label: rule.label,
        detail: rule.detail,
        skipInBatch: rule.status === 'zero' || rule.status === 'scarce' || Boolean(rule.isLiveApi),
        isLiveApi: rule.isLiveApi,
        recommendedAlternative: rule.recommendedAlternative,
      };
    }
  }

  return null;
}

export function isHighQuotaModel(
  provider: string,
  freeTier: string,
  quota?: QuotaSpec | null
): boolean {
  if (freeTier === 'paid') return false;
  if (quota) {
    if (quota.status === 'zero' || quota.status === 'scarce') return false;
    if (quota.rpd === 'unlimited') return true;
    return typeof quota.rpd === 'number' && quota.rpd >= 100;
  }
  return provider !== 'claude' && provider !== 'anthropic' && freeTier === 'free';
}

export function getTodayDateKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function loadQuotaUsageStore(): QuotaUsageStore {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(QUOTA_USAGE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as QuotaUsageStore) : {};
  } catch {
    return {};
  }
}

export function saveQuotaUsageStore(store: QuotaUsageStore): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(QUOTA_USAGE_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota errors
  }
}

export function getQuotaUsageStats(
  store: QuotaUsageStore,
  bucketKey: string,
  now = Date.now()
): { rpmUsed: number; rpdUsed: number } {
  const record = store[bucketKey];
  if (!record) return { rpmUsed: 0, rpdUsed: 0 };
  const today = getTodayDateKey(now);
  const cutoff = now - 60_000;
  const recent = (record.recentTimestamps ?? []).filter((ts) => ts >= cutoff);
  return {
    rpmUsed: recent.length,
    rpdUsed: record.day === today ? record.dayCount : 0,
  };
}

export function recordQuotaUsageInStore(
  store: QuotaUsageStore,
  bucketKey: string,
  now = Date.now()
): QuotaUsageStore {
  const today = getTodayDateKey(now);
  const cutoff = now - 60_000;
  const prev = store[bucketKey];
  const prevRecent = prev ? prev.recentTimestamps.filter((ts) => ts >= cutoff) : [];
  const nextDayCount = prev && prev.day === today ? prev.dayCount + 1 : 1;

  return {
    ...store,
    [bucketKey]: {
      day: today,
      dayCount: nextDayCount,
      recentTimestamps: [...prevRecent, now],
    },
  };
}

export function getBatchPacingDelayMs(
  provider: string,
  quota?: QuotaSpec | null
): number {
  const p = provider.toLowerCase();
  if (p === 'gemini' || p === 'google') {
    if (quota && typeof quota.rpm === 'number' && quota.rpm > 0) {
      // Safe interval leaving breathing room under RPM cap
      return Math.max(900, Math.min(6000, Math.ceil(60_000 / Math.max(1, quota.rpm - 1))));
    }
    return 1200;
  }
  return 200;
}
