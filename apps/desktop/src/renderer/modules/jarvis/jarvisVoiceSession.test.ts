import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  beginVoicePlayback,
  isLikelyNoiseTranscript,
  JarvisLiveSession,
  LiveSpeechResponseGate,
  playAudioBase64,
  playChunkAudio,
  speakJarvisOpenAi,
  stopSpeaking,
} from './jarvisVoiceSession';

type FakeAudioInstance = {
  src: string;
  onended: (() => void) | null;
  onerror: (() => void) | null;
  error: { code: number; message?: string } | null;
  paused: boolean;
  pause: ReturnType<typeof vi.fn>;
  play: ReturnType<typeof vi.fn>;
};

const SAMPLE_MP3_BASE64 = Buffer.from('ID3-mock-mp3-audio-bytes').toString('base64');

function installAudioMocks(options?: {
  onPlay?: (audio: FakeAudioInstance) => Promise<void> | void;
}) {
  const createdAudios: FakeAudioInstance[] = [];
  const createdBlobs: Blob[] = [];
  const createdUrls: string[] = [];
  const revokedUrls: string[] = [];
  let urlCounter = 0;

  const createObjectURL = vi.fn((blob: Blob) => {
    createdBlobs.push(blob);
    const url = `blob:jarvis-test/${++urlCounter}`;
    createdUrls.push(url);
    return url;
  });
  const revokeObjectURL = vi.fn((url: string) => {
    revokedUrls.push(url);
  });

  class FakeAudio {
    src: string;
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;
    error: { code: number; message?: string } | null = null;
    paused = false;
    pause = vi.fn(() => {
      this.paused = true;
    });
    play = vi.fn(() => {
      if (options?.onPlay) {
        const res = options.onPlay(this);
        return res instanceof Promise ? res : Promise.resolve();
      }
      queueMicrotask(() => {
        this.onended?.();
      });
      return Promise.resolve();
    });

    constructor(src = '') {
      this.src = src;
      createdAudios.push(this);
    }
  }

  vi.stubGlobal('Audio', FakeAudio);
  const origCreate = URL.createObjectURL;
  const origRevoke = URL.revokeObjectURL;
  URL.createObjectURL = createObjectURL as unknown as typeof URL.createObjectURL;
  URL.revokeObjectURL = revokeObjectURL as unknown as typeof URL.revokeObjectURL;

  return {
    createdAudios,
    createdBlobs,
    createdUrls,
    revokedUrls,
    createObjectURL,
    revokeObjectURL,
    restore: () => {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      vi.unstubAllGlobals();
    },
  };
}

describe('LiveSpeechResponseGate — suppress replies without user transcript', () => {
  it('cancels response.created when no usable user transcript was accepted', () => {
    const gate = new LiveSpeechResponseGate();
    expect(gate.onResponseCreated()).toBe('cancel');
    expect(gate.shouldEmitAssistant()).toBe(false);

    gate.reset();
    expect(gate.acceptUserTranscript('...', 2)).toBe(false);
    expect(gate.onResponseCreated()).toBe('cancel');

    gate.reset();
    expect(gate.acceptUserTranscript('What is on my agenda?', 2)).toBe(true);
    expect(gate.onResponseCreated()).toBe('allow');
    expect(gate.shouldEmitAssistant()).toBe(true);
  });

  it('allows tool follow-up responses without a new user transcript', () => {
    const gate = new LiveSpeechResponseGate();
    gate.markToolFollowUp();
    expect(gate.onResponseCreated()).toBe('allow');
    expect(gate.shouldEmitAssistant()).toBe(true);
  });

  it('speech_started clears a pending allow so noise cannot reuse prior speech', () => {
    const gate = new LiveSpeechResponseGate();
    expect(gate.acceptUserTranscript('Check my queue', 2)).toBe(true);
    gate.onSpeechStarted();
    expect(gate.onResponseCreated()).toBe('cancel');
  });

  it('isLikelyNoiseTranscript mirrors unusable transcripts', () => {
    expect(isLikelyNoiseTranscript('')).toBe(true);
    expect(isLikelyNoiseTranscript('Thank you.')).toBe(true);
    expect(isLikelyNoiseTranscript('Check my queue')).toBe(false);
  });
});

