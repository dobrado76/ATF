/**
 * Windows Caps Lock hold + toggle/lock + external dictation mic-capture detection
 * for Wispr Flow / WhisperFlow coexistence with Jarvis.
 *
 * Uses existing koffi → user32 + advapi32:
 *  1. Raw Input HID (`RegisterRawInputDevices` with `RIDEV_INPUTSINK` + `WM_INPUT` + `GetRawInputData`)
 *     watching physical scancode `0x3A` / `VK_CAPITAL` (`RI_KEY_MAKE` / `RI_KEY_BREAK`).
 *     Bypasses `WH_KEYBOARD_LL` hooks (such as Wispr Flow swallowing `VK_CAPITAL`) with ~0 ms latency,
 *     even when BCC is unfocused.
 *  2. External dictation mic-capture detection via Windows CapabilityAccessManager registry
 *     (`HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone\NonPackaged\*`)
 *     checking `LastUsedTimeStart > 0 && LastUsedTimeStop === 0` for known dictation apps
 *     (Wispr Flow, WhisperFlow, Flow.exe) so hands-free double-tap dictation also pauses Jarvis.
 *  3. Baseline `GetAsyncKeyState(VK_CAPITAL) & 0x8000` (physical hold) and
 *     `GetKeyState(VK_CAPITAL) & 0x0001` (toggle/lock LED state) on a 20 ms fallback poll
 *     (only while a Jarvis voice session is active).
 *
 * Does not synthesize Caps Lock key events or flip the Caps Lock LED.
 * Soft-fails off win32 / load errors. Non-Windows callers stay on focused key events only.
 */
import { BrowserWindow } from 'electron';
import koffi from 'koffi';
import {
  isCapsLockGateActive,
  normaliseCapsLockGateMode,
  type JarvisCapsLockGateMode,
} from '@mmg/domain/jarvis/voice';
import { IPC } from '../../shared/contracts.js';

const VK_CAPITAL = 0x14;
const SCANCODE_CAPS_LOCK = 0x3a;
const POLL_MS = 20;
const DICTATION_POLL_MS = 100;

// Win32 Raw Input constants
const WM_INPUT = 0x00ff;
const HID_USAGE_PAGE_GENERIC = 0x01;
const HID_USAGE_GENERIC_KEYBOARD = 0x06;
const RIDEV_REMOVE = 0x00000001;
const RIDEV_INPUTSINK = 0x00000100;
const RID_INPUT = 0x10000003;
const RIM_TYPEKEYBOARD = 1;
const RI_KEY_BREAK = 0x0001;
const RI_KEY_E0 = 0x0002;
const RI_KEY_E1 = 0x0004;

const IS_64_BIT = process.arch !== 'ia32';
const RAWINPUTHEADER_SIZE = IS_64_BIT ? 24 : 16;
const RAWINPUTDEVICE_SIZE = IS_64_BIT ? 16 : 12;
const RAWKEYBOARD_SIZE = 16;

// Win32 Registry constants (advapi32)
const HKEY_CURRENT_USER = IS_64_BIT ? 0xffffffff80000001n : 0x80000001n;
const KEY_QUERY_VALUE = 0x0001;
const KEY_ENUMERATE_SUB_KEYS = 0x0008;
const ERROR_SUCCESS = 0;
const REG_QWORD = 11;
const MIC_NONPACKAGED_SUBKEY =
  'SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone\\NonPackaged';

export type CapsLockStatePayload = {
  held: boolean;
  toggled: boolean;
  active: boolean;
  dictationAppActive: boolean;
};

export type CapsLockUser32Api = {
  GetAsyncKeyState: (vKey: number) => number;
  GetKeyState: (vKey: number) => number;
  RegisterRawInputDevices?: (
    pRawInputDevices: Buffer,
    uiNumDevices: number,
    cbSize: number,
  ) => boolean;
  GetRawInputData?: (
    hRawInput: bigint,
    uiCommand: number,
    pData: Buffer,
    pcbSize: [number],
    cbSizeHeader: number,
  ) => number;
};

