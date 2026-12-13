/**
 * Jarvis voice in the window.
 * - Hands-Free (VAD): Whisper STT (MediaRecorder -> main IPC) or opt-in browser STT,
 *   plus OpenAI TTS (chunked MP3 playback) or opt-in OS voice fallback.
 * - Live: Full-duplex OpenAI Realtime WebRTC session with metering, mute, and barge-in.
 * API keys always stay in the main process.
 */

import {
  createSpeechChunkBuffer,
  flushSpeechChunks,
  jarvisToolActivityLabel,
  pushSpeechDelta,
  splitSpeechChunks,
  stripMarkdownForSpeech,
  type SpeechChunkBuffer,
} from '@mmg/domain/jarvis';
import {
  DEFAULT_JARVIS_VOICE,
  isUsableJarvisTranscript,
  type JarvisVoiceSettings,
} from '@mmg/domain/jarvis/voice';
import {
  nativeMicBridgeAvailable,
  phoneMicUnavailableMessage,
  PHONE_LIVE_FALLBACK_STATUS,
  requestPhoneShellMicrophone,
  startPhoneNativeMicCapture,
  webGetUserMediaAvailable,
  webMicCaptureAvailable,
  webRtcLiveAvailable,
  type PhoneNativeMicCaptureHandle,
} from '../../phone/phoneNativeMic';

export {
  PHONE_LIVE_FALLBACK_STATUS,
  phoneMicUnavailableMessage,
  webMicCaptureAvailable,
  webRtcLiveAvailable,
} from '../../phone/phoneNativeMic';

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type SpeechCtor = new () => SpeechRecognitionLike;

function speechCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const host = window as Window & { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  return host.SpeechRecognition ?? host.webkitSpeechRecognition ?? null;
}

export function jarvisDictationSupported(): boolean {
  return speechCtor() != null;
}

export function listSystemVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !window.speechSynthesis) return [];
  return window.speechSynthesis.getVoices();
}

let playbackToken = 0;
let activeAudio: HTMLAudioElement | null = null;
let activeAudioUrl: string | null = null;
let activeAudioCancel: (() => void) | null = null;
let browserSpeakResolvers: Array<() => void> = [];

function resolveBrowserSpeakWaiters(): void {
  const waiters = browserSpeakResolvers;
  browserSpeakResolvers = [];
  for (const resolve of waiters) resolve();
}

function revokeAudioUrl(url: string | null): void {
  if (!url) return;
  try {
    URL.revokeObjectURL(url);
  } catch {
    // ignore cleanup errors
  }
}

function stopActiveAudio(): void {
  const cancel = activeAudioCancel;
  activeAudioCancel = null;
  const audio = activeAudio;
  activeAudio = null;
  const url = activeAudioUrl;
  activeAudioUrl = null;
  if (audio) {
    try {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.src = '';
    } catch {
      // ignore cleanup errors
    }
  }
  if (cancel) {
    cancel();
  } else {
    revokeAudioUrl(url);
  }
}

export function stopSpeaking(): void {
  playbackToken += 1;
  stopActiveAudio();
  if (typeof window !== 'undefined') {
    window.speechSynthesis?.cancel();
  }
  resolveBrowserSpeakWaiters();
}

export function beginVoicePlayback(): number {
  stopActiveAudio();
  if (typeof window !== 'undefined') {
    window.speechSynthesis?.cancel();
  }
  resolveBrowserSpeakWaiters();
  return ++playbackToken;
}

export function isVoicePlaybackActive(token: number): boolean {
  return token === playbackToken;
}

function decodeBase64ToBytes(audioBase64: string): Uint8Array<ArrayBuffer> {
  const cleaned = String(audioBase64 ?? '').replace(/\s+/g, '');
  if (!cleaned) {
    throw new Error('Speech synthesis returned empty audio.');
  }
  let binary: string;
  try {
    binary = atob(cleaned);
  } catch {
    throw new Error('Speech synthesis returned invalid audio data.');
  }
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  if (bytes.length === 0) {
    throw new Error('Speech synthesis returned empty audio.');
  }
  return bytes;
}

function describeMediaError(audio: HTMLAudioElement): Error {
  const mediaErr = audio.error;
  if (mediaErr?.message) {
    return new Error(`Audio playback failed: ${mediaErr.message}`);
  }
  switch (mediaErr?.code) {
    case 1:
      return new Error('Audio playback was aborted.');
    case 2:
      return new Error('Audio playback failed due to a network error.');
    case 3:
      return new Error('Audio playback failed while decoding the audio stream.');
    case 4:
      return new Error('Audio playback failed: audio format or source is not supported.');
    default:
      return new Error('Audio playback failed.');
  }
}

function describePlayError(err: unknown): Error {
  if (err instanceof Error) {
    if (err.name === 'NotAllowedError') {
      return new Error(
        `Audio playback was blocked (${err.message || 'autoplay restricted'}). Click the speaker button to unlock audio.`,
      );
    }
    if (err.message.toLowerCase().startsWith('audio playback')) return err;
    return err.message ? new Error(`Audio playback failed: ${err.message}`) : new Error('Audio playback failed.');
  }
  if (typeof err === 'string' && err.trim()) {
    return new Error(`Audio playback failed: ${err.trim()}`);
  }
  return new Error('Audio playback failed.');
}

export function playAudioBase64(
  audioBase64: string,
  mimeType = 'audio/mpeg',
  expectedToken?: number,
): Promise<void> {
  if (expectedToken !== undefined && expectedToken !== playbackToken) {
    return Promise.resolve();
  }
  const token = expectedToken ?? ++playbackToken;
  stopActiveAudio();

  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = decodeBase64ToBytes(audioBase64);
  } catch (err) {
    return Promise.reject(err instanceof Error ? err : new Error('Invalid audio data.'));
  }

  const normalizedMime = (mimeType || 'audio/mpeg').split(';')[0]?.trim() || 'audio/mpeg';
  const blob = new Blob([bytes], { type: normalizedMime });
  let objectUrl: string;
  try {
    objectUrl = URL.createObjectURL(blob);
  } catch (err) {
    return Promise.reject(
      new Error(
        `Audio playback failed: ${err instanceof Error ? err.message : 'could not create audio URL.'}`,
      ),
    );
  }

  return new Promise<void>((resolve, reject) => {
    let settled = false;
    let revoked = false;
    const audio = new Audio(objectUrl);

    const cleanup = () => {
      audio.onended = null;
      audio.onerror = null;
      if (activeAudio === audio) activeAudio = null;
      if (activeAudioUrl === objectUrl) activeAudioUrl = null;
      if (activeAudioCancel === resolveOnce) activeAudioCancel = null;
      if (!revoked) {
        revoked = true;
        revokeAudioUrl(objectUrl);
      }
    };

    const resolveOnce = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const rejectOnce = (error: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };

    activeAudio = audio;
    activeAudioUrl = objectUrl;
    activeAudioCancel = resolveOnce;

    audio.onended = () => resolveOnce();
    audio.onerror = () => {
      if (token !== playbackToken) {
        resolveOnce();
        return;
      }
      rejectOnce(describeMediaError(audio));
    };

    if (token !== playbackToken) {
      resolveOnce();
      return;
    }

    let playResult: Promise<void> | undefined;
    try {
      playResult = audio.play();
    } catch (err) {
      if (token !== playbackToken) {
        resolveOnce();
      } else {
        rejectOnce(describePlayError(err));
      }
      return;
    }

    if (playResult && typeof playResult.catch === 'function') {
      playResult.catch((err: unknown) => {
        if (token !== playbackToken) {
          resolveOnce();
          return;
        }
        rejectOnce(describePlayError(err));
      });
    }
  });
}

export function playChunkAudio(audioBase64: string, mimeType: string, token: number): Promise<void> {
  return playAudioBase64(audioBase64, mimeType, token);
}

const SILENCE_THRESHOLD = 0.008;
const SILENCE_PAD_SECONDS = 0.01;

/**
 * Trim leading and trailing encoder silence from a decoded AudioBuffer so
 * back-to-back TTS chunks transition seamlessly without unnatural gaps.
 */
export function trimSilenceFromAudioBuffer(
  ctx: Pick<AudioContext, 'createBuffer'>,
  buffer: AudioBuffer,
  threshold = SILENCE_THRESHOLD,
): AudioBuffer {
  const { numberOfChannels, length, sampleRate } = buffer;
  if (length <= 0 || numberOfChannels <= 0) return buffer;

  let firstNonSilent = length;
  let lastNonSilent = -1;

  for (let ch = 0; ch < numberOfChannels; ch += 1) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < firstNonSilent; i += 1) {
      if (Math.abs(data[i]!) > threshold) {
        firstNonSilent = i;
        break;
      }
    }
    for (let i = length - 1; i > lastNonSilent; i -= 1) {
      if (Math.abs(data[i]!) > threshold) {
        lastNonSilent = i;
        break;
      }
    }
  }

  if (lastNonSilent < firstNonSilent) {
    return buffer;
  }

  const padSamples = Math.floor(sampleRate * SILENCE_PAD_SECONDS);
  const start = Math.max(0, firstNonSilent - padSamples);
  const end = Math.min(length, lastNonSilent + 1 + padSamples);
  const trimmedLength = end - start;

  if (trimmedLength <= 0 || trimmedLength >= length - 64) {
    return buffer;
  }

  const trimmed = ctx.createBuffer(numberOfChannels, trimmedLength, sampleRate);
  for (let ch = 0; ch < numberOfChannels; ch += 1) {
    trimmed.getChannelData(ch).set(buffer.getChannelData(ch).subarray(start, end));
  }
  return trimmed;
}

type WebAudioQueue = {
  enqueueBase64: (audioBase64: string) => Promise<void>;
  waitForAll: () => Promise<void>;
  stop: () => void;
};

function createWebAudioQueue(token: number): WebAudioQueue | null {
  if (typeof AudioContext === 'undefined') return null;
  let ctx: AudioContext;
  try {
    ctx = new AudioContext();
  } catch {
    return null;
  }

  let stopped = false;
  let nextStartTime = 0;
  let pendingSources = 0;
  const activeSources = new Set<AudioBufferSourceNode>();
  let waitResolvers: Array<() => void> = [];

  const notifyIdle = () => {
    if (pendingSources > 0 && !stopped) return;
    const resolvers = waitResolvers;
    waitResolvers = [];
    for (const resolve of resolvers) resolve();
  };

  const stop = () => {
    if (stopped) return;
    stopped = true;
    for (const source of activeSources) {
      try {
        source.onended = null;
        source.stop();
      } catch {
        // ignore already-stopped sources
      }
    }
    activeSources.clear();
    pendingSources = 0;
    if (activeAudioCancel === stop) {
      activeAudioCancel = null;
    }
    if (ctx.state !== 'closed') {
      void ctx.close().catch(() => undefined);
    }
    notifyIdle();
  };

  activeAudioCancel = stop;

  return {
    async enqueueBase64(audioBase64: string): Promise<void> {
      if (stopped || token !== playbackToken) return;
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => undefined);
      }
      if (stopped || token !== playbackToken) return;

      const bytes = decodeBase64ToBytes(audioBase64);
      const arrayBuf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const decoded = await ctx.decodeAudioData(arrayBuf);
      if (stopped || token !== playbackToken) return;

      const trimmed = trimSilenceFromAudioBuffer(ctx, decoded);
      const source = ctx.createBufferSource();
      source.buffer = trimmed;
      source.connect(ctx.destination);

      const startAt = Math.max(ctx.currentTime, nextStartTime);
      nextStartTime = startAt + trimmed.duration;
      pendingSources += 1;
      activeSources.add(source);

      source.onended = () => {
        activeSources.delete(source);
        pendingSources = Math.max(0, pendingSources - 1);
        notifyIdle();
      };

      source.start(startAt);
    },

    waitForAll(): Promise<void> {
      if (stopped || pendingSources === 0) {
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        waitResolvers.push(resolve);
      });
    },

    stop,
  };
}

