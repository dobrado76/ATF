import { describe, expect, it } from 'vitest';
import {
  JARVIS_AUTO_SCREEN_CAPTURE_COOLDOWN_MS,
  detectScreenReferenceIntent,
  shouldTriggerAutoScreenCapture,
} from './screenReference.js';

describe('detectScreenReferenceIntent', () => {
  it('matches natural screen-pointing phrases regardless of case or punctuation', () => {
    const positives = [
      'look at my screen',
      'Look at the screen, please!',
      'Can you look at this screen?',
      'see my screen',
      'check my screen',
      'check the screen right now',
      'view this screen',
      "what's on my screen",
      'what’s on my screen?',
      'what is on the screen',
      "what's on screen",
      "look what's on my screen",
      'look what’s on my screen',
      'look at what is on my screen',
      'take a screenshot',
      'Please take a screenshot.',
      'screenshot my screen',
      'capture my screen',
      'capture the screen',
      'can you see my screen?',
      'can you see this?',
      'can you see this on screen',
      "can you see what I'm looking at?",
      'can you see what I am looking at',
      'Hey Jarvis, can you see what I’m looking at right now?',
    ];

    for (const phrase of positives) {
      expect(detectScreenReferenceIntent(phrase), `Expected match for: "${phrase}"`).toBe(true);
    }
  });

  it('rejects casual words and non-screen-pointing phrases', () => {
    const negatives = [
      '',
      '   ',
      'screening call',
      'schedule a screening call tomorrow',
      'screenplay',
      'write a screenplay for our reveal trailer',
      'enable full screen mode',
      'switch to full screen',
      'the screen resolution is 4k',
      'check my tasks',
      'look at the calendar',
      'can you see the calendar',
      'what is on my agenda today',
      'view my open tasks',
    ];

    for (const phrase of negatives) {
      expect(detectScreenReferenceIntent(phrase), `Expected non-match for: "${phrase}"`).toBe(false);
    }
  });
});

describe('shouldTriggerAutoScreenCapture', () => {
  it('returns true when enabled, no pending snapshot, matching text, and outside cooldown', () => {
    expect(
      shouldTriggerAutoScreenCapture({
        text: 'look at my screen',
        enabled: true,
        hasPendingSnapshot: false,
      }),
    ).toBe(true);
  });

  it('returns false when disabled or when a manual snapshot is already attached', () => {
    expect(
      shouldTriggerAutoScreenCapture({
        text: 'look at my screen',
        enabled: false,
        hasPendingSnapshot: false,
      }),
    ).toBe(false);

    expect(
      shouldTriggerAutoScreenCapture({
        text: 'look at my screen',
        enabled: true,
        hasPendingSnapshot: true,
      }),
    ).toBe(false);
  });

  it('enforces cooldown window for Live transcript triggers', () => {
    const t0 = 1_000_000;
    expect(
      shouldTriggerAutoScreenCapture({
        text: 'see my screen',
        enabled: true,
        lastCapturedAtMs: t0,
        nowMs: t0 + 3_000,
        cooldownMs: JARVIS_AUTO_SCREEN_CAPTURE_COOLDOWN_MS,
      }),
    ).toBe(false);

    expect(
      shouldTriggerAutoScreenCapture({
        text: 'see my screen',
        enabled: true,
        lastCapturedAtMs: t0,
        nowMs: t0 + JARVIS_AUTO_SCREEN_CAPTURE_COOLDOWN_MS,
        cooldownMs: JARVIS_AUTO_SCREEN_CAPTURE_COOLDOWN_MS,
      }),
    ).toBe(true);
  });
});
