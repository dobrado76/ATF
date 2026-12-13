import { afterEach, describe, expect, it } from 'vitest';
import {
  capsLockHoldMonitorSupported,
  injectRawInputCapsLockForTests,
  isDictationAppSubkey,
  parseRawKeyboardCapsLock,
  pollCapsLockOnceForTests,
  readCapsLockState,
  resetCapsLockHoldMonitorForTests,
  setCapsLockGateMode,
  setCapsLockHoldWatch,
  setCapsLockMonitorTestHooksForTests,
  type CapsLockStatePayload,
} from './capsLockHoldMonitor.js';

function makeRawKeyboardBuffer(opts: {
  dwType?: number;
  makeCode: number;
  flags: number;
  vKey?: number;
}): Buffer {
  const headerSize = process.arch === 'ia32' ? 16 : 24;
  const buf = Buffer.alloc(headerSize + 16);
  buf.writeUInt32LE(opts.dwType ?? 1, 0); // RIM_TYPEKEYBOARD = 1
  buf.writeUInt32LE(buf.length, 4);
  buf.writeUInt16LE(opts.makeCode, headerSize);
  buf.writeUInt16LE(opts.flags, headerSize + 2);
  buf.writeUInt16LE(opts.vKey ?? 0, headerSize + 6);
  return buf;
}

