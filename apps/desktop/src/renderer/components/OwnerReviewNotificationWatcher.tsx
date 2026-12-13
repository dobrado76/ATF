import { useEffect, useRef } from 'react';
import { hasMmg, subscribeDataChanged } from '../mmg/api';
import { useAppStore } from '../state/appStore';
import {
  detectNewAwaitingReviewTasks,
  emitAwaitingReviewNotifications,
  listOwnerReviewableTaskIds,
  ownerReviewHrefDesktop,
  ownerReviewHrefPhone,
  type OwnerNotificationDesk,
} from '../state/ownerNotificationProducers';
import { PHONE_WORKFORCE_DESK_UPDATED_EVENT } from '../phone/phoneApprovalsBadge';

function isPhoneSurface(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location?.hash?.replace(/^#/, '') || window.location?.pathname || '';
  return path === '/phone' || path.startsWith('/phone/');
}

/**
 * Watches the workforce desk and pushes one Owner notification per task that
 * newly enters awaiting_review (post-QA / checks pass — same exclusion as Waiting for you).
 */
export function OwnerReviewNotificationWatcher() {
  const ready = useAppStore((s) => s.ready);
  const libraryOpen = useAppStore((s) => Boolean(s.status?.open));
  const phone = isPhoneSurface();
  const seenIds = useRef<Set<string>>(new Set());
  const bootstrapped = useRef(false);

  useEffect(() => {
    // Desktop needs an open library; Phone uses the paired bridge (snapshot may work without appStore).
    if (!phone && (!ready || !libraryOpen)) {
      seenIds.current = new Set();
      bootstrapped.current = false;
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const refresh = async () => {
      if (!hasMmg() || cancelled) return;
      const api = window.mmg?.workforce;
      if (!api?.snapshot) return;
      try {
        const res = (await api.snapshot()) as { ok?: boolean; desk?: OwnerNotificationDesk };
        if (cancelled || !res?.ok || !res.desk) return;
        const currentIds = listOwnerReviewableTaskIds(res.desk);

        if (!bootstrapped.current) {
          // Seed without spamming toasts for work already waiting at session start.
          seenIds.current = new Set(currentIds);
          bootstrapped.current = true;
          return;
        }

        const newcomers = detectNewAwaitingReviewTasks(seenIds.current, res.desk);
        seenIds.current = new Set(currentIds);
        if (newcomers.length === 0) return;

        emitAwaitingReviewNotifications(newcomers, {
          hrefForTask: phone ? ownerReviewHrefPhone : ownerReviewHrefDesktop,
        });
      } catch {
        // Best-effort; next tick retries.
      }
    };

    void refresh();
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void refresh();
      }, 400);
    };
    const unsub = subscribeDataChanged(schedule);
    const onPhoneDesk = () => schedule();
    window.addEventListener(PHONE_WORKFORCE_DESK_UPDATED_EVENT, onPhoneDesk);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      unsub();
      window.removeEventListener(PHONE_WORKFORCE_DESK_UPDATED_EVENT, onPhoneDesk);
    };
  }, [ready, libraryOpen, phone]);

  return null;
}
