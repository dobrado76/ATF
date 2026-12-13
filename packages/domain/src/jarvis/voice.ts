/**
 * Jarvis voice settings — OpenAI Full Voice (Whisper STT + OpenAI TTS),
 * Jarvis Live (Full-Duplex WebRTC), and optional Offline OS Voice fallback.
 * Browser-safe: no Node imports.
 */

export type JarvisRealtimeVendor = 'openai' | 'google';
export type JarvisRealtimeTransport = 'openai-webrtc' | 'gemini-live-ws';

export const JARVIS_REALTIME_MODELS = [
  'gpt-realtime-2.1',
  'gpt-realtime-2.1-mini',
  'gemini-4-live',
  'gemini-3.8-live',
  'gemini-2.5-flash-native-audio-preview-12-2025',
  'gemini-live-2.5-flash-preview',
  'gemini-2.0-flash-live-001',
] as const;

export type JarvisRealtimeModel = (typeof JARVIS_REALTIME_MODELS)[number];

export type JarvisRealtimeModelOption = {
  id: JarvisRealtimeModel;
  vendor: JarvisRealtimeVendor;
  vendorLabel: string;
  transport: JarvisRealtimeTransport;
  label: string;
  /** Short transparent estimated cost per active voice minute (list pricing). */
  costLabel: string;
  hint: string;
};

export const JARVIS_REALTIME_MODEL_OPTIONS: ReadonlyArray<JarvisRealtimeModelOption> = [
  {
    id: 'gpt-realtime-2.1',
    vendor: 'openai',
    vendorLabel: 'OpenAI',
    transport: 'openai-webrtc',
    label: 'GPT-Realtime 2.1 (Flagship)',
    costLabel: '~$0.30/min',
    hint: 'OpenAI flagship full-duplex WebRTC realtime model — highest reasoning & tool accuracy.',
  },
  {
    id: 'gpt-realtime-2.1-mini',
    vendor: 'openai',
    vendorLabel: 'OpenAI',
    transport: 'openai-webrtc',
    label: 'GPT-Realtime 2.1 Mini (Economy)',
    costLabel: '~$0.09/min',
    hint: 'OpenAI distilled WebRTC realtime model (~3× cheaper per minute).',
  },
  {
    id: 'gemini-4-live',
    vendor: 'google',
    vendorLabel: 'Gemini',
    transport: 'gemini-live-ws',
    label: 'Gemini 4 Live (Flagship · 0.39s)',
    costLabel: '~$0.023/min',
    hint: 'Google Gemini 4 Live (Dec 2026) — 0.39s latency, 128K context, BCC tool-calling ($0.005 in / $0.018 out per min, Free tier available).',
  },
  {
    id: 'gemini-3.8-live',
    vendor: 'google',
    vendorLabel: 'Gemini',
    transport: 'gemini-live-ws',
    label: 'Gemini 3.8 Live',
    costLabel: '~$0.023/min',
    hint: 'Google Gemini 3.8 Live multimodal audio model ($0.005 in / $0.018 out per min).',
  },
  {
    id: 'gemini-2.5-flash-native-audio-preview-12-2025',
    vendor: 'google',
    vendorLabel: 'Gemini',
    transport: 'gemini-live-ws',
    label: 'Gemini 2.5 Flash Native Audio (Live)',
    costLabel: '~$0.03/min',
    hint: 'Google Gemini Live native-audio model over WebSocket — expressive voice, ~10× cheaper than flagship.',
  },
  {
    id: 'gemini-live-2.5-flash-preview',
    vendor: 'google',
    vendorLabel: 'Gemini',
    transport: 'gemini-live-ws',
    label: 'Gemini 2.5 Flash Live (Preview)',
    costLabel: '~$0.03/min',
    hint: 'Google Gemini 2.5 Flash Multimodal Live API with BCC tool-calling.',
  },
  {
    id: 'gemini-2.0-flash-live-001',
    vendor: 'google',
    vendorLabel: 'Gemini',
    transport: 'gemini-live-ws',
    label: 'Gemini 2.0 Flash Live (Ultra-Budget)',
    costLabel: '~$0.02/min',
    hint: 'Fast, ultra-low-cost Google Gemini Live model over WebSocket.',
  },
];

