import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Trash2, X } from 'lucide-react';
import { useNotifications, type AppNotification } from '../state/notifications';
import {
  MAX_TOASTS,
  TOAST_MS,
  mergeToastIds,
  planNewToastIds,
  pruneToastIds,
  selectUnreadToastItems,
} from '../state/notificationToasts';

function formatWhen(createdAt: number): string {
  const delta = Date.now() - createdAt;
  if (delta < 60_000) return 'Just now';
  if (delta < 3_600_000) return `${Math.floor(delta / 60_000)}m ago`;
  if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)}h ago`;
  return new Date(createdAt).toLocaleString();
}

export function NotificationCenter({
  variant = 'desktop',
}: {
  variant?: 'desktop' | 'phone';
}) {
  const navigate = useNavigate();
  const items = useNotifications((s) => s.items);
  const markAllRead = useNotifications((s) => s.markAllRead);
  const markRead = useNotifications((s) => s.markRead);
  const dismiss = useNotifications((s) => s.dismiss);
  const clear = useNotifications((s) => s.clear);
  const clearRead = useNotifications((s) => s.clearRead);
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const unread = items.filter((i) => !i.read).length;

  // Transient toasts — do not mark read on show; do not steal focus.
  const [toasts, setToasts] = useState<string[]>([]);
  const seenToastIds = useRef<Set<string>>(new Set());
  const toastTimersRef = useRef<Map<string, number>>(new Map());

  const clearToastTimer = (id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
  };

  const scheduleToastHide = (id: string) => {
    clearToastTimer(id);
    const timer = window.setTimeout(() => {
      toastTimersRef.current.delete(id);
      setToasts((t) => t.filter((toastId) => toastId !== id));
    }, TOAST_MS);
    toastTimersRef.current.set(id, timer);
  };

  const dropToast = (id: string) => {
    clearToastTimer(id);
    setToasts((t) => t.filter((toastId) => toastId !== id));
  };

  // Sync toast stack with unread state (markRead / markAllRead / dismiss / clear).
  useEffect(() => {
    setToasts((prev) => {
      const next = pruneToastIds(prev, items);
      if (next.length === prev.length) return prev;
      for (const id of prev) {
        if (!next.includes(id)) clearToastTimer(id);
      }
      return next;
    });
  }, [items]);

  // Enqueue toasts promptly when notify() adds unread items (same commit cycle as bell badge).
  useEffect(() => {
    const { enqueueIds } = planNewToastIds({
      items,
      seenIds: seenToastIds.current,
      panelOpen: open,
      maxToasts: MAX_TOASTS,
    });
    if (enqueueIds.length === 0) return;
    setToasts((prev) => mergeToastIds(prev, enqueueIds, MAX_TOASTS));
    for (const id of enqueueIds) scheduleToastHide(id);
  }, [items, open]);

  useEffect(() => {
    return () => {
      for (const timer of toastTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      toastTimersRef.current.clear();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      const bell = (event.target as HTMLElement | null)?.closest?.('[data-testid="notification-bell"]');
      if (bell) return;
      setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onPointer);
    };
  }, [open]);

  const openItem = (item: AppNotification) => {
    markRead(item.id);
    dropToast(item.id);
    if (item.href) {
      setOpen(false);
      navigate(item.href);
    }
  };

  const visibleToasts = selectUnreadToastItems(toasts, items);

  return (
    <>
      <button
        type="button"
        className={
          variant === 'phone'
            ? `kf-icon-btn phone-badge-btn${unread ? ' is-warn' : ''}`
            : `btn icon${unread ? ' icon-with-count' : ''}`
        }
        data-testid="notification-bell"
        onClick={() => setOpen((v) => !v)}
        title={unread ? `Notifications (${unread} unread)` : 'Notifications'}
        aria-label={unread ? `Notifications (${unread} unread)` : 'Notifications'}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <Bell size={variant === 'phone' ? 16 : 15} strokeWidth={1.75} aria-hidden />
        {unread ? <span className={variant === 'phone' ? 'phone-mini-badge' : 'btn-count'}>{unread}</span> : null}
      </button>

      {open ? (
        <div
          ref={panelRef}
          className={`notification-panel${variant === 'phone' ? ' is-phone' : ''}`}
          role="dialog"
          aria-label="Notification history"
          data-testid="notification-panel"
        >
          <div className="notification-panel-head">
            <strong>Notifications</strong>
            <div className="notification-panel-actions">
              <button
                type="button"
                className="kf-icon-btn"
                title="Mark all read"
                aria-label="Mark all read"
                disabled={unread === 0}
                onClick={() => markAllRead()}
              >
                <CheckCheck size={14} aria-hidden />
              </button>
              <button
                type="button"
                className="kf-icon-btn"
                title="Clear read"
                aria-label="Clear read notifications"
                disabled={!items.some((i) => i.read)}
                onClick={() => clearRead()}
              >
                <Trash2 size={14} aria-hidden />
              </button>
              <button
                type="button"
                className="kf-icon-btn is-danger"
                title="Clear all"
                aria-label="Clear all notifications"
                disabled={items.length === 0}
                onClick={() => clear()}
              >
                <X size={14} aria-hidden />
              </button>
            </div>
          </div>

          {items.length === 0 ? (
            <div className="empty notification-empty">Nothing yet.</div>
          ) : (
            <ul className="notification-list">
              {items.map((i) => (
                <li
                  key={i.id}
                  className={`notification-item tone-${i.tone}${i.read ? ' is-read' : ' is-unread'}`}
                >
                  <button
                    type="button"
                    className="notification-item-body"
                    onClick={() => openItem(i)}
                    title={i.href ? 'Open' : i.message}
                  >
                    <span className="notification-item-message">{i.message}</span>
                    <span className="notification-item-meta">
                      {!i.read ? <span className="notification-unread-dot" aria-label="Unread" /> : null}
                      <span>{formatWhen(i.createdAt)}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="kf-icon-btn"
                    title="Dismiss"
                    aria-label="Dismiss notification"
                    onClick={() => dismiss(i.id)}
                  >
                    <X size={13} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      <div className={`toast-stack${variant === 'phone' ? ' is-phone' : ''}`} aria-live="polite" aria-relevant="additions">
        {visibleToasts.map((i) => (
          <button
            key={i.id}
            type="button"
            className={`toast tone-${i.tone}`}
            data-testid="notification-toast"
            data-notification-id={i.id}
            tabIndex={-1}
            onClick={() => {
              markRead(i.id);
              dropToast(i.id);
              if (i.href) navigate(i.href);
            }}
            title={i.href ? 'Open notification' : i.message}
          >
            <span className="toast-message">{i.message}</span>
          </button>
        ))}
      </div>
    </>
  );
}
