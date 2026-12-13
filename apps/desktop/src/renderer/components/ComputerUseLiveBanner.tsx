import { useEffect, useState } from 'react';
import { Check, Globe, Monitor, OctagonX, ShieldAlert, X } from 'lucide-react';
import type { ComputerUseSessionSummary } from '@mmg/domain/workforce';
import { flashStatus } from '../state/statusBar';

const POLL_MS = 2500;

function formatDurationCap(ms: number): string {
  const sec = Math.max(1, Math.round(ms / 1000));
  if (sec < 60) return `${sec}s`;
  const min = Math.round(sec / 60);
  return `${min}m`;
}

export function ComputerUseLiveBanner({ compact = false }: { compact?: boolean }) {
  const [sessions, setSessions] = useState<ComputerUseSessionSummary[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      const api = window.mmg?.workforce;
      if (!api?.computerUseList) return;
      try {
        const res = await api.computerUseList();
        if (!active || !res?.ok || !Array.isArray(res.sessions)) return;
        const relevant = (res.sessions as unknown as ComputerUseSessionSummary[]).filter(
          (s) => s.status === 'pending_approval' || s.status === 'running',
        );
        setSessions(relevant);
      } catch {
        // Ignore transient poll errors (e.g. phone offline).
      }
    };
    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, POLL_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  if (sessions.length === 0) return null;

  const approve = async (session: ComputerUseSessionSummary) => {
    const api = window.mmg?.workforce;
    if (!api?.computerUseApprove) return;
    setBusyId(session.id);
    try {
      const res = await api.computerUseApprove(session.id);
      if (res.ok) {
        flashStatus(`Computer Use session ${session.id} approved and running.`, 'success');
      } else {
        flashStatus(res.message ?? `Failed to approve ${session.id}.`, 'error');
      }
      const list = await api.computerUseList();
      if (list?.ok && Array.isArray(list.sessions)) {
        setSessions(
          (list.sessions as unknown as ComputerUseSessionSummary[]).filter(
            (s) => s.status === 'pending_approval' || s.status === 'running',
          ),
        );
      }
    } finally {
      setBusyId(null);
    }
  };

  const reject = async (session: ComputerUseSessionSummary) => {
    const api = window.mmg?.workforce;
    if (!api?.computerUseReject) return;
    setBusyId(session.id);
    try {
      await api.computerUseReject({ sessionId: session.id, reason: 'Rejected from live banner' });
      flashStatus(`Computer Use session ${session.id} rejected.`, 'warning');
      setSessions((prev) => prev.filter((s) => s.id !== session.id));
    } finally {
      setBusyId(null);
    }
  };

  const emergencyStop = async (sessionId?: string) => {
    const api = window.mmg?.workforce;
    if (!api?.computerUseEmergencyStop) return;
    setBusyId(sessionId ?? 'ALL');
    try {
      const res = await api.computerUseEmergencyStop(sessionId);
      flashStatus(
        `Emergency Stop triggered — halted ${res.stoppedCount ?? 1} Computer Use session(s).`,
        'warning',
      );
      setSessions((prev) => (sessionId ? prev.filter((s) => s.id !== sessionId) : []));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className={`cu-live-stack${compact ? ' is-compact' : ''}`}
      role="region"
      aria-label="Live Computer Use controls"
      data-testid="computer-use-live-banner"
    >
      {sessions.map((session) => {
        const isPending = session.status === 'pending_approval';
        const isNative = session.backend === 'native_desktop';
        const BackendIcon = isNative ? Monitor : Globe;
        const target = isNative
          ? session.policy.targetWindowTitlePattern || 'Windows desktop'
          : session.initialUrl || 'Playwright browser';
        const actor = session.employeeName || session.employeeId || 'QA Employee';
        const disabled = busyId === session.id || busyId === 'ALL';

        return (
          <div
            key={session.id}
            className={`cu-live-banner ${isPending ? 'cu-live-banner--pending' : 'cu-live-banner--running'}`}
            data-testid={`computer-use-banner-${session.status}`}
          >
            <div className="cu-live-banner-main">
              <span className="cu-live-banner-icon" aria-hidden>
                {isPending ? <ShieldAlert size={15} /> : <BackendIcon size={15} />}
              </span>
              <div className="cu-live-banner-text">
                <div className="cu-live-banner-title">
                  <strong>
                    {isPending
                      ? `Computer Use approval needed (${actor})`
                      : `Computer Use running (${actor})`}
                  </strong>
                  <span className="cu-live-pill">
                    {isNative ? 'Native Windows' : 'Playwright QA'}
                  </span>
                  <span className="cu-live-pill">
                    {isPending
                      ? `Cap: ${session.policy.maxSteps} steps · ${formatDurationCap(session.policy.maxDurationMs)}`
                      : `Step ${session.stepCount}/${session.policy.maxSteps}`}
                  </span>
                </div>
                <div className="cu-live-banner-meta">
                  <span>Target: {target}</span>
                  {session.reason ? <span>· {session.reason}</span> : null}
                  {isPending ? (
                    <span className="cu-live-cost-note">
                      · Long-running &amp; higher token usage — will not start until approved
                    </span>
                  ) : session.lastAction ? (
                    <span>· Last action: {session.lastAction}</span>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="cu-live-banner-actions">
              {isPending ? (
                <>
                  <button
                    type="button"
                    className="cu-btn-approve"
                    disabled={disabled}
                    onClick={() => void approve(session)}
                    title="Approve and start this Computer Use session"
                    data-testid="computer-use-approve-btn"
                  >
                    <Check size={14} aria-hidden />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    className="kf-icon-btn is-danger"
                    disabled={disabled}
                    onClick={() => void reject(session)}
                    title="Reject Computer Use request"
                    aria-label="Reject Computer Use request"
                    data-testid="computer-use-reject-btn"
                  >
                    <X size={14} aria-hidden />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="cu-btn-stop"
                  disabled={disabled}
                  onClick={() => void emergencyStop(session.id)}
                  title="Immediately halt this Computer Use session"
                  data-testid="computer-use-stop-btn"
                >
                  <OctagonX size={14} aria-hidden />
                  <span>Emergency Stop</span>
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