export function getJarvisRealtimeOption(model: string): JarvisRealtimeModelOption {
  return (
    JARVIS_REALTIME_MODEL_OPTIONS.find((item) => item.id === model) ??
    JARVIS_REALTIME_MODEL_OPTIONS[0]!
  );
}

export function getJarvisRealtimeVendor(model: string): JarvisRealtimeVendor {
  if (model.toLowerCase().startsWith('gemini')) return 'google';
  return getJarvisRealtimeOption(model).vendor;
}

export function formatJarvisRealtimeOptionLabel(
  item: JarvisRealtimeModelOption,
  opts?: { available?: boolean },
): string {
  const suffix = opts?.available === false ? ' · add key in Settings' : '';
  return `${item.vendorLabel} · ${item.label} (${item.costLabel})${suffix}`;
}

export type JarvisModelCostEstimate = {
  /** Compact price badge for dropdown options (e.g. "$0.15/$0.60", "Free · Local", "~$0.30/min"). */
  badge: string;
  /** Human-readable tooltip explaining the estimate (per 1M input/output tokens or per voice min). */
  detail: string;
  tier: 'free' | 'low' | 'medium' | 'high' | 'unknown';
};

/**
 * Approximate public list pricing (USD per 1M input / output tokens, or per minute for realtime audio).
 * Used purely for transparent cost visibility in model pickers so the owner can make smart trade-offs.
 */
export function estimateJarvisModelCost(
  modelId: string,
  opts?: { isLocal?: boolean },
): JarvisModelCostEstimate {
  if (opts?.isLocal) {
    return { badge: 'Free · Local', detail: 'Runs on local hardware (LM Studio / Ollama) — $0 API cost', tier: 'free' };
  }
  const m = modelId.trim().toLowerCase();
  if (!m) return { badge: '', detail: 'Estimated cost unavailable', tier: 'unknown' };

  // Realtime audio models
  const rt = JARVIS_REALTIME_MODEL_OPTIONS.find((opt) => opt.id === m);
  if (rt) {
    return {
      badge: rt.costLabel,
      detail: `${rt.vendorLabel} Live audio estimate (${rt.costLabel}, varies by turn ratio)`,
      tier: rt.vendor === 'google' ? 'low' : rt.id.includes('mini') ? 'medium' : 'high',
    };
  }

  // Google Gemini chat models
  if (m.includes('gemini-4-argon') || (m.includes('gemini-4') && !m.includes('flash'))) {
    return { badge: '$4/$20', detail: '~$4.00 in / $20.00 out per 1M tokens (Gemini 4 flagship)', tier: 'high' };
  }
  if (m.includes('gemini-4') && m.includes('flash')) {
    return { badge: '$0.30/$2.50', detail: '~$0.30 in / $2.50 out per 1M tokens', tier: 'low' };
  }
  if (m.includes('gemini-2.5-flash-lite') || m.includes('gemini-2.0-flash-lite')) {
    return { badge: '$0.10/$0.40', detail: '~$0.10 in / $0.40 out per 1M tokens', tier: 'low' };
  }
  if (m.includes('gemini-2.5-flash') || m.includes('gemini-3') && m.includes('flash')) {
    return { badge: '$0.15/$0.60', detail: '~$0.15 in / $0.60 out per 1M tokens', tier: 'low' };
  }
  if (m.includes('gemini-2.0-flash')) {
    return { badge: '$0.10/$0.40', detail: '~$0.10 in / $0.40 out per 1M tokens', tier: 'low' };
  }
  if (m.includes('gemini-2.5-pro') || m.includes('gemini-3') && m.includes('pro')) {
    return { badge: '$1.25/$10', detail: '~$1.25 in / $10.00 out per 1M tokens', tier: 'medium' };
  }

  // OpenAI chat models
  if (m.includes('gpt-5') && m.includes('nano')) {
    return { badge: '$0.05/$0.40', detail: '~$0.05 in / $0.40 out per 1M tokens', tier: 'low' };
  }
  if (m.includes('gpt-5') && m.includes('mini')) {
    return { badge: '$0.25/$2.00', detail: '~$0.25 in / $2.00 out per 1M tokens', tier: 'low' };
  }
  if (m.includes('gpt-5')) {
    return { badge: '$1.25/$10', detail: '~$1.25 in / $10.00 out per 1M tokens', tier: 'medium' };
  }
  if (m.includes('gpt-4.1-nano')) {
    return { badge: '$0.10/$0.40', detail: '~$0.10 in / $0.40 out per 1M tokens', tier: 'low' };
  }
  if (m.includes('gpt-4.1-mini') || m.includes('gpt-4o-mini')) {
    return { badge: '$0.40/$1.60', detail: '~$0.40 in / $1.60 out per 1M tokens', tier: 'low' };
  }
  if (m.includes('gpt-4.1') || m.includes('gpt-4o')) {
    return { badge: '$2.00/$8.00', detail: '~$2.00 in / $8.00 out per 1M tokens', tier: 'medium' };
  }
  if (m.includes('o4-mini') || m.includes('o3-mini')) {
    return { badge: '$1.10/$4.40', detail: '~$1.10 in / $4.40 out per 1M tokens', tier: 'medium' };
  }
  if (m === 'o3' || m.startsWith('o3-') || m === 'o1' || m.startsWith('o1-')) {
    return { badge: '$10/$40', detail: '~$10 in / $40 out per 1M tokens (reasoning)', tier: 'high' };
  }

  // Anthropic Claude (direct or OpenRouter)
  if (m.includes('claude') && m.includes('haiku')) {
    return { badge: '$0.80/$4.00', detail: '~$0.80 in / $4.00 out per 1M tokens', tier: 'low' };
  }
  if (m.includes('claude') && m.includes('sonnet')) {
    return { badge: '$3/$15', detail: '~$3.00 in / $15.00 out per 1M tokens', tier: 'medium' };
  }
  if (m.includes('claude') && m.includes('opus')) {
    return { badge: '$15/$75', detail: '~$15.00 in / $75.00 out per 1M tokens', tier: 'high' };
  }

  // xAI Grok
  if (m.includes('grok') && (m.includes('mini') || m.includes('fast'))) {
    return { badge: '$0.30/$0.50', detail: '~$0.30 in / $0.50 out per 1M tokens', tier: 'low' };
  }
  if (m.includes('grok')) {
    return { badge: '$3/$15', detail: '~$3.00 in / $15.00 out per 1M tokens', tier: 'medium' };
  }

  // DeepSeek
  if (m.includes('deepseek')) {
    return { badge: '$0.27/$1.10', detail: '~$0.27 in / $1.10 out per 1M tokens', tier: 'low' };
  }

  return { badge: 'est. n/a', detail: 'Custom / unlisted model — check provider pricing', tier: 'unknown' };
}

