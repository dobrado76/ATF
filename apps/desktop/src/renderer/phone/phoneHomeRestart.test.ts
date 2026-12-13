import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PHONE_HOME_INSTALLED_QUIT_REOPEN_STATUS,
  PHONE_HOME_RESTART_UNAVAILABLE_STATUS,
  PHONE_HOME_RESTARTING_STATUS,
  phoneHomeRestartBlockedMessage,
  requestHomeBccRestart,
} from './phoneHomeRestart';
import {
  getPhoneHomeLinkState,
  resetPhoneHomeLinkForTests,
} from './phoneHomeLink';
import {
  PHONE_HOME_OFFLINE_POPUP_TITLE,
  PHONE_HOME_RESTART_NEEDED_POPUP_TITLE,
} from './phoneHomeRestartPopup';

const root = path.dirname(fileURLToPath(import.meta.url));

function readOverlay(): string {
  return readFileSync(path.resolve(root, 'PhoneHomeLinkOverlay.tsx'), 'utf8');
}

function readFrame(): string {
  return readFileSync(path.resolve(root, 'PhoneFrame.tsx'), 'utf8');
}

type WindowWithMmg = {
  mmg?: { supervisor?: { status: ReturnType<typeof vi.fn>; restart: ReturnType<typeof vi.fn> } };
  dispatchEvent: (event: Event) => boolean;
  addEventListener: () => void;
  removeEventListener: () => void;
};

function stubPhoneWindow(mmg?: WindowWithMmg['mmg']): void {
  vi.stubGlobal('CustomEvent', class CustomEvent<T> extends Event {
    detail: T;
    constructor(type: string, init?: CustomEventInit<T>) {
      super(type, init);
      this.detail = (init?.detail ?? undefined) as T;
    }
  });
  vi.stubGlobal('window', {
    mmg,
    dispatchEvent: () => true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  } satisfies WindowWithMmg);
}