/** Speak a reply using OpenAI TTS (gpt-4o-mini-tts), chunked safely with interrupt support. */
export async function speakJarvisOpenAi(
  text: string,
  options: {
    voice?: string;
    speed: number;
    onStart?: () => void;
    onEnd?: () => void;
    onError?: (message: string) => void;
  },
): Promise<void> {
  const chunks = splitSpeechChunks(text);
  if (chunks.length === 0) return;

  const synthesize = typeof window !== 'undefined' ? window.mmg?.jarvis?.voiceSynthesize : undefined;
  if (!synthesize) {
    options.onError?.('Speech synthesis is unavailable in this window.');
    return;
  }

  stopSpeaking();
  const token = ++playbackToken;
  options.onStart?.();

  type SynthesizeResult =
    | {
        ok?: boolean;
        message?: string;
        audioBase64?: string;
        mimeType?: string;
      }
    | undefined;

  const requestChunk = (chunkText: string): Promise<SynthesizeResult> =>
    Promise.resolve(
      synthesize({
        text: chunkText,
        voice: options.voice,
        speed: options.speed,
      }) as Promise<SynthesizeResult> | SynthesizeResult,
    );

  // For multi-chunk replies, use Web Audio API with silence trimming so
  // chunks schedule back-to-back with zero gap; fall back to <audio> if unavailable.
  let webAudioQueue: WebAudioQueue | null = chunks.length > 1 ? createWebAudioQueue(token) : null;

  try {
    let nextSynthesis: Promise<SynthesizeResult> | null = requestChunk(chunks[0]!);

    for (let i = 0; i < chunks.length; i += 1) {
      if (token !== playbackToken) break;

      const currentSynthesis = nextSynthesis;
      nextSynthesis = null;
      const result = await currentSynthesis;

      if (token !== playbackToken) break;
      if (!result?.ok || !result.audioBase64) {
        options.onError?.(result?.message ?? 'OpenAI TTS synthesis failed.');
        break;
      }

      // Prefetch chunk i + 1 in parallel while chunk i is playing to eliminate
      // network pauses between sentences.
      if (i + 1 < chunks.length && token === playbackToken) {
        nextSynthesis = requestChunk(chunks[i + 1]!);
        nextSynthesis.catch(() => undefined);
      }

      if (webAudioQueue) {
        try {
          await webAudioQueue.enqueueBase64(result.audioBase64);
          continue;
        } catch {
          webAudioQueue.stop();
          webAudioQueue = null;
          if (token !== playbackToken) break;
        }
      }

      await playChunkAudio(result.audioBase64, result.mimeType || 'audio/mpeg', token);
    }

    if (webAudioQueue && token === playbackToken) {
      await webAudioQueue.waitForAll();
    }
  } catch (err) {
    if (token === playbackToken) {
      options.onError?.(err instanceof Error ? err.message : 'OpenAI TTS playback failed.');
    }
  } finally {
    if (token === playbackToken) {
      webAudioQueue?.stop();
      stopActiveAudio();
      options.onEnd?.();
    }
  }
}

/** Explicit opt-in OS voice fallback (Offline Local + OS Voice mode). Resolves when playback ends or is cancelled. */
export function speakJarvis(text: string, voiceName: string, rate: number): Promise<void> {
  if (typeof window === 'undefined' || !window.speechSynthesis) return Promise.resolve();
  const spoken = stripMarkdownForSpeech(text).trim();
  if (!spoken) return Promise.resolve();
  stopSpeaking();
  const token = ++playbackToken;
  return new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      browserSpeakResolvers = browserSpeakResolvers.filter((fn) => fn !== done);
      resolve();
    };
    browserSpeakResolvers.push(done);
    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.rate = rate;
    const match = listSystemVoices().find((voice) => voice.name === voiceName);
    if (match) utterance.voice = match;
    utterance.onend = done;
    utterance.onerror = done;
    if (token !== playbackToken) {
      done();
      return;
    }
    window.speechSynthesis.speak(utterance);
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

function pickRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  for (const candidate of ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']) {
    if (MediaRecorder.isTypeSupported(candidate)) return candidate;
  }
  return 'audio/webm';
}

function readAnalyserRms(analyser: AnalyserNode | null, buffer: Uint8Array<ArrayBuffer>): number {
  if (!analyser) return 0;
  analyser.getByteTimeDomainData(buffer);
  let sumSquares = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    const centered = (buffer[i]! - 128) / 128;
    sumSquares += centered * centered;
  }
  return Math.sqrt(sumSquares / buffer.length);
}

export type VoiceCaptureResult = {
  transcript?: string;
  audioBase64?: string;
  mimeType?: string;
};

export type VoiceCaptureCallbacks = {
  onLevel: (level: number) => void;
  onInterimTranscript: (text: string) => void;
  onFinalAudioReady: (result: VoiceCaptureResult) => void;
  onError: (message: string) => void;
};

export type VoiceCaptureHandle = {
  stop: (submit?: boolean) => void;
};

/**
 * Ported from MyJarvis audioEngine.ts: captures microphone audio (Whisper MediaRecorder
 * or opt-in browser SpeechRecognition) with live RMS level metering and optional
 * Hands-Free VAD silence-threshold turn segmentation.
 * On BCC Phone over cleartext HTTP, falls back to the native shell mic bridge.
 */
export function startVoiceCapture(
  settings: JarvisVoiceSettings,
  callbacks: VoiceCaptureCallbacks,
): VoiceCaptureHandle {
  let captureActive = true;
  let mediaStream: MediaStream | null = null;
  let audioCtx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let mediaRecorder: MediaRecorder | null = null;
  let recordedChunks: Blob[] = [];
  let recordedMime = 'audio/webm';
  let rafId: number | null = null;
  let recognition: SpeechRecognitionLike | null = null;
  let nativeHandle: PhoneNativeMicCaptureHandle | null = null;
  /** When true, a native stop(submit) is in flight and late audio must still be accepted. */
  let nativeExpectAudio = false;
  let finalTranscript = '';
  let interimTranscript = '';
  let speechDetectedAt = 0;
  let lastVoiceAt = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const cleanupInput = () => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (mediaStream) {
      mediaStream.getTracks().forEach((track) => track.stop());
      mediaStream = null;
    }
    analyser = null;
    if (audioCtx && audioCtx.state !== 'closed') {
      void audioCtx.close().catch(() => undefined);
    }
    audioCtx = null;
  };

  const stop = (submit = true) => {
    const wasActive = captureActive;
    captureActive = false;

    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    callbacks.onLevel(0);

    if (nativeHandle) {
      const handle = nativeHandle;
      nativeHandle = null;
      nativeExpectAudio = Boolean(submit && wasActive);
      handle.stop(nativeExpectAudio);
      return;
    }

    if (recognition) {
      const rec = recognition;
      recognition = null;
      rec.onend = null;
      rec.onerror = null;
      rec.onresult = null;
      try {
        if (submit) rec.stop();
        else rec.abort();
      } catch {
        // ignore
      }
      const text = `${finalTranscript}${interimTranscript}`.trim();
      cleanupInput();
      if (wasActive && submit) {
        callbacks.onFinalAudioReady({ transcript: text });
      }
      return;
    }

    if (mediaRecorder) {
      const recorder = mediaRecorder;
      mediaRecorder = null;
      const chunks = recordedChunks;
      const mimeType = recorder.mimeType || recordedMime || 'audio/webm';

      if (!submit || !wasActive) {
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {
          // ignore
        }
        recordedChunks = [];
        cleanupInput();
        return;
      }

      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mimeType });
        recordedChunks = [];
        cleanupInput();
        if (blob.size < 400) {
          callbacks.onFinalAudioReady({ transcript: '' });
          return;
        }
        void blobToBase64(blob)
          .then((audioBase64) => {
            callbacks.onFinalAudioReady({ audioBase64, mimeType });
          })
          .catch((error: unknown) => {
            callbacks.onError(error instanceof Error ? error.message : 'Audio encoding failed.');
          });
      };

      try {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        } else {
          cleanupInput();
          callbacks.onFinalAudioReady({ transcript: '' });
        }
      } catch {
        cleanupInput();
        callbacks.onFinalAudioReady({ transcript: '' });
      }
      return;
    }

    cleanupInput();
    if (wasActive && submit) {
      callbacks.onFinalAudioReady({ transcript: '' });
    }
  };

  const startNativeBridgeCapture = () => {
    requestPhoneShellMicrophone();
    nativeHandle = startPhoneNativeMicCapture(
      {
        vadEnabled: settings.interactionMode === 'handsfree',
        silenceMs: settings.vadSilenceMs,
        vadThreshold: settings.vadThreshold,
      },
      {
        onLevel: (level) => {
          if (!captureActive) return;
          callbacks.onLevel(level);
        },
        onAudioReady: (result) => {
          const deliver = captureActive || nativeExpectAudio;
          nativeExpectAudio = false;
          nativeHandle = null;
          captureActive = false;
          callbacks.onLevel(0);
          if (!deliver) return;
          if ('audioBase64' in result && result.audioBase64) {
            callbacks.onFinalAudioReady({
              audioBase64: result.audioBase64,
              mimeType: result.mimeType,
            });
          } else if ('transcript' in result) {
            callbacks.onFinalAudioReady({ transcript: result.transcript ?? '' });
          } else {
            callbacks.onFinalAudioReady({ transcript: '' });
          }
        },
        onError: (message) => {
          nativeExpectAudio = false;
          nativeHandle = null;
          captureActive = false;
          callbacks.onLevel(0);
          callbacks.onError(message);
        },
      },
    );
  };

  void (async () => {
    requestPhoneShellMicrophone();

    const useBrowserStt = settings.sttProvider === 'browser';
    const hasGetUserMedia = webGetUserMediaAvailable();

    // Browser STT can work without getUserMedia (Phone Dictate path); level meter is optional.
    if (useBrowserStt) {
      const Ctor = speechCtor();
      if (!Ctor) {
        if (nativeMicBridgeAvailable()) {
          startNativeBridgeCapture();
          return;
        }
        captureActive = false;
        callbacks.onError(
          'Browser SpeechRecognition is unavailable here. Switch Voice preset to OpenAI Full Voice (Whisper).',
        );
        return;
      }

      if (hasGetUserMedia) {
        try {
          mediaStream = await navigator.mediaDevices!.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
        } catch {
          mediaStream = null;
        }
        if (!captureActive) {
          cleanupInput();
          return;
        }
        if (mediaStream && typeof AudioContext !== 'undefined') {
          try {
            audioCtx = new AudioContext();
            if (audioCtx.state === 'suspended') {
              void audioCtx.resume().catch(() => undefined);
            }
            const source = audioCtx.createMediaStreamSource(mediaStream);
            analyser = audioCtx.createAnalyser();
            analyser.fftSize = 512;
            analyser.smoothingTimeConstant = 0.78;
            source.connect(analyser);
          } catch {
            analyser = null;
          }
        }
      }

      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-AU';
      rec.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const item = event.results[i];
          const chunk = item?.[0]?.transcript ?? '';
          if (item?.isFinal) {
            finalTranscript += `${chunk} `;
          } else {
            interim += chunk;
          }
        }
        interimTranscript = interim;
        const combined = `${finalTranscript}${interim}`.trim();
        if (combined) {
          const now = performance.now();
          speechDetectedAt = speechDetectedAt || now;
          lastVoiceAt = now;
        }
        callbacks.onInterimTranscript(combined);
      };
      rec.onerror = (event) => {
        if (!captureActive) return;
        if (event.error === 'no-speech' || event.error === 'aborted') return;
        stop(false);
        callbacks.onError(
          event.error === 'not-allowed'
            ? 'Microphone permission was blocked.'
            : `Speech recognition error: ${event.error ?? 'failed'}`,
        );
      };
      rec.onend = () => {
        if (!captureActive) return;
        const text = `${finalTranscript}${interimTranscript}`.trim();
        captureActive = false;
        cleanupInput();
        callbacks.onLevel(0);
        callbacks.onFinalAudioReady({ transcript: text });
      };

      recognition = rec;
      try {
        rec.start();
      } catch (err) {
        captureActive = false;
        cleanupInput();
        callbacks.onError(err instanceof Error ? err.message : 'Could not start speech recognition.');
        return;
      }

      if (analyser && typeof requestAnimationFrame !== 'undefined') {
        const timeData = new Uint8Array(new ArrayBuffer(analyser.fftSize));
        const vadEnabled = settings.interactionMode === 'handsfree';
        const silenceMs = settings.vadSilenceMs;
        const threshold = settings.vadThreshold;
        const minSpeechMs = Math.max(200, settings.minSpeechMs ?? DEFAULT_JARVIS_VOICE.minSpeechMs);

        const tick = () => {
          if (!captureActive || !analyser) return;
          const rms = readAnalyserRms(analyser, timeData);
          callbacks.onLevel(Math.min(1, rms * 4.2));

          const now = performance.now();
          if (rms >= threshold) {
            if (!speechDetectedAt) speechDetectedAt = now;
            lastVoiceAt = now;
          } else if (
            vadEnabled &&
            speechDetectedAt > 0 &&
            now - speechDetectedAt >= minSpeechMs &&
            now - lastVoiceAt >= silenceMs
          ) {
            stop(true);
            return;
          }

          rafId = requestAnimationFrame(tick);
        };

        rafId = requestAnimationFrame(tick);
      }
      return;
    }

    // Whisper / MediaRecorder path — prefer Web mic; else native Phone bridge.
    if (hasGetUserMedia) {
      try {
        mediaStream = await navigator.mediaDevices!.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (error) {
        captureActive = false;
        const msg =
          error instanceof Error
            ? `Microphone access failed: ${error.message}`
            : 'Could not access microphone.';
        callbacks.onError(msg);
        return;
      }

      if (!captureActive) {
        cleanupInput();
        return;
      }

      if (typeof MediaRecorder === 'undefined') {
        cleanupInput();
        if (nativeMicBridgeAvailable()) {
          startNativeBridgeCapture();
          return;
        }
        captureActive = false;
        callbacks.onError(phoneMicUnavailableMessage({ hasGetUserMedia: true, hasNativeBridge: false }));
        return;
      }

      if (typeof AudioContext !== 'undefined') {
        try {
          audioCtx = new AudioContext();
          if (audioCtx.state === 'suspended') {
            void audioCtx.resume().catch(() => undefined);
          }
          const source = audioCtx.createMediaStreamSource(mediaStream);
          analyser = audioCtx.createAnalyser();
          analyser.fftSize = 512;
          analyser.smoothingTimeConstant = 0.78;
          source.connect(analyser);
        } catch {
          analyser = null;
        }
      }

      recordedMime = pickRecorderMimeType();
      recordedChunks = [];
      try {
        mediaRecorder = new MediaRecorder(mediaStream, { mimeType: recordedMime });
      } catch {
        mediaRecorder = new MediaRecorder(mediaStream);
      }
      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordedChunks.push(event.data);
        }
      };
      mediaRecorder.start(150);

      if (analyser && typeof requestAnimationFrame !== 'undefined') {
        const timeData = new Uint8Array(new ArrayBuffer(analyser.fftSize));
        const vadEnabled = settings.interactionMode === 'handsfree';
        const silenceMs = settings.vadSilenceMs;
        const threshold = settings.vadThreshold;
        const minSpeechMs = Math.max(200, settings.minSpeechMs ?? DEFAULT_JARVIS_VOICE.minSpeechMs);

        const tick = () => {
          if (!captureActive || !analyser) return;
          const rms = readAnalyserRms(analyser, timeData);
          callbacks.onLevel(Math.min(1, rms * 4.2));

          const now = performance.now();
          if (rms >= threshold) {
            if (!speechDetectedAt) speechDetectedAt = now;
            lastVoiceAt = now;
          } else if (
            vadEnabled &&
            speechDetectedAt > 0 &&
            now - speechDetectedAt >= minSpeechMs &&
            now - lastVoiceAt >= silenceMs
          ) {
            stop(true);
            return;
          }

          rafId = requestAnimationFrame(tick);
        };

        rafId = requestAnimationFrame(tick);
      }
      return;
    }

    if (nativeMicBridgeAvailable()) {
      startNativeBridgeCapture();
      return;
    }

    captureActive = false;
    callbacks.onError(phoneMicUnavailableMessage({ hasGetUserMedia: false }));
  })();

  return { stop };
}

