import { probePhoneHome, readPhonePairing, type PhonePairing } from './phoneBridge';

/**
 * ok — home answering
 * restart-needed — home still up; soft banner asks for a main-process bounce
 * offline — confirmed home outage (mid-restart or unreachable); soft banner (online-only Phone)
 */
export type PhoneHomeLinkStatus = 'ok' | 'restart-needed' | 'offline';

export type PhoneHomeLinkState = {
  status: PhoneHomeLinkStatus;
  message: string;
  since: number | null;
  lastOkAt: number | null;
  /** True once we observed a confirmed outage during this episode. */
  sawOutage: boolean;
};

const EVENT = 'mmg-phone-home-link';

/** Consecutive probe/invoke failures required before flipping ok → offline. */
export const PHONE_HOME_FAIL_THRESHOLD = 4;
/** Consecutive successes required before clearing offline. */
export const PHONE_HOME_OK_THRESHOLD = 2;
/** Ignore restart-needed prompts briefly after a successful reconnect (avoids instant re-prompt). */
const RESTART_NEEDED_COOLDOWN_MS = 90_000;
/**
 * After background/resume or recovery, absorb brief Tailscale/WebView wake
 * FAILURES so the soft banner does not flash offline on screen-off → on.
 * Does not block clearing offline once probes/invokes succeed.
 */
export const PHONE_HOME_RESUME_GRACE_MS = 28_000;

/** Probe cadence while awake and healthy. */
export const PHONE_HOME_PROBE_OK_MS = 20_000;
/** Probe cadence while restart-needed (home still answering). */
export const PHONE_HOME_PROBE_RESTART_MS = 8_000;
/** Probe cadence while confirmed offline (after resume hold). */
export const PHONE_HOME_PROBE_OFFLINE_MS = 3_000;
/** Slower probes during resume grace so wake blips + Checking… do not thrash. */
export const PHONE_HOME_PROBE_RESUME_MS = 10_000;

let state: PhoneHomeLinkState = {
  status: 'ok',
  message: '',
  since: null,
  lastOkAt: null,
  sawOutage: false,
};

let failStreak = 0;
let okStreak = 0;
let lastRecoveredAt = 0;
let restartNeededUntil = 0;
/** Epoch ms — while Date.now() < graceUntil, non-forced downs do not leave `ok`. */
let graceUntil = 0;

export function getPhoneHomeLinkState(): PhoneHomeLinkState {
  return state;
}

/** True during post-visibility / recovery sticky reconnecting hold. */
export function isPhoneHomeResumeGraceActive(now = Date.now()): boolean {
  return now < graceUntil;
}

/** Absolute grace deadline (epoch ms); 0 when inactive. */
export function getPhoneHomeGraceUntil(): number {
  return graceUntil;
}

/**
 * Overlay / scheduler probe interval. During resume grace always slow — do not let
 * the 3s offline cadence drive Checking… flap right after screen-on.
 */
export function phoneHomeProbeIntervalMs(
  status: PhoneHomeLinkStatus = state.status,
  now = Date.now(),
): number {
  if (inGrace(now)) return PHONE_HOME_PROBE_RESUME_MS;
  if (status === 'offline') return PHONE_HOME_PROBE_OFFLINE_MS;
  if (status === 'restart-needed') return PHONE_HOME_PROBE_RESTART_MS;
  return PHONE_HOME_PROBE_OK_MS;
}

function emit(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { ...state } }));
}

export function subscribePhoneHomeLink(listener: (next: PhoneHomeLinkState) => void): () => void {
  const handler = (event: Event) => {
    listener((event as CustomEvent<PhoneHomeLinkState>).detail ?? getPhoneHomeLinkState());
  };
  window.addEventListener(EVENT, handler);
  listener(state);
  return () => window.removeEventListener(EVENT, handler);
}

function inGrace(now = Date.now()): boolean {
  return now < graceUntil;
}

function extendGrace(ms: number, now = Date.now()): void {
  graceUntil = Math.max(graceUntil, now + ms);
}

/**
 * Call on cold mount / visibility resume / pageshow / focus.
 * Resets a partial fail streak while still ok so pre-background blips do not stack
 * into an immediate offline flip after Tailscale wakes.
 */
export function notePhoneHomeResume(now = Date.now()): void {
  extendGrace(PHONE_HOME_RESUME_GRACE_MS, now);
  if (state.status === 'ok') {
    failStreak = 0;
  }
}

function setOk(message = ''): void {
  failStreak = 0;
  okStreak = 0;
  const changed = state.status !== 'ok' || state.message !== message;
  state = {
    status: 'ok',
    message,
    since: null,
    lastOkAt: Date.now(),
    sawOutage: false,
  };
  if (changed) emit();
}

function recoverFromOutage(message = ''): void {
  lastRecoveredAt = Date.now();
  restartNeededUntil = lastRecoveredAt + RESTART_NEEDED_COOLDOWN_MS;
  extendGrace(PHONE_HOME_RESUME_GRACE_MS, lastRecoveredAt);
  setOk(message);
}

/**
 * Count toward OK hysteresis while offline (same threshold as checkPhoneHomeLink).
 * Grace absorbs brief probe FAILURES only — never blocks clearing offline once
 * OK_THRESHOLD successes land (or force from a live /v1/invoke).
 */
