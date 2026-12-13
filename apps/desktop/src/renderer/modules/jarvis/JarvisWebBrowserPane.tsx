import { createElement, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Globe,
  RotateCw,
  X,
} from 'lucide-react';
import { normaliseJarvisBrowserUrl } from '@mmg/domain/jarvis';

export const JARVIS_BROWSER_WIDTH_KEY = 'mmg.jarvis.browserWidth.v1';
export const DEFAULT_JARVIS_BROWSER_WIDTH = 460;
export const MIN_JARVIS_BROWSER_WIDTH = 320;
export const MAX_JARVIS_BROWSER_WIDTH = 960;

export function clampJarvisBrowserWidth(width: number, containerWidth?: number): number {
  const maxAllowed =
    containerWidth && Number.isFinite(containerWidth) && containerWidth > 0
      ? Math.max(MIN_JARVIS_BROWSER_WIDTH, Math.min(MAX_JARVIS_BROWSER_WIDTH, Math.floor(containerWidth * 0.62)))
      : MAX_JARVIS_BROWSER_WIDTH;
  if (!Number.isFinite(width)) return DEFAULT_JARVIS_BROWSER_WIDTH;
  return Math.round(Math.min(maxAllowed, Math.max(MIN_JARVIS_BROWSER_WIDTH, width)));
}

export function readPersistedJarvisBrowserWidth(): number {
  try {
    const raw = window.localStorage.getItem(JARVIS_BROWSER_WIDTH_KEY);
    if (!raw) return DEFAULT_JARVIS_BROWSER_WIDTH;
    const parsed = Number(raw);
    return Number.isFinite(parsed)
      ? clampJarvisBrowserWidth(parsed)
      : DEFAULT_JARVIS_BROWSER_WIDTH;
  } catch {
    return DEFAULT_JARVIS_BROWSER_WIDTH;
  }
}

export function writePersistedJarvisBrowserWidth(width: number): void {
  try {
    window.localStorage.setItem(JARVIS_BROWSER_WIDTH_KEY, String(Math.round(width)));
  } catch {
    /* storage unavailable */
  }
}

type JarvisWebviewElement = HTMLElement & {
  src: string;
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
  stop: () => void;
  getURL: () => string;
  loadURL?: (url: string) => Promise<void> | void;
};

function isElectronShell(): boolean {
  return typeof navigator !== 'undefined' && /\bElectron\//i.test(navigator.userAgent);
}

/** Detect empty / blocked iframe documents when same-origin access is possible. */
function iframeLooksBlocked(frame: HTMLIFrameElement): boolean {
  try {
    const doc = frame.contentDocument;
    if (!doc) return false;
    const body = doc.body;
    if (!body) return true;
    const text = (body.innerText || '').trim();
    const html = (body.innerHTML || '').trim();
    return text.length === 0 && html.length === 0;
  } catch {
    // Cross-origin access denied usually means a real page loaded inside the frame.
    return false;
  }
}

export type JarvisWebBrowserPaneProps = {
  url: string;
  onNavigateUrl: (url: string) => void;
  onClose: () => void;
  /** Phone uses sandboxed iframe fallback inside a full-height sheet. */
  isPhone?: boolean;
};