/** Record microphone audio and transcribe via OpenAI Whisper in the main process. */
export function startWhisperRecording(handlers: {
  onTranscript: (text: string) => void;
  onStatus?: (text: string) => void;
  onError: (message: string) => void;
}): { stop: () => void; cancel: () => void } {
  let stream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let nativeHandle: PhoneNativeMicCaptureHandle | null = null;
  const chunks: BlobPart[] = [];
  let cancelled = false;
  let stopped = false;

  const releaseTracks = () => {
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
  };

  const transcribeBase64 = (audioBase64: string, finalMime: string) => {
    if (cancelled) return;
    if (!audioBase64) {
      handlers.onError('No audio was captured. Try speaking a bit longer.');
      return;
    }
    handlers.onStatus?.('Transcribing with Whisper…');
    void window.mmg.jarvis
      .voiceTranscribe({ audioBase64, mimeType: finalMime })
      .then((res) => {
        const result = res as { ok?: boolean; text?: string; message?: string };
        if (!result.ok) {
          handlers.onError(result.message ?? 'Whisper transcription failed.');
          return;
        }
        const text = (result.text ?? '').trim();
        if (!text) {
          handlers.onError('Whisper did not hear any speech.');
          return;
        }
        handlers.onTranscript(text);
      })
      .catch((err: unknown) => {
        handlers.onError(err instanceof Error ? err.message : 'Whisper transcription failed.');
      });
  };

  void (async () => {
    requestPhoneShellMicrophone();

    if (webGetUserMediaAvailable()) {
      try {
        stream = await navigator.mediaDevices!.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
      } catch (err) {
        handlers.onError(err instanceof Error ? `Microphone: ${err.message}` : 'Could not open the microphone.');
        return;
      }
      if (cancelled || stopped) {
        releaseTracks();
        return;
      }
      if (typeof MediaRecorder === 'undefined') {
        releaseTracks();
        if (nativeMicBridgeAvailable()) {
          nativeHandle = startPhoneNativeMicCapture(
            {},
            {
              onAudioReady: (result) => {
                nativeHandle = null;
                if (cancelled) return;
                if ('audioBase64' in result && result.audioBase64) {
                  transcribeBase64(result.audioBase64, result.mimeType || 'audio/mp4');
                } else {
                  handlers.onError('No audio was captured. Try speaking a bit longer.');
                }
              },
              onError: (message) => {
                nativeHandle = null;
                if (!cancelled) handlers.onError(message);
              },
            },
          );
          handlers.onStatus?.('Recording (Whisper via phone mic) — click mic again to send.');
          return;
        }
        handlers.onError(phoneMicUnavailableMessage({ hasGetUserMedia: true, hasNativeBridge: false }));
        return;
      }
      const mimeType = pickRecorderMimeType();
      try {
        recorder = new MediaRecorder(stream, { mimeType });
      } catch {
        recorder = new MediaRecorder(stream);
      }
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunks.push(event.data);
      };
      recorder.onstop = () => {
        const finalMime = recorder?.mimeType || mimeType || 'audio/webm';
        releaseTracks();
        if (cancelled) return;
        const blob = new Blob(chunks, { type: finalMime });
        if (blob.size === 0) {
          handlers.onError('No audio was captured. Try speaking a bit longer.');
          return;
        }
        void blobToBase64(blob)
          .then((audioBase64) => transcribeBase64(audioBase64, finalMime))
          .catch((err: unknown) => {
            handlers.onError(err instanceof Error ? err.message : 'Whisper transcription failed.');
          });
      };
      recorder.start();
      handlers.onStatus?.('Recording (Whisper) — click mic again to send.');
      return;
    }

    if (nativeMicBridgeAvailable()) {
      nativeHandle = startPhoneNativeMicCapture(
        {},
        {
          onAudioReady: (result) => {
            nativeHandle = null;
            if (cancelled) return;
            if ('audioBase64' in result && result.audioBase64) {
              transcribeBase64(result.audioBase64, result.mimeType || 'audio/mp4');
            } else {
              handlers.onError('No audio was captured. Try speaking a bit longer.');
            }
          },
          onError: (message) => {
            nativeHandle = null;
            if (!cancelled) handlers.onError(message);
          },
        },
      );
      handlers.onStatus?.('Recording (Whisper via phone mic) — click mic again to send.');
      return;
    }

    handlers.onError(phoneMicUnavailableMessage({ hasGetUserMedia: false }));
  })();

  return {
    stop: () => {
      stopped = true;
      if (nativeHandle) {
        const handle = nativeHandle;
        nativeHandle = null;
        handle.stop(true);
        return;
      }
      if (recorder && recorder.state !== 'inactive') {
        recorder.stop();
      } else {
        releaseTracks();
      }
    },
    cancel: () => {
      cancelled = true;
      stopped = true;
      if (nativeHandle) {
        const handle = nativeHandle;
        nativeHandle = null;
        handle.stop(false);
        return;
      }
      if (recorder && recorder.state !== 'inactive') {
        recorder.stop();
      } else {
        releaseTracks();
      }
    },
  };
}

/** Explicit opt-in browser speech recognition for Offline Local + OS Voice mode. */
export function startHalfDuplex(handlers: {
  onPhrase: (text: string) => void;
  onError: (message: string) => void;
}): { stop: () => void } {
  const Ctor = speechCtor();
  if (!Ctor) {
    handlers.onError('This window has no speech recognition. Switch to OpenAI Full Voice (Whisper) or use Chromium.');
    return { stop: () => undefined };
  }
  const recognition = new Ctor();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = 'en-AU';
  let stopped = false;
  recognition.onresult = (event) => {
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const row = event.results[i];
      if (!row?.isFinal) continue;
      const text = row[0]?.transcript?.trim() ?? '';
      if (text) handlers.onPhrase(text);
    }
  };
  recognition.onerror = (event) => {
    if (stopped || event.error === 'aborted' || event.error === 'no-speech') return;
    handlers.onError(event.error === 'not-allowed' ? 'Microphone permission was blocked.' : `Microphone: ${event.error ?? 'failed'}`);
  };
  recognition.onend = () => {
    if (!stopped) {
      try { recognition.start(); } catch { /* already stopping */ }
    }
  };
  try {
    recognition.start();
  } catch (err) {
    handlers.onError(err instanceof Error ? err.message : 'Could not start the microphone.');
  }
  return {
    stop: () => {
      stopped = true;
      recognition.onend = null;
      try { recognition.stop(); } catch { recognition.abort(); }
    },
  };
}

