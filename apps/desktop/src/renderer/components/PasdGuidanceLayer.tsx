import { useEffect, useState } from 'react';

export type PasdHighlightTarget = {
  id: string;
  label: string;
  selector?: string;
};

type Box = { id: string; label: string; top: number; left: number; width: number; height: number };

function measureTargets(targets: PasdHighlightTarget[]): Box[] {
  const boxes: Box[] = [];
  for (const target of targets) {
    const selector = target.selector ?? `[data-pasd-target="${target.id}"]`;
    const el = document.querySelector(selector);
    if (!(el instanceof HTMLElement)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue;
    boxes.push({
      id: target.id,
      label: target.label,
      top: rect.top + window.scrollY,
      left: rect.left + window.scrollX,
      width: rect.width,
      height: rect.height,
    });
  }
  return boxes;
}

/** Non-interactive highlight overlays — never clicks or types. */
export function PasdGuidanceLayer({
  targets,
  onDismiss,
}: {
  targets: PasdHighlightTarget[];
  onDismiss?: () => void;
}) {
  const [boxes, setBoxes] = useState<Box[]>([]);
  const key = targets.map((t) => t.id).join('|');

  useEffect(() => {
    if (!targets.length) {
      setBoxes([]);
      return;
    }
    const tick = () => setBoxes(measureTargets(targets));
    tick();
    const timer = window.setInterval(tick, 500);
    window.addEventListener('resize', tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('resize', tick);
    };
  }, [key]);

  if (!targets.length) return null;

  return (
    <div className="pasd-guidance-layer" aria-live="polite" data-testid="pasd-guidance-layer">
      {boxes.map((box, index) => (
        <div
          key={box.id}
          className="pasd-guidance-box"
          style={{
            top: box.top - 4,
            left: box.left - 4,
            width: box.width + 8,
            height: box.height + 8,
          }}
        >
          <span className="pasd-guidance-label">
            {index + 1}. {box.label}
          </span>
        </div>
      ))}
      {targets.length > 0 && boxes.length === 0 ? (
        <div className="pasd-guidance-miss">
          Highlight targets not visible on this screen ({targets.map((t) => t.id).join(', ')}). Navigate first — coordinates are not guessed.
        </div>
      ) : null}
      {onDismiss ? (
        <button type="button" className="btn pasd-guidance-dismiss" onClick={onDismiss}>
          Dismiss highlights
        </button>
      ) : null}
    </div>
  );
}
