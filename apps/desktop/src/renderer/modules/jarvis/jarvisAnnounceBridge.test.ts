import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getDesktopJarvisAnnounceController,
  registerDesktopJarvisAnnounceController,
  subscribeJarvisAnnounceController,
  type JarvisAnnounceController,
} from './jarvisAnnounceBridge';
import { createInitialJarvisVoiceSnapshot } from './jarvisVoiceController';
import { DEFAULT_JARVIS_VOICE } from '@mmg/domain/jarvis/voice';

function fakeController(): JarvisAnnounceController {
  return {
    getSnapshot: () =>
      createInitialJarvisVoiceSnapshot({
        ...DEFAULT_JARVIS_VOICE,
        interactionMode: 'live',
      }),
    subscribe: () => () => undefined,
    speakAnnouncement: async () => true,
  };
}

describe('jarvisAnnounceBridge', () => {
  afterEach(() => {
    registerDesktopJarvisAnnounceController(null);
  });

  it('notifies subscribers when a controller registers after listeners attached (Phone late bind)', () => {
    const seen: Array<JarvisAnnounceController | null> = [];
    const unsub = subscribeJarvisAnnounceController(() => {
      seen.push(getDesktopJarvisAnnounceController());
    });

    expect(getDesktopJarvisAnnounceController()).toBeNull();
    const controller = fakeController();
    registerDesktopJarvisAnnounceController(controller);
    expect(seen.at(-1)).toBe(controller);

    registerDesktopJarvisAnnounceController(null);
    expect(seen.at(-1)).toBeNull();
    unsub();
  });

  it('late registration still delivers to a listener that bound first', () => {
    const onBind = vi.fn();
    const unsub = subscribeJarvisAnnounceController(onBind);
    expect(onBind).not.toHaveBeenCalled();
    registerDesktopJarvisAnnounceController(fakeController());
    expect(onBind).toHaveBeenCalledTimes(1);
    unsub();
  });
});