export function signalPhoneHomeOk(message = '', opts?: { force?: boolean }): void {
  if (state.status === 'restart-needed' && !state.sawOutage && !opts?.force) return;
  if (opts?.force) {
    recoverFromOutage(message);
    return;
  }
  if (state.status === 'offline' || state.sawOutage) {
    failStreak = 0;
    okStreak += 1;
    if (okStreak < PHONE_HOME_OK_THRESHOLD) return;
    recoverFromOutage(message);
    return;
  }
  failStreak = 0;
  setOk(message);
}

/** Owner dismissed the “Restart home BCC” popup. */
export function dismissPhoneHomeRestartNeeded(): void {
  if (state.status !== 'restart-needed') return;
  restartNeededUntil = 0;
  setOk('');
}

export function signalPhoneHomeDown(
  status: Exclude<PhoneHomeLinkStatus, 'ok'>,
  message?: string,
): void {
  if (status === 'restart-needed') {
    if (Date.now() < restartNeededUntil) return;
    if (state.status === 'offline') return; // already in a real outage
    const nextMessage = message
      || 'On the home computer Workforce page, tap the orange Restart icon once. Phone Restart cannot load Attach until that happens.';
    if (state.status === 'restart-needed' && state.message === nextMessage) return;
    failStreak = 0;
    okStreak = 0;
    state = {
      status: 'restart-needed',
      message: nextMessage,
      since: state.since && state.status !== 'ok' ? state.since : Date.now(),
      lastOkAt: state.lastOkAt,
      sawOutage: false,
    };
    emit();
    return;
  }

  // offline — require a streak unless we are already offline, browser reports offline, or explicitly mid-restart
  const browserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const forceOffline = browserOffline || /Restarting home|Sending restart|restart requested/i.test(message ?? '');

  // Resume/recovery grace: absorb brief probe/invoke blips while still ok (no flap).
  if (!forceOffline && state.status !== 'offline' && inGrace()) {
    return;
  }

  failStreak += 1;
  // Keep partial OK progress while already offline so flapping health probes cannot
  // erase successful /v1/invoke recovery (false-offline while invoke works).
  if (state.status !== 'offline') {
    okStreak = 0;
  }
  if (!forceOffline && state.status !== 'offline' && failStreak < PHONE_HOME_FAIL_THRESHOLD) {
    return;
  }
  const nextMessage = message || 'Home Business Control Centre is offline. Waiting for it to come back…';
  if (state.status === 'offline' && state.message === nextMessage) return;
  state = {
    status: 'offline',
    message: nextMessage,
    since: state.since && state.status !== 'ok' ? state.since : Date.now(),
    lastOkAt: state.lastOkAt,
    sawOutage: true,
  };
  emit();
}

/** Heuristic: only real library-access / main-process restart signals — not generic phone refusals. */
export function looksLikeHomeRestartNeeded(message: string): boolean {
  return /not available through library access|stale home main process|orange Restart|Phone Attach needs a|main-process restart|Restart development instance/i.test(message);
}

export function looksLikeHomeUnreachable(message: string): boolean {
  return /could not be reached|Failed to fetch|NetworkError|abort|home library is offline|did not answer|timed out|ECONNREFUSED|ECONNRESET/i.test(message)
    && !/not available on the phone/i.test(message);
}

/**
 * Probe home health with hysteresis so Tailscale blips do not blink the overlay.
 */
export async function checkPhoneHomeLink(pairing?: PhonePairing | null): Promise<'ok' | 'waiting' | 'recovered'> {
  const target = pairing ?? readPhonePairing();
  if (!target) return 'waiting';
  const previous = state.status;
  const result = await probePhoneHome(target);

  if (!result.ok) {
    // From restart-needed, the first failure means Restart took effect (or home dropped).
    if (previous === 'restart-needed') {
      graceUntil = 0;
      failStreak = PHONE_HOME_FAIL_THRESHOLD;
      signalPhoneHomeDown('offline', result.message);
      return 'waiting';
    }
    signalPhoneHomeDown('offline', result.message);
    return 'waiting';
  }

  failStreak = 0;
  okStreak += 1;

  if (previous === 'restart-needed' && !state.sawOutage) {
    // Home still answering — keep soft banner until a real outage or dismiss/restart.
    return 'waiting';
  }

  if (previous === 'offline' || state.sawOutage) {
    if (okStreak < PHONE_HOME_OK_THRESHOLD) return 'waiting';
    // Grace must not keep sticky-offline while home is answering probes.
    recoverFromOutage();
    return 'recovered';
  }

  setOk();
  return 'ok';
}

/** Test helper — current OK streak (invoke progress preserved across blips). */
export function getPhoneHomeOkStreakForTests(): number {
  return okStreak;
}

/** Test helper — reset module counters between cases. */
export function resetPhoneHomeLinkForTests(): void {
  failStreak = 0;
  okStreak = 0;
  lastRecoveredAt = 0;
  restartNeededUntil = 0;
  graceUntil = 0;
  state = {
    status: 'ok',
    message: '',
    since: null,
    lastOkAt: null,
    sawOutage: false,
  };
}

/** Test helper — set absolute grace deadline (epoch ms). */
export function setPhoneHomeGraceUntilForTests(until: number): void {
  graceUntil = until;
}
