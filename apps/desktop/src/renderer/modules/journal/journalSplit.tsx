import type { PointerEvent as ReactPointerEvent } from 'react';

export function clampSplit(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function beginSplitDrag(
  event: ReactPointerEvent<HTMLDivElement>,
  host: HTMLElement | null,
  apply: (percent: number) => void,
  commit: () => void,
) {
  if (event.button !== 0 || !host) return;
  event.preventDefault();
  const handle = event.currentTarget;
  const update = (clientX: number) => {
    const rect = host.getBoundingClientRect();
    if (rect.width <= 0) return;
    apply(((clientX - rect.left) / rect.width) * 100);
  };
  update(event.clientX);
  const stop = (ev: PointerEvent) => {
    if (handle.hasPointerCapture(ev.pointerId)) {
      try { handle.releasePointerCapture(ev.pointerId); } catch { /* capture already released */ }
    }
    handle.removeEventListener('pointermove', updateMove);
    handle.removeEventListener('pointerup', stop);
    handle.removeEventListener('pointercancel', stop);
    commit();
  };
  const updateMove = (ev: PointerEvent) => update(ev.clientX);
  handle.addEventListener('pointermove', updateMove);
  handle.addEventListener('pointerup', stop);
  handle.addEventListener('pointercancel', stop);
  try {
    handle.setPointerCapture(event.pointerId);
  } catch {
    // A pointer that is already gone cannot be captured. Listeners on the handle still track the drag.
  }
}

export function Splitter({
  label,
  value,
  min,
  max,
  onPointerDown,
  onStep,
  onDoubleClick,
  className = 'journal-split-resizer',
  testId,
  title,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onStep: (delta: number) => void;
  onDoubleClick?: () => void;
  className?: string;
  testId?: string;
  title?: string;
}) {
  return (
    <div
      className={className}
      data-testid={testId}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      title={title}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        onStep(event.key === 'ArrowLeft' ? -2 : 2);
      }}
    />
  );
}
