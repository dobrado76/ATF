/**
 * Phone Home BCC link status copy and recovery rules.
 *
 * Soft banner (not full-screen): offline + restart-needed stay usable for cached reads.
 * Recovery refreshes in place — no full page reload.
 */

/** Banner title while home is still up but needs a main-process bounce. */
export const PHONE_HOME_RESTART_NEEDED_POPUP_TITLE = 'Restart home BCC';

/** Banner title while home is confirmed offline / mid-restart. */
export const PHONE_HOME_OFFLINE_POPUP_TITLE = 'Home BCC is offline';

export type PhoneHomePopupTitles = {
  restartNeeded: string;
  offline: string;
};

export function phoneHomeRestartPopupTitles(): PhoneHomePopupTitles {
  return {
    restartNeeded: PHONE_HOME_RESTART_NEEDED_POPUP_TITLE,
    offline: PHONE_HOME_OFFLINE_POPUP_TITLE,
  };
}

/** M1: never block the phone UI with a full-screen modal. */
export function phoneHomeLinkShowsFullScreenPopup(_status: 'ok' | 'restart-needed' | 'offline'): boolean {
  return false;
}

/**
 * Soft recover after outage — screens refresh via event; do not location.reload().
 */
export function phoneHomeLinkShouldAutoReload(_outcome: 'ok' | 'waiting' | 'recovered'): boolean {
  return false;
}

export function phoneHomeLinkShouldSoftRecover(outcome: 'ok' | 'waiting' | 'recovered'): boolean {
  return outcome === 'recovered';
}

export const PHONE_HOME_RECOVERED_EVENT = 'mmg:phone-home-recovered';

export function emitPhoneHomeRecovered(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(PHONE_HOME_RECOVERED_EVENT));
}
