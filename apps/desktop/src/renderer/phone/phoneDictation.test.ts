import { describe, expect, it } from 'vitest';
import {
  appendDictationFinals,
  DICTATION_SETTLE_MS,
  PHONE_DICTATION_MIC_DENIED,
  PHONE_DICTATION_STARTING_HINT,
  phoneDictationStartingHint,
  readMicrophonePermissionState,
} from './phoneDictation';

describe('phoneDictation', () => {
  it('appends finals with a single separating space', () => {
    expect(appendDictationFinals('', ['Hello'])).toBe('Hello');
    expect(appendDictationFinals('Hello', ['there'])).toBe('Hello there');
    expect(appendDictationFinals('Hello ', ['there'])).toBe('Hello there');
  });

  it('mic-denied copy points at BCC Phone Permissions and shell rebuild', () => {
    expect(PHONE_DICTATION_MIC_DENIED).toMatch(/Settings → Apps → BCC Phone → Permissions → Microphone/);
    expect(PHONE_DICTATION_MIC_DENIED).toMatch(/shell APK/i);
  });

  it('starting / countdown hints tell the user to wait before Listening', () => {
    expect(PHONE_DICTATION_STARTING_HINT).toMatch(/do not speak/i);
    expect(phoneDictationStartingHint('arming')).toMatch(/do not speak/i);
    expect(phoneDictationStartingHint('countdown', 2)).toMatch(/speak in 2/i);
    expect(phoneDictationStartingHint('listening')).toMatch(/^Listening/);
    expect(DICTATION_SETTLE_MS).toBeGreaterThanOrEqual(1500);
  });

  it('readMicrophonePermissionState maps Permissions API states', async () => {
    expect(await readMicrophonePermissionState(undefined)).toBe('unknown');
    expect(
      await readMicrophonePermissionState({
        query: async () => ({ state: 'granted' }) as PermissionStatus,
      }),
    ).toBe('granted');
    expect(
      await readMicrophonePermissionState({
        query: async () => ({ state: 'denied' }) as PermissionStatus,
      }),
    ).toBe('denied');
    expect(
      await readMicrophonePermissionState({
        query: async () => {
          throw new Error('unsupported');
        },
      }),
    ).toBe('unknown');
  });
});
