import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  JARVIS_READ_TOOLS,
  jarvisOpenAiToolsForMode,
  isJarvisToolAllowedForMode,
} from '@mmg/domain/jarvis';
import { DEFAULT_JARVIS_VOICE, applyJarvisInteractionMode } from '@mmg/domain/jarvis/voice';
import { phoneSurfaceByModuleId } from '@mmg/domain/libraryProfile';
import { IPC } from '../../shared/contracts';
import { phoneInvokeAllowed } from './phoneBridgePolicy';
import {
  PHONE_JARVIS_VOICE_KEY,
  readPhoneJarvisVoice,
  writePhoneJarvisVoice,
} from './phoneJarvisVoicePrefs';

const root = path.dirname(fileURLToPath(import.meta.url));

function read(rel: string): string {
  return readFileSync(path.resolve(root, rel), 'utf8');
}

describe('phone Jarvis path', () => {
  it('allows jarvis invoke channels on the phone bridge policy', () => {
    expect(phoneInvokeAllowed(IPC.jarvisStatus, [])).toBe(true);
    expect(phoneInvokeAllowed(IPC.jarvisListThreads, [{}])).toBe(true);
    expect(phoneInvokeAllowed(IPC.jarvisEnsureThread, [{}])).toBe(true);
    expect(phoneInvokeAllowed(IPC.jarvisSend, [{ text: 'hi', mode: 'ask' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.jarvisCancel, [])).toBe(true);
    expect(phoneInvokeAllowed(IPC.jarvisVoicePreview, [])).toBe(true);
    expect(phoneInvokeAllowed(IPC.jarvisVoiceTranscribe, [{ audioBase64: 'YWJj' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.jarvisVoiceSynthesize, [{ text: 'hello' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.jarvisVoiceConnect, [{ offerSdp: 'v=0' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.jarvisListModels, [])).toBe(true);
    expect(phoneInvokeAllowed(IPC.jarvisSetModel, [{ connectionId: 'conn-1', model: 'gemini-2.5-flash' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.jarvisVoiceAppend, [{ threadId: 't1', role: 'user', text: 'hi' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.jarvisListPersonas, [])).toBe(true);
    expect(phoneInvokeAllowed(IPC.jarvisSetActivePersona, ['default-jarvis'])).toBe(true);
    expect(phoneInvokeAllowed(IPC.jarvisCreatePersona, [{ name: 'Coach', systemPrompt: 'Be sharp.' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.jarvisDuplicatePersona, ['default-jarvis'])).toBe(true);
    expect(phoneInvokeAllowed(IPC.jarvisUpdatePersona, [{ id: 'default-jarvis', systemPrompt: 'Updated.' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.jarvisResetPersona, ['default-jarvis'])).toBe(true);
    expect(phoneInvokeAllowed(IPC.jarvisDeletePersona, ['custom-1'])).toBe(true);
  });

  it('shares Folio-backed Jarvis news read tools with Desktop Ask/Agent/Live', () => {
    for (const tool of ['listNewsFeeds', 'searchNews', 'getNewsItem', 'getNewsFolioSummary'] as const) {
      expect(JARVIS_READ_TOOLS).toContain(tool);
      expect(isJarvisToolAllowedForMode(tool, 'ask')).toBe(true);
      expect(isJarvisToolAllowedForMode(tool, 'agent')).toBe(true);
    }
    expect(jarvisOpenAiToolsForMode('ask').map((t) => t.function.name)).toEqual(
      expect.arrayContaining(['listNewsFeeds', 'searchNews', 'getNewsItem', 'getNewsFolioSummary']),
    );
    // Phone Jarvis invokes the same main-process tool runner over library-access IPC.
    expect(phoneInvokeAllowed(IPC.jarvisSend, [{ text: 'What is in Folio?', mode: 'ask' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.jarvisVoiceConnect, [{ offerSdp: 'v=0' }])).toBe(true);
  });

  it('wires /phone/jarvis persistent keep-alive route, Home quick jump, and Phone UI navigation (no More tile)', () => {
    const frame = read('PhoneFrame.tsx');
    expect(frame).toMatch(/path\.startsWith\('\/phone\/jarvis'\)/);
    expect(frame).toMatch(/seen\.jarvis\s*\?\s*<PhoneJarvis\s*\/>/);
    expect(frame).toMatch(/phonePrimarySurfaces/);
    expect(frame).toMatch(/openFromDrawer\(tile\.phoneRoute\)/);
    expect(frame).toMatch(/PhoneJarvis/);
    expect(frame).toMatch(/PhoneFlashBanner/);
    expect(frame).toMatch(/phoneFrameRootClassName/);
    // Jarvis is not a library module, so it has no More/drawer tile.
    expect(phoneSurfaceByModuleId('jarvis')).toBeUndefined();

    const phoneJarvis = read('PhoneJarvis.tsx');
    expect(phoneJarvis).toMatch(/mapDesktopRouteToPhone/);
    expect(phoneJarvis).toMatch(/phone-jarvis-auto-navigate-toggle/);
    expect(phoneJarvis).toMatch(/phone-jarvis-floating-hud/);

    const dash = read('PhoneDashboard.tsx');
    expect(dash).toMatch(/navigate\('\/phone\/jarvis'\)/);
  });

  it('bridge exposes jarvis namespace and marks send mutating', () => {
    const bridge = read('phoneBridge.ts');
    expect(bridge).toMatch(/jarvis:\s*\{/);
    expect(bridge).toMatch(/IPC\.jarvisSend/);
    expect(bridge).toMatch(/IPC\.jarvisEnsureThread/);
    expect(bridge).toMatch(/IPC\.jarvisSetActivePersona/);
    expect(bridge).toMatch(/IPC\.jarvisCreatePersona/);
    expect(bridge).toMatch(/IPC\.jarvisDuplicatePersona/);
    expect(bridge).toMatch(/IPC\.jarvisUpdatePersona/);
    expect(bridge).toMatch(/IPC\.jarvisResetPersona/);
    expect(bridge).toMatch(/IPC\.jarvisDeletePersona/);
  });

  it('caches under PHONE_CACHE_JARVIS and wires voice interaction modes on both desktop and phone', () => {
    const cache = read('phoneCache.ts');
    expect(cache).toMatch(/PHONE_CACHE_JARVIS\s*=\s*'jarvis-threads'/);
    const phonePage = read('PhoneJarvis.tsx');
    expect(phonePage).toMatch(/PHONE_CACHE_JARVIS/);
    expect(phonePage).toMatch(/flushPhoneJarvisOutbox/);
    expect(phonePage).toMatch(/enqueuePhoneJarvisOutbox/);
    expect(phonePage).toMatch(/clientRequestId/);
    expect(phonePage).toMatch(/item\.mode === 'agent' \? 'agent' : 'ask'/);
    expect(phonePage).toMatch(/JarvisVoiceControls/);
    expect(phonePage).toMatch(/applyJarvisInteractionMode/);
    expect(phonePage).toMatch(/readPhoneJarvisVoice/);
    expect(phonePage).toMatch(/writePhoneJarvisVoice/);
    expect(phonePage).not.toMatch(/window\.mmg\?\.settings/);

    const desktopPage = read('../modules/jarvis/JarvisPage.tsx');
    const desktopGlobalContext = read('../modules/jarvis/JarvisGlobalContext.tsx');
    expect(desktopPage).toMatch(/JarvisVoiceControls/);
    expect(desktopGlobalContext).toMatch(/applyJarvisInteractionMode/);
  });

  it('recovers stale cached thread ids via shared openResolvedJarvisThread (Desktop parity)', () => {
    const phonePage = read('PhoneJarvis.tsx');
    const desktopGlobalContext = read('../modules/jarvis/JarvisGlobalContext.tsx');
    const persistence = read('../modules/jarvis/jarvisThreadPersistence.ts');

    expect(persistence).toMatch(/export function resolveJarvisThreadId/);
    expect(persistence).toMatch(/export async function openResolvedJarvisThread/);
    expect(persistence).toMatch(/export function isMissingJarvisThreadError/);

    // Phone must resolve against listThreads — never ensureThread({ threadId: preferredId }) alone.
    expect(phonePage).toMatch(/openResolvedJarvisThread/);
    expect(phonePage).toMatch(/isMissingJarvisThreadError/);
    expect(phonePage).toMatch(/controllerRef\.current\?\.clearError\(\)/);
    expect(phonePage).not.toMatch(
      /ensureThread\(\s*preferredId\s*\?\s*\{\s*threadId:\s*preferredId\s*\}\s*:\s*\{\s*\}\s*\)/,
    );

    expect(desktopGlobalContext).toMatch(/openResolvedJarvisThread/);
    expect(desktopGlobalContext).toMatch(/loadPersistedJarvisThreadId/);
  });

  it('optimistic live retry recovers sticky offline and re-enables voice without hard-blocking send', () => {
    const phonePage = read('PhoneJarvis.tsx');
    // Must attempt jarvis.send even when the home-link banner shows offline.
    expect(phonePage).not.toMatch(/offlineRef\.current/);
    expect(phonePage).not.toMatch(/if \(offlineRef\.current \|\| getPhoneHomeLinkState/);
    expect(phonePage).not.toMatch(/Home offline — message queued\./);
    expect(phonePage).not.toMatch(/Jarvis message queued/);
    expect(phonePage).toMatch(/signalPhoneHomeOk\('', \{ force: true \}\)/);
    expect(phonePage).toMatch(/window\.mmg\?\.jarvis\?\.send/);
    // Voice stays available whenever a cached/live thread id exists (Ready, not Not ready).
    expect(phonePage).toMatch(/disabled=\{!threadId\}/);
    expect(phonePage).not.toMatch(/disabled=\{offline \|\| !threadId\}/);
    // Durable outbox: persists locally before network send and keeps queued on unreachable.
    expect(phonePage).toMatch(/failUnreachable/);
    expect(phonePage).toMatch(/Saved locally/);
    expect(phonePage).toMatch(/enqueuePhoneJarvisOutbox/);
    expect(phonePage).toMatch(/removePhoneJarvisOutbox/);
    expect(phonePage).toMatch(/looksLikeHomeUnreachable/);

    // Desktop Jarvis must not pick up the phone offline gating.
    const desktopPage = read('../modules/jarvis/JarvisPage.tsx');
    expect(desktopPage).not.toMatch(/signalPhoneHomeOk/);
    expect(desktopPage).not.toMatch(/getPhoneHomeLinkState/);
  });

  it('keeps the Phone shell awake during Jarvis voice and resumes after visibility', () => {
    const phonePage = read('PhoneJarvis.tsx');
    const keepAwake = read('phoneJarvisKeepAwake.ts');
    const controller = read('../modules/jarvis/jarvisVoiceController.ts');
    const desktopPage = read('../modules/jarvis/JarvisPage.tsx');

    expect(keepAwake).toMatch(/setJarvisVoiceKeepAwake/);
    expect(keepAwake).toMatch(/jarvisVoiceSessionWantsKeepAwake/);
    expect(phonePage).toMatch(/syncPhoneJarvisVoiceKeepAwake/);
    expect(phonePage).toMatch(/resumeAfterVisibility/);
    expect(phonePage).toMatch(/visibilitychange/);
    expect(controller).toMatch(/resumeAfterVisibility\(\):\s*void/);

    // Desktop does not drive the Android keep-awake bridge.
    expect(desktopPage).not.toMatch(/syncPhoneJarvisVoiceKeepAwake/);
    expect(desktopPage).not.toMatch(/setJarvisVoiceKeepAwake/);
  });

  it('keeps Owner notifications visual-only (never mounts JarvisNotificationAnnouncer on Phone or Desktop)', () => {
    const phonePage = read('PhoneJarvis.tsx');
    const frame = read('PhoneFrame.tsx');
    const appShell = read('../components/AppShell.tsx');
    const notificationCenter = read('../components/NotificationCenter.tsx');

    expect(phonePage).not.toMatch(/JarvisNotificationAnnouncer/);
    expect(frame).not.toMatch(/JarvisNotificationAnnouncer/);
    expect(appShell).not.toMatch(/JarvisNotificationAnnouncer/);
    expect(notificationCenter).not.toMatch(/voiceAnnounce|Jarvis voice announce/);
    expect(appShell).toMatch(/<NotificationCenter\b/);
    expect(frame).toMatch(/<NotificationCenter\b/);
  });

  it('Desktop + Phone voice chrome use icon-only HF/Live toggles and keep Live-unavailable honesty', () => {
    const controls = read('../modules/jarvis/JarvisVoiceControls.tsx');
    const phonePage = read('PhoneJarvis.tsx');
    expect(controls).toContain('JarvisVoiceModeToggles');
    expect(controls).toContain('hideModeSelector');
    expect(controls).not.toContain('jarvis-voice-mode-overflow');
    expect(controls).not.toContain('jarvis-voice-mode-badge');
    expect(controls).toContain('activeVoiceModeBadgeLabel');
    expect(controls).toContain('Live unavailable — Hands-Free');
    expect(controls).toContain('JARVIS_VOICE_INTERACTION_MODE_OPTIONS.map');
    expect(phonePage).toContain('JarvisVoiceModeToggles');
    expect(phonePage).toContain('hideModeSelector');
    expect(phonePage).toContain('sendTurnStreaming');
    // Phone head: HF/Live + persona/actions only — app bar already says Jarvis (no Owner badge / title chrome).
    expect(phonePage).not.toContain('MessageCircle');
    const phoneHead = phonePage.match(/className="phone-card-head"[\s\S]*?className="phone-card-head-actions"/)?.[0] ?? '';
    expect(phoneHead).toContain('JarvisVoiceModeToggles');
    expect(phoneHead).not.toMatch(/<strong>Jarvis<\/strong>/);
    expect(phoneHead).not.toMatch(/>\s*Owner\s*</);
    expect(phonePage).toContain('phone-jarvis-composer');
    // Online + healthy: no cache-age pollution row; offline/outbox hints only when needed.
    expect(phonePage).toContain('(offline || outboxCount > 0)');
    expect(phonePage).not.toContain('offline || outboxCount > 0 || staleAge');
    expect(phonePage).toContain('offline && staleAge');
  });

  it('Live hides Hands-Free preset/model/voice personality; Desktop + Phone voice chrome have no speed or mic range inputs', () => {
    const desktopPage = read('../modules/jarvis/JarvisPage.tsx');
    const phonePage = read('PhoneJarvis.tsx');
    const domainVoice = readFileSync(
      path.resolve(root, '../../../../../packages/domain/src/jarvis/voice.ts'),
      'utf8',
    );

    // Desktop: Hands-Free preset + chat model only when not Live
    expect(desktopPage).toMatch(/const isLiveMode = voice\.interactionMode === 'live'/);
    expect(desktopPage).toMatch(/\{isLiveMode \? \(/);
    expect(desktopPage).toMatch(/title="Hands-Free voice provider"/);
    expect(desktopPage).toMatch(/title="Jarvis chat & Hands-Free model"/);
    expect(desktopPage).toMatch(/title="Live realtime model"/);
    // Hands-Free-only selects live inside the non-Live branch (after Live ternary)
    const liveBranch = desktopPage.indexOf('{isLiveMode ? (');
    const hfPreset = desktopPage.indexOf('title="Hands-Free voice provider"');
    const hfModel = desktopPage.indexOf('title="Jarvis chat & Hands-Free model"');
    expect(liveBranch).toBeGreaterThan(-1);
    expect(hfPreset).toBeGreaterThan(liveBranch);
    expect(hfModel).toBeGreaterThan(liveBranch);

    // Desktop: Ash / OpenAI / OS voice personality <select> only when not Live
    expect(desktopPage).toMatch(/\{!isLiveMode \? \(/);
    expect(desktopPage).toMatch(/aria-label="Jarvis voice"/);
    expect(desktopPage).toMatch(/aria-label="OS voice"/);
    expect(desktopPage).toMatch(/JARVIS_VOICE_OPTIONS\.map/);
    const voicePersonality = desktopPage.indexOf('aria-label="Jarvis voice"');
    const osVoice = desktopPage.indexOf('aria-label="OS voice"');
    const voicePersonalityGuard = desktopPage.lastIndexOf('{!isLiveMode ? (', voicePersonality);
    expect(voicePersonality).toBeGreaterThan(-1);
    expect(osVoice).toBeGreaterThan(voicePersonality);
    expect(voicePersonalityGuard).toBeGreaterThan(liveBranch);
    expect(voicePersonalityGuard).toBeLessThan(voicePersonality);

    // Phone: Live model only when Live; never mounts Hands-Free preset select
    expect(phonePage).toMatch(/voice\.interactionMode === 'live'/);
    expect(phonePage).toMatch(/aria-label="Jarvis Live model"/);
    expect(phonePage).not.toMatch(/Hands-Free voice provider/);
    expect(phonePage).not.toMatch(/aria-label="Voice preset"/);
    expect(phonePage).not.toMatch(/applyJarvisVoicePreset/);

    // Phone: voice personality <select> only when not Live (Hands-Free)
    expect(phonePage).toMatch(/voice\.interactionMode !== 'live'/);
    expect(phonePage).toMatch(/aria-label="Jarvis voice"/);
    expect(phonePage).toMatch(/JARVIS_VOICE_OPTIONS\.map/);
    const phoneVoiceGuard = phonePage.indexOf("voice.interactionMode !== 'live'");
    const phoneVoiceSelect = phonePage.indexOf('aria-label="Jarvis voice"');
    expect(phoneVoiceGuard).toBeGreaterThan(-1);
    expect(phoneVoiceSelect).toBeGreaterThan(phoneVoiceGuard);

    // No speech-speed or mic-sensitivity sliders on either chrome
    for (const src of [desktopPage, phonePage]) {
      expect(src).not.toMatch(/aria-label="Speech speed"/);
      expect(src).not.toMatch(/aria-label="Mic sensitivity"/);
      expect(src).not.toMatch(/type="range"/);
    }

    // Domain locks rate 1× and mic 100%
    expect(domainVoice).toMatch(/JARVIS_FIXED_SPEECH_RATE = 1/);
    expect(domainVoice).toMatch(/JARVIS_FIXED_MIC_SENSITIVITY_PERCENT = 100/);
    expect(domainVoice).toMatch(/speechRate: JARVIS_FIXED_SPEECH_RATE/);
    expect(domainVoice).toMatch(
      /vadThreshold: vadThresholdFromMicSensitivityPercent\(JARVIS_FIXED_MIC_SENSITIVITY_PERCENT\)/,
    );
  });

  it('persists selected phone Jarvis voice interaction mode across reloads in localStorage', () => {
    const store = new Map<string, string>();
    const originalStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    });
    try {
      // Empty prefs normalise with liveAvailable (jsdom usually lacks WebRTC → handsfree).
      const emptyDefault = readPhoneJarvisVoice();
      expect(['live', 'handsfree']).toContain(emptyDefault.interactionMode);
      expect(DEFAULT_JARVIS_VOICE.interactionMode).toBe('live');
      const handsfree = writePhoneJarvisVoice(
        applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree'),
      );
      expect(handsfree.interactionMode).toBe('handsfree');
      expect(store.has(PHONE_JARVIS_VOICE_KEY)).toBe(true);
      expect(readPhoneJarvisVoice().interactionMode).toBe('handsfree');

      writePhoneJarvisVoice(applyJarvisInteractionMode(handsfree, 'live'));
      expect(readPhoneJarvisVoice()).toMatchObject({
        interactionMode: 'live',
        duplex: 'full',
      });

      // Legacy click / ptt / live-jarvis migrate on read and rewrite storage
      store.set(
        PHONE_JARVIS_VOICE_KEY,
        JSON.stringify({ ...DEFAULT_JARVIS_VOICE, interactionMode: 'click' }),
      );
      expect(readPhoneJarvisVoice().interactionMode).toBe('handsfree');
      expect(JSON.parse(store.get(PHONE_JARVIS_VOICE_KEY)!).interactionMode).toBe('handsfree');

      store.set(
        PHONE_JARVIS_VOICE_KEY,
        JSON.stringify({ ...DEFAULT_JARVIS_VOICE, interactionMode: 'ptt' }),
      );
      expect(readPhoneJarvisVoice().interactionMode).toBe('handsfree');

      store.set(
        PHONE_JARVIS_VOICE_KEY,
        JSON.stringify({ ...DEFAULT_JARVIS_VOICE, interactionMode: 'live-jarvis', duplex: 'half' }),
      );
      const migratedJarvisLive = readPhoneJarvisVoice();
      expect(['live', 'handsfree']).toContain(migratedJarvisLive.interactionMode);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: originalStorage,
      });
    }
  });

  it('maintains Desktop + Phone parity for Jarvis attachments (attach button, onPaste, preview strip, error state)', () => {
    const desktopPage = read('../modules/jarvis/JarvisPage.tsx');
    const phonePage = read('PhoneJarvis.tsx');
    const desktopCtx = read('../modules/jarvis/JarvisGlobalContext.tsx');
    const outbox = read('phoneJarvisOutbox.ts');

    // Both Desktop and Phone wire Paperclip attach button, hidden file input, onPaste, preview strip, and error state
    for (const src of [desktopPage, phonePage]) {
      expect(src).toMatch(/Paperclip/);
      expect(src).toMatch(/type="file"/);
      expect(src).toMatch(/JARVIS_FILE_INPUT_ACCEPT/);
      expect(src).toMatch(/onPaste=/);
      expect(src).toMatch(/extractFilesFromClipboardData/);
      expect(src).toMatch(/jarvis-attachment-strip/);
      expect(src).toMatch(/jarvis-attachment-error/);
      expect(src).toMatch(/pendingAttachments\.length > 0 \|\| pendingSnapshot/);
    }

    // Desktop supports drag-and-drop with workforce-drop-overlay
    expect(desktopPage).toMatch(/onDragEnter/);
    expect(desktopPage).toMatch(/onDragOver/);
    expect(desktopPage).toMatch(/onDragLeave/);
    expect(desktopPage).toMatch(/onDrop/);
    expect(desktopPage).toMatch(/workforce-drop-overlay/);

    // Phone supports ClipboardPaste button + outbox attachment queueing
    expect(phonePage).toMatch(/ClipboardPaste/);
    expect(phonePage).toMatch(/readJarvisAttachmentFromClipboard/);
    expect(outbox).toMatch(/attachments\?:/);

    // Desktop global context forwards attachments to jarvis.send
    expect(desktopCtx).toMatch(/toJarvisAttachmentPayloads/);
  });
});
