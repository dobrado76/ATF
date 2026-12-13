import { describe, expect, it } from 'vitest';
import {
  defaultComputerUsePolicy,
  isForbiddenHotkey,
  validateComputerUseAction,
} from './computerUse.js';

describe('Computer Use safety rails', () => {
  it('blocks BOTH browser_playwright and native_desktop actions (including screenshots) until human HITL approval is granted', () => {
    const nativePolicy = defaultComputerUsePolicy('native_desktop', {
      approvedByHuman: false,
      targetWindowTitlePattern: 'Business Control Centre',
    });

    const clickRes = validateComputerUseAction({
      policy: nativePolicy,
      action: { kind: 'click', x: 100, y: 100 },
      stepCount: 0,
      elapsedMs: 1000,
      activeWindowBounds: { x: 0, y: 0, width: 1280, height: 800, title: 'Business Control Centre' },
    });
    expect(clickRes).toMatchObject({ ok: false, code: 'HITL_APPROVAL_REQUIRED' });

    const shotRes = validateComputerUseAction({
      policy: nativePolicy,
      action: { kind: 'screenshot' },
      stepCount: 0,
      elapsedMs: 1000,
    });
    expect(shotRes).toMatchObject({ ok: false, code: 'HITL_APPROVAL_REQUIRED' });

    const unapprovedBrowser = defaultComputerUsePolicy('browser_playwright');
    expect(
      validateComputerUseAction({
        policy: unapprovedBrowser,
        action: { kind: 'navigate', url: 'http://localhost:5173/#/ai' },
        stepCount: 0,
        elapsedMs: 500,
      }),
    ).toMatchObject({ ok: false, code: 'HITL_APPROVAL_REQUIRED' });
  });

  it('enforces target window title and bounds lock on approved native desktop sessions', () => {
    const policy = defaultComputerUsePolicy('native_desktop', {
      approvedByHuman: true,
      targetWindowTitlePattern: 'Business Control Centre',
      requireWindowBoundsLock: true,
    });

    const wrongWindow = validateComputerUseAction({
      policy,
      action: { kind: 'click', x: 200, y: 200 },
      stepCount: 1,
      elapsedMs: 2000,
      activeWindowBounds: { x: 0, y: 0, width: 1280, height: 800, title: 'Windows PowerShell' },
    });
    expect(wrongWindow).toMatchObject({ ok: false, code: 'TARGET_WINDOW_MISMATCH' });

    const outOfBounds = validateComputerUseAction({
      policy,
      action: { kind: 'click', x: 1500, y: 200 },
      stepCount: 1,
      elapsedMs: 2000,
      activeWindowBounds: { x: 0, y: 0, width: 1280, height: 800, title: 'Business Control Centre' },
    });
    expect(outOfBounds).toMatchObject({ ok: false, code: 'OUTSIDE_WINDOW_BOUNDS' });

    const validClick = validateComputerUseAction({
      policy,
      action: { kind: 'click', x: 400, y: 300 },
      stepCount: 1,
      elapsedMs: 2000,
      activeWindowBounds: { x: 0, y: 0, width: 1280, height: 800, title: 'Business Control Centre' },
    });
    expect(validClick).toEqual({ ok: true });
  });

  it('blocks forbidden system hotkeys and respects emergency stop, step limits, and URL allowlist', () => {
    expect(isForbiddenHotkey('Win+L')).toBe(true);
    expect(isForbiddenHotkey('ctrl+alt+del')).toBe(true);
    expect(isForbiddenHotkey('Alt+F4')).toBe(true);
    expect(isForbiddenHotkey('Enter')).toBe(false);

    const browserPolicy = defaultComputerUsePolicy('browser_playwright', { approvedByHuman: true });

    expect(
      validateComputerUseAction({
        policy: browserPolicy,
        action: { kind: 'navigate', url: 'http://localhost:5173/#/ai' },
        stepCount: 0,
        elapsedMs: 500,
      }),
    ).toEqual({ ok: true });

    expect(
      validateComputerUseAction({
        policy: browserPolicy,
        action: { kind: 'navigate', url: 'https://evil.example.com' },
        stepCount: 0,
        elapsedMs: 500,
      }),
    ).toMatchObject({ ok: false, code: 'URL_NOT_ALLOWED' });

    expect(
      validateComputerUseAction({
        policy: browserPolicy,
        action: { kind: 'click', selector: 'button' },
        stepCount: 50,
        elapsedMs: 500,
      }),
    ).toMatchObject({ ok: false, code: 'MAX_STEPS_EXCEEDED' });

    expect(
      validateComputerUseAction({
        policy: browserPolicy,
        action: { kind: 'click', selector: 'button' },
        stepCount: 1,
        elapsedMs: 500,
        emergencyStopped: true,
      }),
    ).toMatchObject({ ok: false, code: 'SESSION_STOPPED' });
  });
});