describe('phone Restart home BCC button', () => {
  beforeEach(() => {
    resetPhoneHomeLinkForTests();
    stubPhoneWindow(undefined);
  });

  it('exports exact status strings used on phone', () => {
    expect(PHONE_HOME_RESTARTING_STATUS).toBe('Restarting home Business Control Centre…');
    expect(PHONE_HOME_INSTALLED_QUIT_REOPEN_STATUS).toBe(
      'This is an installed build. Quit and reopen Business Control Centre on the home computer.',
    );
    expect(PHONE_HOME_RESTART_NEEDED_POPUP_TITLE).toBe('Restart home BCC');
    expect(PHONE_HOME_OFFLINE_POPUP_TITLE).toBe('Home BCC is offline');
  });

  it('1. More → Restart home BCC success → soft offline banner + restarting status', async () => {
    const frame = readFrame();
    expect(frame).toContain('data-testid="phone-more-restart-home"');
    expect(frame).toContain('aria-label="Restart home BCC"');
    expect(frame).toContain('Restarting…');
    expect(frame).toContain('requestHomeBccRestart');
    expect(frame).toContain('phone-drawer-footer-actions');

    const status = vi.fn().mockResolvedValue({
      canRestart: true,
      mode: 'development',
      message: 'Supervisor ready.',
    });
    const restart = vi.fn().mockResolvedValue({
      ok: true,
      message: 'Restarting the development process.',
    });
    stubPhoneWindow({ supervisor: { status, restart } });

    const result = await requestHomeBccRestart();
    expect(result.ok).toBe(true);
    expect(result.message).toBe('Restarting the development process.');
    expect(getPhoneHomeLinkState().status).toBe('offline');
    expect(getPhoneHomeLinkState().message).toBe(PHONE_HOME_RESTARTING_STATUS);
    expect(getPhoneHomeLinkState().sawOutage).toBe(true);

    const overlay = readOverlay();
    expect(overlay).toContain('PHONE_HOME_OFFLINE_POPUP_TITLE');
    expect(PHONE_HOME_OFFLINE_POPUP_TITLE).toBe('Home BCC is offline');
    // Bound at runtime: data-status={link.status}
    expect(overlay).toContain('data-status={link.status}');
    expect(overlay).toContain('is-offline');
    expect(overlay).toContain('phone-home-link-banner');
    expect(overlay).toContain('emitPhoneHomeRecovered');
    expect(overlay).not.toMatch(/window\.location\.reload/);
  });

  it('2. restart-needed banner offers Restart home BCC; tap runs same reconnect flow', async () => {
    const overlay = readOverlay();
    expect(overlay).toContain(PHONE_HOME_RESTART_NEEDED_POPUP_TITLE);
    expect(overlay).toContain('data-status={link.status}');
    expect(overlay).toContain('is-needs-restart');
    expect(overlay).toContain('data-testid="phone-restart-home-bcc"');
    expect(overlay).toContain('phone-home-link-banner');
    expect(overlay).toContain('requestHomeBccRestart');
    expect(overlay).not.toContain('Try phone restart');

    const status = vi.fn().mockResolvedValue({
      canRestart: true,
      mode: 'development',
      message: 'Supervisor ready.',
    });
    const restart = vi.fn().mockResolvedValue({ ok: true, message: PHONE_HOME_RESTARTING_STATUS });
    stubPhoneWindow({ supervisor: { status, restart } });

    const result = await requestHomeBccRestart();
    expect(result.ok).toBe(true);
    expect(getPhoneHomeLinkState().status).toBe('offline');
    expect(getPhoneHomeLinkState().message).toBe(PHONE_HOME_RESTARTING_STATUS);
  });

  it('3. installed build explains quit/reopen instead of hanging offline', async () => {
    expect(phoneHomeRestartBlockedMessage({
      canRestart: false,
      mode: 'installed',
      message: 'This is an installed build. The development supervisor is not in this process.',
    })).toBe(PHONE_HOME_INSTALLED_QUIT_REOPEN_STATUS);

    const status = vi.fn().mockResolvedValue({
      canRestart: false,
      mode: 'installed',
      message: 'This is an installed build. The development supervisor is not in this process.',
    });
    const restart = vi.fn();
    stubPhoneWindow({ supervisor: { status, restart } });

    const result = await requestHomeBccRestart();
    expect(result.ok).toBe(false);
    expect(result.message).toBe(PHONE_HOME_INSTALLED_QUIT_REOPEN_STATUS);
    expect(getPhoneHomeLinkState().status).toBe('restart-needed');
    expect(getPhoneHomeLinkState().message).toBe(PHONE_HOME_INSTALLED_QUIT_REOPEN_STATUS);
    expect(getPhoneHomeLinkState().sawOutage).toBe(false);
    expect(restart).not.toHaveBeenCalled();
  });

  it('maps installed restart() failure to quit/reopen (no offline hang)', async () => {
    const status = vi.fn().mockResolvedValue({
      canRestart: true,
      mode: 'development',
      message: 'stale status',
    });
    const restart = vi.fn().mockResolvedValue({
      ok: false,
      message: 'This is an installed build. The development supervisor does not replace it. An approved installer remains a separate step.',
    });
    stubPhoneWindow({ supervisor: { status, restart } });

    const result = await requestHomeBccRestart();
    expect(result.ok).toBe(false);
    expect(result.message).toBe(PHONE_HOME_INSTALLED_QUIT_REOPEN_STATUS);
    expect(getPhoneHomeLinkState().status).toBe('restart-needed');
    expect(getPhoneHomeLinkState().message).toBe(PHONE_HOME_INSTALLED_QUIT_REOPEN_STATUS);
  });

  it('signals restart-needed when supervisor API is missing', async () => {
    const result = await requestHomeBccRestart();
    expect(result.ok).toBe(false);
    expect(result.message).toBe(PHONE_HOME_RESTART_UNAVAILABLE_STATUS);
    expect(getPhoneHomeLinkState().status).toBe('restart-needed');
  });
});
