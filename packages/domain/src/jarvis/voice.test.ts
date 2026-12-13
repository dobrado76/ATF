import { describe, expect, it } from 'vitest';
import {
  applyJarvisInteractionMode,
  applyJarvisVoicePreset,
  buildJarvisRealtimeSession,
  DEFAULT_JARVIS_VOICE,
  detectJarvisVoicePreset,
  isCapsLockGateActive,
  isUsableJarvisTranscript,
  JARVIS_CAPS_LOCK_GATE_MODE_OPTIONS,
  JARVIS_CAPS_LOCK_RELEASE_GRACE_MS,
  JARVIS_FIXED_MIC_SENSITIVITY_PERCENT,
  JARVIS_FIXED_SPEECH_RATE,
  JARVIS_FIXED_VAD_THRESHOLD,
  JARVIS_VOICE_INTERACTION_MODE_OPTIONS,
  micSensitivityPercentFromVad,
  migrateJarvisInteractionMode,
  normaliseJarvisVoice,
  vadThresholdFromMicSensitivityPercent,
} from './voice.js';
import {
  createSpeechChunkBuffer,
  flushSpeechChunks,
  pushSpeechDelta,
  splitSpeechChunks,
  stripMarkdownForSpeech,
} from './speechChunks.js';
import { nextSpeechAttempt, voicesAllowedByError } from './speechVoice.js';

