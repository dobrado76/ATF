export function isPhoneLocation(hash = typeof window === 'undefined' ? '' : window.location.hash): boolean {
  const route = hash.replace(/^#/, '') || '/';
  return route === '/phone' || route.startsWith('/phone/');
}

type BccPhoneShellHostApi = {
  getHomeBaseUrl?: () => string;
  hasSecureLoopbackProxy?: () => boolean;
};

/**
 * True when the page runs inside the BCC Phone APK WebView.
 * The shell injects `BccPhoneShell` via JavascriptInterface (on window / globalThis).
 */
export function isBccPhoneShellHost(): boolean {
  const shell = (globalThis as { BccPhoneShell?: unknown }).BccPhoneShell;
  return typeof shell !== 'undefined' && shell != null;
}

function phoneShellApi(): BccPhoneShellHostApi | undefined {
  const shell = (globalThis as { BccPhoneShell?: BccPhoneShellHostApi }).BccPhoneShell;
  return shell ?? undefined;
}

/**
 * Real home Tailscale/base URL from the Android shell setup screen.
 * Prefer this over `location.origin` when the WebView is on the loopback secure-context proxy.
 */
export function phoneShellHomeBaseUrl(): string {
  try {
    const raw = phoneShellApi()?.getHomeBaseUrl?.();
    return typeof raw === 'string' ? raw.trim() : '';
  } catch {
    return '';
  }
}

/** True when BCC Phone loaded via `http://127.0.0.1` loopback proxy (WebRTC-capable). */
export function phoneShellHasSecureLoopback(): boolean {
  try {
    return phoneShellApi()?.hasSecureLoopbackProxy?.() === true;
  } catch {
    return false;
  }
}

/** Root class for `.phone-frame` — adds shell inset marker when hosted in the APK. */
export function phoneFrameRootClassName(): string {
  return isBccPhoneShellHost() ? 'phone-frame is-bcc-phone-shell' : 'phone-frame';
}

/** The plain browser sets this before React renders. Electron keeps the real preload. */
export function isPlainBrowserDocument(): boolean {
  return typeof document !== 'undefined' && document.documentElement.getAttribute('data-runtime') === 'browser';
}

/** A phone browser pairs with the home computer. The desktop app already has its connection. */
export function phoneLayoutNeedsPairing(plainBrowser: boolean, bridgeInstalled: boolean): boolean {
  return plainBrowser && !bridgeInstalled;
}

/** The home server marks the page it serves. The desktop window and the layout preview do not. */
export function isPhoneSurfaceDocument(): boolean {
  return typeof document !== 'undefined'
    && document.querySelector('meta[name="mmg-surface"]')?.getAttribute('content') === 'phone';
}

/**
 * Address to show/pair for the home library.
 * Shell loopback loads use `BccPhoneShell.getHomeBaseUrl()` so Connect does not offer `127.0.0.1`.
 */
export function phoneSurfaceHomeAddress(): string {
  const fromShell = phoneShellHomeBaseUrl();
  if (fromShell) return fromShell;
  if (typeof window === 'undefined') return '';
  if (!isPhoneSurfaceDocument()) return '';
  return window.location.origin;
}
