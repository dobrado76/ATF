import { useEffect, useRef } from 'react';

/** Local calendar day as `YYYY-MM-DD` (not UTC). */
export function localDayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * While this section is mounted, detect local midnight rollover (and wake/focus)
 * and invoke `onDayChange` so "today" UI can refresh. Cheap date checks run on
 * an interval; the callback only fires when the calendar day actually changes.
 */
export function useCalendarDayRefresh(
  onDayChange: () => void,
  /** How often to compare the local date. Default 1 minute. */
  intervalMs = 60_000,
): void {
  const callbackRef = useRef(onDayChange);
  callbackRef.current = onDayChange;
  const dayRef = useRef(localDayKey());

  useEffect(() => {
    const check = () => {
      const next = localDayKey();
      if (next === dayRef.current) return;
      dayRef.current = next;
      callbackRef.current();
    };

    const timer = window.setInterval(check, Math.max(15_000, intervalMs));
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [intervalMs]);
}
