import { useEffect, useRef } from 'react';
import { hasMmg } from '../mmg/api';
import { reminderLabel } from '../lib/datetimeLocal';
import { notify } from '../state/notifications';
import { useAppStore } from '../state/appStore';

type ReminderRow = { minutesBefore?: unknown; firedAt?: unknown };

const POLL_MS = 30_000;

/**
 * Polls scheduled tasks and pushes due reminders into NotificationCenter.
 * Marks each reminder with firedAt so it does not repeat after restart.
 */
export function ReminderWatcher() {
  const ready = useAppStore((s) => s.ready);
  const libraryOpen = useAppStore((s) => Boolean(s.status?.open));
  const inFlight = useRef(new Set<string>());

  useEffect(() => {
    if (!ready || !libraryOpen) return;

    let cancelled = false;

    const tick = async () => {
      if (!hasMmg() || cancelled) return;
      try {
        const tasks = await window.mmg.tasks.list();
        const now = Date.now();

        for (const task of tasks) {
          const startIso = typeof task.record.scheduledStart === 'string' ? task.record.scheduledStart : '';
          const startMs = Date.parse(startIso);
          if (!startIso || Number.isNaN(startMs)) continue;

          const reminders = Array.isArray(task.record.reminders)
            ? (task.record.reminders as ReminderRow[])
            : [];
          if (reminders.length === 0) continue;

          const title =
            typeof task.record.title === 'string' && task.record.title.trim()
              ? task.record.title.trim()
              : task.id;

          let dirty = false;
          const next = reminders.map((r) => ({ ...r }));
          const firedKeys: string[] = [];

          for (let i = 0; i < next.length; i++) {
            const row = next[i]!;
            const minutes =
              typeof row.minutesBefore === 'number' && Number.isFinite(row.minutesBefore)
                ? row.minutesBefore
                : null;
            if (minutes == null || minutes < 0) continue;
            if (typeof row.firedAt === 'string' && row.firedAt) continue;

            const fireAt = startMs - minutes * 60_000;
            if (now < fireAt) continue;

            const key = `${task.id}:${minutes}`;
            if (inFlight.current.has(key)) continue;
            inFlight.current.add(key);
            firedKeys.push(key);

            notify('info', `Reminder: ${title} (${reminderLabel(minutes)})`);
            next[i] = { ...row, minutesBefore: minutes, firedAt: new Date().toISOString() };
            dirty = true;
          }

          if (dirty) {
            try {
              await window.mmg.tasks.bulkPatch([task.id], { reminders: next });
            } finally {
              for (const key of firedKeys) inFlight.current.delete(key);
            }
          }
        }
      } catch {
        // Best-effort; next poll retries.
      }
    };

    void tick();
    const id = window.setInterval(() => void tick(), POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [ready, libraryOpen]);

  return null;
}