type Advapi32Api = {
  RegOpenKeyExW: (
    hKey: bigint,
    lpSubKey: string,
    ulOptions: number,
    samDesired: number,
    phkResult: [bigint],
  ) => number;
  RegEnumKeyExW: (
    hKey: bigint,
    dwIndex: number,
    lpName: Buffer,
    lpcchName: [number],
    lpReserved: null,
    lpClass: null,
    lpcchClass: null,
    lpftLastWriteTime: null,
  ) => number;
  RegQueryValueExW: (
    hKey: bigint,
    lpValueName: string,
    lpReserved: null,
    lpType: [number],
    lpData: Buffer,
    lpcbData: [number],
  ) => number;
  RegCloseKey: (hKey: bigint) => number;
};

let user32: CapsLockUser32Api | null | undefined;
let advapi32: Advapi32Api | null | undefined;
let testBroadcast: ((payload: CapsLockStatePayload) => void) | null = null;
let testDictationProbe: (() => boolean) | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let lastState: CapsLockStatePayload | null = null;
let currentGateMode: JarvisCapsLockGateMode = 'hold_or_toggle';
let watchEnabled = false;
let refCount = 0;

/** Physical Caps Lock hold state driven by Raw Input HID (`WM_INPUT`). */
let rawInputCapsHeld = false;
let hookedWindow: BrowserWindow | null = null;
const rawInputBuf = Buffer.alloc(64);

/** Cached external dictation mic-capture state (polled every DICTATION_POLL_MS). */
let cachedDictationAppActive = false;
let lastDictationCheckAt = 0;

function ensureUser32(): CapsLockUser32Api | null {
  if (user32 !== undefined) return user32;
  if (process.platform !== 'win32') {
    user32 = null;
    return user32;
  }
  try {
    const lib = koffi.load('user32.dll');
    const api: CapsLockUser32Api = {
      GetAsyncKeyState: lib.func(
        'int16 __stdcall GetAsyncKeyState(int32 vKey)',
      ) as CapsLockUser32Api['GetAsyncKeyState'],
      GetKeyState: lib.func(
        'int16 __stdcall GetKeyState(int32 vKey)',
      ) as CapsLockUser32Api['GetKeyState'],
    };
    try {
      api.RegisterRawInputDevices = lib.func(
        'bool __stdcall RegisterRawInputDevices(void *pRawInputDevices, uint32 uiNumDevices, uint32 cbSize)',
      ) as CapsLockUser32Api['RegisterRawInputDevices'];
      api.GetRawInputData = lib.func(
        'uint32 __stdcall GetRawInputData(uintptr hRawInput, uint32 uiCommand, void *pData, _Inout_ uint32 *pcbSize, uint32 cbSizeHeader)',
      ) as CapsLockUser32Api['GetRawInputData'];
    } catch {
      // Raw Input optional — baseline GetAsyncKeyState/GetKeyState still works
    }
    user32 = api;
  } catch {
    user32 = null;
  }
  return user32;
}

function ensureAdvapi32(): Advapi32Api | null {
  if (advapi32 !== undefined) return advapi32;
  if (process.platform !== 'win32') {
    advapi32 = null;
    return advapi32;
  }
  try {
    const lib = koffi.load('advapi32.dll');
    advapi32 = {
      RegOpenKeyExW: lib.func(
        'int32 __stdcall RegOpenKeyExW(uintptr hKey, str16 lpSubKey, uint32 ulOptions, uint32 samDesired, _Out_ uintptr *phkResult)',
      ) as Advapi32Api['RegOpenKeyExW'],
      RegEnumKeyExW: lib.func(
        'int32 __stdcall RegEnumKeyExW(uintptr hKey, uint32 dwIndex, void *lpName, _Inout_ uint32 *lpcchName, void *lpReserved, void *lpClass, void *lpcchClass, void *lpftLastWriteTime)',
      ) as Advapi32Api['RegEnumKeyExW'],
      RegQueryValueExW: lib.func(
        'int32 __stdcall RegQueryValueExW(uintptr hKey, str16 lpValueName, void *lpReserved, _Out_ uint32 *lpType, void *lpData, _Inout_ uint32 *lpcbData)',
      ) as Advapi32Api['RegQueryValueExW'],
      RegCloseKey: lib.func(
        'int32 __stdcall RegCloseKey(uintptr hKey)',
      ) as Advapi32Api['RegCloseKey'],
    };
  } catch {
    advapi32 = null;
  }
  return advapi32;
}