describe('jarvis voice settings', () => {
  it('defaults to Live primary with OpenAI voice stack (Whisper + gpt-4o-mini-tts Cedar) and keeps unknown voices off the wire', () => {
    expect(normaliseJarvisVoice(undefined)).toEqual(DEFAULT_JARVIS_VOICE);
    expect(DEFAULT_JARVIS_VOICE.sttProvider).toBe('openai');
    expect(DEFAULT_JARVIS_VOICE.ttsProvider).toBe('openai');
    expect(DEFAULT_JARVIS_VOICE.sttModel).toBe('whisper-1');
    expect(DEFAULT_JARVIS_VOICE.ttsModel).toBe('gpt-4o-mini-tts');
    expect(DEFAULT_JARVIS_VOICE.voice).toBe('cedar');
    expect(DEFAULT_JARVIS_VOICE.interactionMode).toBe('live');
    expect(DEFAULT_JARVIS_VOICE.duplex).toBe('full');
    expect(DEFAULT_JARVIS_VOICE.pauseWhileCapsLock).toBe(true);
    expect(DEFAULT_JARVIS_VOICE.capsLockGateMode).toBe('hold_or_toggle');
    expect(normaliseJarvisVoice({ pauseWhileCapsLock: false }).pauseWhileCapsLock).toBe(false);
    expect(normaliseJarvisVoice({}).pauseWhileCapsLock).toBe(true);
    expect(normaliseJarvisVoice({ capsLockGateMode: 'hold_only' }).capsLockGateMode).toBe('hold_only');
    expect(normaliseJarvisVoice({ capsLockGateMode: 'toggle_only' }).capsLockGateMode).toBe('toggle_only');
    expect(normaliseJarvisVoice({ capsLockGateMode: 'invalid' as never }).capsLockGateMode).toBe('hold_or_toggle');
    expect(JARVIS_CAPS_LOCK_RELEASE_GRACE_MS).toBeGreaterThanOrEqual(300);
    expect(JARVIS_CAPS_LOCK_RELEASE_GRACE_MS).toBeLessThanOrEqual(400);
    expect(JARVIS_CAPS_LOCK_GATE_MODE_OPTIONS.map((o) => o.id)).toEqual([
      'hold_or_toggle',
      'hold_only',
      'toggle_only',
    ]);

    // isCapsLockGateActive truth table
    expect(isCapsLockGateActive({ held: false, toggled: false }, 'hold_or_toggle')).toBe(false);
    expect(isCapsLockGateActive({ held: true, toggled: false }, 'hold_or_toggle')).toBe(true);
    expect(isCapsLockGateActive({ held: false, toggled: true }, 'hold_or_toggle')).toBe(true);
    expect(isCapsLockGateActive({ held: true, toggled: true }, 'hold_or_toggle')).toBe(true);
    expect(isCapsLockGateActive({ held: true, toggled: false }, 'hold_only')).toBe(true);
    expect(isCapsLockGateActive({ held: false, toggled: true }, 'hold_only')).toBe(false);
    expect(isCapsLockGateActive({ held: true, toggled: false }, 'toggle_only')).toBe(false);
    expect(isCapsLockGateActive({ held: false, toggled: true }, 'toggle_only')).toBe(true);
    // External dictation app mic capture (e.g. Wispr Flow hands-free) always activates the gate
    expect(isCapsLockGateActive({ held: false, toggled: false, dictationAppActive: true }, 'hold_or_toggle')).toBe(true);
    expect(isCapsLockGateActive({ held: false, toggled: false, dictationAppActive: true }, 'hold_only')).toBe(true);
    expect(isCapsLockGateActive({ held: false, toggled: false, dictationAppActive: true }, 'toggle_only')).toBe(true);
    expect(isCapsLockGateActive({ held: false, toggled: false, dictationAppActive: false }, 'hold_or_toggle')).toBe(false);
    expect(DEFAULT_JARVIS_VOICE.autoScreenCapture).toBe(true);
    expect(normaliseJarvisVoice({ autoScreenCapture: false }).autoScreenCapture).toBe(false);
    expect(normaliseJarvisVoice({}).autoScreenCapture).toBe(true);
    expect(DEFAULT_JARVIS_VOICE.autoNavigate).toBe(true);
    expect(normaliseJarvisVoice({ autoNavigate: false }).autoNavigate).toBe(false);
    expect(normaliseJarvisVoice({}).autoNavigate).toBe(true);

    expect(normaliseJarvisVoice({ duplex: 'full', voice: 'not-a-voice', speechRate: 9 })).toMatchObject({
      duplex: 'full',
      interactionMode: 'live',
      voice: 'cedar',
      speechRate: JARVIS_FIXED_SPEECH_RATE,
      vadThreshold: JARVIS_FIXED_VAD_THRESHOLD,
      sttProvider: 'openai',
      ttsProvider: 'openai',
      pauseWhileCapsLock: true,
    });
    expect(DEFAULT_JARVIS_VOICE.speechRate).toBe(1);
    expect(micSensitivityPercentFromVad(DEFAULT_JARVIS_VOICE.vadThreshold)).toBe(
      JARVIS_FIXED_MIC_SENSITIVITY_PERCENT,
    );
    expect(vadThresholdFromMicSensitivityPercent(100)).toBe(JARVIS_FIXED_VAD_THRESHOLD);
  });

  it('applies and detects Quick Voice Presets', () => {
    const live = applyJarvisVoicePreset(DEFAULT_JARVIS_VOICE, 'openai-live');
    expect(live.duplex).toBe('full');
    expect(live.interactionMode).toBe('live');
    expect(detectJarvisVoicePreset(live)).toBe('openai-live');

    const offline = applyJarvisVoicePreset(live, 'offline-os');
    expect(offline.duplex).toBe('half');
    expect(offline.interactionMode).toBe('handsfree');
    expect(offline.sttProvider).toBe('browser');
    expect(offline.ttsProvider).toBe('browser');
    expect(detectJarvisVoicePreset(offline)).toBe('offline-os');

    const full = applyJarvisVoicePreset(offline, 'openai-full');
    expect(full.duplex).toBe('half');
    expect(full.interactionMode).toBe('handsfree');
    expect(full.sttProvider).toBe('openai');
    expect(full.ttsProvider).toBe('openai');
    expect(detectJarvisVoicePreset(full)).toBe('openai-full');
  });

  it('exposes Live-first modes and migrates legacy prefs safely', () => {
    expect(JARVIS_VOICE_INTERACTION_MODE_OPTIONS.map((item) => item.id)).toEqual([
      'live',
      'handsfree',
    ]);
    expect(JARVIS_VOICE_INTERACTION_MODE_OPTIONS.map((item) => item.label)).toEqual([
      'Live',
      'Hands-Free',
    ]);
    expect(DEFAULT_JARVIS_VOICE.interactionMode).toBe('live');
    expect(DEFAULT_JARVIS_VOICE.vadSilenceMs).toBe(800);
    expect(DEFAULT_JARVIS_VOICE.vadThreshold).toBe(JARVIS_FIXED_VAD_THRESHOLD);
    expect(DEFAULT_JARVIS_VOICE.minTranscriptChars).toBe(2);
    expect(DEFAULT_JARVIS_VOICE.minSpeechMs).toBe(400);

    // Empty / missing mode → live when available; handsfree when Live cannot run
    expect(migrateJarvisInteractionMode('')).toBe('live');
    expect(migrateJarvisInteractionMode('', undefined, { liveAvailable: true })).toBe('live');
    expect(migrateJarvisInteractionMode('', undefined, { liveAvailable: false })).toBe('handsfree');
    expect(normaliseJarvisVoice({}, { liveAvailable: false }).interactionMode).toBe('handsfree');
    expect(normaliseJarvisVoice({}, { liveAvailable: false }).duplex).toBe('half');

    // Migrates legacy duplex: 'full' settings without interactionMode to 'live'
    expect(normaliseJarvisVoice({ duplex: 'full' })).toMatchObject({
      duplex: 'full',
      interactionMode: 'live',
    });

    // click / ptt → handsfree
    expect(migrateJarvisInteractionMode('click')).toBe('handsfree');
    expect(migrateJarvisInteractionMode('ptt')).toBe('handsfree');
    expect(normaliseJarvisVoice({ interactionMode: 'click' as never }).interactionMode).toBe(
      'handsfree',
    );
    expect(normaliseJarvisVoice({ interactionMode: 'ptt' as never }).interactionMode).toBe(
      'handsfree',
    );

    // Explicit handsfree stays handsfree (do not force Live on saved prefs)
    expect(normaliseJarvisVoice({ interactionMode: 'handsfree' }).interactionMode).toBe('handsfree');

    // live-jarvis → live when WebRTC available (default); handsfree when not
    expect(migrateJarvisInteractionMode('live-jarvis')).toBe('live');
    expect(migrateJarvisInteractionMode('live-jarvis', undefined, { liveAvailable: true })).toBe(
      'live',
    );
    expect(migrateJarvisInteractionMode('live-jarvis', undefined, { liveAvailable: false })).toBe(
      'handsfree',
    );
    expect(normaliseJarvisVoice({ interactionMode: 'live-jarvis' as never }).interactionMode).toBe(
      'live',
    );
    expect(
      normaliseJarvisVoice({ interactionMode: 'live-jarvis' as never }, { liveAvailable: false })
        .interactionMode,
    ).toBe('handsfree');

    // live stays live
    expect(normaliseJarvisVoice({ interactionMode: 'live' }).interactionMode).toBe('live');

    const handsfree = applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree');
    expect(handsfree.interactionMode).toBe('handsfree');
    expect(handsfree.duplex).toBe('half');
    // Switching non-live preset preserves handsfree mode
    expect(applyJarvisVoicePreset(handsfree, 'offline-os').interactionMode).toBe('handsfree');

    const live = applyJarvisInteractionMode(handsfree, 'live');
    expect(live.interactionMode).toBe('live');
    expect(live.duplex).toBe('full');
    expect(detectJarvisVoicePreset(live)).toBe('openai-live');

    // Invalid mode falls back safely; silence/min clamps; rate/mic stay fixed
    expect(
      normaliseJarvisVoice({
        interactionMode: 'unknown' as never,
        vadSilenceMs: 50,
        vadThreshold: 5,
        speechRate: 1.4,
        minTranscriptChars: 0,
        minSpeechMs: 10,
      }),
    ).toMatchObject({
      interactionMode: 'handsfree',
      duplex: 'half',
      vadSilenceMs: 500,
      vadThreshold: JARVIS_FIXED_VAD_THRESHOLD,
      speechRate: JARVIS_FIXED_SPEECH_RATE,
      minTranscriptChars: 1,
      minSpeechMs: 200,
    });

    // Saved non-default rate/mic normalise to fixed Owner values on load
    expect(
      normaliseJarvisVoice({
        speechRate: 1.25,
        vadThreshold: vadThresholdFromMicSensitivityPercent(40),
      }),
    ).toMatchObject({
      speechRate: JARVIS_FIXED_SPEECH_RATE,
      vadThreshold: JARVIS_FIXED_VAD_THRESHOLD,
      interactionMode: 'live',
    });
  });

  it('rejects empty, punctuation-only, and noise-hallucination transcripts', () => {
    expect(isUsableJarvisTranscript('')).toBe(false);
    expect(isUsableJarvisTranscript('   ')).toBe(false);
    expect(isUsableJarvisTranscript('...')).toBe(false);
    expect(isUsableJarvisTranscript('♪')).toBe(false);
    expect(isUsableJarvisTranscript('Thank you.')).toBe(false);
    expect(isUsableJarvisTranscript('a')).toBe(false);
    expect(isUsableJarvisTranscript('hi')).toBe(true);
    expect(isUsableJarvisTranscript('What is on my agenda?')).toBe(true);
    expect(isUsableJarvisTranscript('ok', 5)).toBe(true);
    expect(isUsableJarvisTranscript('xy', 5)).toBe(false);
  });

  it('builds a full-duplex session that speaks the selected voice, avoids double noise gating, and includes tools', () => {
    const session = buildJarvisRealtimeSession(
      { ...DEFAULT_JARVIS_VOICE, duplex: 'full', voice: 'marin', speechRate: 1.1 },
      'You are Jarvis.',
      {
        tools: [
          {
            type: 'function',
            name: 'listTasks',
            description: 'List tasks',
            parameters: { type: 'object', properties: {} },
          },
        ],
      },
    );
    expect(session.model).toBe('gpt-realtime-2.1');
    const miniSession = buildJarvisRealtimeSession(
      normaliseJarvisVoice({ realtimeModel: 'gpt-realtime-2.1-mini' }),
      'Be brief.',
    );
    expect(miniSession.model).toBe('gpt-realtime-2.1-mini');
    expect(normaliseJarvisVoice({ realtimeModel: 'gpt-realtime-mini' as never }).realtimeModel).toBe(
      'gpt-realtime-2.1',
    );
    expect(session.instructions).toBe('You are Jarvis.');
    expect(session.tool_choice).toBe('auto');
    expect((session.tools as unknown[]).length).toBe(1);
    const audio = session.audio as {
      input: {
        noise_reduction: unknown;
        turn_detection: { eagerness: string; create_response: boolean; type: string };
      };
      output: { voice: string; speed: number };
    };
    expect(audio.input.noise_reduction).toEqual({ type: 'far_field' });
    expect(audio.input.turn_detection.type).toBe('semantic_vad');
    expect(audio.input.turn_detection.eagerness).toBe('low');
    expect(audio.input.turn_detection.create_response).toBe(false);
    expect(audio.output.voice).toBe('marin');
    expect(audio.output.speed).toBe(JARVIS_FIXED_SPEECH_RATE);
  });
});

