import { useEffect, useState } from 'react';
import { RefreshCw, RotateCw, X } from 'lucide-react';
import { readPhonePairing } from './phoneBridge';
import {
  emitPhoneHomeRecovered,
  phoneHomeLinkShouldSoftRecover,
  PHONE_HOME_OFFLINE_POPUP_TITLE,
  PHONE_HOME_RESTART_NEEDED_POPUP_TITLE,
} from './phoneHomeRestartPopup';
import { requestHomeBccRestart } from './phoneHomeRestart';
import {
  checkPhoneHomeLink,
  dismissPhoneHomeRestartNeeded,
  getPhoneHomeGraceUntil,
  getPhoneHomeLinkState,
  isPhoneHomeResumeGraceActive,
  notePhoneHomeResume,
  phoneHomeProbeIntervalMs,
  subscribePhoneHomeLink,
  type PhoneHomeLinkState,
} from './phoneHomeLink';

function elapsedLabel(since: number | null): string {
  if (!since) return '';
  const seconds = Math.max(1, Math.round((Date.now() - since) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return `${minutes}m ${rem}s`;
}

function primaryStatusLine(input: {
  offline: boolean;
  since: number | null;
  checking: boolean;
  resumeHold: boolean;
}): string {
  if (input.resumeHold && input.offline) {
    const parts = ['Reconnecting…'];
    if (input.since) parts.push(elapsedLabel(input.since));
    return parts.join(' · ');
  }
  const base = input.offline
    ? 'Home unreachable. Reconnecting…'
    : 'Home is up — restart the desktop main process for Attach / policy.';
  const parts = [base];
  if (input.since) parts.push(elapsedLabel(input.since));
  if (input.checking) parts.push('Checking…');
  return parts.join(' · ');
}

/**
 * Soft top banner while home is unreachable or needs restart (online-only Phone).
 * When home is ok, renders nothing (zero layout cost). While visible, height is
 * fixed at 56px with ellipsis so Checking/elapsed/detail never resize the page.
 * Anti-flap for ok↔offline relies on resume grace + FAIL/OK hysteresis in phoneHomeLink.
 */
export function PhoneHomeLinkOverlay() {
  const [link, setLink] = useState<PhoneHomeLinkState>(() => getPhoneHomeLinkState());
  const [checking, setChecking] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [resumeHoldUntil, setResumeHoldUntil] = useState(() => getPhoneHomeGraceUntil());

  useEffect(() => subscribePhoneHomeLink(setLink), []);

  useEffect(() => {
    const bumpResume = () => {
      notePhoneHomeResume();
      setResumeHoldUntil(getPhoneHomeGraceUntil());
    };
    bumpResume();
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      bumpResume();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);

  const resumeHold = now < resumeHoldUntil || isPhoneHomeResumeGraceActive(now);
  const statusVisible = link.status !== 'ok';

  useEffect(() => {
    if (!statusVisible && !resumeHold) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [statusVisible, resumeHold]);

  useEffect(() => {
    if (!readPhonePairing()) return undefined;
    let cancelled = false;
    let timer: number | undefined;

    const run = async () => {
      if (cancelled) return;
      const hold = isPhoneHomeResumeGraceActive();
      // Sticky Checking during resume hold — avoid 3s true/false flicker driving flap.
      setChecking(true);
      try {
        const outcome = await checkPhoneHomeLink();
        if (cancelled) return;
        if (phoneHomeLinkShouldSoftRecover(outcome)) {
          emitPhoneHomeRecovered();
        }
      } finally {
        if (!cancelled && !isPhoneHomeResumeGraceActive()) {
          setChecking(false);
        } else if (!cancelled && hold) {
          setChecking(true);
        }
      }
    };

    const scheduleNext = () => {
      if (cancelled) return;
      const ms = phoneHomeProbeIntervalMs(getPhoneHomeLinkState().status);
      timer = window.setTimeout(() => {
        void run().finally(() => {
          if (!cancelled) scheduleNext();
        });
      }, ms);
    };

    void run().finally(() => {
      if (!cancelled) scheduleNext();
    });

    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  // Zero vertical cost when home is fine — no permanent spacer slot.
  if (!statusVisible) return null;

  const busy = checking || restarting;
  const offline = link.status === 'offline';
  const title = offline ? PHONE_HOME_OFFLINE_POPUP_TITLE : PHONE_HOME_RESTART_NEEDED_POPUP_TITLE;
  const statusLine = primaryStatusLine({ offline, since: link.since, checking, resumeHold });
  const detail = link.message?.trim() || '';

  const runCheckNow = () => {
    setChecking(true);
    void checkPhoneHomeLink()
      .then((outcome) => {
        if (phoneHomeLinkShouldSoftRecover(outcome)) emitPhoneHomeRecovered();
      })
      .finally(() => setChecking(false));
  };

  const bannerClass = [
    'phone-home-link-banner',
    offline ? 'is-offline' : 'is-needs-restart',
  ].join(' ');

  return (
    <div
      className={bannerClass}
      role="status"
      aria-live="polite"
      data-testid="phone-home-link-overlay"
      data-status={link.status}
      data-resume-hold={resumeHold ? 'true' : undefined}
    >
      <RefreshCw size={14} className={offline || checking || resumeHold ? 'spin' : undefined} aria-hidden />
      <div className="phone-home-link-banner-copy">
        <strong className="phone-home-link-banner-title">{title}</strong>
        <span className="phone-home-link-banner-status" title={statusLine}>
          {statusLine}
          <span className="visually-hidden">{now}</span>
        </span>
        <span
          className="phone-home-link-banner-note"
          title={detail || undefined}
          data-empty={detail ? undefined : 'true'}
        >
          {detail || '\u00a0'}
        </span>
      </div>
      <div className="phone-home-link-banner-actions">
        <button
          type="button"
          className="kf-icon-btn"
          disabled={busy}
          title="Check now"
          aria-label="Check now"
          data-testid="phone-home-check-now"
          onClick={runCheckNow}
        >
          <RefreshCw size={14} />
        </button>
        {!offline ? (
          <button
            type="button"
            className="kf-icon-btn is-warn"
            disabled={busy}
            title="Restart home BCC"
            aria-label="Restart home BCC"
            data-testid="phone-restart-home-bcc"
            onClick={() => {
              setRestarting(true);
              void requestHomeBccRestart().finally(() => setRestarting(false));
            }}
          >
            <RotateCw size={14} />
          </button>
        ) : null}
        {!offline ? (
          <button
            type="button"
            className="kf-icon-btn"
            title="Dismiss"
            aria-label="Dismiss"
            data-testid="phone-restart-dismiss"
            disabled={busy}
            onClick={() => dismissPhoneHomeRestartNeeded()}
          >
            <X size={14} />
          </button>
        ) : null}
      </div>
    </div>
  );
}