export function formatJarvisChatModelOptionLabel(
  modelId: string,
  opts?: { isLocal?: boolean; isDefault?: boolean },
): string {
  const cost = estimateJarvisModelCost(modelId, { isLocal: opts?.isLocal });
  const parts = [modelId];
  if (opts?.isDefault) parts.push('(default)');
  if (cost.badge) parts.push(`· ${cost.badge}`);
  return parts.join(' ');
}

export const JARVIS_REALTIME_VOICES = [
  'cedar',
  'marin',
  'alloy',
  'ash',
  'ballad',
  'coral',
  'echo',
  'sage',
  'shimmer',
  'verse',
] as const;

export type JarvisRealtimeVoice = (typeof JARVIS_REALTIME_VOICES)[number];

export const JARVIS_VOICE_OPTIONS: ReadonlyArray<{
  id: JarvisRealtimeVoice;
  label: string;
  gender: string;
  vibe: string;
}> = [
  { id: 'cedar', label: 'Cedar', gender: 'Male', vibe: 'Warm and natural' },
  { id: 'marin', label: 'Marin', gender: 'Female', vibe: 'Polished and natural' },
  { id: 'ash', label: 'Ash', gender: 'Male', vibe: 'Confident and clear' },
  { id: 'ballad', label: 'Ballad', gender: 'Male', vibe: 'Smooth and expressive' },
  { id: 'echo', label: 'Echo', gender: 'Male', vibe: 'Deep and resonant' },
  { id: 'verse', label: 'Verse', gender: 'Male', vibe: 'Lively' },
  { id: 'coral', label: 'Coral', gender: 'Female', vibe: 'Warm and friendly' },
  { id: 'sage', label: 'Sage', gender: 'Female', vibe: 'Calm' },
  { id: 'shimmer', label: 'Shimmer', gender: 'Female', vibe: 'Bright' },
  { id: 'alloy', label: 'Alloy', gender: 'Neutral', vibe: 'Balanced' },
];