export type LiveHandlers = {
  onConnected?: () => void;
  onLevel?: (level: number) => void;
  onUserSpeechStarted?: () => void;
  onUserSpeechStopped?: () => void;
  onUserInterimTranscript?: (text: string) => void;
  onUser: (text: string) => void;
  onAssistantThinking?: () => void;
  onAssistantSpeakingStarted?: () => void;
  onAssistantSpeakingStopped?: () => void;
  onAssistantDelta: (delta: string) => void;
  onAssistant: (text: string) => void;
  onStatus: (text: string) => void;
  onNavigate?: (route: string) => void;
  onOpenBrowser?: (url: string) => void;
  onDisconnected?: (reason?: string) => void;
  onError: (message: string) => void;
};

type RealtimeServerEvent = {
  type?: string;
  item_id?: string;
  response_id?: string;
  call_id?: string;
  name?: string;
  arguments?: string;
  delta?: string;
  transcript?: string;
  text?: string;
  item?: {
    id?: string;
    type?: string;
    call_id?: string;
    name?: string;
    arguments?: string;
  };
  response?: {
    id?: string;
    output?: Array<{
      id?: string;
      type?: string;
      role?: string;
      call_id?: string;
      name?: string;
      arguments?: string;
      content?: Array<{ type?: string; transcript?: string; text?: string }>;
    }>;
  };
  error?: {
    code?: string;
    message?: string;
  };
};

const BENIGN_REALTIME_ERRORS = new Set([
  'response_cancel_not_active',
  'conversation_already_has_active_response',
  'input_audio_buffer_commit_empty',
]);

/**
 * Gates Live assistant replies on a usable user transcript (or an explicit tool follow-up).
 * Realtime sessions are configured with create_response: false; this gate decides when to
 * call response.create and when to cancel stray response.created events.
 */
export class LiveSpeechResponseGate {
  private allowNextResponse = false;
  private toolFollowUp = false;
  private suppressAssistant = false;

  reset(): void {
    this.allowNextResponse = false;
    this.toolFollowUp = false;
    this.suppressAssistant = false;
  }

  /** New utterance — clear prior confirmation so noise cannot reuse a previous transcript. */
  onSpeechStarted(): void {
    this.allowNextResponse = false;
  }

  /**
   * Returns true when the transcript is usable and the caller should send response.create.
   */
  acceptUserTranscript(text: string, minChars: number): boolean {
    if (!isUsableJarvisTranscript(text, minChars)) return false;
    this.allowNextResponse = true;
    this.suppressAssistant = false;
    return true;
  }

  /** Mark that the next response.create is a tool follow-up (always allowed). */
  markToolFollowUp(): void {
    this.toolFollowUp = true;
    this.suppressAssistant = false;
  }

  /** On response.created: allow or cancel. */
  onResponseCreated(): 'allow' | 'cancel' {
    if (this.allowNextResponse || this.toolFollowUp) {
      this.allowNextResponse = false;
      this.toolFollowUp = false;
      this.suppressAssistant = false;
      return 'allow';
    }
    this.suppressAssistant = true;
    return 'cancel';
  }

  shouldEmitAssistant(): boolean {
    return !this.suppressAssistant;
  }

  /** Suppress any in-flight or late-arriving assistant output (e.g. Caps Lock / dictation gate). */
  suppress(): void {
    this.allowNextResponse = false;
    this.toolFollowUp = false;
    this.suppressAssistant = true;
  }

  clearSuppress(): void {
    this.suppressAssistant = false;
  }
}

export type GeminiSilenceGateOptions = {
  onsetRms: number;
  sustainRms: number;
  onsetFrames: number;
  hangoverMs: number;
  preRollFrames: number;
};

/**
 * Dual-threshold client-side silence gate for Gemini Live WebSocket audio streaming.
 * Guarantees 0 audio frames (and $0 audio input tokens) leave the client during silence,
 * ambient room hum, or single-frame keyboard clicks.
 */
export function createGeminiSilenceGate<T>(opts: GeminiSilenceGateOptions) {
  let streamActive = false;
  let lastSpeechAt = 0;
  let preRoll: T[] = [];
  let onsetPending: T[] = [];

  return {
    push(rms: number, frame: T, nowMs: number): { sendFrames: T[]; sendStreamEnd: boolean } {
      if (streamActive) {
        if (rms >= opts.sustainRms) {
          lastSpeechAt = nowMs;
          return { sendFrames: [frame], sendStreamEnd: false };
        }
        if (nowMs - lastSpeechAt <= opts.hangoverMs) {
          return { sendFrames: [frame], sendStreamEnd: false };
        }
        streamActive = false;
        onsetPending = [];
        preRoll = opts.preRollFrames > 0 ? [frame] : [];
        return { sendFrames: [], sendStreamEnd: true };
      }

      if (rms >= opts.onsetRms) {
        onsetPending.push(frame);
        if (onsetPending.length >= opts.onsetFrames) {
          streamActive = true;
          lastSpeechAt = nowMs;
          const sendFrames = [...preRoll, ...onsetPending];
          preRoll = [];
          onsetPending = [];
          return { sendFrames, sendStreamEnd: false };
        }
        return { sendFrames: [], sendStreamEnd: false };
      }

      // Silence / click fell back below onset before sustaining: fold into pre-roll ring buffer
      if (onsetPending.length > 0) {
        preRoll.push(...onsetPending);
        onsetPending = [];
      }
      preRoll.push(frame);
      while (preRoll.length > opts.preRollFrames) preRoll.shift();
      return { sendFrames: [], sendStreamEnd: false };
    },
    reset(): boolean {
      const wasActive = streamActive;
      streamActive = false;
      lastSpeechAt = 0;
      preRoll = [];
      onsetPending = [];
      return wasActive;
    },
  };
}

export class JarvisLiveSession {
  private token = 0;
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private geminiWs: WebSocket | null = null;
  private geminiProcessor: ScriptProcessorNode | null = null;
  private geminiClearInputBuffer: (() => void) | null = null;
  private geminiPlayTime = 0;
  private geminiActiveSources: AudioBufferSourceNode[] = [];
  private geminiUserDraft = '';
  private stream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private audio: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private remoteAnalyser: AnalyserNode | null = null;
  private rafId: number | null = null;
  private handlers: LiveHandlers | null = null;
  private connected = false;
  private micMuted = false;
  /** True while muted by Caps Lock / external dictation gate (suppresses active & late responses). */
  private gatedMute = false;
  /** True while Gemini Live responses from pre-mute audio must be suppressed until unmuted & a fresh user turn begins. */
  private geminiSuppressResponse = false;
  private speakerMuted = false;
  private remoteSpeaking = false;
  private activeResponseId: string | null = null;
  private assistant = '';
  private userDrafts = new Map<string, string>();
  private recordedIds = new Set<string>();
  private chatMode: 'ask' | 'agent' = 'agent';
  private autoNavigate = true;
  private minTranscriptChars = DEFAULT_JARVIS_VOICE.minTranscriptChars;
  private speechGate = new LiveSpeechResponseGate();
  /** Test/diagnostics: last cancel reason from ungated response.created. */
  lastSuppressedResponseId: string | null = null;

  setAutoNavigate(enabled: boolean): void {
    this.autoNavigate = enabled !== false;
  }

  isConnected(): boolean {
    return this.connected;
  }

  async connect(
    handlers: LiveHandlers,
    options?: {
      autoSpeak?: boolean;
      threadId?: string;
      mode?: 'ask' | 'agent';
      minTranscriptChars?: number;
      autoNavigate?: boolean;
      initialMicMuted?: boolean;
    },
  ): Promise<void> {
    this.disconnect(false);
    const token = ++this.token;
    this.handlers = handlers;
    this.micMuted = Boolean(options?.initialMicMuted);
    this.gatedMute = Boolean(options?.initialMicMuted);
    this.geminiSuppressResponse = Boolean(options?.initialMicMuted);
    this.speakerMuted = options?.autoSpeak === false;
    this.chatMode = options?.mode === 'ask' ? 'ask' : 'agent';
    this.autoNavigate = options?.autoNavigate !== false;
    this.minTranscriptChars =
      typeof options?.minTranscriptChars === 'number' && Number.isFinite(options.minTranscriptChars)
        ? Math.round(Math.min(40, Math.max(1, options.minTranscriptChars)))
        : DEFAULT_JARVIS_VOICE.minTranscriptChars;
    this.speechGate.reset();
    this.lastSuppressedResponseId = null;
    this.remoteSpeaking = false;
    this.activeResponseId = null;
    this.assistant = '';
    this.userDrafts.clear();
    this.recordedIds.clear();

    handlers.onStatus('Connecting full-duplex…');
    if (!webRtcLiveAvailable()) {
      // Controller should fall back to Hands-Free before connect; this is a safety net.
      handlers.onError(PHONE_LIVE_FALLBACK_STATUS);
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (err) {
      if (token !== this.token) return;
      handlers.onError(err instanceof Error ? `Microphone: ${err.message}` : 'Could not open the microphone.');
      return;
    }
    if (token !== this.token) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    this.stream = stream;
    if (this.micMuted) {
      for (const track of stream.getAudioTracks()) {
        track.enabled = false;
      }
    }
    const pc = new RTCPeerConnection();
    this.pc = pc;
    stream.getAudioTracks().forEach((track) => pc.addTrack(track, stream));

    const audio = document.createElement('audio');
    audio.autoplay = true;
    audio.muted = this.speakerMuted || this.gatedMute;
    this.audio = audio;

    if (typeof AudioContext !== 'undefined') {
      try {
        const audioCtx = new AudioContext();
        this.audioCtx = audioCtx;
        if (audioCtx.state === 'suspended') {
          void audioCtx.resume().catch(() => undefined);
        }
        const localSource = audioCtx.createMediaStreamSource(stream);
        this.localAnalyser = audioCtx.createAnalyser();
        this.localAnalyser.fftSize = 512;
        this.localAnalyser.smoothingTimeConstant = 0.78;
        localSource.connect(this.localAnalyser);
      } catch {
        this.localAnalyser = null;
      }
    }

    pc.ontrack = (event) => {
      if (token !== this.token) return;
      const remoteStream = event.streams[0] ?? new MediaStream([event.track]);
      this.remoteStream = remoteStream;
      audio.srcObject = remoteStream;
      void audio.play().catch(() => undefined);
      if (this.audioCtx) {
        try {
          const remoteSource = this.audioCtx.createMediaStreamSource(remoteStream);
          this.remoteAnalyser = this.audioCtx.createAnalyser();
          this.remoteAnalyser.fftSize = 512;
          this.remoteAnalyser.smoothingTimeConstant = 0.78;
          remoteSource.connect(this.remoteAnalyser);
        } catch {
          // Non-fatal: audio still plays via <audio> element
        }
      }
    };

    pc.onconnectionstatechange = () => {
      if (token !== this.token) return;
      const state = pc.connectionState;
      if (state === 'failed') {
        const cb = this.handlers;
        this.disconnect(false);
        cb?.onError('Live WebRTC connection failed. Check your network and try again.');
      } else if (state === 'disconnected' || state === 'closed') {
        if (this.connected) {
          this.disconnect(true, 'Live connection closed.');
        }
      }
    };

    const dc = pc.createDataChannel('oai-events');
    this.dc = dc;
    dc.onmessage = (event) => {
      if (token !== this.token || typeof event.data !== 'string') return;
      this.onEvent(event.data, handlers);
    };
    dc.onopen = () => {
      if (token !== this.token) return;
      this.connected = true;
      this.startMeterLoop(token);
      handlers.onStatus('Live — speak anytime. You can interrupt Jarvis.');
      handlers.onConnected?.();
    };
    dc.onerror = () => {
      if (token !== this.token) return;
      const cb = this.handlers;
      this.disconnect(false);
      cb?.onError('Live data channel encountered an error.');
    };
    dc.onclose = () => {
      if (token !== this.token) return;
      if (this.connected) {
        this.disconnect(true, 'Live session ended.');
      }
    };

    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const offerSdp = pc.localDescription?.sdp ?? offer.sdp ?? '';
      const result = (await window.mmg.jarvis.voiceConnect({
        offerSdp,
        ...(options?.threadId ? { threadId: options.threadId } : {}),
        mode: this.chatMode,
      })) as {
        ok?: boolean;
        message?: string;
        transport?: 'openai-webrtc' | 'gemini-live';
        answerSdp?: string;
        wsUrl?: string;
        model?: string;
        voice?: string;
        systemPrompt?: string;
        tools?: Array<{ name: string; description: string; parameters: Record<string, unknown> }>;
      };
      if (token !== this.token) return;
      if (!result.ok) {
        this.disconnect(false);
        handlers.onError(result.message ?? 'Full-duplex did not connect.');
        return;
      }
      if (result.transport === 'gemini-live' && result.wsUrl) {
        // Switch cleanly from WebRTC offer to Gemini Multimodal Live WebSocket.
        dc.onopen = null;
        dc.onmessage = null;
        dc.onerror = null;
        dc.onclose = null;
        try { dc.close(); } catch { /* ignore */ }
        this.dc = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        try { pc.close(); } catch { /* ignore */ }
        this.pc = null;
        this.connectGeminiLive(token, handlers, stream, {
          wsUrl: result.wsUrl,
          model: result.model || 'gemini-4-live',
          voice: result.voice || 'Puck',
          systemPrompt: result.systemPrompt || '',
          tools: Array.isArray(result.tools) ? result.tools : [],
        });
        return;
      }
      if (!result.answerSdp) {
        this.disconnect(false);
        handlers.onError(result.message ?? 'Full-duplex did not connect.');
        return;
      }
      await pc.setRemoteDescription({ type: 'answer', sdp: result.answerSdp });
    } catch (err) {
      if (token !== this.token) return;
      this.disconnect(false);
      handlers.onError(err instanceof Error ? err.message : 'Full-duplex failed.');
    }
  }

