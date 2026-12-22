import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { installLogCapture } from './debug/installLogCapture';
import { createBrowserMock, isBrowserRuntime } from './debug/browserMock';
import { isPhoneLocation, isPhoneSurfaceDocument } from './phone/phoneLocation';
import '@mmg/ui-tokens/tokens.css';
import './styles/app.css';

if (isBrowserRuntime()) {
  (window as unknown as { mmg: unknown }).mmg = createBrowserMock();
  document.documentElement.setAttribute('data-runtime', 'browser');
} else if (!(window as unknown as { mmg?: unknown }).mmg) {
  document.documentElement.setAttribute('data-preload', 'missing');
} else if (typeof window.mmg?.uiState?.confirmSync === 'function') {
  window.confirm = (message?: string) => Boolean(window.mmg.uiState.confirmSync?.(String(message ?? '')));
}

installLogCapture();

const rootEl = document.getElementById('root')!;
const root = createRoot(rootEl);

function renderBootFailure(message: string): void {
  root.render(
    <div style={{
      minHeight: '100vh',
      margin: 0,
      padding: 24,
      background: '#0b0a12',
      color: '#e2e8f0',
      fontFamily: 'system-ui, sans-serif',
      display: 'flex',
      flexDirection: 'column',
      gap: 12,
      justifyContent: 'center',
      alignItems: 'flex-start',
    }}>
      <strong>Automated Testing Framework could not open</strong>
      <span style={{ opacity: 0.85, fontSize: 14, lineHeight: 1.45 }}>{message}</span>
      <button
        type="button"
        style={{
          marginTop: 8,
          padding: '10px 14px',
          borderRadius: 8,
          border: '1px solid #475569',
          background: '#1e293b',
          color: '#e2e8f0',
          fontSize: 14,
        }}
        onClick={() => window.location.reload()}
      >
        Retry
      </button>
    </div>,
  );
}

async function mount(): Promise<void> {
  const phoneSurface = isPhoneLocation() || isPhoneSurfaceDocument();
  const RootApp = phoneSurface
    ? (await import('./phone/PhoneApp')).PhoneApp
    : (await import('./App')).App;
  root.render(
    <StrictMode>
      <HashRouter>
        <RootApp />
      </HashRouter>
    </StrictMode>,
  );
}

void mount().catch((error: unknown) => {
  const message = error instanceof Error
    ? error.message
    : 'ATF failed to load. Retry, or run npm install and npm run dev from F:\\Sites\\ATF.';
  renderBootFailure(message);
});