/** Half-duplex: pause, then Jarvis replies. Full-duplex: live OpenAI speech. */
export type JarvisDuplex = 'half' | 'full';

/**
 * Product voice interaction modes: Hands-Free (VAD half-duplex) and Live (OpenAI Realtime WebRTC).
 * Legacy persisted values (`click`, `ptt`, `live-jarvis`) are migrated in `normaliseJarvisVoice`.
 */
export const JARVIS_VOICE_INTERACTION_MODES = ['handsfree', 'live'] as const;
export type JarvisVoiceInteractionMode = (typeof JARVIS_VOICE_INTERACTION_MODES)[number];

/** Optional context when migrating prefs (e.g. Phone cleartext without WebRTC). */
export type NormaliseJarvisVoiceOptions = {
  /**
   * When false, migrate `live-jarvis` → `handsfree` instead of `live`.
   * Defaults to true (Desktop / secure context) so Jarvis Live testers land on Live.
   */
  liveAvailable?: boolean;
};

export const JARVIS_VOICE_INTERACTION_MODE_OPTIONS: ReadonlyArray<{
  id: JarvisVoiceInteractionMode;
  label: string;
  hint: string;
}> = [
  {
    id: 'live',
    label: 'Live',
    hint: 'Primary voice: full-duplex OpenAI Realtime WebRTC with BCC tools and native barge-in.',
  },
  {
    id: 'handsfree',
    label: 'Hands-Free',
    hint: 'Optional half-duplex fallback / accessibility when Live is unavailable. VAD turn loop with Whisper + TTS — slower by design than Live.',
  },
];

/** Voice provider for non-Live modes. OpenAI is default; browser OS voice is opt-in fallback. */
export type JarvisVoiceProvider = 'openai' | 'browser';

export type JarvisVoicePresetId = 'openai-full' | 'openai-live' | 'offline-os';

export const JARVIS_VOICE_PRESETS: ReadonlyArray<{
  id: JarvisVoicePresetId;
  label: string;
  description: string;
}> = [
  {
    id: 'openai-full',
    label: 'OpenAI Full Voice (GPT + Whisper + TTS)',
    description: 'Hands-Free half-duplex with Whisper transcription and natural OpenAI TTS voices.',
  },
  {
    id: 'openai-live',
    label: 'Live (Full-Duplex WebRTC)',
    description: 'Live two-way realtime voice with GPT-Realtime 2.1 and barge-in interruption.',
  },
  {
    id: 'offline-os',
    label: 'Offline Local + OS Voice',
    description: 'Browser speech recognition and local OS speech synthesis (no OpenAI voice calls). Hands-Free compatible.',
  },
];

/**
 * Caps Lock / WhisperFlow gate mode (Desktop only).
 * - `hold_or_toggle` (default): block Jarvis listening while Caps Lock is held OR toggled ON.
 * - `hold_only`: block only while the Caps Lock key is physically held down.
 * - `toggle_only`: block only while the Caps Lock toggle/lock state is ON.
 */
export const JARVIS_CAPS_LOCK_GATE_MODES = ['hold_or_toggle', 'hold_only', 'toggle_only'] as const;
export type JarvisCapsLockGateMode = (typeof JARVIS_CAPS_LOCK_GATE_MODES)[number];

export const JARVIS_CAPS_LOCK_GATE_MODE_OPTIONS: ReadonlyArray<{
  id: JarvisCapsLockGateMode;
  label: string;
  hint: string;
}> = [
  {
    id: 'hold_or_toggle',
    label: 'Hold or Lock (default)',
    hint: 'Pause Jarvis while Caps Lock is physically held OR toggled ON (recommended for WhisperFlow).',
  },
  {
    id: 'hold_only',
    label: 'Hold only',
    hint: 'Pause Jarvis only while the Caps Lock key is physically held down.',
  },
  {
    id: 'toggle_only',
    label: 'Lock only',
    hint: 'Pause Jarvis only while Caps Lock toggle/lock is ON.',
  },
];

