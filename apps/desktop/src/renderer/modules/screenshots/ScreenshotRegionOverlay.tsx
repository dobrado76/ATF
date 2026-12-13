import { useEffect, useRef, useState } from 'react';

/** Full-screen drag selector for region capture. Escape cancels. */
export function ScreenshotRegionOverlay() {
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);
  const [current, setCurrent] = useState<{ x: number; y: number } | null>(null);
  const dragging = useRef(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        void window.mmg.screenshots.completeRegion({ cancelled: true });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const rect = origin && current
    ? {
        x: Math.min(origin.x, current.x),
        y: Math.min(origin.y, current.y),
        width: Math.abs(current.x - origin.x),
        height: Math.abs(current.y - origin.y),
      }
    : null;

  return (
    <div
      className="screenshot-region"
      onMouseDown={(event) => {
        dragging.current = true;
        setOrigin({ x: event.clientX, y: event.clientY });
        setCurrent({ x: event.clientX, y: event.clientY });
      }}
      onMouseMove={(event) => {
        if (!dragging.current) return;
        setCurrent({ x: event.clientX, y: event.clientY });
      }}
      onMouseUp={() => {
        if (!dragging.current || !rect) {
          void window.mmg.screenshots.completeRegion({ cancelled: true });
          return;
        }
        dragging.current = false;
        if (rect.width < 4 || rect.height < 4) {
          void window.mmg.screenshots.completeRegion({ cancelled: true });
          return;
        }
        void window.mmg.screenshots.completeRegion(rect);
      }}
    >
      <div className="screenshot-region__hint">Drag to select a region · Esc to cancel</div>
      {rect ? (
        <div
          className="screenshot-region__box"
          style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
        />
      ) : null}
    </div>
  );
}
