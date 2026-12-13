import { beforeEach, describe, expect, it } from 'vitest';
import {
  dismissPhoneHomeRestartNeeded,
  getPhoneHomeLinkState,
  getPhoneHomeOkStreakForTests,
  isPhoneHomeResumeGraceActive,
  looksLikeHomeRestartNeeded,
  looksLikeHomeUnreachable,
  notePhoneHomeResume,
  phoneHomeProbeIntervalMs,
  PHONE_HOME_FAIL_THRESHOLD,
  PHONE_HOME_OK_THRESHOLD,
  PHONE_HOME_PROBE_OFFLINE_MS,
  PHONE_HOME_PROBE_RESUME_MS,
  PHONE_HOME_RESUME_GRACE_MS,
  resetPhoneHomeLinkForTests,
  setPhoneHomeGraceUntilForTests,
  signalPhoneHomeDown,
  signalPhoneHomeOk,
} from './phoneHomeLink';

describe('phoneHomeLink', () => {
  beforeEach(() => {
    resetPhoneHomeLinkForTests();
  });

  it('detects library-access restart signals but not generic phone refusals', () => {
    expect(looksLikeHomeRestartNeeded('That operation is not available through library access.')).toBe(true);
    expect(looksLikeHomeRestartNeeded('That operation is not available on the phone.')).toBe(false);
    expect(looksLikeHomeUnreachable('Failed to fetch')).toBe(true);
    expect(looksLikeHomeUnreachable('That operation is not available on the phone.')).toBe(false);
  });

  it('does not flip offline before FAIL_THRESHOLD consecutive failures', () => {
    for (let i = 1; i < PHONE_HOME_FAIL_THRESHOLD; i += 1) {
      signalPhoneHomeDown('offline', `blip ${i}`);
      expect(getPhoneHomeLinkState().status).toBe('ok');
    }
    signalPhoneHomeDown('offline', `blip ${PHONE_HOME_FAIL_THRESHOLD}`);
    expect(getPhoneHomeLinkState().status).toBe('offline');
  });

  it('does not flap offline↔ok on intermittent probe failures', () => {
    // fail, ok, fail, ok… never reaches consecutive FAIL_THRESHOLD
    for (let i = 0; i < PHONE_HOME_FAIL_THRESHOLD * 2; i += 1) {
      signalPhoneHomeDown('offline', `intermittent ${i}`);
      expect(getPhoneHomeLinkState().status).toBe('ok');
      signalPhoneHomeOk('alive');
      expect(getPhoneHomeLinkState().status).toBe('ok');
    }
  });

  it('absorbs brief failures during resume grace without flipping offline', () => {
    notePhoneHomeResume();
    expect(PHONE_HOME_RESUME_GRACE_MS).toBeGreaterThanOrEqual(20_000);
    expect(isPhoneHomeResumeGraceActive()).toBe(true);
    for (let i = 0; i < PHONE_HOME_FAIL_THRESHOLD + 3; i += 1) {
      signalPhoneHomeDown('offline', `resume blip ${i}`);
      expect(getPhoneHomeLinkState().status).toBe('ok');
    }
    // Grace expired — consecutive failures can confirm offline.
    setPhoneHomeGraceUntilForTests(0);
    for (let i = 1; i < PHONE_HOME_FAIL_THRESHOLD; i += 1) {
      signalPhoneHomeDown('offline', `after grace ${i}`);
      expect(getPhoneHomeLinkState().status).toBe('ok');
    }
    signalPhoneHomeDown('offline', 'after grace final');
    expect(getPhoneHomeLinkState().status).toBe('offline');
  });

  it('grace does not block OK recovery after OK_THRESHOLD successes', () => {
    signalPhoneHomeDown('offline', 'Restarting home Business Control Centre…');
    expect(getPhoneHomeLinkState().status).toBe('offline');

    notePhoneHomeResume();
    expect(isPhoneHomeResumeGraceActive()).toBe(true);

    // Partial OK during grace — still offline until threshold.
    signalPhoneHomeOk('wake ok 0');
    expect(getPhoneHomeLinkState().status).toBe('offline');
    signalPhoneHomeDown('offline', 'wake fail 0');
    expect(getPhoneHomeLinkState().status).toBe('offline');
    expect(getPhoneHomeOkStreakForTests()).toBeGreaterThanOrEqual(1);

    // Threshold met during grace — clear immediately (no ~28s sticky false-offline).
    signalPhoneHomeOk('wake ok 1');
    expect(getPhoneHomeLinkState().status).toBe('ok');
    expect(isPhoneHomeResumeGraceActive()).toBe(true);
  });

  it('slows probe cadence during resume grace so 3s offline probes do not thrash', () => {
    notePhoneHomeResume();
    expect(phoneHomeProbeIntervalMs('offline')).toBe(PHONE_HOME_PROBE_RESUME_MS);
    expect(PHONE_HOME_PROBE_RESUME_MS).toBeGreaterThan(PHONE_HOME_PROBE_OFFLINE_MS);
    setPhoneHomeGraceUntilForTests(0);
    expect(phoneHomeProbeIntervalMs('offline')).toBe(PHONE_HOME_PROBE_OFFLINE_MS);
  });

  it('keeps sticky offline until OK_THRESHOLD consecutive successes', () => {
    signalPhoneHomeDown('offline', 'Restarting home Business Control Centre…');
    expect(getPhoneHomeLinkState().status).toBe('offline');

    signalPhoneHomeOk('invoke 1');
    expect(getPhoneHomeLinkState().status).toBe('offline');

    // Intermittent fail must not wipe OK progress while offline.
    signalPhoneHomeDown('offline', 'The home computer could not be reached.');
    expect(getPhoneHomeLinkState().status).toBe('offline');

    signalPhoneHomeOk('invoke 2');
    expect(getPhoneHomeLinkState().status).toBe('ok');
  });

  it('applies recovery grace so immediate post-recover blips do not re-flip offline', () => {
    signalPhoneHomeDown('offline', 'Restarting home Business Control Centre…');
    for (let i = 0; i < PHONE_HOME_OK_THRESHOLD; i += 1) {
      signalPhoneHomeOk(`recover ${i}`);
    }
    expect(getPhoneHomeLinkState().status).toBe('ok');

    for (let i = 0; i < PHONE_HOME_FAIL_THRESHOLD + 2; i += 1) {
      signalPhoneHomeDown('offline', `post recover ${i}`);
      expect(getPhoneHomeLinkState().status).toBe('ok');
    }
  });

  it('forces offline immediately for an explicit restart message', () => {
    notePhoneHomeResume();
    signalPhoneHomeDown('offline', 'Restarting home Business Control Centre…');
    expect(getPhoneHomeLinkState().status).toBe('offline');
  });

  it('keeps restart-needed until dismiss or outage', () => {
    signalPhoneHomeDown('restart-needed', 'needs bounce');
    expect(getPhoneHomeLinkState().status).toBe('restart-needed');
    signalPhoneHomeOk();
    expect(getPhoneHomeLinkState().status).toBe('restart-needed');
    dismissPhoneHomeRestartNeeded();
    expect(getPhoneHomeLinkState().status).toBe('ok');
  });

  it('does not clear restart-needed via soft ok while home never went down', () => {
    signalPhoneHomeDown('restart-needed', 'stale main');
    signalPhoneHomeOk('still up');
    expect(getPhoneHomeLinkState().status).toBe('restart-needed');
    signalPhoneHomeOk('force clear', { force: true });
    expect(getPhoneHomeLinkState().status).toBe('ok');
  });

  it('recovers offline from successful invoke signals within OK_THRESHOLD', () => {
    signalPhoneHomeDown('offline', 'Restarting home Business Control Centre…');
    expect(getPhoneHomeLinkState().status).toBe('offline');

    signalPhoneHomeOk('invoke 1');
    expect(getPhoneHomeLinkState().status).toBe('offline');

    signalPhoneHomeOk('invoke 2');
    expect(getPhoneHomeLinkState().status).toBe('ok');
    expect(getPhoneHomeLinkState().sawOutage).toBe(false);
  });

  it('does not let flapping offline signals erase invoke recovery progress', () => {
    signalPhoneHomeDown('offline', 'Restarting home Business Control Centre…');
    expect(getPhoneHomeLinkState().status).toBe('offline');

    signalPhoneHomeOk('invoke 1');
    expect(getPhoneHomeLinkState().status).toBe('offline');

    // Probe/blip while already offline must not wipe the OK streak.
    signalPhoneHomeDown('offline', 'The home computer could not be reached.');
    expect(getPhoneHomeLinkState().status).toBe('offline');

    signalPhoneHomeOk('invoke 2');
    expect(getPhoneHomeLinkState().status).toBe('ok');
  });

  it('force-clears offline on a single successful live call even during resume grace', () => {
    signalPhoneHomeDown('offline', 'Restarting home Business Control Centre…');
    notePhoneHomeResume();
    signalPhoneHomeOk('live refresh', { force: true });
    expect(getPhoneHomeLinkState().status).toBe('ok');
  });
});
