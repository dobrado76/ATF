import { usePhoneFlash } from '../state/phoneFlash';

/**
 * Shared yellow flash for phone screens. Sits below the top bar so it never covers
 * Chat Send / composer (unlike the old floating StatusBar pill).
 */
export function PhoneFlashBanner() {
  const message = usePhoneFlash((s) => s.message);
  const tone = usePhoneFlash((s) => s.tone);
  const clear = usePhoneFlash((s) => s.clear);

  if (!message) return null;

  return (
    <div
      className={`phone-flash-banner phone-attach-hint is-toast tone-${tone}`}
      role="status"
      aria-live="polite"
      data-testid="phone-flash-banner"
      data-screenshot-ignore="true"
    >
      <span className="phone-flash-banner-text">{message}</span>
      <button
        type="button"
        className="kf-icon-btn"
        onClick={() => clear()}
        title="Dismiss"
        aria-label="Dismiss"
      >
        ×
      </button>
    </div>
  );
}