describe('speech chunking', () => {
  it('keeps normal conversational replies (<= 1,800 chars) as a single continuous clip', () => {
    const reply = [
      'Systems online and all core services are healthy this morning.',
      'Your calendar is clear until two in the afternoon so you have a solid focus block.',
      'There are three new partner messages waiting in your inbox, and the quarterly board deck draft is ready for your review.',
      'Let me know if you want me to summarize the board deck or triage the partner messages first.',
    ].join(' ');
    expect(reply.length).toBeLessThanOrEqual(1800);
    const chunks = splitSpeechChunks(reply);
    expect(chunks).toEqual([reply]);
  });

  it('splits very long replies (> 1,800 chars) at sentence boundaries into bounded chunks', () => {
    const sentence =
      'This is a complete status update sentence covering operations, revenue, and team delivery milestones for the week.';
    const reply = Array.from({ length: 24 }, () => sentence).join(' ');
    expect(reply.length).toBeGreaterThan(1800);
    const chunks = splitSpeechChunks(reply);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(1800);
    }
    expect(chunks.join(' ')).toBe(reply);
  });

  it('strips markdown formatting and collapses newlines into natural sentence spacing', () => {
    const markdown = [
      '## Daily Summary',
      '',
      '- **Revenue** is up `14%` this week.',
      '- Check *open tasks* in [Dashboard](https://example.com) and `run_audit`.',
      '- Final note without trailing period',
    ].join('\n');
    const cleaned = stripMarkdownForSpeech(markdown);
    expect(cleaned).not.toContain('\n');
    expect(cleaned).not.toContain('##');
    expect(cleaned).not.toContain('**');
    expect(cleaned).not.toContain('`');
    expect(cleaned).not.toContain('*');
    expect(cleaned).not.toContain('https://example.com');
    expect(cleaned).toBe(
      'Daily Summary. Revenue is up 14% this week. Check open tasks in Dashboard and run_audit. Final note without trailing period',
    );
    expect(splitSpeechChunks(markdown)).toEqual([cleaned]);
  });

  it('chunks very long unpunctuated text safely within bounds', () => {
    const long = Array.from({ length: 400 }, (_, i) => `word${i}`).join(' ');
    expect(long.length).toBeGreaterThan(1800);
    const chunks = splitSpeechChunks(long);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(1800);
    }
    expect(chunks.join(' ')).toBe(long);
  });

  it('supports incremental streaming deltas and flush', () => {
    const buf = createSpeechChunkBuffer();
    expect(pushSpeechDelta(buf, 'Hello there')).toEqual([]);
    expect(pushSpeechDelta(buf, '. Ready for ')).toEqual(['Hello there.']);
    expect(flushSpeechChunks(buf)).toEqual(['Ready for']);
  });
});

describe('speech voice fallback negotiation', () => {
  it('upgrades classic tts-1 to gpt-4o-mini-tts when a natural voice is rejected', () => {
    const err = "Input should be 'alloy', 'echo', 'fable', 'onyx', 'nova' or 'shimmer'";
    expect(voicesAllowedByError(err)).toContain('alloy');
    expect(
      nextSpeechAttempt({
        model: 'tts-1',
        voice: 'cedar',
        fallbackVoice: 'marin',
        errorText: err,
      }),
    ).toEqual({ model: 'gpt-4o-mini-tts', voice: 'cedar' });
  });

  it('falls back to an allowed voice if gpt-4o-mini-tts also rejects the voice', () => {
    const err = "Input should be 'alloy' or 'echo'";
    expect(
      nextSpeechAttempt({
        model: 'gpt-4o-mini-tts',
        voice: 'cedar',
        fallbackVoice: 'marin',
        errorText: err,
      }),
    ).toEqual({ model: 'gpt-4o-mini-tts', voice: 'alloy' });
  });
});
