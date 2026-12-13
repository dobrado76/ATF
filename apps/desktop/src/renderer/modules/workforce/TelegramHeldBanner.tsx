import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Eye, EyeOff, RefreshCw, Send, Trash2, X } from 'lucide-react';
import { flashStatus } from '../../state/statusBar';

type HeldItem = {
  updateId: number;
  summary: string;
  at: string;
  text?: string;
  kind?: 'message' | 'button';
};

function formatLocalTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

/**
 * Compact operational triage banner for stale/held Telegram messages.
 * Mounted in Workforce / CTO Chat (not Settings) and renders nothing when empty.
 */
export function TelegramHeldBanner() {
  const [held, setHeld] = useState<HeldItem[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [openIds, setOpenIds] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const api = window.mmg?.telegram;
    if (!api?.status) return;
    try {
      const status = await api.status();
      setHeld(status?.held ?? []);
    } catch {
      // Telegram service may not be active in remote/preview mode.
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (held.length === 0) return null;

  const toggleFullText = (updateId: number) => {
    setOpenIds((prev) => ({ ...prev, [updateId]: !prev[updateId] }));
  };

  const handleRelease = async (updateId: number) => {
    const api = window.mmg?.telegram;
    if (!api?.releaseHeld) return;
    setBusy(true);
    try {
      const res = await api.releaseHeld(updateId);
      setHeld(res.status?.held ?? []);
      flashStatus(res.message, res.ok ? 'info' : 'warning');
    } finally {
      setBusy(false);
    }
  };

  const handleDismiss = async (updateId: number) => {
    const api = window.mmg?.telegram;
    if (!api?.dismissHeld) return;
    setBusy(true);
    try {
      const res = await api.dismissHeld(updateId);
      setHeld(res.status?.held ?? []);
      flashStatus(res.message, res.ok ? 'info' : 'warning');
    } finally {
      setBusy(false);
    }
  };

  const handleClearAll = async () => {
    const api = window.mmg?.telegram;
    if (!api?.clearHeld) return;
    setBusy(true);
    try {
      const res = await api.clearHeld();
      setHeld(res.status?.held ?? []);
      flashStatus(res.message, res.ok ? 'info' : 'warning');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="kf-banner is-warn" style={{ margin: '8px 12px 0' }} data-testid="telegram-held-banner">
      <div className="kf-card-head">
        <button
          type="button"
          className="kf-rel-chip"
          style={{ background: 'transparent', border: 'none', padding: 0, color: 'inherit', fontWeight: 600 }}
          onClick={() => setExpanded((prev) => !prev)}
          title={expanded ? 'Collapse held Telegram items' : 'Expand held Telegram items (stale messages or button taps that arrived while BCC was offline)'}
        >
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          {' '}
          Telegram: {held.length} held item{held.length === 1 ? '' : 's'} waiting for review
        </button>
        <div className="kf-toolbar-actions">
          <button
            type="button"
            className="kf-icon-btn"
            title="Refresh held Telegram items"
            aria-label="Refresh held Telegram items"
            disabled={busy}
            onClick={() => void refresh()}
          >
            <RefreshCw size={14} />
          </button>
          <button
            type="button"
            className="kf-icon-btn is-danger"
            title="Clear all held Telegram items"
            aria-label="Clear all held Telegram items"
            disabled={busy}
            onClick={() => void handleClearAll()}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {expanded && (
        <div style={{ marginTop: 8, maxHeight: 320, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {held.map((item) => {
            const isButton = item.kind === 'button' || (!item.text && /button/i.test(item.summary));
            const fullText = item.text?.trim() ?? '';
            const hasFullText = fullText.length > 0;
            const isOpen = !!openIds[item.updateId];
            return (
              <div
                key={item.updateId}
                style={{ paddingTop: 8, borderTop: '1px solid var(--color-border)', display: 'flex', flexDirection: 'column', gap: 6 }}
              >
                <div className="kf-card-head" style={{ alignItems: 'center' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="kf-card-meta" style={{ color: 'var(--color-text)', wordBreak: 'break-word' }}>
                      <span className={`kf-badge ${isButton ? 'is-muted' : 'is-warn'}`} style={{ marginRight: 6 }}>
                        {isButton ? 'Expired Telegram button' : 'Stale Telegram message'}
                      </span>
                      {isButton
                        ? 'An inline button tap on an old Telegram message expired before BCC could apply it — safe to dismiss.'
                        : item.summary}
                    </div>
                    <div className="kf-card-meta" title={`UTC: ${item.at} · Update #${item.updateId}`}>
                      {formatLocalTimestamp(item.at)} · Update #{item.updateId}
                    </div>
                  </div>
                  <div className="kf-toolbar-actions">
                    {hasFullText ? (
                      <button
                        type="button"
                        className="kf-icon-btn"
                        title={isOpen ? 'Hide full message' : 'View full message'}
                        aria-label={isOpen ? 'Hide full message' : 'View full message'}
                        onClick={() => toggleFullText(item.updateId)}
                      >
                        {isOpen ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    ) : null}
                    {!isButton ? (
                      <button
                        type="button"
                        className="kf-icon-btn is-ok"
                        title="Send this held message to the CTO"
                        aria-label="Send to CTO"
                        disabled={busy}
                        onClick={() => void handleRelease(item.updateId)}
                      >
                        <Send size={14} />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="kf-icon-btn is-danger"
                      title="Dismiss this held item"
                      aria-label="Dismiss held item"
                      disabled={busy}
                      onClick={() => void handleDismiss(item.updateId)}
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
                {hasFullText && isOpen ? (
                  <pre
                    style={{
                      margin: 0,
                      padding: '8px 10px',
                      borderRadius: 6,
                      background: 'var(--color-surface)',
                      border: '1px solid var(--color-border)',
                      color: 'var(--color-text)',
                      fontSize: 12.5,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      maxHeight: 200,
                      overflowY: 'auto',
                      fontFamily: 'inherit',
                    }}
                  >
                    {fullText}
                  </pre>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
