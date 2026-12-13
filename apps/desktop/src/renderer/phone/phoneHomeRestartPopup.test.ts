import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PHONE_HOME_OFFLINE_POPUP_TITLE,
  PHONE_HOME_RESTART_NEEDED_POPUP_TITLE,
  phoneHomeLinkShouldAutoReload,
  phoneHomeLinkShouldSoftRecover,
  phoneHomeLinkShowsFullScreenPopup,
  phoneHomeRestartPopupTitles,
} from './phoneHomeRestartPopup';
import {
  checkPhoneHomeLink,
  getPhoneHomeLinkState,
  isPhoneHomeResumeGraceActive,
  notePhoneHomeResume,
  PHONE_HOME_OK_THRESHOLD,
  resetPhoneHomeLinkForTests,
  signalPhoneHomeDown,
} from './phoneHomeLink';

const root = path.dirname(fileURLToPath(import.meta.url));

function readOverlay(): string {
  return readFileSync(path.resolve(root, 'PhoneHomeLinkOverlay.tsx'), 'utf8');
}

function readBannerCss(): string {
  return readFileSync(path.resolve(root, '../styles/app.css'), 'utf8');
}

function readPhoneFrame(): string {
  return readFileSync(path.resolve(root, 'PhoneFrame.tsx'), 'utf8');
}

vi.mock('./phoneBridge', async () => {
  const actual = await vi.importActual<typeof import('./phoneBridge')>('./phoneBridge');
  return {
    ...actual,
    readPhonePairing: () => ({ baseUrl: 'http://100.64.0.1:47321', token: 't' }),
    probePhoneHome: vi.fn(),
  };
});

import { probePhoneHome } from './phoneBridge';

const probe = vi.mocked(probePhoneHome);