  setMicMuted(muted: boolean, options?: { cancelActiveResponse?: boolean }): void {
    const cancelActive = Boolean(options?.cancelActiveResponse);
    this.micMuted = muted;
    this.gatedMute = muted ? this.gatedMute || cancelActive : false;
    if (this.stream) {
      for (const track of this.stream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
    if (muted) {
      // Hard-discard any buffered / in-flight audio or draft transcripts so gated speech never leaks.
      this.userDrafts.clear();
      this.geminiUserDraft = '';
      this.geminiClearInputBuffer?.();
      this.stopGeminiPlayback();
      this.geminiSuppressResponse = true;
      if (this.dc && this.dc.readyState === 'open') {
        this.sendEvent({ type: 'input_audio_buffer.clear' });
      }
      if (cancelActive) {
        if (this.audio) {
          this.audio.muted = true;
        }
        this.speechGate.suppress();
        if (this.dc && this.dc.readyState === 'open') {
          this.sendEvent({ type: 'response.cancel' });
          this.sendEvent({ type: 'output_audio_buffer.clear' });
        }
        this.activeResponseId = null;
        this.assistant = '';
        this.remoteSpeaking = false;
      }
    } else {
      if (this.audio) {
        this.audio.muted = this.speakerMuted;
      }
      this.speechGate.clearSuppress();
    }
  }

  setSpeakerMuted(muted: boolean): void {
    this.speakerMuted = muted;
    if (this.audio) {
      this.audio.muted = muted || this.gatedMute;
    }
  }

  /** True while Live remote output audio is playing (`output_audio_buffer.started` … stopped/cleared). */
  isRemoteSpeaking(): boolean {
    return this.remoteSpeaking;
  }

  interrupt(): void {
    if (!this.connected) return;
    if (this.activeResponseId) {
      this.sendEvent({ type: 'response.cancel' });
      this.activeResponseId = null;
    }
    this.sendEvent({ type: 'output_audio_buffer.clear' });
    this.remoteSpeaking = false;
    this.handlers?.onAssistantSpeakingStopped?.();
  }

  /** Inject a BCC window screenshot into the active Live session (OpenAI Realtime or Gemini Live). */
  sendImage(dataUrl: string, note?: string): boolean {
    if (!this.connected || !dataUrl.startsWith('data:image/')) return false;
    const wsOpenState = typeof WebSocket !== 'undefined' ? WebSocket.OPEN : 1;
    if (this.geminiWs && this.geminiWs.readyState === wsOpenState) {
      const match = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(dataUrl.trim());
      if (!match) return false;
      const [, mimeType, data] = match;
      try {
        if (!this.micMuted) {
          this.geminiSuppressResponse = false;
        }
        this.geminiWs.send(
          JSON.stringify({
            realtimeInput: {
              video: {
                mimeType,
                data,
              },
            },
          }),
        );
        return true;
      } catch {
        return false;
      }
    }
    const text = note?.trim()
      || 'Here is a snapshot of the Business Control Centre screen I am looking at right now.';
    return this.sendEvent({
      type: 'conversation.item.create',
      item: {
        type: 'message',
        role: 'user',
        content: [
          { type: 'input_text', text },
          { type: 'input_image', image_url: dataUrl },
        ],
      },
    });
  }

  disconnect(notify = false, reason?: string): void {
    this.token += 1;
    const wasConnected = this.connected;
    const cb = this.handlers;
    const pendingUser = this.geminiUserDraft.trim();
    const pendingAssistant = this.assistant.trim();
    this.connected = false;
    this.handlers = null;
    this.gatedMute = false;
    this.geminiSuppressResponse = false;
    this.remoteSpeaking = false;
    this.activeResponseId = null;
    this.assistant = '';
    this.geminiUserDraft = '';
    if (wasConnected && cb) {
      if (pendingUser) cb.onUser(pendingUser);
      if (pendingAssistant) cb.onAssistant(pendingAssistant);
    }
    this.userDrafts.clear();
    this.recordedIds.clear();
    this.speechGate.reset();
    this.lastSuppressedResponseId = null;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.dc) {
      this.dc.onopen = null;
      this.dc.onmessage = null;
      this.dc.onerror = null;
      this.dc.onclose = null;
      try { this.dc.close(); } catch { /* ignore */ }
      this.dc = null;
    }
    if (this.geminiProcessor) {
      this.geminiProcessor.onaudioprocess = null;
      try { this.geminiProcessor.disconnect(); } catch { /* ignore */ }
      this.geminiProcessor = null;
    }
    this.geminiClearInputBuffer = null;
    this.stopGeminiPlayback();
    if (this.geminiWs) {
      this.geminiWs.onopen = null;
      this.geminiWs.onmessage = null;
      this.geminiWs.onerror = null;
      this.geminiWs.onclose = null;
      try { this.geminiWs.close(); } catch { /* ignore */ }
      this.geminiWs = null;
    }
    if (this.pc) {
      this.pc.ontrack = null;
      this.pc.onconnectionstatechange = null;
      try { this.pc.close(); } catch { /* ignore */ }
      this.pc = null;
    }
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.remoteStream?.getTracks().forEach((track) => track.stop());
    this.remoteStream = null;
    if (this.audio) {
      this.audio.pause();
      this.audio.srcObject = null;
      this.audio = null;
    }
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      void this.audioCtx.close().catch(() => undefined);
    }
    this.audioCtx = null;
    this.localAnalyser = null;
    this.remoteAnalyser = null;

    if (notify && wasConnected) {
      cb?.onLevel?.(0);
      cb?.onDisconnected?.(reason);
    }
  }

  private stopGeminiPlayback(): void {
    for (const src of this.geminiActiveSources) {
      try { src.stop(); } catch { /* ignore */ }
    }
    this.geminiActiveSources = [];
    this.geminiPlayTime = 0;
  }

  private playGeminiPcm24k(base64: string): void {
    if (this.speakerMuted || !this.audioCtx) return;
    try {
      const bin = atob(base64);
      const len = bin.length;
      const sampleCount = Math.floor(len / 2);
      if (sampleCount <= 0) return;
      const pcm = new Float32Array(sampleCount);
      for (let i = 0; i < sampleCount; i++) {
        const lo = bin.charCodeAt(i * 2);
        const hi = bin.charCodeAt(i * 2 + 1);
        let val = (hi << 8) | lo;
        if (val >= 0x8000) val -= 0x10000;
        pcm[i] = val / 32768;
      }
      const buffer = this.audioCtx.createBuffer(1, sampleCount, 24000);
      buffer.copyToChannel(pcm, 0);
      const src = this.audioCtx.createBufferSource();
      src.buffer = buffer;
      src.connect(this.audioCtx.destination);
      const now = this.audioCtx.currentTime;
      const startAt = Math.max(now + 0.01, this.geminiPlayTime);
      this.geminiPlayTime = startAt + buffer.duration;
      this.geminiActiveSources.push(src);
      src.onended = () => {
        this.geminiActiveSources = this.geminiActiveSources.filter((s) => s !== src);
      };
      src.start(startAt);
    } catch {
      // Ignore malformed audio chunk
    }
  }