/**
 * Match Windows CapabilityAccessManager `NonPackaged` subkey names for known
 * external dictation apps (Wispr Flow, WhisperFlow, Flow.exe).
 */
export function isDictationAppSubkey(
  subkeyName: string,
  extraPatterns?: readonly string[],
): boolean {
  const lower = subkeyName.toLowerCase();
  if (lower.includes('wispr') || lower.includes('whisperflow')) return true;
  if (/(?:^|[#/\\])flow\.exe$/.test(lower)) return true;
  if (extraPatterns && extraPatterns.length > 0) {
    for (const pat of extraPatterns) {
      const clean = pat.trim().toLowerCase();
      if (clean && lower.includes(clean)) return true;
    }
  }
  return false;
}

function readRegQword(api: Advapi32Api, hKey: bigint, valueName: string): bigint | null {
  const typeOut: [number] = [0];
  const dataBuf = Buffer.alloc(8);
  const sizeInOut: [number] = [8];
  const rc = api.RegQueryValueExW(hKey, valueName, null, typeOut, dataBuf, sizeInOut);
  if (rc !== ERROR_SUCCESS || typeOut[0] !== REG_QWORD || sizeInOut[0] < 8) {
    return null;
  }
  return dataBuf.readBigUInt64LE(0);
}

function probeWindowsDictationMicActive(): boolean {
  if (testDictationProbe) {
    try {
      return Boolean(testDictationProbe());
    } catch {
      return false;
    }
  }
  const api = ensureAdvapi32();
  if (!api) return false;
  const rootOut: [bigint] = [0n];
  let rootHandle = 0n;
  try {
    const openRc = api.RegOpenKeyExW(
      HKEY_CURRENT_USER,
      MIC_NONPACKAGED_SUBKEY,
      0,
      KEY_ENUMERATE_SUB_KEYS | KEY_QUERY_VALUE,
      rootOut,
    );
    if (openRc !== ERROR_SUCCESS || !rootOut[0]) return false;
    rootHandle = rootOut[0];

    const nameBuf = Buffer.alloc(512 * 2);
    for (let index = 0; index < 512; index += 1) {
      const lenInOut: [number] = [512];
      const enumRc = api.RegEnumKeyExW(
        rootHandle,
        index,
        nameBuf,
        lenInOut,
        null,
        null,
        null,
        null,
      );
      if (enumRc !== ERROR_SUCCESS) break;
      const subkeyName = nameBuf.toString('utf16le', 0, lenInOut[0] * 2);
      if (!isDictationAppSubkey(subkeyName)) continue;

      const subOut: [bigint] = [0n];
      const subRc = api.RegOpenKeyExW(
        rootHandle,
        subkeyName,
        0,
        KEY_QUERY_VALUE,
        subOut,
      );
      if (subRc !== ERROR_SUCCESS || !subOut[0]) continue;
      const subHandle = subOut[0];
      try {
        const started = readRegQword(api, subHandle, 'LastUsedTimeStart');
        const stopped = readRegQword(api, subHandle, 'LastUsedTimeStop');
        if (started !== null && started > 0n && stopped === 0n) {
          return true;
        }
      } finally {
        try {
          api.RegCloseKey(subHandle);
        } catch {
          /* ignore */
        }
      }
    }
    return false;
  } catch {
    return false;
  } finally {
    if (rootHandle) {
      try {
        api.RegCloseKey(rootHandle);
      } catch {
        /* ignore */
      }
    }
  }
}

function readDictationAppActive(forceNow = false): boolean {
  if (testDictationProbe) {
    cachedDictationAppActive = probeWindowsDictationMicActive();
    lastDictationCheckAt = Date.now();
    return cachedDictationAppActive;
  }
  const now = Date.now();
  if (forceNow || now - lastDictationCheckAt >= DICTATION_POLL_MS) {
    lastDictationCheckAt = now;
    cachedDictationAppActive = probeWindowsDictationMicActive();
  }
  return cachedDictationAppActive;
}

/**
 * Parse a Win32 `RAWINPUT` keyboard buffer for physical Caps Lock (scancode `0x3A` / `VK_CAPITAL`).
 * Returns `true` on `RI_KEY_MAKE` (key down), `false` on `RI_KEY_BREAK` (key up), or `null`
 * for non-keyboard / non-Caps-Lock events.
 */
export function parseRawKeyboardCapsLock(
  buf: Buffer,
  byteLength: number = buf.length,
): boolean | null {
  if (byteLength < RAWINPUTHEADER_SIZE + RAWKEYBOARD_SIZE) return null;
  const dwType = buf.readUInt32LE(0);
  if (dwType !== RIM_TYPEKEYBOARD) return null;
  const makeCode = buf.readUInt16LE(RAWINPUTHEADER_SIZE);
  const flags = buf.readUInt16LE(RAWINPUTHEADER_SIZE + 2);
  const vKey = buf.readUInt16LE(RAWINPUTHEADER_SIZE + 6);
  const isCapsLock =
    (makeCode === SCANCODE_CAPS_LOCK && (flags & (RI_KEY_E0 | RI_KEY_E1)) === 0) ||
    vKey === VK_CAPITAL;
  if (!isCapsLock) return null;
  return (flags & RI_KEY_BREAK) === 0;
}

function readPointerFromBuffer(buf: Buffer): bigint {
  if (IS_64_BIT && buf.length >= 8) {
    return buf.readBigUInt64LE(0);
  }
  if (buf.length >= 4) {
    return BigInt(buf.readUInt32LE(0));
  }
  return 0n;
}

function buildRawInputDeviceBuffer(flags: number, hwnd: bigint): Buffer {
  const rid = Buffer.alloc(RAWINPUTDEVICE_SIZE);
  rid.writeUInt16LE(HID_USAGE_PAGE_GENERIC, 0);
  rid.writeUInt16LE(HID_USAGE_GENERIC_KEYBOARD, 2);
  rid.writeUInt32LE(flags, 4);
  if (IS_64_BIT) {
    rid.writeBigUInt64LE(hwnd, 8);
  } else {
    rid.writeUInt32LE(Number(hwnd & 0xffffffffn), 8);
  }
  return rid;
}

function handleRawInputMessage(lParam: Buffer): void {
  const api = ensureUser32();
  if (!api?.GetRawInputData) return;
  try {
    const hRawInput = readPointerFromBuffer(lParam);
    if (!hRawInput) return;
    const sizeInOut: [number] = [rawInputBuf.length];
    const copied = api.GetRawInputData(
      hRawInput,
      RID_INPUT,
      rawInputBuf,
      sizeInOut,
      RAWINPUTHEADER_SIZE,
    );
    if (copied === 0 || copied === 0xffffffff) return;
    const heldEvent = parseRawKeyboardCapsLock(rawInputBuf, copied);
    if (heldEvent === null || heldEvent === rawInputCapsHeld) return;
    rawInputCapsHeld = heldEvent;
    pollOnce();
  } catch {
    /* soft-fail */
  }
}

function detachRawInput(): void {
  const win = hookedWindow;
  hookedWindow = null;
  rawInputCapsHeld = false;
  if (win) {
    try {
      if (!win.isDestroyed() && typeof win.unhookWindowMessage === 'function') {
        win.unhookWindowMessage(WM_INPUT);
      }
    } catch {
      /* window tearing down */
    }
  }
  const api = user32;
  if (api?.RegisterRawInputDevices) {
    try {
      const removeBuf = buildRawInputDeviceBuffer(RIDEV_REMOVE, 0n);
      api.RegisterRawInputDevices(removeBuf, 1, RAWINPUTDEVICE_SIZE);
    } catch {
      /* ignore */
    }
  }
}

function ensureRawInputHook(): void {
  if (hookedWindow && !hookedWindow.isDestroyed()) return;
  hookedWindow = null;
  const api = ensureUser32();
  if (!api?.RegisterRawInputDevices || !api.GetRawInputData) return;

  let windows: BrowserWindow[] = [];
  try {
    windows = BrowserWindow.getAllWindows?.() ?? [];
  } catch {
    return;
  }
  const target = windows.find(
    (win) =>
      !win.isDestroyed() &&
      typeof win.getNativeWindowHandle === 'function' &&
      typeof win.hookWindowMessage === 'function',
  );
  if (!target) return;

  try {
    const hwnd = readPointerFromBuffer(target.getNativeWindowHandle());
    if (!hwnd) return;
    const ridBuf = buildRawInputDeviceBuffer(RIDEV_INPUTSINK, hwnd);
    const registered = api.RegisterRawInputDevices(ridBuf, 1, RAWINPUTDEVICE_SIZE);
    if (!registered) return;

    target.hookWindowMessage(WM_INPUT, (_wParam: Buffer, lParam: Buffer) => {
      if (!watchEnabled) return;
      handleRawInputMessage(lParam);
    });
    target.once('closed', () => {
      if (hookedWindow === target) {
        detachRawInput();
      }
    });
    hookedWindow = target;
  } catch {
    hookedWindow = null;
  }
}

export function readCapsLockState(
  gateMode: JarvisCapsLockGateMode = currentGateMode,
  options?: { checkDictationNow?: boolean },
): CapsLockStatePayload | null {
  const api = ensureUser32();
  if (!api) return null;
  try {
    // High-order bit set ⇒ key currently physically down (hold).
    // OR with Raw Input HID state so WH_KEYBOARD_LL suppression (Wispr Flow) cannot blind us.
    const asyncHeld = (api.GetAsyncKeyState(VK_CAPITAL) & 0x8000) !== 0;
    const held = rawInputCapsHeld || asyncHeld;
    // Low-order bit set ⇒ Caps Lock toggle/lock state is ON.
    const toggled = (api.GetKeyState(VK_CAPITAL) & 0x0001) !== 0;
    const dictationAppActive = readDictationAppActive(Boolean(options?.checkDictationNow));
    const active = isCapsLockGateActive({ held, toggled, dictationAppActive }, gateMode);
    return { held, toggled, active, dictationAppActive };
  } catch {
    return null;
  }
}

function broadcastState(payload: CapsLockStatePayload): void {
  if (testBroadcast) {
    testBroadcast(payload);
    return;
  }
  let windows: BrowserWindow[] = [];
  try {
    windows = BrowserWindow.getAllWindows?.() ?? [];
  } catch {
    return;
  }
  for (const win of windows) {
    if (win.isDestroyed()) continue;
    try {
      win.webContents.send(IPC.jarvisCapsLockHeld, payload);
    } catch {
      /* window tearing down */
    }
  }
}

function pollOnce(options?: { forceEmit?: boolean; checkDictationNow?: boolean }): void {
  if (!watchEnabled) return;
  if (!hookedWindow) {
    ensureRawInputHook();
  }
  const state = readCapsLockState(currentGateMode, {
    checkDictationNow: options?.checkDictationNow,
  });
  if (state == null) return;
  if (
    !options?.forceEmit &&
    lastState &&
    lastState.held === state.held &&
    lastState.toggled === state.toggled &&
    lastState.active === state.active &&
    lastState.dictationAppActive === state.dictationAppActive
  ) {
    return;
  }
  lastState = state;
  broadcastState(state);
}

function ensurePolling(): void {
  if (pollTimer != null) return;
  if (!ensureUser32()) return;
  ensureRawInputHook();
  pollTimer = setInterval(() => pollOnce(), POLL_MS);
  pollOnce({ forceEmit: true, checkDictationNow: true });
}

function stopPolling(): void {
  if (pollTimer != null) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  detachRawInput();
  lastState = null;
  cachedDictationAppActive = false;
  lastDictationCheckAt = 0;
}

/**
 * Renderer enables watch while Hands-Free/Live is active and pauseWhileCapsLock is on.
 * Ref-counted so overlapping enable/disable from reconnects stays safe.
 */
export function setCapsLockHoldWatch(
  enabled: boolean,
  gateMode?: JarvisCapsLockGateMode,
): { ok: true; supported: boolean } {
  if (gateMode !== undefined) {
    currentGateMode = normaliseCapsLockGateMode(gateMode);
  }
  const supported = ensureUser32() != null;
  if (enabled) {
    refCount += 1;
    watchEnabled = true;
    if (supported) {
      if (pollTimer == null) ensurePolling();
      else pollOnce({ forceEmit: true, checkDictationNow: true });
    }
    return { ok: true, supported };
  }
  refCount = Math.max(0, refCount - 1);
  if (refCount === 0) {
    watchEnabled = false;
    stopPolling();
  }
  return { ok: true, supported };
}

/** Update the active gate mode without changing the watch ref-count. */
export function setCapsLockGateMode(gateMode: JarvisCapsLockGateMode): void {
  currentGateMode = normaliseCapsLockGateMode(gateMode);
  if (watchEnabled && ensureUser32()) {
    pollOnce();
  }
}

/** Test helper: inject mock user32, dictation mic probe, and broadcast sink. */
export function setCapsLockMonitorTestHooksForTests(
  hooks: {
    user32?: CapsLockUser32Api | null;
    dictationAppActive?: (() => boolean) | null;
    broadcast?: (payload: CapsLockStatePayload) => void;
  } | null,
): void {
  if (!hooks) {
    user32 = undefined;
    testDictationProbe = null;
    testBroadcast = null;
    return;
  }
  if ('user32' in hooks) {
    user32 = hooks.user32;
  }
  if ('dictationAppActive' in hooks) {
    testDictationProbe = hooks.dictationAppActive ?? null;
  }
  if ('broadcast' in hooks) {
    testBroadcast = hooks.broadcast ?? null;
  }
}

/** Test helper: inject a raw `RAWINPUT` keyboard buffer (simulating `WM_INPUT` HID delivery). */
export function injectRawInputCapsLockForTests(buf: Buffer): void {
  const heldEvent = parseRawKeyboardCapsLock(buf, buf.length);
  if (heldEvent === null || heldEvent === rawInputCapsHeld) return;
  rawInputCapsHeld = heldEvent;
  pollOnce();
}

/** Test helper: run a single poll synchronously. */
export function pollCapsLockOnceForTests(): void {
  pollOnce({ checkDictationNow: true });
}

/** Test / shutdown helper. */
export function resetCapsLockHoldMonitorForTests(): void {
  refCount = 0;
  watchEnabled = false;
  stopPolling();
  lastState = null;
  currentGateMode = 'hold_or_toggle';
  user32 = undefined;
  advapi32 = undefined;
  testDictationProbe = null;
  testBroadcast = null;
  rawInputCapsHeld = false;
  cachedDictationAppActive = false;
  lastDictationCheckAt = 0;
}

export function capsLockHoldMonitorSupported(): boolean {
  return ensureUser32() != null;
}