const CAPS_LOCK_GATE_MODE_SET = new Set<string>(JARVIS_CAPS_LOCK_GATE_MODES);

export function normaliseCapsLockGateMode(input: unknown): JarvisCapsLockGateMode {
  const raw = typeof input === 'string' ? input.trim().toLowerCase() : '';
  return CAPS_LOCK_GATE_MODE_SET.has(raw) ? (raw as JarvisCapsLockGateMode) : 'hold_or_toggle';
}

/**
 * Evaluate whether the Caps Lock / WhisperFlow listening gate is active
 * for the given physical hold, toggle/lock, and external dictation mic-capture states.
 */
export function isCapsLockGateActive(
  state: { held: boolean; toggled: boolean; dictationAppActive?: boolean },
  mode: JarvisCapsLockGateMode = 'hold_or_toggle',
): boolean {
  if (state.dictationAppActive) return true;
  if (mode === 'hold_only') return Boolean(state.held);
  if (mode === 'toggle_only') return Boolean(state.toggled);
  return Boolean(state.held || state.toggled);
}

/**
 * Tail grace delay (ms) after Caps Lock disengages before re-opening the mic.
 * Prevents the tail end of WhisperFlow dictation from leaking into Jarvis.
 */
export const JARVIS_CAPS_LOCK_RELEASE_GRACE_MS = 350;

export type JarvisVoiceSettings = {
  duplex: JarvisDuplex;
  /** Selected voice interaction mode: Hands-Free (VAD) or Live (WebRTC). */
  interactionMode: JarvisVoiceInteractionMode;
  /** STT provider for non-Live modes. Default: 'openai' (Whisper). */
  sttProvider: JarvisVoiceProvider;
  /** TTS provider for non-Live modes. Default: 'openai' (gpt-4o-mini-tts). */
  ttsProvider: JarvisVoiceProvider;
  /** OpenAI Whisper / compatible STT model. Default: 'whisper-1'. */
  sttModel: string;
  /** OpenAI / compatible TTS model. Default: 'gpt-4o-mini-tts'. */
  ttsModel: string;
  /** OpenAI Realtime model for Jarvis Live WebRTC. Default: 'gpt-realtime-2.1'. */
  realtimeModel: JarvisRealtimeModel;
  /** OpenAI natural voice. Used across OpenAI TTS, Full-duplex, and voice preview. */
  voice: JarvisRealtimeVoice;
  /** Windows / OS voice name when explicitly using Offline OS Voice. Empty = system default. */
  browserVoiceName: string;
  /** Speech rate locked to 1× (no UI slider). */
  speechRate: number;
  autoSpeak: boolean;
  /** Hands-Free VAD silence duration before ending a turn (ms). Default: 800. */
  vadSilenceMs: number;
  /**
   * Hands-Free VAD RMS energy threshold (0.005..0.25).
   * Higher = less sensitive to quiet room noise.
   * Fixed at most-sensitive (mic 100% → 0.005); no UI slider.
   */
  vadThreshold: number;
  /**
   * Minimum alphanumeric character length for a Hands-Free / Live user transcript to count as speech.
   * Default: 2.
   */
  minTranscriptChars: number;
  /**
   * Minimum continuous voiced energy (ms) before Hands-Free VAD may end a turn on silence.
   * Default: 400.
   */
  minSpeechMs: number;
  /**
   * When true (default), Caps Lock (WhisperFlow-style hold or toggle/lock)
   * pauses Hands-Free capture and hard-mutes Live mic until release + tail grace. Desktop only.
   */
  pauseWhileCapsLock: boolean;
  /**
   * Which Caps Lock states activate the WhisperFlow listening gate.
   * Default: `'hold_or_toggle'` (blocks on BOTH physical hold and Caps Lock toggle ON).
   */
  capsLockGateMode: JarvisCapsLockGateMode;
  /**
   * When true (default), automatically capture a screen snapshot when the owner
   * references the screen in speech or typed chat.
   */
  autoScreenCapture: boolean;
  /**
   * When true (default), automatically switch the active BCC view when Jarvis
   * opens or inspects a BCC area, tab, or screen on the owner's behalf.
   */
  autoNavigate: boolean;
};

