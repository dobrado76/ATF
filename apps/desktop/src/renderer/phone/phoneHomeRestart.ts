import { signalPhoneHomeDown } from './phoneHomeLink';

export type HomeRestartResult = { ok: boolean; message: string };

/** Exact status when More / popup restart succeeds and home is bouncing. */
export const PHONE_HOME_RESTARTING_STATUS =
  'Restarting home Business Control Centre…';

/**
 * Exact status when home is an installed build — quit/reopen, do not hang waiting
 * for a development supervisor restart that cannot run.
 */
export const PHONE_HOME_INSTALLED_QUIT_REOPEN_STATUS =
  'This is an installed build. Quit and reopen Business Control Centre on the home computer.';

export const PHONE_HOME_RESTART_UNAVAILABLE_STATUS =
  'Restart is not available on this phone session. Pair with the home library first.';

type SupervisorStatusLike = {
  canRestart?: boolean;
  mode?: string;
  message?: string;
};

/** Prefer quit/reopen copy for installed builds even when supervisor.status has a different message. */
export function phoneHomeRestartBlockedMessage(status: SupervisorStatusLike | null | undefined): string {
  if (status?.mode === 'installed') {
    return PHONE_HOME_INSTALLED_QUIT_REOPEN_STATUS;
  }
  return status?.message
    || 'The home supervisor cannot restart this process from the phone.';
}

/**
 * Ask the home MCC supervisor to restart the development Electron process.
 * Shows the phone reconnect overlay while the server is down.
 */
export async function requestHomeBccRestart(): Promise<HomeRestartResult> {
  const supervisor = window.mmg?.supervisor;
  if (!supervisor?.restart) {
    signalPhoneHomeDown('restart-needed', PHONE_HOME_RESTART_UNAVAILABLE_STATUS);
    return { ok: false, message: PHONE_HOME_RESTART_UNAVAILABLE_STATUS };
  }
  try {
    const status = await supervisor.status().catch(() => null) as SupervisorStatusLike | null;
    if (status && status.canRestart === false) {
      const message = phoneHomeRestartBlockedMessage(status);
      signalPhoneHomeDown('restart-needed', message);
      return { ok: false, message };
    }
    const result = await supervisor.restart() as HomeRestartResult;
    if (result?.ok) {
      // Force the offline wait screen immediately (hysteresis bypass via message).
      signalPhoneHomeDown('offline', PHONE_HOME_RESTARTING_STATUS);
      return { ok: true, message: result.message || PHONE_HOME_RESTARTING_STATUS };
    }
    const failedMessage = result?.message || 'Home did not restart.';
    // Installed / non-restartable answers from restart() itself — never hang on offline wait.
    if (/installed build/i.test(failedMessage)) {
      signalPhoneHomeDown('restart-needed', PHONE_HOME_INSTALLED_QUIT_REOPEN_STATUS);
      return { ok: false, message: PHONE_HOME_INSTALLED_QUIT_REOPEN_STATUS };
    }
    signalPhoneHomeDown('restart-needed', failedMessage);
    return { ok: false, message: failedMessage };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Home did not accept the restart.';
    if (/installed build/i.test(message)) {
      signalPhoneHomeDown('restart-needed', PHONE_HOME_INSTALLED_QUIT_REOPEN_STATUS);
      return { ok: false, message: PHONE_HOME_INSTALLED_QUIT_REOPEN_STATUS };
    }
    signalPhoneHomeDown('offline', message);
    return { ok: false, message };
  }
}
