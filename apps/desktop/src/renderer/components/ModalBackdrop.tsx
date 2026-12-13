import { useEffect, useRef, type MouseEvent, type PointerEvent, type ReactNode } from 'react';

export function handleBackdropPointerDown(
  pressedOnBackdrop: { current: boolean },
  e: Pick<PointerEvent<HTMLDivElement>, 'target' | 'currentTarget'>,
): void {
  pressedOnBackdrop.current = e.target === e.currentTarget;
}

export function handleBackdropPointerCancel(
  pressedOnBackdrop: { current: boolean },
): void {
  pressedOnBackdrop.current = false;
}

export function handleBackdropClick(
  pressedOnBackdrop: { current: boolean },
  e: Pick<MouseEvent<HTMLDivElement>, 'target' | 'currentTarget'>,
  opts: {
    allowBackdropDismiss: boolean;
    ignoreDismissMs: number;
    ignoreUntil: number;
    now?: number;
    onClose: () => void;
    onBlockedDismiss?: () => void;
  },
): boolean {
  const isBackdrop = pressedOnBackdrop.current && e.target === e.currentTarget;
  pressedOnBackdrop.current = false;
  if (!isBackdrop) return false;
  if (opts.ignoreDismissMs > 0 && (opts.now ?? Date.now()) < opts.ignoreUntil) return false;
  if (!opts.allowBackdropDismiss) {
    opts.onBlockedDismiss?.();
    return false;
  }
  opts.onClose();
  return true;
}

export function handleBackdropEscapeKey(
  e: { key: string; defaultPrevented?: boolean; preventDefault?: () => void },
  opts: { allowBackdropDismiss: boolean; onClose: () => void },
): boolean {
  if (!opts.allowBackdropDismiss) return false;
  if (e.key !== 'Escape' || e.defaultPrevented) return false;
  e.preventDefault?.();
  opts.onClose();
  return true;
}

/**
 * Overlay that closes only on a true backdrop press+release.
 * Never close when the user starts a selection/drag inside the dialog and
 * releases the pointer outside — that is bad UX and must not be reintroduced.
 *
 * Uses `onPointerDown` + `onPointerCancel` + `onClick` so both Android touch
 * taps and desktop mouse clicks reliably dismiss, plus an `Escape` key
 * listener when `allowBackdropDismiss` is true.
 *
 * When `allowBackdropDismiss` is false (e.g. unsaved changes), backdrop
 * clicks and Escape are ignored and `onBlockedDismiss` may notify the user.
 *
 * `ignoreDismissMs` blocks backdrop dismiss right after mount so a phone tap
 * that opened the sheet cannot ghost-click the freshly painted backdrop.
 */
export function ModalBackdrop({
  onClose,
  children,
  className = 'modal-backdrop',
  role = 'presentation',
  allowBackdropDismiss = true,
  onBlockedDismiss,
  ignoreDismissMs = 0,
}: {
  onClose: () => void;
  children: ReactNode;
  className?: string;
  role?: string;
  /** When false, backdrop press/click and Escape do not close (unsaved edits). Default true. */
  allowBackdropDismiss?: boolean;
  /** Optional feedback when the user tries to dismiss while blocked. */
  onBlockedDismiss?: () => void;
  /** Ignore backdrop dismiss for this many ms after mount (phone open-tap guard). */
  ignoreDismissMs?: number;
}) {
  const pressedOnBackdrop = useRef(false);
  const ignoreUntil = useRef(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (ignoreDismissMs <= 0) return;
    ignoreUntil.current = Date.now() + ignoreDismissMs;
  }, [ignoreDismissMs]);

  useEffect(() => {
    if (!allowBackdropDismiss) return;
    const onKeyDown = (e: KeyboardEvent) => {
      handleBackdropEscapeKey(e, {
        allowBackdropDismiss,
        onClose: () => onCloseRef.current(),
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [allowBackdropDismiss]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    handleBackdropPointerDown(pressedOnBackdrop, e);
  };

  const onPointerCancel = () => {
    handleBackdropPointerCancel(pressedOnBackdrop);
  };

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    handleBackdropClick(pressedOnBackdrop, e, {
      allowBackdropDismiss,
      ignoreDismissMs,
      ignoreUntil: ignoreUntil.current,
      onClose,
      onBlockedDismiss,
    });
  };

  return (
    <div
      className={className}
      role={role}
      onPointerDown={onPointerDown}
      onPointerCancel={onPointerCancel}
      onClick={onClick}
    >
      {children}
    </div>
  );
}

export function blockedDismissMessage(): string {
  return 'Save or cancel first — unsaved changes.';
}