/** Status / HUD copy while Caps Lock hold pauses Jarvis listening. */
export const JARVIS_CAPS_LOCK_PAUSE_STATUS = 'Paused — Caps Lock / WhisperFlow';

/** Fixed speech rate (Owner: 1×; no speed slider on Jarvis voice chrome). */
export const JARVIS_FIXED_SPEECH_RATE = 1;

/** Fixed mic sensitivity percent (Owner: 100% most sensitive; no mic slider). */
export const JARVIS_FIXED_MIC_SENSITIVITY_PERCENT = 100;

/**
 * VAD threshold for {@link JARVIS_FIXED_MIC_SENSITIVITY_PERCENT}.
 * Keep in sync with {@link vadThresholdFromMicSensitivityPercent}(100) → 0.005.
 */
export const JARVIS_FIXED_VAD_THRESHOLD = 0.005;

/**
 * Hands-Free silence gate default (ms). Tuned ~700–900 for faster turns;
 * normalisation still clamps to a noise-safe floor of 500.
 */
export const JARVIS_DEFAULT_VAD_SILENCE_MS = 800;

/** Cooldown after Hands-Free TTS before reopening the mic (ms). Prevents self-echo. */
export const JARVIS_ECHO_RESUME_DELAY_MS = 250;

/** Common Whisper/STT artifacts from keyboard clicks or quiet room noise. */
const NOISE_HALLUCINATION_RE =
  /^(?:thank you\.?|thanks(?: for watching)?\.?|you\.?|bye\.?|okay\.?|mm+\.?|uh+\.?|um+\.?|hmm+\.?|\.+|,+|♪+|\[.*\]|\(.*\))$/i;

export const DEFAULT_JARVIS_VOICE: JarvisVoiceSettings = {
  duplex: 'full',
  interactionMode: 'live',
  sttProvider: 'openai',
  ttsProvider: 'openai',
  sttModel: 'whisper-1',
  ttsModel: 'gpt-4o-mini-tts',
  realtimeModel: 'gpt-realtime-2.1',
  voice: 'cedar',
  browserVoiceName: '',
  speechRate: JARVIS_FIXED_SPEECH_RATE,
  autoSpeak: true,
  vadSilenceMs: JARVIS_DEFAULT_VAD_SILENCE_MS,
  vadThreshold: JARVIS_FIXED_VAD_THRESHOLD,
  minTranscriptChars: 2,
  minSpeechMs: 400,
  pauseWhileCapsLock: true,
  capsLockGateMode: 'hold_or_toggle',
  autoScreenCapture: true,
  autoNavigate: true,
};

/**
 * True when text looks like real user speech worth sending / creating a Live response for.
 * Rejects empty, punctuation-only, common Whisper noise hallucinations, and below-min length.
 */
export function isUsableJarvisTranscript(
  text: string,
  minChars: number = DEFAULT_JARVIS_VOICE.minTranscriptChars,
): boolean {
  const cleaned = text.trim();
  if (!cleaned) return false;
  if (!/[a-z0-9]/i.test(cleaned)) return false;
  if (NOISE_HALLUCINATION_RE.test(cleaned)) return false;
  const spoken = cleaned.replace(/[.!?]+$/g, '');
  // Always allow common ultra-short confirmations regardless of minChars floor.
  if (/^(no|ok|hi|yes)$/i.test(spoken)) return true;
  const alnum = cleaned.replace(/[^a-z0-9]/gi, '');
  const floor = Math.max(1, Math.min(40, Math.round(minChars)));
  if (alnum.length < floor) return false;
  if (cleaned.length <= 2) return false;
  return true;
}

/** Map VAD threshold → Mic sensitivity UI percent (0 = least sensitive, 100 = most). */
export function micSensitivityPercentFromVad(threshold: number): number {
  const t = Math.min(0.25, Math.max(0.005, threshold));
  // Invert: low threshold → high sensitivity.
  const pct = ((0.25 - t) / (0.25 - 0.005)) * 100;
  return Math.round(Math.min(100, Math.max(0, pct)));
}

/** Map Mic sensitivity UI percent → VAD threshold. */
export function vadThresholdFromMicSensitivityPercent(percent: number): number {
  const pct = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 50));
  const t = 0.25 - (pct / 100) * (0.25 - 0.005);
  return Math.round(Math.min(0.25, Math.max(0.005, t)) * 1000) / 1000;
}