export function JarvisWebBrowserPane({
  url,
  onNavigateUrl,
  onClose,
  isPhone = false,
}: JarvisWebBrowserPaneProps) {
  const webviewRef = useRef<JarvisWebviewElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const urlInputFocusedRef = useRef(false);
  const onNavigateUrlRef = useRef(onNavigateUrl);
  onNavigateUrlRef.current = onNavigateUrl;

  const validatedProp = url ? normaliseJarvisBrowserUrl(url) : null;
  const safeUrl = validatedProp?.ok ? validatedProp.url : '';

  const [currentUrl, setCurrentUrl] = useState(safeUrl);
  const [urlDraft, setUrlDraft] = useState(safeUrl);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(safeUrl));
  const [canBack, setCanBack] = useState(false);
  const [canForward, setCanForward] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [frameBlocked, setFrameBlocked] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const useWebview = !isPhone && isElectronShell();

  useEffect(() => {
    setCurrentUrl(safeUrl);
    if (!urlInputFocusedRef.current) {
      setUrlDraft(safeUrl);
    }
    setUrlError(null);
    setLoadError(null);
    setFrameBlocked(false);
    setLoading(Boolean(safeUrl));
    if (!safeUrl) {
      setCanBack(false);
      setCanForward(false);
    }
  }, [safeUrl]);

  useEffect(() => {
    const frame = webviewRef.current;
    if (!frame || !useWebview || !safeUrl) return undefined;

    const syncNavState = () => {
      try {
        setCanBack(frame.canGoBack());
        setCanForward(frame.canGoForward());
        const liveUrl = frame.getURL();
        if (liveUrl) {
          const checked = normaliseJarvisBrowserUrl(liveUrl);
          if (checked.ok) {
            setCurrentUrl(checked.url);
            if (!urlInputFocusedRef.current) {
              setUrlDraft(checked.url);
            }
          }
        }
      } catch {
        /* webview may not be attached yet */
      }
    };

    const onStartLoading = () => {
      setLoading(true);
      setLoadError(null);
    };
    const onStopLoading = () => {
      setLoading(false);
      syncNavState();
    };
    const onDidNavigate = (event: Event) => {
      const detail = event as Event & { url?: string };
      if (detail.url) {
        const checked = normaliseJarvisBrowserUrl(detail.url);
        if (checked.ok) {
          setCurrentUrl(checked.url);
          if (!urlInputFocusedRef.current) {
            setUrlDraft(checked.url);
          }
        }
      }
      syncNavState();
    };
    const onDidFailLoad = (event: Event) => {
      const detail = event as Event & {
        errorCode?: number;
        errorDescription?: string;
        isMainFrame?: boolean;
      };
      // ERR_ABORTED (-3) fires routinely on redirects or user stop; ignore it.
      if (detail.errorCode === -3 || detail.isMainFrame === false) return;
      setLoading(false);
      setLoadError(
        detail.errorDescription
          ? `Could not load page (${detail.errorDescription}).`
          : 'This page could not be loaded in-app.',
      );
      syncNavState();
    };

    frame.addEventListener('did-start-loading', onStartLoading);
    frame.addEventListener('did-stop-loading', onStopLoading);
    frame.addEventListener('did-navigate', onDidNavigate);
    frame.addEventListener('did-navigate-in-page', onDidNavigate);
    frame.addEventListener('did-fail-load', onDidFailLoad);
    return () => {
      frame.removeEventListener('did-start-loading', onStartLoading);
      frame.removeEventListener('did-stop-loading', onStopLoading);
      frame.removeEventListener('did-navigate', onDidNavigate);
      frame.removeEventListener('did-navigate-in-page', onDidNavigate);
      frame.removeEventListener('did-fail-load', onDidFailLoad);
    };
  }, [safeUrl, useWebview, reloadNonce]);

  useEffect(() => {
    if (useWebview || !safeUrl || frameBlocked || loading) return undefined;
    const timer = window.setTimeout(() => {
      const frame = iframeRef.current;
      if (!frame) return;
      if (iframeLooksBlocked(frame)) {
        setFrameBlocked(true);
        setLoading(false);
      }
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [safeUrl, useWebview, frameBlocked, loading, reloadNonce]);

  const submitUrl = (raw: string) => {
    const checked = normaliseJarvisBrowserUrl(raw);
    if (!checked.ok) {
      setUrlError(checked.message);
      return;
    }
    setUrlError(null);
    setLoadError(null);
    setFrameBlocked(false);
    setCurrentUrl(checked.url);
    setUrlDraft(checked.url);
    if (checked.url === safeUrl) {
      setReloadNonce((n) => n + 1);
      setLoading(true);
    }
    onNavigateUrlRef.current(checked.url);
  };

  const openExternally = () => {
    const candidate = currentUrl || safeUrl;
    const checked = normaliseJarvisBrowserUrl(candidate);
    if (!checked.ok) return;
    if (window.mmg?.shell?.openExternalUrl) {
      void window.mmg.shell.openExternalUrl(checked.url);
    } else {
      window.open(checked.url, '_blank', 'noopener,noreferrer');
    }
  };

  const reloadFrame = () => {
    if (!safeUrl) return;
    setLoadError(null);
    setFrameBlocked(false);
    setLoading(true);
    if (useWebview && webviewRef.current) {
      try {
        webviewRef.current.reload();
        return;
      } catch {
        // Fall through to remount
      }
    }
    setReloadNonce((n) => n + 1);
  };

  const stopFrame = () => {
    if (useWebview && webviewRef.current) {
      try {
        webviewRef.current.stop();
      } catch {
        /* ignore */
      }
      setLoading(false);
      return;
    }
    const frame = iframeRef.current;
    if (frame) {
      try {
        frame.contentWindow?.stop();
      } catch {
        /* cross-origin */
      }
    }
    setLoading(false);
  };

  const hasValidUrl = Boolean(safeUrl);

  return (
    <div
      className={`jarvis-browser-wrap${isPhone ? ' is-phone' : ''}`}
      data-testid="jarvis-web-browser-pane"
    >
      <div className="jarvis-browser-bar">
        <div className="jarvis-browser-nav">
          <button
            type="button"
            className="kf-icon-btn"
            title="Back"
            aria-label="Back"
            data-testid="jarvis-browser-back"
            disabled={!canBack || !useWebview}
            onClick={() => webviewRef.current?.goBack()}
          >
            <ArrowLeft size={14} />
          </button>
          <button
            type="button"
            className="kf-icon-btn"
            title="Forward"
            aria-label="Forward"
            data-testid="jarvis-browser-forward"
            disabled={!canForward || !useWebview}
            onClick={() => webviewRef.current?.goForward()}
          >
            <ArrowRight size={14} />
          </button>
          <button
            type="button"
            className="kf-icon-btn"
            title={loading ? 'Stop loading' : 'Reload page'}
            aria-label={loading ? 'Stop loading' : 'Reload page'}
            data-testid="jarvis-browser-reload"
            disabled={!hasValidUrl}
            onClick={() => {
              if (loading) stopFrame();
              else reloadFrame();
            }}
          >
            {loading ? <X size={14} /> : <RotateCw size={14} />}
          </button>
        </div>

        <form
          className="jarvis-browser-url-form"
          onSubmit={(event) => {
            event.preventDefault();
            submitUrl(urlDraft);
          }}
        >
          <Globe size={13} className="jarvis-browser-url-icon" aria-hidden />
          <input
            type="text"
            className="jarvis-browser-url-input"
            value={urlDraft}
            placeholder="https://example.com"
            aria-label="Web browser address"
            data-testid="jarvis-browser-url-input"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            onFocus={() => {
              urlInputFocusedRef.current = true;
            }}
            onBlur={() => {
              urlInputFocusedRef.current = false;
            }}
            onChange={(event) => {
              setUrlDraft(event.target.value);
              if (urlError) setUrlError(null);
            }}
          />
        </form>

        <div className="jarvis-browser-actions">
          {!useWebview && hasValidUrl && !frameBlocked ? (
            <button
              type="button"
              className="kf-icon-btn"
              title="Page blank? Site may block embedding"
              aria-label="Report page not loading in-app"
              data-testid="jarvis-browser-not-loading"
              onClick={() => {
                setFrameBlocked(true);
                setLoading(false);
              }}
            >
              <AlertCircle size={14} />
            </button>
          ) : null}
          <button
            type="button"
            className="kf-icon-btn"
            title="Open in external browser"
            aria-label="Open in external browser"
            data-testid="jarvis-browser-external"
            disabled={!hasValidUrl}
            onClick={openExternally}
          >
            <ExternalLink size={14} />
          </button>
          <button
            type="button"
            className="kf-icon-btn"
            title="Close web browser"
            aria-label="Close web browser"
            data-testid="jarvis-browser-close"
            onClick={onClose}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {urlError ? (
        <div className="jarvis-browser-notice is-error" role="alert" data-testid="jarvis-browser-url-error">
          <AlertCircle size={14} aria-hidden />
          <span>{urlError}</span>
        </div>
      ) : null}

      {!hasValidUrl ? (
        <div className="jarvis-browser-empty" data-testid="jarvis-browser-empty">
          <Globe size={28} strokeWidth={1.5} aria-hidden />
          <strong>Jarvis Web Browser</strong>
          <p>
            Enter a public web address above, click any web link in Jarvis chat, or ask Jarvis to open a page side-by-side.
          </p>
        </div>
      ) : loadError || (frameBlocked && !useWebview) ? (
        <div className="jarvis-browser-fallback" data-testid="jarvis-browser-fallback">
          <Globe size={28} strokeWidth={1.5} aria-hidden />
          <p>
            {loadError ||
              'This site blocks in-app embedding. Open it in your external browser instead.'}
          </p>
          <div className="jarvis-browser-fallback-actions">
            <button type="button" className="btn ghost" onClick={reloadFrame}>
              <RotateCw size={14} />
              <span>Retry</span>
            </button>
            <button type="button" className="btn primary" onClick={openExternally}>
              <ExternalLink size={14} />
              <span>Open externally</span>
            </button>
          </div>
        </div>
      ) : useWebview ? (
        createElement('webview', {
          key: `${safeUrl}#${reloadNonce}`,
          ref: webviewRef,
          className: 'jarvis-browser-viewport',
          src: safeUrl,
          partition: 'persist:jarvis-web-browser',
          allowpopups: 'false',
        })
      ) : (
        <iframe
          key={`${safeUrl}#${reloadNonce}`}
          ref={iframeRef}
          className="jarvis-browser-viewport jarvis-browser-iframe"
          title="Jarvis web browser"
          src={safeUrl}
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          referrerPolicy="no-referrer"
          onLoad={() => {
            setLoading(false);
            const frame = iframeRef.current;
            if (frame && iframeLooksBlocked(frame)) {
              setFrameBlocked(true);
            }
          }}
          onError={() => {
            setFrameBlocked(true);
            setLoading(false);
          }}
        />
      )}
    </div>
  );
}