describe('jarvisVoiceSession — CSP-safe Blob TTS playback and error propagation', () => {
  let restoreAudio: (() => void) | null = null;

  beforeEach(() => {
    stopSpeaking();
  });

  afterEach(() => {
    stopSpeaking();
    restoreAudio?.();
    restoreAudio = null;
    vi.restoreAllMocks();
  });

  it('playAudioBase64 decodes base64 to a Blob URL, plays audio, and revokes the URL on completion', async () => {
    const mocks = installAudioMocks();
    restoreAudio = mocks.restore;

    await playAudioBase64(SAMPLE_MP3_BASE64, 'audio/mpeg');

    expect(mocks.createdBlobs).toHaveLength(1);
    expect(mocks.createdBlobs[0]?.type).toBe('audio/mpeg');
    expect(mocks.createdBlobs[0]?.size).toBe(Buffer.from('ID3-mock-mp3-audio-bytes').length);
    expect(mocks.createdAudios).toHaveLength(1);
    expect(mocks.createdAudios[0]?.src).toMatch(/^blob:jarvis-test\//);
    expect(mocks.createdAudios[0]?.src.startsWith('data:')).toBe(false);
    expect(mocks.createdAudios[0]?.play).toHaveBeenCalledTimes(1);
    expect(mocks.revokedUrls).toEqual(mocks.createdUrls);
  });

  it('playChunkAudio delegates to CSP-safe Blob playback and rejects when audio.play() fails', async () => {
    const notAllowed = new Error('play() failed because the user did not interact with the document first.');
    notAllowed.name = 'NotAllowedError';
    const mocks = installAudioMocks({
      onPlay: () => Promise.reject(notAllowed),
    });
    restoreAudio = mocks.restore;

    const token = beginVoicePlayback();
    await expect(playChunkAudio(SAMPLE_MP3_BASE64, 'audio/mpeg', token)).rejects.toThrow(
      /Audio playback was blocked/i,
    );
    expect(mocks.revokedUrls).toEqual(mocks.createdUrls);
  });

  it('playAudioBase64 rejects with media error details when audio.onerror fires', async () => {
    const mocks = installAudioMocks({
      onPlay: (audio) => {
        queueMicrotask(() => {
          audio.error = { code: 4, message: 'MEDIA_ELEMENT_ERROR: Format error' };
          audio.onerror?.();
        });
        return Promise.resolve();
      },
    });
    restoreAudio = mocks.restore;

    await expect(playAudioBase64(SAMPLE_MP3_BASE64, 'audio/mpeg')).rejects.toThrow(
      /Audio playback failed: MEDIA_ELEMENT_ERROR: Format error/,
    );
    expect(mocks.revokedUrls).toEqual(mocks.createdUrls);
  });

  it('playAudioBase64 resolves cleanly without error when interrupted by stopSpeaking()', async () => {
    const mocks = installAudioMocks({
      onPlay: () => Promise.resolve(),
    });
    restoreAudio = mocks.restore;

    const playback = playAudioBase64(SAMPLE_MP3_BASE64, 'audio/mpeg');
    expect(mocks.createdAudios).toHaveLength(1);
    stopSpeaking();

    await expect(playback).resolves.toBeUndefined();
    expect(mocks.createdAudios[0]?.pause).toHaveBeenCalledTimes(1);
    expect(mocks.revokedUrls).toEqual(mocks.createdUrls);
  });

  it('playAudioBase64 rejects on empty or invalid base64 audio', async () => {
    const mocks = installAudioMocks();
    restoreAudio = mocks.restore;

    await expect(playAudioBase64('', 'audio/mpeg')).rejects.toThrow(/empty audio/i);
    await expect(playAudioBase64('!!!not-valid-base64!!!', 'audio/mpeg')).rejects.toThrow(
      /invalid audio data/i,
    );
    expect(mocks.createdAudios).toHaveLength(0);
  });

  it('speakJarvisOpenAi synthesizes normal replies (<= 1,800 chars) as a single continuous clip', async () => {
    const mocks = installAudioMocks();
    restoreAudio = mocks.restore;

    const voiceSynthesize = vi.fn(async () => ({
      ok: true,
      audioBase64: SAMPLE_MP3_BASE64,
      mimeType: 'audio/mpeg',
    }));
    vi.stubGlobal('window', {
      mmg: { jarvis: { voiceSynthesize } },
    });

    const onStart = vi.fn();
    const onEnd = vi.fn();
    const onError = vi.fn();

    const normalReply = [
      'Systems online and all core services are healthy this morning.',
      'Your calendar is clear until two in the afternoon so you have a solid focus block.',
      'There are three new partner messages waiting in your inbox, and the quarterly board deck draft is ready for your review whenever you want to take a look.',
    ].join('\n');

    await speakJarvisOpenAi(normalReply, {
      voice: 'cedar',
      speed: 1.05,
      onStart,
      onEnd,
      onError,
    });

    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    expect(voiceSynthesize).toHaveBeenCalledTimes(1);
    expect(voiceSynthesize).toHaveBeenNthCalledWith(1, {
      text: 'Systems online and all core services are healthy this morning. Your calendar is clear until two in the afternoon so you have a solid focus block. There are three new partner messages waiting in your inbox, and the quarterly board deck draft is ready for your review whenever you want to take a look.',
      voice: 'cedar',
      speed: 1.05,
    });
    expect(mocks.createdAudios).toHaveLength(1);
    expect(mocks.createdAudios[0]?.src.startsWith('blob:')).toBe(true);
    expect(mocks.revokedUrls).toEqual(mocks.createdUrls);
  });

  it('speakJarvisOpenAi prefetches chunk 2 while chunk 1 is still playing for very long replies (> 1,800 chars)', async () => {
    const mocks = installAudioMocks({ onPlay: () => Promise.resolve() });
    restoreAudio = mocks.restore;

    const voiceSynthesize = vi.fn(async () => ({
      ok: true,
      audioBase64: SAMPLE_MP3_BASE64,
      mimeType: 'audio/mpeg',
    }));
    vi.stubGlobal('window', {
      mmg: { jarvis: { voiceSynthesize } },
    });

    const sentence =
      'Systems online and all core services are healthy this morning with zero alerts across production.';
    const veryLongReply = Array.from({ length: 24 }, () => sentence).join(' ');
    expect(veryLongReply.length).toBeGreaterThan(1800);

    const speaking = speakJarvisOpenAi(veryLongReply, {
      voice: 'cedar',
      speed: 1,
    });

    // Wait for chunk 1 synthesis to resolve and start playing
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    // Chunk 1 is still playing (autoEnd: false), yet chunk 2 synthesis must already have started
    expect(mocks.createdAudios).toHaveLength(1);
    expect(voiceSynthesize).toHaveBeenCalledTimes(2);

    // Finish chunk 1 -> chunk 2 should begin playing immediately
    mocks.createdAudios[0]?.onended?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(mocks.createdAudios).toHaveLength(2);

    // Finish chunk 2
    mocks.createdAudios[1]?.onended?.();
    await speaking;
    expect(mocks.revokedUrls).toEqual(mocks.createdUrls);
  });

  it('speakJarvisOpenAi cancels cleanly on stopSpeaking() and never plays prefetched chunks', async () => {
    const mocks = installAudioMocks({ onPlay: () => Promise.resolve() });
    restoreAudio = mocks.restore;

    const voiceSynthesize = vi.fn(async () => ({
      ok: true,
      audioBase64: SAMPLE_MP3_BASE64,
      mimeType: 'audio/mpeg',
    }));
    vi.stubGlobal('window', {
      mmg: { jarvis: { voiceSynthesize } },
    });

    const onEnd = vi.fn();
    const sentence =
      'Systems online and all core services are healthy this morning with zero alerts across production.';
    const veryLongReply = Array.from({ length: 24 }, () => sentence).join(' ');

    const speaking = speakJarvisOpenAi(veryLongReply, {
      voice: 'cedar',
      speed: 1,
      onEnd,
    });

    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(mocks.createdAudios).toHaveLength(1);
    expect(voiceSynthesize).toHaveBeenCalledTimes(2);

    // Interrupt mid-reply
    stopSpeaking();
    await speaking;

    // Chunk 1 paused, chunk 2 was never played
    expect(mocks.createdAudios).toHaveLength(1);
    expect(mocks.createdAudios[0]?.pause).toHaveBeenCalledTimes(1);
    expect(mocks.revokedUrls).toEqual(mocks.createdUrls);
  });

  it('speakJarvisOpenAi surfaces synthesis failure (e.g. missing API key) via onError', async () => {
    const mocks = installAudioMocks();
    restoreAudio = mocks.restore;

    const voiceSynthesize = vi.fn(async () => ({
      ok: false,
      code: 'voice.missingKey',
      message: 'OpenAI API key is required for OpenAI TTS.',
    }));
    vi.stubGlobal('window', {
      mmg: { jarvis: { voiceSynthesize } },
    });

    const onStart = vi.fn();
    const onEnd = vi.fn();
    const onError = vi.fn();

    await speakJarvisOpenAi('Hello owner.', {
      voice: 'cedar',
      speed: 1,
      onStart,
      onEnd,
      onError,
    });

    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith('OpenAI API key is required for OpenAI TTS.');
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(mocks.createdAudios).toHaveLength(0);
  });

  it('speakJarvisOpenAi surfaces audio.play() failure via onError instead of swallowing it', async () => {
    const mocks = installAudioMocks({
      onPlay: () => Promise.reject(new Error('Audio device unavailable')),
    });
    restoreAudio = mocks.restore;

    const voiceSynthesize = vi.fn(async () => ({
      ok: true,
      audioBase64: SAMPLE_MP3_BASE64,
      mimeType: 'audio/mpeg',
    }));
    vi.stubGlobal('window', {
      mmg: { jarvis: { voiceSynthesize } },
    });

    const onError = vi.fn();
    const onEnd = vi.fn();

    await speakJarvisOpenAi('Testing playback failure.', {
      voice: 'cedar',
      speed: 1,
      onError,
      onEnd,
    });

    expect(onError).toHaveBeenCalledWith('Audio playback failed: Audio device unavailable');
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('Electron renderer index.html CSP allows media-src blob: and data: for TTS playback', () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const indexHtmlPath = path.resolve(here, '../../index.html');
    const html = fs.readFileSync(indexHtmlPath, 'utf8');
    expect(html).toMatch(/media-src\s+[^;"]*blob:/i);
    expect(html).toMatch(/media-src\s+[^;"]*data:/i);
  });
});

describe('jarvisVoiceSession — Phone native mic when getUserMedia missing', () => {
  afterEach(() => {
    delete (globalThis as { BccPhoneShell?: unknown }).BccPhoneShell;
    delete (globalThis as { __bccNativeMicDispatch?: unknown }).__bccNativeMicDispatch;
    vi.unstubAllGlobals();
  });

  it('uses native bridge and never says not available in this window', async () => {
    const { startVoiceCapture } = await import('./jarvisVoiceSession');
    const { DEFAULT_JARVIS_VOICE } = await import('@mmg/domain/jarvis/voice');

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { mediaDevices: undefined },
    });

    const startNativeMicCapture = vi.fn();
    const stopNativeMicCapture = vi.fn();
    (globalThis as {
      BccPhoneShell?: {
        requestMicrophone?: () => void;
        hasNativeMicCapture?: () => boolean;
        startNativeMicCapture?: (o: string) => void;
        stopNativeMicCapture?: (s: boolean) => void;
      };
    }).BccPhoneShell = {
      requestMicrophone: vi.fn(),
      hasNativeMicCapture: () => true,
      startNativeMicCapture,
      stopNativeMicCapture,
    };

    const onFinalAudioReady = vi.fn();
    const onError = vi.fn();
    const handle = startVoiceCapture(DEFAULT_JARVIS_VOICE, {
      onLevel: vi.fn(),
      onInterimTranscript: vi.fn(),
      onFinalAudioReady,
      onError,
    });

    await vi.waitFor(() => {
      expect(startNativeMicCapture).toHaveBeenCalled();
    });
    expect(onError).not.toHaveBeenCalled();

    const dispatch = (globalThis as { __bccNativeMicDispatch?: (e: unknown) => void })
      .__bccNativeMicDispatch;
    dispatch?.({ type: 'audio-start', mimeType: 'audio/mp4' });
    dispatch?.({ type: 'audio-chunk', data: 'Zm9v' });
    dispatch?.({ type: 'audio-end', mimeType: 'audio/mp4' });

    await vi.waitFor(() => {
      expect(onFinalAudioReady).toHaveBeenCalledWith({
        audioBase64: 'Zm9v',
        mimeType: 'audio/mp4',
      });
    });
    expect(JSON.stringify(onError.mock.calls)).not.toMatch(/not available in this window/i);
    handle.stop(false);
  });

  it('shows Phone-specific recovery when bridge is missing', async () => {
    const { startVoiceCapture, phoneMicUnavailableMessage } = await import('./jarvisVoiceSession');
    const { DEFAULT_JARVIS_VOICE } = await import('@mmg/domain/jarvis/voice');

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { mediaDevices: undefined },
    });
    delete (globalThis as { BccPhoneShell?: unknown }).BccPhoneShell;

    const onError = vi.fn();
    startVoiceCapture(DEFAULT_JARVIS_VOICE, {
      onLevel: vi.fn(),
      onInterimTranscript: vi.fn(),
      onFinalAudioReady: vi.fn(),
      onError,
    });

    await vi.waitFor(() => {
      expect(onError).toHaveBeenCalled();
    });
    const message = String(onError.mock.calls[0]?.[0] ?? '');
    expect(message).not.toMatch(/not available in this window/i);
    expect(message).toBe(phoneMicUnavailableMessage({ hasGetUserMedia: false, hasNativeBridge: false }));
  });
});

describe('JarvisLiveSession.sendImage — OpenAI Realtime and Gemini Live', () => {
  it('sends conversation.item.create with input_image over OpenAI Realtime data channel', () => {
    const sent: string[] = [];
    const session = new JarvisLiveSession();
    const internal = session as unknown as {
      connected: boolean;
      dc: { readyState: string; send: (payload: string) => void } | null;
      geminiWs: { readyState: number; send: (payload: string) => void } | null;
    };
    internal.connected = true;
    internal.dc = {
      readyState: 'open',
      send: (payload: string) => sent.push(payload),
    };
    internal.geminiWs = null;

    const dataUrl = 'data:image/png;base64,iVBORw0KGgo=';
    expect(session.sendImage(dataUrl, 'Tasks screen snapshot')).toBe(true);
    expect(sent).toHaveLength(1);
    const parsed = JSON.parse(sent[0]!) as {
      type: string;
      item: {
        type: string;
        role: string;
        content: Array<{ type: string; text?: string; image_url?: string }>;
      };
    };
    expect(parsed.type).toBe('conversation.item.create');
    expect(parsed.item.role).toBe('user');
    expect(parsed.item.content).toEqual([
      { type: 'input_text', text: 'Tasks screen snapshot' },
      { type: 'input_image', image_url: dataUrl },
    ]);
  });

  it('sends realtimeInput.video inline image frame over Gemini Live WebSocket', () => {
    const sent: string[] = [];
    const session = new JarvisLiveSession();
    const internal = session as unknown as {
      connected: boolean;
      dc: { readyState: string; send: (payload: string) => void } | null;
      geminiWs: { readyState: number; send: (payload: string) => void } | null;
    };
    internal.connected = true;
    internal.dc = null;
    internal.geminiWs = {
      readyState: 1,
      send: (payload: string) => sent.push(payload),
    };

    const dataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    expect(session.sendImage(dataUrl, 'Phone screen snapshot')).toBe(true);
    expect(sent).toHaveLength(1);
    const parsed = JSON.parse(sent[0]!) as {
      realtimeInput: { video: { mimeType: string; data: string } };
    };
    expect(parsed).toEqual({
      realtimeInput: {
        video: {
          mimeType: 'image/jpeg',
          data: '/9j/4AAQSkZJRg==',
        },
      },
    });
  });

  it('rejects non-image URLs and disconnected sessions', () => {
    const session = new JarvisLiveSession();
    expect(session.sendImage('data:image/png;base64,abc')).toBe(false);
    const internal = session as unknown as { connected: boolean };
    internal.connected = true;
    expect(session.sendImage('https://example.com/screen.png')).toBe(false);
  });

  it('setMicMuted(true) hard-clears input audio buffer and suppresses user transcripts while muted', () => {
    const sent: string[] = [];
    const onUser = vi.fn();
    const onUserInterimTranscript = vi.fn();
    const session = new JarvisLiveSession();
    const track = { enabled: true };
    const internal = session as unknown as {
      connected: boolean;
      stream: { getAudioTracks: () => Array<{ enabled: boolean }> } | null;
      dc: { readyState: string; send: (payload: string) => void } | null;
      handlers: {
        onUser: (text: string) => void;
        onUserInterimTranscript?: (text: string) => void;
        onAssistantDelta: (delta: string) => void;
        onAssistant: (text: string) => void;
        onStatus: (text: string) => void;
        onError: (message: string) => void;
      } | null;
    };
    internal.connected = true;
    internal.stream = { getAudioTracks: () => [track] };
    internal.dc = {
      readyState: 'open',
      send: (payload: string) => sent.push(payload),
    };
    internal.handlers = {
      onUser,
      onUserInterimTranscript,
      onAssistantDelta: () => undefined,
      onAssistant: () => undefined,
      onStatus: () => undefined,
      onError: () => undefined,
    };

    session.setMicMuted(true);
    expect(track.enabled).toBe(false);
    expect(sent.map((raw) => JSON.parse(raw))).toContainEqual({ type: 'input_audio_buffer.clear' });

    // Late transcription events arriving while muted must be dropped without response.create
    sent.length = 0;
    session.processServerEventForTests(
      JSON.stringify({
        type: 'conversation.item.input_audio_transcription.delta',
        item_id: 'u1',
        delta: 'dictating to whisperflow',
      }),
    );
    session.processServerEventForTests(
      JSON.stringify({
        type: 'conversation.item.input_audio_transcription.completed',
        item_id: 'u1',
        transcript: 'dictating to whisperflow',
      }),
    );
    expect(onUser).not.toHaveBeenCalled();
    expect(sent).toHaveLength(0);

    // Unmuting restores track and allows subsequent real transcripts
    session.setMicMuted(false);
    expect(track.enabled).toBe(true);
    session.processServerEventForTests(
      JSON.stringify({
        type: 'conversation.item.input_audio_transcription.completed',
        item_id: 'u2',
        transcript: 'What is on my agenda?',
      }),
    );
    expect(onUser).toHaveBeenCalledWith('What is on my agenda?');
    expect(sent.map((raw) => JSON.parse(raw))).toContainEqual({ type: 'response.create' });
  });

  it('OpenAI Live setMicMuted(true, { cancelActiveResponse: true }) cancels active/late responses, mutes remote audio, and blocks tool calls while gated', () => {
    const sent: string[] = [];
    const onAssistantThinking = vi.fn();
    const onAssistantSpeakingStarted = vi.fn();
    const onAssistantDelta = vi.fn();
    const onAssistant = vi.fn();
    const session = new JarvisLiveSession();
    const track = { enabled: true };
    const audioEl = { muted: false };
    const internal = session as unknown as {
      connected: boolean;
      stream: { getAudioTracks: () => Array<{ enabled: boolean }> } | null;
      audio: { muted: boolean } | null;
      dc: { readyState: string; send: (payload: string) => void } | null;
      handlers: {
        onUser: (text: string) => void;
        onAssistantThinking?: () => void;
        onAssistantSpeakingStarted?: () => void;
        onAssistantDelta: (delta: string) => void;
        onAssistant: (text: string) => void;
        onStatus: (text: string) => void;
        onError: (message: string) => void;
      } | null;
    };
    internal.connected = true;
    internal.stream = { getAudioTracks: () => [track] };
    internal.audio = audioEl;
    internal.dc = {
      readyState: 'open',
      send: (payload: string) => sent.push(payload),
    };
    internal.handlers = {
      onUser: () => undefined,
      onAssistantThinking,
      onAssistantSpeakingStarted,
      onAssistantDelta,
      onAssistant,
      onStatus: () => undefined,
      onError: () => undefined,
    };

    // Simulate a user transcript just before Caps Lock engaged
    session.processServerEventForTests(
      JSON.stringify({
        type: 'conversation.item.input_audio_transcription.completed',
        item_id: 'u-pre',
        transcript: 'Hello Jarvis',
      }),
    );
    sent.length = 0;

    // Caps Lock / Wispr Flow gate engages
    session.setMicMuted(true, { cancelActiveResponse: true });
    expect(track.enabled).toBe(false);
    expect(audioEl.muted).toBe(true);
    const parsedMuteEvents = sent.map((raw) => JSON.parse(raw));
    expect(parsedMuteEvents).toContainEqual({ type: 'input_audio_buffer.clear' });
    expect(parsedMuteEvents).toContainEqual({ type: 'response.cancel' });
    expect(parsedMuteEvents).toContainEqual({ type: 'output_audio_buffer.clear' });

    // Late response.created + audio/text deltas arriving while gated must be cancelled & suppressed
    sent.length = 0;
    session.processServerEventForTests(
      JSON.stringify({ type: 'response.created', response: { id: 'resp_pre_mute' } }),
    );
    expect(session.lastSuppressedResponseId).toBe('resp_pre_mute');
    expect(sent.map((raw) => JSON.parse(raw))).toContainEqual({ type: 'response.cancel' });
    expect(sent.map((raw) => JSON.parse(raw))).toContainEqual({ type: 'output_audio_buffer.clear' });

    session.processServerEventForTests(JSON.stringify({ type: 'output_audio_buffer.started' }));
    session.processServerEventForTests(
      JSON.stringify({ type: 'response.output_audio_transcript.delta', delta: 'Pre-mute reply' }),
    );
    session.processServerEventForTests(
      JSON.stringify({
        type: 'response.output_audio_transcript.done',
        item_id: 'a1',
        transcript: 'Pre-mute reply',
      }),
    );
    expect(onAssistantThinking).not.toHaveBeenCalled();
    expect(onAssistantSpeakingStarted).not.toHaveBeenCalled();
    expect(onAssistantDelta).not.toHaveBeenCalled();
    expect(onAssistant).not.toHaveBeenCalled();

    // Unmute restores audio element and allows fresh responses
    session.setMicMuted(false);
    expect(track.enabled).toBe(true);
    expect(audioEl.muted).toBe(false);
  });

  it('Gemini Live setMicMuted(true) does NOT send audioStreamEnd: true, stops PCM playback, and suppresses late modelTurn audio/text while gated', async () => {
    const wsSent: string[] = [];
    const stoppedSources: number[] = [];
    const playCalls: string[] = [];
    const onAssistantDelta = vi.fn();
    const onAssistant = vi.fn();
    const onUser = vi.fn();

    class FakeWebSocket {
      static OPEN = 1;
      readyState = 1;
      onopen: (() => void) | null = null;
      onmessage: ((ev: { data: string }) => Promise<void> | void) | null = null;
      onerror: (() => void) | null = null;
      onclose: ((ev: { code: number; reason: string }) => void) | null = null;
      send = (data: string) => {
        wsSent.push(data);
      };
      close = () => {
        this.readyState = 3;
      };
    }

    let createdWs: FakeWebSocket | null = null;
    const origWs = globalThis.WebSocket;
    vi.stubGlobal(
      'WebSocket',
      class extends FakeWebSocket {
        constructor(_url: string) {
          super();
          createdWs = this;
        }
      },
    );

    try {
      const session = new JarvisLiveSession();
      const fakeSource = {
        stop: () => {
          stoppedSources.push(1);
        },
      };
      const fakeProcessor = {
        onaudioprocess: null as ((ev: { inputBuffer: { getChannelData: () => Float32Array } }) => void) | null,
        connect: () => undefined,
        disconnect: () => undefined,
      };
      const internal = session as unknown as {
        token: number;
        audioCtx: {
          sampleRate: number;
          createMediaStreamSource: () => { connect: () => void };
          createScriptProcessor: () => typeof fakeProcessor;
          createGain: () => { gain: { value: number }; connect: () => void };
          destination: Record<string, unknown>;
        } | null;
        geminiActiveSources: Array<{ stop: () => void }>;
        playGeminiPcm24k: (b64: string) => void;
        connectGeminiLive: (
          token: number,
          handlers: Record<string, unknown>,
          stream: { getAudioTracks: () => Array<{ enabled: boolean }> },
          cfg: Record<string, unknown>,
        ) => void;
      };

      internal.audioCtx = {
        sampleRate: 16000,
        createMediaStreamSource: () => ({ connect: () => undefined }),
        createScriptProcessor: () => fakeProcessor,
        createGain: () => ({ gain: { value: 0 }, connect: () => undefined }),
        destination: {},
      };
      internal.playGeminiPcm24k = (b64: string) => {
        playCalls.push(b64);
      };

      const track = { enabled: true };
      const stream = { getAudioTracks: () => [track] };
      internal.connectGeminiLive(
        internal.token,
        {
          onUser,
          onAssistantDelta,
          onAssistant,
          onStatus: () => undefined,
          onError: () => undefined,
        },
        stream,
        {
          wsUrl: 'wss://example.test/gemini',
          model: 'gemini-4-live',
          voice: 'Puck',
          systemPrompt: '',
          tools: [],
        },
      );

      // Complete Gemini setup
      await createdWs!.onmessage?.({ data: JSON.stringify({ setupComplete: {} }) });

      // Feed 2 loud frames so the silence gate becomes active
      const loudFrame = new Float32Array(256).fill(0.2);
      fakeProcessor.onaudioprocess?.({ inputBuffer: { getChannelData: () => loudFrame } });
      fakeProcessor.onaudioprocess?.({ inputBuffer: { getChannelData: () => loudFrame } });
      wsSent.length = 0;

      // Simulate active PCM source currently playing
      internal.geminiActiveSources = [fakeSource];

      // Engage Caps Lock / Wispr Flow mute
      session.setMicMuted(true, { cancelActiveResponse: true });

      // Must NOT send audioStreamEnd: true (which would trigger Gemini to reply!)
      expect(wsSent.some((raw) => raw.includes('audioStreamEnd'))).toBe(false);
      // Must stop in-flight Gemini PCM playback
      expect(stoppedSources).toHaveLength(1);

      // Late serverContent with modelTurn audio + outputTranscription + inputTranscription must be suppressed
      await createdWs!.onmessage?.({
        data: JSON.stringify({
          serverContent: {
            inputTranscription: { text: 'whisperflow words', finished: true },
            outputTranscription: { text: 'Stray Gemini reply' },
            modelTurn: {
              parts: [
                { inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAA' } },
                { text: 'Stray Gemini text' },
              ],
            },
            turnComplete: true,
          },
        }),
      });
      expect(onUser).not.toHaveBeenCalled();
      expect(onAssistantDelta).not.toHaveBeenCalled();
      expect(onAssistant).not.toHaveBeenCalled();
      expect(playCalls).toHaveLength(0);

      // Unmute and start a fresh user turn → normal Gemini output resumes
      session.setMicMuted(false);
      await createdWs!.onmessage?.({
        data: JSON.stringify({
          serverContent: {
            inputTranscription: { text: 'Real question', finished: true },
            outputTranscription: { text: 'Real answer' },
            modelTurn: {
              parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'BBBB' } }],
            },
            turnComplete: true,
          },
        }),
      });
      expect(onUser).toHaveBeenCalledWith('Real question');
      expect(onAssistant).toHaveBeenCalledWith('Real answer');
      expect(playCalls).toEqual(['BBBB']);
    } finally {
      globalThis.WebSocket = origWs;
    }
  });
});