const VOICE_SET = new Set<string>(JARVIS_REALTIME_VOICES);
const REALTIME_MODEL_SET = new Set<string>(JARVIS_REALTIME_MODELS);
const INTERACTION_MODE_SET = new Set<string>(JARVIS_VOICE_INTERACTION_MODES);

/**
 * Map persisted / legacy interactionMode strings onto the two product modes.
 * - empty / missing → live (or handsfree when liveAvailable === false)
 * - live → live
 * - live-jarvis → live (or handsfree when liveAvailable === false)
 * - click / ptt / handsfree → handsfree
 * - unknown → handsfree (or live when legacy duplex was full)
 */
export function migrateJarvisInteractionMode(
  rawMode: string,
  duplex?: unknown,
  options?: NormaliseJarvisVoiceOptions,
): JarvisVoiceInteractionMode {
  const mode = rawMode.trim().toLowerCase();
  if (!mode) {
    return options?.liveAvailable === false ? 'handsfree' : 'live';
  }
  if (mode === 'live') return 'live';
  if (mode === 'live-jarvis') {
    return options?.liveAvailable === false ? 'handsfree' : 'live';
  }
  if (mode === 'handsfree' || mode === 'click' || mode === 'ptt') return 'handsfree';
  if (INTERACTION_MODE_SET.has(mode)) return mode as JarvisVoiceInteractionMode;
  if (duplex === 'full') return 'live';
  return 'handsfree';
}

export function normaliseJarvisVoice(
  input: unknown,
  options?: NormaliseJarvisVoiceOptions,
): JarvisVoiceSettings {
  const row = (input && typeof input === 'object' ? input : {}) as Partial<JarvisVoiceSettings>;
  const voice = String(row.voice ?? '').trim().toLowerCase();
  const sttModel = String(row.sttModel ?? '').trim().slice(0, 80);
  const ttsModel = String(row.ttsModel ?? '').trim().slice(0, 80);
  const realtimeModelRaw = String(row.realtimeModel ?? '').trim().toLowerCase();
  const realtimeModel: JarvisRealtimeModel = REALTIME_MODEL_SET.has(realtimeModelRaw)
    ? (realtimeModelRaw as JarvisRealtimeModel)
    : DEFAULT_JARVIS_VOICE.realtimeModel;
  const rawMode = typeof row.interactionMode === 'string' ? row.interactionMode : '';
  const interactionMode = migrateJarvisInteractionMode(rawMode, row.duplex, options);
  const duplex: JarvisDuplex = interactionMode === 'live' ? 'full' : 'half';
  const vadSilenceRaw = Number(row.vadSilenceMs);
  const minTranscriptRaw = Number(row.minTranscriptChars);
  const minSpeechRaw = Number(row.minSpeechMs);
  return {
    duplex,
    interactionMode,
    sttProvider: row.sttProvider === 'browser' ? 'browser' : 'openai',
    ttsProvider: row.ttsProvider === 'browser' ? 'browser' : 'openai',
    sttModel: sttModel || 'whisper-1',
    ttsModel: ttsModel || 'gpt-4o-mini-tts',
    realtimeModel,
    voice: VOICE_SET.has(voice) ? (voice as JarvisRealtimeVoice) : 'cedar',
    browserVoiceName: String(row.browserVoiceName ?? '').slice(0, 120),
    // Owner: lock speech to 1× (saved rates normalise on load; no UI slider).
    speechRate: JARVIS_FIXED_SPEECH_RATE,
    autoSpeak: row.autoSpeak !== false,
    vadSilenceMs: Number.isFinite(vadSilenceRaw)
      ? Math.round(Math.min(4000, Math.max(500, vadSilenceRaw)))
      : DEFAULT_JARVIS_VOICE.vadSilenceMs,
    // Owner: lock mic to 100% most-sensitive (no UI slider).
    vadThreshold: vadThresholdFromMicSensitivityPercent(JARVIS_FIXED_MIC_SENSITIVITY_PERCENT),
    minTranscriptChars: Number.isFinite(minTranscriptRaw)
      ? Math.round(Math.min(40, Math.max(1, minTranscriptRaw)))
      : DEFAULT_JARVIS_VOICE.minTranscriptChars,
    minSpeechMs: Number.isFinite(minSpeechRaw)
      ? Math.round(Math.min(2000, Math.max(200, minSpeechRaw)))
      : DEFAULT_JARVIS_VOICE.minSpeechMs,
    // Default on; only an explicit false disables WhisperFlow coexistence pause.
    pauseWhileCapsLock: row.pauseWhileCapsLock !== false,
    capsLockGateMode: normaliseCapsLockGateMode(row.capsLockGateMode),
    // Default on; only an explicit false disables auto-capture on screen references.
    autoScreenCapture: row.autoScreenCapture !== false,
    // Default on; only an explicit false disables automatic UI view-switching.
    autoNavigate: row.autoNavigate !== false,
  };
}

