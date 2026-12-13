import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  jarvisVoiceSessionWantsKeepAwake,
  phoneJarvisKeepAwakeBridgeAvailable,
  setPhoneJarvisVoiceKeepAwake,
  syncPhoneJarvisVoiceKeepAwake,
} from './phoneJarvisKeepAwake';

type ShellGlobals = {
  BccPhoneShell?: {
    hasJarvisVoiceKeepAwake?: () => boolean;
    setJarvisVoiceKeepAwake?: (active: boolean) => void;
    isJarvisVoiceKeepAwake?: () => boolean;
  };
};

describe('phoneJarvisKeepAwake', () => {
  afterEach(() => {
    delete (globalThis as ShellGlobals).BccPhoneShell;
  });

  it('wants keep-awake for Hands-Free / Live sessions and mid-turn phases', () => {
    expect(
      jarvisVoiceSessionWantsKeepAwake({
        handsFreeActive: true,
        liveConnected: false,
        phase: 'listening',
      }),
    ).toBe(true);
    expect(
      jarvisVoiceSessionWantsKeepAwake({
        handsFreeActive: false,
        liveConnected: true,
        phase: 'live',
      }),
    ).toBe(true);
    expect(
      jarvisVoiceSessionWantsKeepAwake({
        handsFreeActive: false,
        liveConnected: false,
        phase: 'connecting',
      }),
    ).toBe(true);
    expect(
      jarvisVoiceSessionWantsKeepAwake({
        handsFreeActive: false,
        liveConnected: false,
        phase: 'speaking',
      }),
    ).toBe(true);
    expect(
      jarvisVoiceSessionWantsKeepAwake({
        handsFreeActive: false,
        liveConnected: false,
        phase: 'idle',
      }),
    ).toBe(false);
    expect(
      jarvisVoiceSessionWantsKeepAwake({
        handsFreeActive: false,
        liveConnected: false,
        phase: 'error',
      }),
    ).toBe(false);
  });

  it('detects the shell bridge and applies / clears keep-awake', () => {
    expect(phoneJarvisKeepAwakeBridgeAvailable()).toBe(false);
    expect(setPhoneJarvisVoiceKeepAwake(true)).toBe(false);

    const setJarvisVoiceKeepAwake = vi.fn();
    (globalThis as ShellGlobals).BccPhoneShell = {
      hasJarvisVoiceKeepAwake: () => true,
      setJarvisVoiceKeepAwake,
    };

    expect(phoneJarvisKeepAwakeBridgeAvailable()).toBe(true);
    expect(setPhoneJarvisVoiceKeepAwake(true)).toBe(true);
    expect(setJarvisVoiceKeepAwake).toHaveBeenCalledWith(true);
    expect(setPhoneJarvisVoiceKeepAwake(false)).toBe(true);
    expect(setJarvisVoiceKeepAwake).toHaveBeenCalledWith(false);

    setJarvisVoiceKeepAwake.mockClear();
    expect(
      syncPhoneJarvisVoiceKeepAwake({
        handsFreeActive: true,
        liveConnected: false,
        phase: 'listening',
      }),
    ).toBe(true);
    expect(setJarvisVoiceKeepAwake).toHaveBeenCalledWith(true);

    setJarvisVoiceKeepAwake.mockClear();
    expect(
      syncPhoneJarvisVoiceKeepAwake({
        handsFreeActive: false,
        liveConnected: false,
        phase: 'idle',
      }),
    ).toBe(true);
    expect(setJarvisVoiceKeepAwake).toHaveBeenCalledWith(false);
  });

  it('treats missing hasJarvisVoiceKeepAwake as unsupported (old APK)', () => {
    (globalThis as ShellGlobals).BccPhoneShell = {
      setJarvisVoiceKeepAwake: vi.fn(),
    };
    expect(phoneJarvisKeepAwakeBridgeAvailable()).toBe(false);
    expect(setPhoneJarvisVoiceKeepAwake(true)).toBe(false);
  });
});