describe('phone Home BCC soft banner', () => {
  beforeEach(() => {
    resetPhoneHomeLinkForTests();
    probe.mockReset();
  });

  it('exports banner titles', () => {
    const titles = phoneHomeRestartPopupTitles();
    expect(titles.restartNeeded).toBe('Restart home BCC');
    expect(titles.offline).toBe('Home BCC is offline');
    expect(PHONE_HOME_RESTART_NEEDED_POPUP_TITLE).toBe('Restart home BCC');
    expect(PHONE_HOME_OFFLINE_POPUP_TITLE).toBe('Home BCC is offline');
  });

  it('1. restart-needed → soft banner, not full-screen modal', () => {
    expect(phoneHomeLinkShowsFullScreenPopup('ok')).toBe(false);
    expect(phoneHomeLinkShowsFullScreenPopup('restart-needed')).toBe(false);
    expect(phoneHomeLinkShowsFullScreenPopup('offline')).toBe(false);

    signalPhoneHomeDown('restart-needed', 'Attach needs bounce');
    expect(getPhoneHomeLinkState().status).toBe('restart-needed');

    const overlay = readOverlay();
    expect(overlay).toContain(PHONE_HOME_RESTART_NEEDED_POPUP_TITLE);
    expect(overlay).toContain('phone-home-link-banner');
    expect(overlay).toContain('is-needs-restart');
    // Bound at runtime: data-status={link.status}
    expect(overlay).toContain('data-status={link.status}');
    expect(overlay).not.toContain('ModalBackdrop');
    expect(overlay).toContain('phone-home-check-now');
  });

  it('2. offline after outage → soft offline banner + soft recover', async () => {
    signalPhoneHomeDown('restart-needed', 'needs bounce');
    probe.mockResolvedValue({ ok: false, message: 'The home computer could not be reached.' });

    const outcome = await checkPhoneHomeLink({ baseUrl: 'http://100.64.0.1:47321', token: 't' });
    expect(outcome).toBe('waiting');
    expect(getPhoneHomeLinkState().status).toBe('offline');
    expect(getPhoneHomeLinkState().sawOutage).toBe(true);

    const overlay = readOverlay();
    // Overlay uses the exported constant + runtime data-status={link.status}.
    expect(overlay).toContain('PHONE_HOME_OFFLINE_POPUP_TITLE');
    expect(overlay).toContain('data-status={link.status}');
    expect(overlay).toContain('is-offline');
    expect(overlay).toContain('Home unreachable. Reconnecting');
    expect(phoneHomeLinkShouldAutoReload('recovered')).toBe(false);
    expect(phoneHomeLinkShouldSoftRecover('recovered')).toBe(true);
    expect(PHONE_HOME_OFFLINE_POPUP_TITLE).toBe('Home BCC is offline');
  });

  it('3. Check now still probes', async () => {
    // Explicit offline signal still uses fail-streak hysteresis unless mid-restart.
    signalPhoneHomeDown('offline', 'Restarting home BCC…');
    expect(getPhoneHomeLinkState().status).toBe('offline');
    probe.mockResolvedValue({
      ok: true,
      label: 'Home',
      libraries: [{ id: 'lib', name: 'Lib' }],
    });
    for (let i = 1; i < PHONE_HOME_OK_THRESHOLD; i += 1) {
      await checkPhoneHomeLink({ baseUrl: 'http://100.64.0.1:47321', token: 't' });
    }
    const outcome = await checkPhoneHomeLink({ baseUrl: 'http://100.64.0.1:47321', token: 't' });
    expect(outcome).toBe('recovered');
    expect(getPhoneHomeLinkState().status).toBe('ok');
  });

  it('3b. grace does not block probe recovery after OK_THRESHOLD', async () => {
    signalPhoneHomeDown('offline', 'Restarting home BCC…');
    notePhoneHomeResume();
    expect(isPhoneHomeResumeGraceActive()).toBe(true);
    probe.mockResolvedValue({
      ok: true,
      label: 'Home',
      libraries: [{ id: 'lib', name: 'Lib' }],
    });
    const pairing = { baseUrl: 'http://100.64.0.1:47321', token: 't' };
    expect(await checkPhoneHomeLink(pairing)).toBe('waiting');
    expect(getPhoneHomeLinkState().status).toBe('offline');
    expect(await checkPhoneHomeLink(pairing)).toBe('recovered');
    expect(getPhoneHomeLinkState().status).toBe('ok');
  });

  it('4. reclaim ok space; fixed height only while banner is mounted', () => {
    const overlay = readOverlay();
    const css = readBannerCss();

    expect(overlay).toContain('phone-home-link-banner-status');
    expect(overlay).toContain('phone-home-link-banner-note');
    expect(overlay).toContain('notePhoneHomeResume');
    expect(overlay).toMatch(/title=\{statusLine\}/);
    // Note row always rendered while visible (nbsp when empty) so detail cannot grow the slot.
    expect(overlay).toMatch(/detail \|\| '\\u00a0'/);
    // When ok: return null — zero vertical cost (no always-mounted spacer class).
    expect(overlay).toMatch(/if\s*\(\s*!statusVisible\s*\)\s*return\s+null/);
    expect(overlay).not.toMatch(/['"`]is-ok['"`]/);
    expect(overlay).not.toContain('phone-home-link-banner-spacer');
    expect(overlay).toContain('phoneHomeProbeIntervalMs');
    expect(overlay).toContain('data-resume-hold');

    // Anti-bob while offline/restart-needed only: fixed 56px + ellipsis.
    expect(css).toMatch(/\.phone-home-link-banner\s*\{[^}]*min-height:\s*56px/s);
    expect(css).toMatch(/\.phone-home-link-banner\s*\{[^}]*height:\s*56px/s);
    expect(css).not.toMatch(/\.phone-home-link-banner\.is-ok/);
    expect(css).not.toContain('phone-home-link-banner-spacer');
    expect(css).toMatch(/\.phone-home-link-banner-status[\s\S]*?text-overflow:\s*ellipsis/);
    expect(css).toMatch(/\.phone-home-link-banner-note[\s\S]*?text-overflow:\s*ellipsis/);
  });

  it('5. Phone shell + web phone share the same soft banner in PhoneFrame', () => {
    const frame = readPhoneFrame();
    expect(frame).toContain('PhoneHomeLinkOverlay');
    expect(frame).toMatch(/<PhoneHomeLinkOverlay\s*\/>/);
  });
});
