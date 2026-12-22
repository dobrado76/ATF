import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_JARVIS_VOICE, applyJarvisInteractionMode } from '@mmg/domain/jarvis/voice';
import { jarvisVoiceCoarseChanged } from './JarvisGlobalContext';
import {
  JarvisVoiceController,
  createInitialJarvisVoiceSnapshot,
  type JarvisVoiceSnapshot,
} from './jarvisVoiceController';

const HERE = path.dirname(fileURLToPath(import.meta.url));

function baseSnap(overrides: Partial<JarvisVoiceSnapshot> = {}): JarvisVoiceSnapshot {
  return {
    ...createInitialJarvisVoiceSnapshot(DEFAULT_JARVIS_VOICE),
    phase: 'listening',
    handsFreeActive: true,
    ...overrides,
  };
}

describe('jarvisVoiceCoarseChanged', () => {
  it('ignores audioLevel and interimTranscript meter ticks', () => {
    const a = baseSnap({ audioLevel: 0.1, interimTranscript: 'hel' });
    const b = baseSnap({ audioLevel: 0.9, interimTranscript: 'hello there' });
    expect(jarvisVoiceCoarseChanged(a, b)).toBe(false);
  });

  it('detects phase / flag changes that AppShell cares about', () => {
    const a = baseSnap({ phase: 'listening' });
    const b = baseSnap({ phase: 'thinking', audioLevel: 0 });
    expect(jarvisVoiceCoarseChanged(a, b)).toBe(true);
  });
});

describe('Jarvis voice meter isolation from AppShell', () => {
  it('AppShell never subscribes to the full Jarvis voice context; Provider nests a separate meter context', () => {
    const shellSource = fs.readFileSync(path.resolve(HERE, '../../components/AppShell.tsx'), 'utf8');
    const contextSource = fs.readFileSync(path.resolve(HERE, './JarvisGlobalContext.tsx'), 'utf8');

    // Jarvis chrome was removed from the desktop shell; if it returns it must use the coarse chrome hook.
    if (shellSource.includes('JarvisGlobalContext')) {
      expect(shellSource).toContain('useOptionalJarvisShellChrome');
    }
    expect(shellSource).not.toContain('useOptionalJarvisGlobal');
    expect(shellSource).not.toContain('useJarvisGlobal');
    expect(shellSource).not.toContain('voiceSnap');

    expect(contextSource).toContain('JarvisVoiceMeterContext');
    expect(contextSource).toContain('JarvisShellChromeContext');
    expect(contextSource).toContain('jarvisVoiceCoarseChanged');
    expect(contextSource).toContain('useOptionalJarvisShellChrome');
    expect(contextSource).toContain('setMeterVoiceSnap');
    expect(contextSource).toContain('setCoarseVoiceSnap');
    // Outer global value must depend on coarse snap, not every meter tick.
    expect(contextSource).toMatch(/voiceSnap:\s*coarseVoiceSnap/);
    expect(contextSource).toMatch(/JarvisShellChromeContext\.Provider/);
  });

  it('coarse subscribe path keeps previous identity when only audioLevel changes', () => {
    const prev = baseSnap({ audioLevel: 0.2 });
    const next = baseSnap({ audioLevel: 0.95 });
    // Mirrors Provider: setCoarseVoiceSnap((prev) => coarseChanged ? snap : prev)
    const kept = jarvisVoiceCoarseChanged(prev, next) ? next : prev;
    expect(kept).toBe(prev);
  });
});

describe('JarvisVoiceController audioLevel rAF batching', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('coalesces rapid audioLevel emits to one listener notification per frame', async () => {
    vi.stubGlobal(
      'requestAnimationFrame',
      (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 0) as unknown as number,
    );
    vi.stubGlobal('cancelAnimationFrame', (id: number) => {
      clearTimeout(id as unknown as ReturnType<typeof setTimeout>);
    });

    const snaps: JarvisVoiceSnapshot[] = [];
    let onLevel: ((level: number) => void) | null = null;
    const controller = new JarvisVoiceController(
      applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree'),
      {
        echoResumeDelayMs: 0,
        startCapture: (_settings, callbacks) => {
          onLevel = callbacks.onLevel;
          return { stop: () => undefined };
        },
        transcribe: async () => ({ ok: true, text: '' }),
        sendTurn: async () => ({ ok: true, reply: '' }),
        speak: async () => {},
        stopSpeaking: () => {},
      },
    );
    controller.subscribe((snap) => snaps.push(snap));
    controller.primaryClick();
    expect(onLevel).toBeTypeOf('function');

    const beforeLevels = snaps.length;
    onLevel!(0.1);
    onLevel!(0.4);
    onLevel!(0.7);

    await vi.waitFor(() => {
      expect(controller.getSnapshot().audioLevel).toBe(0.7);
    });

    const levelUpdates = snaps.slice(beforeLevels).filter((s) => s.audioLevel > 0);
    expect(levelUpdates.length).toBe(1);
    expect(levelUpdates[0]?.audioLevel).toBe(0.7);

    controller.dispose();
  });
});
