import { describe, expect, it } from 'vitest';
import { createGeminiSilenceGate } from './jarvisVoiceSession';

describe('createGeminiSilenceGate', () => {
  it('sends 0 audio frames during prolonged silence or ambient room hum ($0 tokens)', () => {
    const gate = createGeminiSilenceGate<number>({
      onsetRms: 0.012,
      sustainRms: 0.006,
      onsetFrames: 2,
      hangoverMs: 1000,
      preRollFrames: 2,
    });

    let totalSent = 0;
    let streamEnds = 0;
    for (let i = 0; i < 500; i++) {
      // Simulate quiet room + subtle PC fan hum (0.000..0.008 RMS)
      const rms = i % 5 === 0 ? 0.008 : 0.002;
      const action = gate.push(rms, i, i * 85);
      totalSent += action.sendFrames.length;
      if (action.sendStreamEnd) streamEnds += 1;
    }

    expect(totalSent).toBe(0);
    expect(streamEnds).toBe(0);
  });

  it('rejects isolated single-frame keyboard clicks without opening the stream', () => {
    const gate = createGeminiSilenceGate<number>({
      onsetRms: 0.012,
      sustainRms: 0.006,
      onsetFrames: 2,
      hangoverMs: 1000,
      preRollFrames: 2,
    });

    let totalSent = 0;
    for (let i = 0; i < 60; i++) {
      // Single click every 10 frames (85ms) surrounded by silence
      const rms = i % 10 === 5 ? 0.04 : 0.001;
      const action = gate.push(rms, i, i * 85);
      totalSent += action.sendFrames.length;
    }

    expect(totalSent).toBe(0);
  });

  it('streams pre-roll + speech frames when talking, closes cleanly after hangover, then sends 0 frames', () => {
    const gate = createGeminiSilenceGate<number>({
      onsetRms: 0.012,
      sustainRms: 0.006,
      onsetFrames: 2,
      hangoverMs: 1000,
      preRollFrames: 2,
    });

    // 5 silent frames before speaking
    for (let i = 0; i < 5; i++) {
      expect(gate.push(0.001, i, i * 100).sendFrames).toEqual([]);
    }

    // Frame 5: first voiced frame (buffers while waiting for 2nd consecutive frame)
    expect(gate.push(0.03, 5, 500).sendFrames).toEqual([]);

    // Frame 6: second voiced frame -> opens gate with pre-roll + both voiced frames!
    const open = gate.push(0.035, 6, 600);
    expect(open.sendFrames).toEqual([3, 4, 5, 6]);
    expect(open.sendStreamEnd).toBe(false);

    // Frame 7: softer continuation (0.008 >= sustainRms 0.006) stays open
    expect(gate.push(0.008, 7, 700).sendFrames).toEqual([7]);

    // Silence during hangover (<= 1000ms after lastSpeechAt=700)
    expect(gate.push(0.001, 8, 1200).sendFrames).toEqual([8]);
    expect(gate.push(0.001, 9, 1700).sendFrames).toEqual([9]);

    // Past hangover (> 1000ms after 700) -> emits audioStreamEnd once, 0 audio frames
    const closed = gate.push(0.001, 10, 1800);
    expect(closed.sendFrames).toEqual([]);
    expect(closed.sendStreamEnd).toBe(true);

    // Next 200 silent frames -> 0 frames sent, 0 streamEnds
    let afterSent = 0;
    let afterEnds = 0;
    for (let i = 11; i < 211; i++) {
      const a = gate.push(0.002, i, i * 100);
      afterSent += a.sendFrames.length;
      if (a.sendStreamEnd) afterEnds += 1;
    }
    expect(afterSent).toBe(0);
    expect(afterEnds).toBe(0);
  });
});
