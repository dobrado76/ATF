import { describe, expect, it } from 'vitest';
import { createInitialJarvisVoiceSnapshot } from './jarvisVoiceController';
import {
  JARVIS_NOTIFICATION_ANNOUNCE_SETTLE_MS,
  isJarvisFreeForNotificationAnnounce,
  isJarvisRawIdleForNotificationAnnounce,
  msUntilNotificationAnnounceSettle,
  planNotificationAnnounce,
  selectNotificationAnnounce,
} from './jarvisNotificationAnnounce';
import { DEFAULT_JARVIS_VOICE } from '@mmg/domain/jarvis/voice';
import type { AppNotification } from '../../state/notifications';

function snap(patch: Partial<ReturnType<typeof createInitialJarvisVoiceSnapshot>>) {
  return { ...createInitialJarvisVoiceSnapshot(DEFAULT_JARVIS_VOICE), ...patch };
}

function note(id: string, message: string, read = false): AppNotification {
  return {
    id,
    tone: 'info',
    message,
    createdAt: Date.now(),
    read,
  };
}

describe('Jarvis notification announce-when-idle', () => {
  it('is free only when Live/HF is on, phase is not busy, and settle has elapsed', () => {
    expect(
      isJarvisFreeForNotificationAnnounce(
        snap({ liveConnected: true, phase: 'live', interimTranscript: '' }),
        { msSinceBecameFree: JARVIS_NOTIFICATION_ANNOUNCE_SETTLE_MS, settleMs: JARVIS_NOTIFICATION_ANNOUNCE_SETTLE_MS },
      ),
    ).toBe(true);

    expect(
      isJarvisFreeForNotificationAnnounce(
        snap({ handsFreeActive: true, phase: 'listening', interimTranscript: '' }),
        { msSinceBecameFree: JARVIS_NOTIFICATION_ANNOUNCE_SETTLE_MS },
      ),
    ).toBe(true);

    expect(
      isJarvisFreeForNotificationAnnounce(
        snap({ liveConnected: true, phase: 'speaking' }),
        { msSinceBecameFree: 10_000, settleMs: 0 },
      ),
    ).toBe(false);

    expect(
      isJarvisFreeForNotificationAnnounce(
        snap({ liveConnected: true, phase: 'listening', interimTranscript: '' }),
        { settleMs: 0 },
      ),
    ).toBe(false);

    expect(
      isJarvisFreeForNotificationAnnounce(
        snap({ liveConnected: true, phase: 'live', interimTranscript: 'hello' }),
        { settleMs: 0 },
      ),
    ).toBe(false);

    expect(
      isJarvisFreeForNotificationAnnounce(
        snap({ liveConnected: true, phase: 'thinking' }),
        { settleMs: 0 },
      ),
    ).toBe(false);

    expect(
      isJarvisFreeForNotificationAnnounce(
        snap({ liveConnected: false, handsFreeActive: false, phase: 'idle' }),
        { settleMs: 0 },
      ),
    ).toBe(false);
  });

  it('refuses while announcing, Live remote speaking, or still inside settle window', () => {
    const idleLive = snap({ liveConnected: true, phase: 'live', interimTranscript: '' });

    expect(
      isJarvisRawIdleForNotificationAnnounce(idleLive, { announcing: true }),
    ).toBe(false);

    expect(
      isJarvisRawIdleForNotificationAnnounce(idleLive, { liveRemoteSpeaking: true }),
    ).toBe(false);

    expect(
      isJarvisFreeForNotificationAnnounce(idleLive, {
        msSinceBecameFree: JARVIS_NOTIFICATION_ANNOUNCE_SETTLE_MS - 1,
      }),
    ).toBe(false);

    expect(
      isJarvisFreeForNotificationAnnounce(idleLive, {
        msSinceBecameFree: null,
      }),
    ).toBe(false);

    expect(msUntilNotificationAnnounceSettle(null)).toBe(JARVIS_NOTIFICATION_ANNOUNCE_SETTLE_MS);
    expect(msUntilNotificationAnnounceSettle(0)).toBe(JARVIS_NOTIFICATION_ANNOUNCE_SETTLE_MS);
    expect(msUntilNotificationAnnounceSettle(JARVIS_NOTIFICATION_ANNOUNCE_SETTLE_MS)).toBe(0);
  });

  it('queues (select null) while busy, then plans when free after settle', () => {
    const items = [
      note('n1', 'Waiting for you: “Ship toast” is ready to Verify.'),
      note('n2', 'Waiting for you: “Fix phone” is ready to Verify.'),
      note('n3', 'Old', true),
    ];

    const plan = planNotificationAnnounce(items);
    expect(plan?.ids).toEqual(['n1', 'n2']);
    expect(plan?.text).toContain('Ship toast');
    expect(plan?.text).toMatch(/1 more notification/);

    expect(
      selectNotificationAnnounce({
        voiceAnnounceEnabled: true,
        snapshot: snap({ liveConnected: true, phase: 'speaking' }),
        items,
        settleMs: 0,
      }),
    ).toBeNull();

    expect(
      selectNotificationAnnounce({
        voiceAnnounceEnabled: true,
        snapshot: snap({ liveConnected: true, phase: 'listening', interimTranscript: 'hi' }),
        items,
        settleMs: 0,
      }),
    ).toBeNull();

    expect(
      selectNotificationAnnounce({
        voiceAnnounceEnabled: true,
        snapshot: snap({ liveConnected: true, phase: 'live' }),
        items,
        liveRemoteSpeaking: true,
        settleMs: 0,
      }),
    ).toBeNull();

    expect(
      selectNotificationAnnounce({
        voiceAnnounceEnabled: true,
        snapshot: snap({ liveConnected: true, phase: 'live' }),
        items,
        msSinceBecameFree: 50,
      }),
    ).toBeNull();

    expect(
      selectNotificationAnnounce({
        voiceAnnounceEnabled: true,
        snapshot: snap({ liveConnected: true, phase: 'live' }),
        items,
        msSinceBecameFree: JARVIS_NOTIFICATION_ANNOUNCE_SETTLE_MS,
      })?.ids,
    ).toEqual(['n1', 'n2']);

    expect(
      selectNotificationAnnounce({
        voiceAnnounceEnabled: false,
        snapshot: snap({ liveConnected: true, phase: 'live' }),
        items,
        settleMs: 0,
      }),
    ).toBeNull();
  });
});