  private connectGeminiLive(
    token: number,
    handlers: LiveHandlers,
    stream: MediaStream,
    cfg: {
      wsUrl: string;
      model: string;
      voice: string;
      systemPrompt: string;
      tools: Array<{ name: string; description: string; parameters: Record<string, unknown> }>;
    },
  ): void {
    const ws = new WebSocket(cfg.wsUrl);
    this.geminiWs = ws;

    const startMicPcm = () => {
      if (!this.audioCtx || token !== this.token) return;
      try {
        const src = this.audioCtx.createMediaStreamSource(stream);
        const proc = this.audioCtx.createScriptProcessor(4096, 1, 1);
        this.geminiProcessor = proc;
        const inRate = this.audioCtx.sampleRate || 48000;
        const outRate = 16000;
        const ratio = inRate / outRate;
        // Client-side silence gate (Hybrid VAD):
        // - Requires 2 consecutive frames above onset RMS (0.012) to open so fan hum & single
        //   keyboard clicks send 0 bytes / $0 tokens.
        // - Keeps a 2-frame (~170ms) raw Float32 pre-roll so the first syllable is never clipped.
        // - Sustains at 0.006 RMS while speaking, then sends `audioStreamEnd: true` after 1.0s
        //   of silence and goes completely silent (0 WebSocket frames sent while idle).
        const gate = createGeminiSilenceGate<Float32Array>({
          onsetRms: 0.012,
          sustainRms: 0.006,
          onsetFrames: 2,
          hangoverMs: 1000,
          preRollFrames: 2,
        });

        const encodeChunk = (input: Float32Array): string => {
          const outLen = Math.max(1, Math.floor(input.length / ratio));
          const pcm16 = new Int16Array(outLen);
          for (let i = 0; i < outLen; i++) {
            const sample = Math.max(-1, Math.min(1, input[Math.min(input.length - 1, Math.floor(i * ratio))] ?? 0));
            pcm16[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
          }
          const bytes = new Uint8Array(pcm16.buffer);
          let bin = '';
          for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
          return btoa(bin);
        };

        const sendAudioChunk = (data: string) => {
          if (this.micMuted) return;
          this.geminiSuppressResponse = false;
          ws.send(
            JSON.stringify({
              realtimeInput: {
                audio: { mimeType: 'audio/pcm;rate=16000', data },
              },
            }),
          );
        };

        this.geminiClearInputBuffer = () => {
          // Reset local silence gate and pre-roll only — do NOT send audioStreamEnd: true,
          // which would prompt Gemini to generate a reply from pre-mute audio.
          gate.reset();
        };

        proc.onaudioprocess = (ev) => {
          if (token !== this.token || this.micMuted || ws.readyState !== WebSocket.OPEN) return;
          const input = ev.inputBuffer.getChannelData(0);
          let sumSq = 0;
          for (let i = 0; i < input.length; i++) {
            const v = input[i] ?? 0;
            sumSq += v * v;
          }
          const rms = Math.sqrt(sumSq / Math.max(1, input.length));
          // Copy slice because Web Audio reuses inputBuffer across callbacks
          const action = gate.push(rms, new Float32Array(input), Date.now());
          for (const frame of action.sendFrames) {
            sendAudioChunk(encodeChunk(frame));
          }
          if (action.sendStreamEnd) {
            ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
          }
        };
        const silentSink = this.audioCtx.createGain();
        silentSink.gain.value = 0;
        src.connect(proc);
        proc.connect(silentSink);
        silentSink.connect(this.audioCtx.destination);
      } catch {
        // Non-fatal if AudioContext processor unavailable
      }
    };

    ws.onopen = () => {
      if (token !== this.token) return;
      const modelPath = cfg.model.startsWith('models/') ? cfg.model : `models/${cfg.model}`;
      const setup: Record<string, unknown> = {
        model: modelPath,
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: cfg.voice },
            },
          },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
      };
      if (cfg.systemPrompt) {
        setup.systemInstruction = { parts: [{ text: cfg.systemPrompt }] };
      }
      if (cfg.tools.length > 0) {
        const ALLOWED_SCHEMA_KEYS = new Set([
          'type',
          'format',
          'title',
          'description',
          'nullable',
          'enum',
          'maxItems',
          'minItems',
          'properties',
          'required',
          'items',
        ]);
        const sanitizeGeminiSchema = (node: unknown): Record<string, unknown> | undefined => {
          if (!node || typeof node !== 'object' || Array.isArray(node)) return undefined;
          const out: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
            if (!ALLOWED_SCHEMA_KEYS.has(k)) continue;
            if (k === 'properties' && v && typeof v === 'object' && !Array.isArray(v)) {
              const props: Record<string, unknown> = {};
              for (const [pk, pv] of Object.entries(v as Record<string, unknown>)) {
                const clean = sanitizeGeminiSchema(pv);
                if (clean) props[pk] = clean;
              }
              if (Object.keys(props).length > 0) out.properties = props;
            } else if (k === 'items') {
              const clean = sanitizeGeminiSchema(v);
              if (clean) out.items = clean;
            } else if (k === 'type' && typeof v === 'string') {
              out.type = v.toUpperCase();
            } else {
              out[k] = v;
            }
          }
          if (out.type === 'OBJECT' && (!out.properties || Object.keys(out.properties as Record<string, unknown>).length === 0)) {
            return undefined;
          }
          return out;
        };
        setup.tools = [
          {
            functionDeclarations: cfg.tools.map((t) => {
              const params = sanitizeGeminiSchema(t.parameters);
              return {
                name: t.name,
                description: t.description,
                ...(params ? { parameters: params } : {}),
              };
            }),
          },
        ];
      }
      ws.send(JSON.stringify({ setup }));
    };

    ws.onmessage = async (event) => {
      if (token !== this.token) return;
      let raw = '';
      if (typeof event.data === 'string') {
        raw = event.data;
      } else if (event.data instanceof Blob) {
        raw = await event.data.text();
      } else {
        return;
      }
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return;
      }

      if ('setupComplete' in msg) {
        this.connected = true;
        startMicPcm();
        this.startMeterLoop(token);
        handlers.onStatus('Live (Gemini) — speak anytime. You can interrupt Jarvis.');
        handlers.onConnected?.();
        return;
      }

      const mergeGeminiTranscript = (prev: string, incoming: string): { next: string; delta: string } => {
        const clean = incoming;
        if (!clean) return { next: prev, delta: '' };
        if (!prev) return { next: clean, delta: clean };
        // Cumulative snapshot from Gemini (e.g. "I hear" -> "I hear you clearly")
        if (clean.startsWith(prev)) {
          const delta = clean.slice(prev.length);
          return { next: clean, delta };
        }
        // Duplicate trailing resend
        if (prev.endsWith(clean)) {
          return { next: prev, delta: '' };
        }
        // New incremental chunk — insert a space if needed between words/sentences
        const needsSpace = !/[\s\n]$/.test(prev) && !/^[\s.,!?;:)'"\-]/.test(clean);
        const delta = `${needsSpace ? ' ' : ''}${clean}`;
        return { next: prev + delta, delta };
      };

      const flushUserDraft = () => {
        const text = this.geminiUserDraft.trim();
        if (!text) return;
        this.geminiUserDraft = '';
        handlers.onUser(text);
      };

      const flushAssistantTurn = () => {
        const done = this.assistant.trim();
        this.assistant = '';
        if (done) handlers.onAssistant(done);
      };

      const serverContent = msg.serverContent as Record<string, unknown> | undefined;
      const inTx = serverContent?.inputTranscription as { text?: string; finished?: boolean } | undefined;

      // Fresh user speech after unmute ends pre-mute response suppression.
      if (!this.micMuted && this.geminiSuppressResponse && inTx?.text) {
        this.geminiSuppressResponse = false;
      }

      // While muted (Caps Lock / WhisperFlow gate) or suppressing a pre-mute triggered reply,
      // drop all incoming transcriptions, model audio/text, and tool calls.
      if (this.micMuted || this.geminiSuppressResponse) {
        this.stopGeminiPlayback();
        this.geminiUserDraft = '';
        this.assistant = '';
        if (
          !this.micMuted &&
          serverContent &&
          (serverContent.turnComplete || serverContent.generationComplete || serverContent.interrupted)
        ) {
          this.geminiSuppressResponse = false;
        }
        return;
      }

      if (serverContent) {
        if (serverContent.interrupted) {
          this.stopGeminiPlayback();
          flushAssistantTurn();
        }
        if (inTx?.text) {
          const merged = mergeGeminiTranscript(this.geminiUserDraft, inTx.text);
          this.geminiUserDraft = merged.next;
          handlers.onUserInterimTranscript?.(this.geminiUserDraft.trim());
        }
        if (inTx?.finished) {
          flushUserDraft();
        }

        const outTx = serverContent.outputTranscription as { text?: string; finished?: boolean } | undefined;
        const modelTurn = serverContent.modelTurn as {
          parts?: Array<{ text?: string; thought?: boolean; inlineData?: { mimeType?: string; data?: string } }>;
        } | undefined;

        if (outTx?.text || (Array.isArray(modelTurn?.parts) && modelTurn.parts.length > 0)) {
          // User finished speaking and Jarvis has started replying — commit the user bubble first!
          flushUserDraft();
        }

        if (outTx?.text) {
          const merged = mergeGeminiTranscript(this.assistant, outTx.text);
          this.assistant = merged.next;
          if (merged.delta) handlers.onAssistantDelta(merged.delta);
        }

        if (Array.isArray(modelTurn?.parts)) {
          for (const part of modelTurn.parts) {
            if (part.inlineData?.data && part.inlineData.mimeType?.includes('audio/pcm')) {
              this.playGeminiPcm24k(part.inlineData.data);
            }
            // Only use text parts if not internal thinking AND no outputTranscription is populating this turn
            if (part.text && !part.thought && !outTx?.text && !this.assistant) {
              const merged = mergeGeminiTranscript(this.assistant, part.text);
              this.assistant = merged.next;
              if (merged.delta) handlers.onAssistantDelta(merged.delta);
            }
          }
        }

        if (serverContent.turnComplete || serverContent.generationComplete) {
          flushUserDraft();
          flushAssistantTurn();
        }
      }

      const toolCall = msg.toolCall as {
        functionCalls?: Array<{ id?: string; name?: string; args?: Record<string, unknown> }>;
      } | undefined;
      if (Array.isArray(toolCall?.functionCalls) && toolCall.functionCalls.length > 0) {
        flushUserDraft();
        flushAssistantTurn();
        const responses: Array<{ id?: string; name: string; response: { output: string } }> = [];
        for (const call of toolCall.functionCalls) {
          const name = String(call.name ?? '').trim();
          if (!name) continue;
          handlers.onStatus(`Checking ${name}…`);
          try {
            const res = (await window.mmg.jarvis.voiceRunTool({
              name,
              arguments: JSON.stringify(call.args ?? {}),
              mode: this.chatMode,
              autoNavigate: this.autoNavigate,
            })) as {
              ok?: boolean;
              output?: string;
              message?: string;
              navigateTo?: string;
              browserUrl?: string;
            };
            if (res.navigateTo) handlers.onNavigate?.(res.navigateTo);
            if (res.browserUrl) handlers.onOpenBrowser?.(res.browserUrl);
            responses.push({
              ...(call.id ? { id: call.id } : {}),
              name,
              response: { output: res.ok ? String(res.output ?? '') : `Error: ${res.message ?? 'Tool failed'}` },
            });
          } catch (err) {
            responses.push({
              ...(call.id ? { id: call.id } : {}),
              name,
              response: { output: `Error: ${err instanceof Error ? err.message : String(err)}` },
            });
          }
        }
        if (token === this.token && ws.readyState === WebSocket.OPEN && responses.length > 0) {
          ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
          handlers.onStatus('Live (Gemini) — speak anytime.');
        }
      }
    };

    ws.onerror = () => {
      // Let ws.onclose fire right after so we surface Google's actual close code & reason
      // instead of swallowing it with a generic error.
    };

    ws.onclose = (ev) => {
      if (token !== this.token) return;
      if (this.connected) {
        this.disconnect(true, ev.reason ? `Gemini Live closed: ${ev.reason}` : 'Gemini Live session ended.');
      } else {
        const cb = this.handlers;
        this.disconnect(false);
        cb?.onError(
          ev.reason
            ? `Gemini Live refused (${ev.code}): ${ev.reason}`
            : `Gemini Live failed to connect (code ${ev.code}). Check your Gemini API key, billing/quota, and network.`,
        );
      }
    };
  }

  private sendEvent(payload: Record<string, unknown>): boolean {
    if (!this.dc || this.dc.readyState !== 'open') return false;
    try {
      this.dc.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  private startMeterLoop(token: number): void {
    if (typeof requestAnimationFrame === 'undefined') return;
    const localBuf = new Uint8Array(new ArrayBuffer(512));
    const remoteBuf = new Uint8Array(new ArrayBuffer(512));
    const tick = () => {
      if (token !== this.token || !this.connected) return;
      const localLevel = this.micMuted ? 0 : Math.min(1, readAnalyserRms(this.localAnalyser, localBuf) * 4.2);
      const remoteLevel = this.speakerMuted ? 0 : Math.min(1, readAnalyserRms(this.remoteAnalyser, remoteBuf) * 4.2);
      const level = this.remoteSpeaking ? Math.max(remoteLevel, localLevel * 0.7) : localLevel;
      this.handlers?.onLevel?.(level);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private onEvent(raw: string, handlers: LiveHandlers): void {
    let event: RealtimeServerEvent;
    try {
      event = JSON.parse(raw) as RealtimeServerEvent;
    } catch {
      return;
    }
    const type = event.type ?? '';
    switch (type) {
      case 'input_audio_buffer.speech_started':
        if (this.micMuted) return;
        this.speechGate.onSpeechStarted();
        handlers.onUserSpeechStarted?.();
        return;
      case 'input_audio_buffer.speech_stopped':
        if (this.micMuted) return;
        handlers.onUserSpeechStopped?.();
        return;
      case 'conversation.item.input_audio_transcription.delta': {
        const itemId = event.item_id ?? 'current';
        if (this.micMuted) {
          this.userDrafts.delete(itemId);
          return;
        }
        const delta = event.delta ?? '';
        if (!delta) return;
        const next = (this.userDrafts.get(itemId) ?? '') + delta;
        this.userDrafts.set(itemId, next);
        handlers.onUserInterimTranscript?.(next.trim());
        return;
      }
      case 'conversation.item.input_audio_transcription.completed': {
        const itemId = event.item_id ?? `user_${Date.now()}`;
        const draft = this.userDrafts.get(itemId) ?? '';
        this.userDrafts.delete(itemId);
        if (this.micMuted) {
          handlers.onUserInterimTranscript?.('');
          return;
        }
        const text = (event.transcript ?? draft).trim();
        handlers.onUserInterimTranscript?.('');
        if (!text || this.recordedIds.has(`u:${itemId}`)) return;
        if (!this.speechGate.acceptUserTranscript(text, this.minTranscriptChars)) {
          return;
        }
        this.recordedIds.add(`u:${itemId}`);
        handlers.onUser(text);
        // create_response is false on the session — only reply after confirmed speech.
        this.sendEvent({ type: 'response.create' });
        return;
      }
      case 'response.created': {
        const responseId = event.response?.id ?? event.response_id ?? `resp_${Date.now()}`;
        if (this.gatedMute) {
          this.speechGate.suppress();
          this.lastSuppressedResponseId = responseId;
          this.activeResponseId = null;
          this.assistant = '';
          this.sendEvent({ type: 'response.cancel' });
          this.sendEvent({ type: 'output_audio_buffer.clear' });
          this.remoteSpeaking = false;
          return;
        }
        if (this.speechGate.onResponseCreated() === 'cancel') {
          this.lastSuppressedResponseId = responseId;
          this.activeResponseId = null;
          this.assistant = '';
          this.sendEvent({ type: 'response.cancel' });
          this.sendEvent({ type: 'output_audio_buffer.clear' });
          this.remoteSpeaking = false;
          return;
        }
        this.lastSuppressedResponseId = null;
        this.activeResponseId = responseId;
        this.assistant = '';
        handlers.onAssistantThinking?.();
        return;
      }
      case 'output_audio_buffer.started':
        if (!this.speechGate.shouldEmitAssistant()) return;
        this.remoteSpeaking = true;
        handlers.onAssistantSpeakingStarted?.();
        return;
      case 'output_audio_buffer.stopped':
      case 'output_audio_buffer.cleared':
        this.remoteSpeaking = false;
        if (!this.speechGate.shouldEmitAssistant()) return;
        handlers.onAssistantSpeakingStopped?.();
        return;
      case 'response.output_audio_transcript.delta':
      case 'response.output_text.delta': {
        if (!this.speechGate.shouldEmitAssistant()) return;
        const delta = event.delta ?? '';
        if (!delta) return;
        this.assistant += delta;
        handlers.onAssistantDelta(delta);
        return;
      }
      case 'response.output_audio_transcript.done':
      case 'response.output_text.done': {
        if (!this.speechGate.shouldEmitAssistant()) {
          this.assistant = '';
          return;
        }
        const key = event.item_id ?? event.response_id ?? this.activeResponseId ?? `a_${Date.now()}`;
        const text = (event.transcript ?? event.text ?? this.assistant).trim();
        this.assistant = '';
        if (text && !this.recordedIds.has(`a:${key}`)) {
          this.recordedIds.add(`a:${key}`);
          handlers.onAssistant(text);
        }
        return;
      }
      case 'response.function_call_arguments.done': {
        if (this.gatedMute || !this.speechGate.shouldEmitAssistant()) return;
        const callId = event.call_id ?? '';
        const name = event.name ?? '';
        const args = event.arguments ?? '{}';
        if (!callId || !name || this.recordedIds.has(`tool:${callId}`)) return;
        this.recordedIds.add(`tool:${callId}`);
        void this.handleToolCall(this.token, callId, name, args, handlers);
        return;
      }
      case 'response.output_item.done': {
        if (this.gatedMute || !this.speechGate.shouldEmitAssistant()) return;
        const item = event.item;
        if (item?.type === 'function_call' && item.call_id && item.name && !this.recordedIds.has(`tool:${item.call_id}`)) {
          this.recordedIds.add(`tool:${item.call_id}`);
          void this.handleToolCall(this.token, item.call_id, item.name, item.arguments ?? '{}', handlers);
        }
        return;
      }
      case 'response.done': {
        const responseId = event.response?.id ?? event.response_id ?? this.activeResponseId;
        const emitAssistant = !this.gatedMute && this.speechGate.shouldEmitAssistant();
        let fallbackText = emitAssistant ? this.assistant.trim() : '';
        let fallbackKey = responseId ?? `resp_${Date.now()}`;
        for (const item of event.response?.output ?? []) {
          if (emitAssistant && item.type === 'function_call' && item.call_id && item.name && !this.recordedIds.has(`tool:${item.call_id}`)) {
            this.recordedIds.add(`tool:${item.call_id}`);
            void this.handleToolCall(this.token, item.call_id, item.name, item.arguments ?? '{}', handlers);
          }
          if (emitAssistant && !fallbackText && item.type === 'message' && item.role === 'assistant') {
            if (item.id) fallbackKey = item.id;
            const joined = (item.content ?? [])
              .map((part) => part.transcript ?? part.text ?? '')
              .join('')
              .trim();
            if (joined) {
              fallbackText = joined;
            }
          }
        }
        this.assistant = '';
        this.activeResponseId = null;
        if (fallbackText && !this.recordedIds.has(`a:${fallbackKey}`)) {
          this.recordedIds.add(`a:${fallbackKey}`);
          handlers.onAssistant(fallbackText);
        }
        if (!this.gatedMute) {
          this.speechGate.clearSuppress();
        }
        return;
      }
      case 'error': {
        const code = event.error?.code ?? '';
        if (BENIGN_REALTIME_ERRORS.has(code)) return;
        handlers.onError(event.error?.message || 'OpenAI Realtime session error.');
        return;
      }
      default:
        return;
    }
  }

  private async handleToolCall(
    token: number,
    callId: string,
    name: string,
    args: string,
    handlers: LiveHandlers,
  ): Promise<void> {
    handlers.onStatus(`${jarvisToolActivityLabel(name)}…`);
    let output: string;
    try {
      const res = (await window.mmg?.jarvis?.voiceRunTool?.({
        name,
        arguments: args,
        mode: this.chatMode,
        autoNavigate: this.autoNavigate,
      })) as
        | { ok?: boolean; output?: string; navigateTo?: string; browserUrl?: string; message?: string }
        | undefined;
      if (token !== this.token || !this.connected) return;
      if (res?.ok && typeof res.output === 'string') {
        output = res.output;
        if (res.navigateTo) {
          handlers.onNavigate?.(res.navigateTo);
        }
        if (res.browserUrl) {
          handlers.onOpenBrowser?.(res.browserUrl);
        }
      } else {
        output = JSON.stringify({ ok: false, message: res?.message ?? `Tool ${name} failed.` });
      }
    } catch (err) {
      if (token !== this.token || !this.connected) return;
      output = JSON.stringify({
        ok: false,
        message: err instanceof Error ? err.message : `Tool ${name} failed.`,
      });
    }
    this.sendEvent({
      type: 'conversation.item.create',
      item: {
        type: 'function_call_output',
        call_id: callId,
        output,
      },
    });
    this.speechGate.markToolFollowUp();
    this.sendEvent({ type: 'response.create' });
  }

  /**
   * Process one Realtime server JSON event. Used by unit tests; production path is the data channel.
   */
  processServerEventForTests(raw: string): void {
    if (!this.handlers) {
      this.handlers = {
        onUser: () => undefined,
        onAssistantDelta: () => undefined,
        onAssistant: () => undefined,
        onStatus: () => undefined,
        onError: () => undefined,
      };
    }
    this.onEvent(raw, this.handlers);
  }
}

/**
 * Sentence-level streaming TTS queue for Jarvis Live (Option A).
 * Feeds streaming LLM deltas into SpeechChunkBuffer, eagerly pre-fetches OpenAI TTS
 * for each ready sentence in parallel, and plays audio chunks back-to-back with zero gaps.
 */
export class StreamingSpeechQueue {
  private readonly buffer: SpeechChunkBuffer = createSpeechChunkBuffer();
  private readonly playbackToken: number;
  private readonly settings: JarvisVoiceSettings;
  private readonly voiceOverride?: string;
  private readonly onSpeakingStart?: () => void;
  private readonly onError?: (message: string) => void;
  private queue: Array<Promise<{ audioBase64?: string; mimeType?: string; browserText?: string; error?: string }>> = [];
  private draining = false;
  private speakingNotified = false;
  private cancelled = false;
  private finished = false;
  private doneResolvers: Array<() => void> = [];

  constructor(options: {
    settings: JarvisVoiceSettings;
    voiceOverride?: string;
    onSpeakingStart?: () => void;
    onError?: (message: string) => void;
  }) {
    this.settings = options.settings;
    this.voiceOverride = options.voiceOverride;
    this.onSpeakingStart = options.onSpeakingStart;
    this.onError = options.onError;
    this.playbackToken = beginVoicePlayback();
  }

  private firstChunkSent = false;

  pushDelta(delta: string): void {
    if (this.cancelled || this.finished || !delta) return;
    // Eager first-clause flush: start synthesizing the opening clause immediately
    // on sentence end or natural pause (, ; : —) once >= 36 chars so first audio starts fast.
    if (!this.firstChunkSent) {
      this.buffer.pending += delta;
      const pending = this.buffer.pending;
      const sentenceEnd = /[.!?…]["')\]]*(?:\s+|$)/.exec(pending);
      if (sentenceEnd && sentenceEnd.index !== undefined && sentenceEnd.index >= 8) {
        const cut = sentenceEnd.index + sentenceEnd[0].length;
        const first = pending.slice(0, cut).trim();
        this.buffer.pending = pending.slice(cut);
        if (first) {
          this.firstChunkSent = true;
          this.enqueueChunk(first);
          return;
        }
      }
      if (pending.length >= 40) {
        const clauseEnd = /[,;:—–-]\s+/.exec(pending);
        if (clauseEnd && clauseEnd.index !== undefined && clauseEnd.index >= 24) {
          const cut = clauseEnd.index + clauseEnd[0].length;
          const first = pending.slice(0, cut).trim();
          this.buffer.pending = pending.slice(cut);
          if (first) {
            this.firstChunkSent = true;
            this.enqueueChunk(first);
            return;
          }
        }
      }
      return;
    }
    const chunks = pushSpeechDelta(this.buffer, delta);
    for (const chunk of chunks) {
      this.enqueueChunk(chunk);
    }
  }

  finish(): Promise<void> {
    if (this.cancelled) return Promise.resolve();
    if (!this.finished) {
      this.finished = true;
      const tail = flushSpeechChunks(this.buffer);
      for (const chunk of tail) {
        this.enqueueChunk(chunk);
      }
    }
    if (!this.draining && this.queue.length === 0) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      this.doneResolvers.push(resolve);
    });
  }

  cancel(): void {
    if (this.cancelled) return;
    this.cancelled = true;
    this.finished = true;
    this.queue = [];
    stopSpeaking();
    this.resolveAll();
  }

  private resolveAll(): void {
    const waiters = this.doneResolvers;
    this.doneResolvers = [];
    for (const resolve of waiters) resolve();
  }

  private enqueueChunk(chunk: string): void {
    const cleaned = stripMarkdownForSpeech(chunk).trim();
    if (!cleaned) return;
    if (this.settings.ttsProvider === 'browser') {
      this.queue.push(Promise.resolve({ browserText: cleaned }));
    } else {
      const synthPromise = (async () => {
        const api = typeof window !== 'undefined' ? window.mmg?.jarvis : undefined;
        if (!api?.voiceSynthesize) {
          return { error: 'Speech synthesis bridge unavailable.' };
        }
        try {
          const res = (await api.voiceSynthesize({
            text: cleaned,
            voice: this.voiceOverride || this.settings.voice,
            speed: this.settings.speechRate,
          })) as { ok?: boolean; audioBase64?: string; mimeType?: string; message?: string };
          if (!res?.ok || !res.audioBase64) {
            return { error: res?.message || 'Speech synthesis failed.' };
          }
          return { audioBase64: res.audioBase64, mimeType: res.mimeType || 'audio/mpeg' };
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Speech synthesis failed.' };
        }
      })();
      this.queue.push(synthPromise);
    }
    if (!this.draining) {
      void this.drain();
    }
  }

  private async drain(): Promise<void> {
    this.draining = true;
    try {
      while (!this.cancelled && this.queue.length > 0) {
        const nextPromise = this.queue.shift()!;
        const item = await nextPromise;
        if (this.cancelled || !isVoicePlaybackActive(this.playbackToken)) break;
        if (item.error) {
          this.onError?.(item.error);
          continue;
        }
        if (!this.speakingNotified) {
          this.speakingNotified = true;
          this.onSpeakingStart?.();
        }
        try {
          if (item.browserText) {
            await speakJarvis(item.browserText, this.settings.browserVoiceName, this.settings.speechRate);
          } else if (item.audioBase64) {
            await playAudioBase64(item.audioBase64, item.mimeType || 'audio/mpeg', this.playbackToken);
          }
        } catch (err) {
          if (!this.cancelled && isVoicePlaybackActive(this.playbackToken)) {
            this.onError?.(err instanceof Error ? err.message : 'Audio playback failed.');
          }
        }
      }
    } finally {
      this.draining = false;
      if (this.cancelled || (this.finished && this.queue.length === 0)) {
        this.resolveAll();
      }
    }
  }
}

export type DuplexMicListenCallbacks = {
  silenceMs: number;
  threshold: number;
  onLevel?: (level: number) => void;
  onAudioReady: (result: VoiceCaptureResult) => void;
  onError?: (message: string) => void;
};

export type DuplexMicBargeInCallbacks = {
  threshold: number;
  holdMs?: number;
  onLevel?: (level: number) => void;
  onBargeIn: () => void;
};

/**
 * Filter common Whisper/STT artifacts produced from keyboard clicks or quiet room noise.
 * Inverse of domain `isUsableJarvisTranscript` (default min chars).
 */
export function isLikelyNoiseTranscript(text: string, minChars?: number): boolean {
  return !isUsableJarvisTranscript(text, minChars ?? DEFAULT_JARVIS_VOICE.minTranscriptChars);
}

/**
 * Measure time-domain RMS and speech-band spectral ratio (200–3200 Hz vs >4000 Hz)
 * to distinguish human speech from impulsive broadband noise like keyboard typing.
 */
function readVoiceFrame(
  analyser: AnalyserNode | null,
  timeBuf: Uint8Array<ArrayBuffer>,
  freqBuf: Uint8Array<ArrayBuffer>,
  sampleRate: number,
): { rms: number; voiceRatio: number } {
  if (!analyser) return { rms: 0, voiceRatio: 0 };
  const rms = readAnalyserRms(analyser, timeBuf);
  analyser.getByteFrequencyData(freqBuf);
  const binHz = sampleRate / (analyser.fftSize || 512);
  const voiceStart = Math.max(1, Math.floor(200 / binHz));
  const voiceEnd = Math.min(freqBuf.length - 1, Math.ceil(3200 / binHz));
  const highStart = Math.min(freqBuf.length - 1, Math.floor(4000 / binHz));

  let voiceSum = 0;
  let voiceCount = 0;
  for (let i = voiceStart; i <= voiceEnd; i += 1) {
    voiceSum += freqBuf[i] ?? 0;
    voiceCount += 1;
  }
  let highSum = 0;
  let highCount = 0;
  for (let i = highStart; i < freqBuf.length; i += 1) {
    highSum += freqBuf[i] ?? 0;
    highCount += 1;
  }
  const voiceAvg = voiceCount > 0 ? voiceSum / voiceCount : 0;
  const highAvg = highCount > 0 ? highSum / highCount : 0;
  const voiceRatio = voiceAvg + highAvg > 0 ? voiceAvg / (voiceAvg + highAvg) : 0;
  return { rms, voiceRatio };
}

/**
 * Persistent AEC-enabled microphone session for Jarvis Live (Option A).
 * Keeps one getUserMedia stream open across turns so there is zero mic-reopen delay
 * and supports real voice barge-in while Jarvis is thinking or speaking.
 */
export class JarvisDuplexMic {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private recorder: MediaRecorder | null = null;
  private rafId: number | null = null;
  private muted = false;
  private closed = false;
  private modeToken = 0;
  private noiseFloor = 0.008;

  async open(): Promise<void> {
    if (this.stream && !this.closed) return;
    if (!webMicCaptureAvailable()) {
      throw new Error(phoneMicUnavailableMessage({ hasGetUserMedia: webGetUserMediaAvailable() }));
    }
    this.closed = false;
    requestPhoneShellMicrophone();
    const stream = await navigator.mediaDevices!.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    if (this.closed) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.stream = stream;
    if (typeof AudioContext !== 'undefined') {
      try {
        const audioCtx = new AudioContext();
        this.audioCtx = audioCtx;
        if (audioCtx.state === 'suspended') {
          void audioCtx.resume().catch(() => undefined);
        }
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        this.analyser = analyser;
      } catch {
        this.analyser = null;
      }
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.stream) {
      for (const track of this.stream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
  }

  stopActivity(): void {
    this.modeToken += 1;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.recorder && this.recorder.state !== 'inactive') {
      const rec = this.recorder;
      rec.ondataavailable = null;
      rec.onstop = null;
      rec.onerror = null;
      try { rec.stop(); } catch { /* ignore */ }
    }
    this.recorder = null;
  }

  beginListening(callbacks: DuplexMicListenCallbacks): void {
    if (this.closed || !this.stream) return;
    this.stopActivity();
    const token = ++this.modeToken;

    const mimeType = pickRecorderMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = mimeType ? new MediaRecorder(this.stream, { mimeType }) : new MediaRecorder(this.stream);
    } catch (err) {
      callbacks.onError?.(err instanceof Error ? err.message : 'Could not start microphone recorder.');
      return;
    }
    this.recorder = recorder;
    const chunks: Blob[] = [];
    let submit = true;

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onerror = () => {
      if (token !== this.modeToken) return;
      this.stopActivity();
      callbacks.onError?.('Microphone recording encountered an error.');
    };
    recorder.onstop = async () => {
      if (token !== this.modeToken || !submit) return;
      const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' });
      if (blob.size < 400) {
        callbacks.onAudioReady({ transcript: '' });
        return;
      }
      try {
        const audioBase64 = await blobToBase64(blob);
        if (token !== this.modeToken) return;
        callbacks.onAudioReady({ audioBase64, mimeType: blob.type || 'audio/webm' });
      } catch (err) {
        if (token !== this.modeToken) return;
        callbacks.onError?.(err instanceof Error ? err.message : 'Could not encode recorded audio.');
      }
    };

    try {
      recorder.start(100);
    } catch (err) {
      callbacks.onError?.(err instanceof Error ? err.message : 'Could not start microphone recorder.');
      return;
    }

    const timeBuf = new Uint8Array(new ArrayBuffer(512));
    const freqBuf = new Uint8Array(new ArrayBuffer(256));
    const sampleRate = this.audioCtx?.sampleRate || 48000;
    const baseThreshold = Math.max(0.012, Math.min(callbacks.threshold, 0.022));
    const silenceDurationMs = Math.max(500, Math.min(callbacks.silenceMs, 850));
    const MIN_VOICED_MS = 260;
    const VOICE_RATIO_MIN = 0.54;
    let voicedMs = 0;
    let confirmedSpeech = false;
    let lastVoiceAt = 0;
    let prevFrameAt = Date.now();
    let startedAt = Date.now();

    const tick = () => {
      if (token !== this.tokenSafe() || this.closed) return;
      const now = Date.now();
      const dt = Math.min(80, Math.max(0, now - prevFrameAt));
      prevFrameAt = now;

      const { rms, voiceRatio } = this.muted
        ? { rms: 0, voiceRatio: 0 }
        : readVoiceFrame(this.analyser, timeBuf, freqBuf, sampleRate);

      const dynamicThreshold = Math.max(baseThreshold, this.noiseFloor * 2.2);
      const isVoiced = rms >= dynamicThreshold && voiceRatio >= VOICE_RATIO_MIN;

      // Adapt ambient noise floor slowly during non-voiced frames
      if (!isVoiced && !this.muted && rms > 0) {
        this.noiseFloor = this.noiseFloor * 0.96 + Math.min(rms, 0.03) * 0.04;
      }

      callbacks.onLevel?.(isVoiced ? Math.min(1, rms * 4.5) : Math.min(0.25, rms * 1.5));

      if (isVoiced) {
        voicedMs += dt;
        lastVoiceAt = now;
        if (voicedMs >= MIN_VOICED_MS) {
          confirmedSpeech = true;
        }
      } else {
        // Decay unconfirmed short clicks/typing bursts rapidly so scattered keystrokes never accumulate
        if (!confirmedSpeech && lastVoiceAt > 0 && now - lastVoiceAt > 180) {
          voicedMs = 0;
        }
        if (confirmedSpeech && now - lastVoiceAt >= silenceDurationMs) {
          if (this.recorder && this.recorder.state !== 'inactive') {
            submit = true;
            try { this.recorder.stop(); } catch { /* ignore */ }
          }
          this.rafId = null;
          return;
        }
        // Periodically recycle idle recorder buffer every 12s when no speech has occurred
        // so long idle periods don't accumulate huge background-noise blobs.
        if (!confirmedSpeech && now - startedAt >= 12000) {
          startedAt = now;
          chunks.length = 0;
          if (this.recorder && this.recorder.state !== 'inactive') {
            submit = false;
            try { this.recorder.stop(); } catch { /* ignore */ }
          }
          this.beginListening(callbacks);
          return;
        }
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private tokenSafe(): number {
    return this.modeToken;
  }

  beginBargeInWatch(callbacks: DuplexMicBargeInCallbacks): void {
    if (this.closed || !this.stream) return;
    this.stopActivity();
    const token = ++this.modeToken;
    const timeBuf = new Uint8Array(new ArrayBuffer(512));
    const freqBuf = new Uint8Array(new ArrayBuffer(256));
    const sampleRate = this.audioCtx?.sampleRate || 48000;
    const bargeThreshold = Math.max(callbacks.threshold * 1.5, this.noiseFloor * 2.6, 0.03);
    const holdMs = callbacks.holdMs ?? 240;
    let voicedHoldMs = 0;
    let prevFrameAt = Date.now();

    const tick = () => {
      if (token !== this.modeToken || this.closed) return;
      const now = Date.now();
      const dt = Math.min(80, Math.max(0, now - prevFrameAt));
      prevFrameAt = now;
      const { rms, voiceRatio } = this.muted
        ? { rms: 0, voiceRatio: 0 }
        : readVoiceFrame(this.analyser, timeBuf, freqBuf, sampleRate);
      const isVoiced = rms >= bargeThreshold && voiceRatio >= 0.56;
      callbacks.onLevel?.(isVoiced ? Math.min(1, rms * 4.2) : 0);
      if (isVoiced) {
        voicedHoldMs += dt;
        if (voicedHoldMs >= holdMs) {
          this.stopActivity();
          callbacks.onBargeIn();
          return;
        }
      } else {
        voicedHoldMs = Math.max(0, voicedHoldMs - dt * 2);
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  close(): void {
    this.closed = true;
    this.stopActivity();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      void this.audioCtx.close().catch(() => undefined);
    }
    this.audioCtx = null;
    this.analyser = null;
  }
}
