import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const phoneLocation = vi.hoisted(() => ({
  isPhoneLocation: vi.fn(() => false),
  isPhoneSurfaceDocument: vi.fn(() => false),
}));

vi.mock('../phone/phoneLocation', () => phoneLocation);

import { clearPhoneFlash, usePhoneFlash } from './phoneFlash';
import { clearStatus, flashStatus, useStatusBar } from './statusBar';

describe('flashStatus phone redirect', () => {
  beforeEach(() => {
    phoneLocation.isPhoneLocation.mockReturnValue(false);
    phoneLocation.isPhoneSurfaceDocument.mockReturnValue(false);
    clearStatus();
    clearPhoneFlash();
  });

  afterEach(() => {
    clearStatus();
    clearPhoneFlash();
  });

  it('keeps desktop flashes on the StatusBar store', () => {
    flashStatus('Desktop ready.', 'success', 0);
    expect(useStatusBar.getState().message).toBe('Desktop ready.');
    expect(usePhoneFlash.getState().message).toBeNull();
  });

  it('routes /#/phone flashes to the yellow phone toast store', () => {
    phoneLocation.isPhoneLocation.mockReturnValue(true);
    flashStatus('Attached screenshot.png.', 'success', 0);
    expect(usePhoneFlash.getState().message).toBe('Attached screenshot.png.');
    expect(usePhoneFlash.getState().tone).toBe('success');
    expect(useStatusBar.getState().message).toBeNull();
  });

  it('routes phone-surface flashes to the yellow phone toast store', () => {
    phoneLocation.isPhoneSurfaceDocument.mockReturnValue(true);
    flashStatus('Assignment recorded.', 'success', 0);
    expect(usePhoneFlash.getState().message).toBe('Assignment recorded.');
    expect(useStatusBar.getState().message).toBeNull();
  });
});