describe('capsLockHoldMonitor', () => {
  afterEach(() => {
    resetCapsLockHoldMonitorForTests();
  });

  it('reports platform support and accepts enable/disable without throwing', () => {
    const supported = capsLockHoldMonitorSupported();
    expect(typeof supported).toBe('boolean');
    if (process.platform === 'win32') {
      expect(supported).toBe(true);
    } else {
      expect(supported).toBe(false);
    }

    expect(setCapsLockHoldWatch(true)).toEqual({ ok: true, supported });
    expect(setCapsLockHoldWatch(false)).toEqual({ ok: true, supported });
  });

  it('reads both physical hold (GetAsyncKeyState & 0x8000) and toggle/lock (GetKeyState & 0x0001) and evaluates hold_or_toggle default', () => {
    let asyncState = 0;
    let keyState = 0;
    const emitted: CapsLockStatePayload[] = [];

    setCapsLockMonitorTestHooksForTests({
      user32: {
        GetAsyncKeyState: () => asyncState,
        GetKeyState: () => keyState,
      },
      dictationAppActive: () => false,
      broadcast: (payload) => emitted.push(payload),
    });

    // Initial idle state
    expect(setCapsLockHoldWatch(true)).toEqual({ ok: true, supported: true });
    expect(emitted[emitted.length - 1]).toEqual({
      held: false,
      toggled: false,
      active: false,
      dictationAppActive: false,
    });

    // Physical hold only (0x8000)
    asyncState = 0x8000;
    keyState = 0x0000;
    pollCapsLockOnceForTests();
    expect(emitted[emitted.length - 1]).toEqual({
      held: true,
      toggled: false,
      active: true,
      dictationAppActive: false,
    });

    // Toggle/lock ON without physical hold (0x0001)
    asyncState = 0x0000;
    keyState = 0x0001;
    pollCapsLockOnceForTests();
    expect(emitted[emitted.length - 1]).toEqual({
      held: false,
      toggled: true,
      active: true,
      dictationAppActive: false,
    });

    // Both held and toggled
    asyncState = 0x8001;
    keyState = 0x0001;
    pollCapsLockOnceForTests();
    expect(emitted[emitted.length - 1]).toEqual({
      held: true,
      toggled: true,
      active: true,
      dictationAppActive: false,
    });

    // Both cleared
    asyncState = 0x0000;
    keyState = 0x0000;
    pollCapsLockOnceForTests();
    expect(emitted[emitted.length - 1]).toEqual({
      held: false,
      toggled: false,
      active: false,
      dictationAppActive: false,
    });

    setCapsLockHoldWatch(false);
  });

  it('respects hold_only and toggle_only gate modes and re-emits when mode changes while watching', () => {
    let asyncState = 0x0000;
    let keyState = 0x0001; // Caps Lock toggled ON, not physically held
    const emitted: CapsLockStatePayload[] = [];

    setCapsLockMonitorTestHooksForTests({
      user32: {
        GetAsyncKeyState: () => asyncState,
        GetKeyState: () => keyState,
      },
      dictationAppActive: () => false,
      broadcast: (payload) => emitted.push(payload),
    });

    // hold_only ignores toggle ON
    expect(readCapsLockState('hold_only')).toEqual({
      held: false,
      toggled: true,
      active: false,
      dictationAppActive: false,
    });
    // toggle_only activates on toggle ON
    expect(readCapsLockState('toggle_only')).toEqual({
      held: false,
      toggled: true,
      active: true,
      dictationAppActive: false,
    });

    setCapsLockHoldWatch(true, 'hold_only');
    expect(emitted[emitted.length - 1]).toEqual({
      held: false,
      toggled: true,
      active: false,
      dictationAppActive: false,
    });

    // Switching mode to toggle_only immediately recomputes active: true
    setCapsLockGateMode('toggle_only');
    expect(emitted[emitted.length - 1]).toEqual({
      held: false,
      toggled: true,
      active: true,
      dictationAppActive: false,
    });

    // Switching to hold physically while toggled OFF
    asyncState = 0x8000;
    keyState = 0x0000;
    pollCapsLockOnceForTests();
    expect(emitted[emitted.length - 1]).toEqual({
      held: true,
      toggled: false,
      active: false,
      dictationAppActive: false,
    });

    // Switching back to hold_or_toggle activates immediately
    setCapsLockGateMode('hold_or_toggle');
    expect(emitted[emitted.length - 1]).toEqual({
      held: true,
      toggled: false,
      active: true,
      dictationAppActive: false,
    });

    setCapsLockHoldWatch(false);
  });

  it('Raw Input HID scancode 0x3A triggers held/active immediately even when GetAsyncKeyState and GetKeyState return 0 (Wispr Flow WH_KEYBOARD_LL suppression)', () => {
    const emitted: CapsLockStatePayload[] = [];

    setCapsLockMonitorTestHooksForTests({
      user32: {
        // Simulate Wispr Flow swallowing VK_CAPITAL via WH_KEYBOARD_LL
        GetAsyncKeyState: () => 0,
        GetKeyState: () => 0,
      },
      dictationAppActive: () => false,
      broadcast: (payload) => emitted.push(payload),
    });

    setCapsLockHoldWatch(true, 'hold_or_toggle');
    expect(emitted[emitted.length - 1]).toEqual({
      held: false,
      toggled: false,
      active: false,
      dictationAppActive: false,
    });

    // Non-Caps-Lock scancode (e.g. 'A' = 0x1E) is ignored
    const keyABuf = makeRawKeyboardBuffer({ makeCode: 0x1e, flags: 0, vKey: 0x41 });
    expect(parseRawKeyboardCapsLock(keyABuf)).toBeNull();
    injectRawInputCapsLockForTests(keyABuf);
    expect(emitted).toHaveLength(1);

    // Physical Caps Lock MAKE (scancode 0x3A, flags 0 = RI_KEY_MAKE, vKey 0x14)
    const capsDownBuf = makeRawKeyboardBuffer({ makeCode: 0x3a, flags: 0x0000, vKey: 0x14 });
    expect(parseRawKeyboardCapsLock(capsDownBuf)).toBe(true);
    injectRawInputCapsLockForTests(capsDownBuf);
    expect(emitted[emitted.length - 1]).toEqual({
      held: true,
      toggled: false,
      active: true,
      dictationAppActive: false,
    });

    // Physical Caps Lock BREAK (scancode 0x3A, flags 0x0001 = RI_KEY_BREAK)
    const capsUpBuf = makeRawKeyboardBuffer({ makeCode: 0x3a, flags: 0x0001, vKey: 0x14 });
    expect(parseRawKeyboardCapsLock(capsUpBuf)).toBe(false);
    injectRawInputCapsLockForTests(capsUpBuf);
    expect(emitted[emitted.length - 1]).toEqual({
      held: false,
      toggled: false,
      active: false,
      dictationAppActive: false,
    });

    setCapsLockHoldWatch(false);
  });

  it('dictationAppActive triggers active gate even when Caps Lock is neither held nor toggled (Wispr Flow hands-free mic capture)', () => {
    let dictationActive = false;
    const emitted: CapsLockStatePayload[] = [];

    setCapsLockMonitorTestHooksForTests({
      user32: {
        GetAsyncKeyState: () => 0,
        GetKeyState: () => 0,
      },
      dictationAppActive: () => dictationActive,
      broadcast: (payload) => emitted.push(payload),
    });

    setCapsLockHoldWatch(true, 'hold_only');
    expect(emitted[emitted.length - 1]).toEqual({
      held: false,
      toggled: false,
      active: false,
      dictationAppActive: false,
    });

    // Wispr Flow acquires microphone in hands-free mode
    dictationActive = true;
    pollCapsLockOnceForTests();
    expect(emitted[emitted.length - 1]).toEqual({
      held: false,
      toggled: false,
      active: true,
      dictationAppActive: true,
    });

    // Re-enabling watch immediately re-emits current state so renderer never misses initial state
    const countBefore = emitted.length;
    setCapsLockHoldWatch(true, 'hold_only');
    expect(emitted.length).toBe(countBefore + 1);
    expect(emitted[emitted.length - 1]?.dictationAppActive).toBe(true);

    // Wispr Flow releases microphone
    dictationActive = false;
    pollCapsLockOnceForTests();
    expect(emitted[emitted.length - 1]).toEqual({
      held: false,
      toggled: false,
      active: false,
      dictationAppActive: false,
    });

    setCapsLockHoldWatch(false);
    setCapsLockHoldWatch(false);
  });

  it('isDictationAppSubkey matches Wispr Flow / WhisperFlow / Flow.exe without false positives', () => {
    expect(
      isDictationAppSubkey('C:#Users#owner#AppData#Local#WisprFlow#Wispr Flow.exe'),
    ).toBe(true);
    expect(
      isDictationAppSubkey('C:#Users#owner#AppData#Local#Programs#WhisperFlow#WhisperFlow.exe'),
    ).toBe(true);
    expect(isDictationAppSubkey('C:#Users#owner#AppData#Local#Flow#Flow.exe')).toBe(true);
    expect(isDictationAppSubkey('C:#Program Files#Google#Chrome#Application#chrome.exe')).toBe(
      false,
    );
    expect(isDictationAppSubkey('C:#Apps#Workflow#workflow.exe')).toBe(false);
    expect(isDictationAppSubkey('C:#Apps#CustomDictate#dictate.exe', ['customdictate'])).toBe(
      true,
    );
  });
});