export function applyJarvisInteractionMode(
  current: JarvisVoiceSettings,
  interactionMode: JarvisVoiceInteractionMode,
): JarvisVoiceSettings {
  const base = normaliseJarvisVoice(current);
  return normaliseJarvisVoice({
    ...base,
    interactionMode,
    duplex: interactionMode === 'live' ? 'full' : 'half',
  });
}

export function applyJarvisVoicePreset(
  current: JarvisVoiceSettings,
  presetId: JarvisVoicePresetId,
): JarvisVoiceSettings {
  const base = normaliseJarvisVoice(current);
  if (presetId === 'openai-live') {
    return {
      ...base,
      duplex: 'full',
      interactionMode: 'live',
      sttProvider: 'openai',
      ttsProvider: 'openai',
    };
  }
  const nonLiveMode: JarvisVoiceInteractionMode =
    base.interactionMode === 'live' ? 'handsfree' : base.interactionMode;
  if (presetId === 'offline-os') {
    return {
      ...base,
      duplex: 'half',
      interactionMode: nonLiveMode,
      sttProvider: 'browser',
      ttsProvider: 'browser',
    };
  }
  return {
    ...base,
    duplex: 'half',
    interactionMode: nonLiveMode,
    sttProvider: 'openai',
    ttsProvider: 'openai',
  };
}

export function detectJarvisVoicePreset(voice: JarvisVoiceSettings): JarvisVoicePresetId {
  const settings = normaliseJarvisVoice(voice);
  if (settings.interactionMode === 'live' || settings.duplex === 'full') return 'openai-live';
  if (settings.sttProvider === 'browser' && settings.ttsProvider === 'browser') return 'offline-os';
  return 'openai-full';
}

export function jarvisVoiceLabel(id: string): string {
  const found = JARVIS_VOICE_OPTIONS.find((item) => item.id === id);
  return found ? `${found.label} — ${found.gender}, ${found.vibe}` : id;
}

export type JarvisRealtimeToolDef = {
  type: 'function';
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

/** Session body posted with the WebRTC SDP offer. The API key stays in the main process. */
export function buildJarvisRealtimeSession(
  voice: JarvisVoiceSettings,
  instructions: string,
  options?: { tools?: readonly JarvisRealtimeToolDef[] },
): Record<string, unknown> {
  const settings = normaliseJarvisVoice(voice);
  const tools = options?.tools?.length ? options.tools : undefined;
  return {
    type: 'realtime',
    model: settings.realtimeModel,
    instructions: instructions.trim(),
    output_modalities: ['audio'],
    ...(tools ? { tools, tool_choice: 'auto' } : {}),
    audio: {
      input: {
        // far_field is tuned for desk/laptop mics: picks up normal speaking volume
        // without requiring shouting (unlike near_field) while rejecting keyboard typing & room noise.
        noise_reduction: { type: 'far_field' },
        transcription: { model: 'gpt-4o-mini-transcribe', language: 'en' },
        // create_response: false — client only calls response.create after a usable user transcript
        // so room-noise VAD turns never spend tokens. eagerness: low reduces false end-of-turn.
        turn_detection: {
          type: 'semantic_vad',
          eagerness: 'low',
          create_response: false,
          interrupt_response: true,
        },
      },
      output: {
        voice: settings.voice,
        speed: JARVIS_FIXED_SPEECH_RATE,
      },
    },
  };
}
