import { useStatusBar } from '../state/statusBar';

/** Fixed app-wide status bar — never part of page/section layout. */
export function StatusBar() {
  const message = useStatusBar((s) => s.message);
  const tone = useStatusBar((s) => s.tone);
  const clear = useStatusBar((s) => s.clear);

  return (
    <footer className={`app-status-bar tone-${tone}`} role="status" aria-live="polite">
      <span className="app-status-bar-text">{message ?? 'Ready'}</span>
      {message ? (
        <button type="button" className="btn app-status-bar-dismiss" onClick={() => clear()} title="Dismiss">
          ×
        </button>
      ) : null}
    </footer>
  );
}
