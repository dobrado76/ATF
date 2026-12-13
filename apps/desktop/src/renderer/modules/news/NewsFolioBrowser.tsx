import { createElement, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ExternalLink, Globe, RotateCw, X } from 'lucide-react';

type FolioWebviewElement = HTMLElement & {
  src: string;
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
  stop: () => void;
  getURL: () => string;
};

function isElectronShell(): boolean {
  return typeof navigator !== 'undefined' && /\bElectron\//i.test(navigator.userAgent);
}

function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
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

export function NewsFolioBrowser({
  url,
  onBackToPreview,
  onFrameBlocked,
}: {
  url: string;
  /** When set (phone), show Back to preview beside the browser chrome. */
  onBackToPreview?: () => void;
  /** Publisher refused embedding — caller should keep Preview available. */
  onFrameBlocked?: () => void;
}) {
  const webviewRef = useRef<FolioWebviewElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const onFrameBlockedRef = useRef(onFrameBlocked);
  onFrameBlockedRef.current = onFrameBlocked;
  const [currentUrl, setCurrentUrl] = useState(url);
  const [loading, setLoading] = useState(true);
  const [canBack, setCanBack] = useState(false);
  const [canForward, setCanForward] = useState(false);
  const [frameBlocked, setFrameBlocked] = useState(false);
  const frameBlockedNotifiedRef = useRef(false);
  const useWebview = isElectronShell();

  const markFrameBlocked = () => {
    setFrameBlocked(true);
    setLoading(false);
    if (!frameBlockedNotifiedRef.current) {
      frameBlockedNotifiedRef.current = true;
      onFrameBlockedRef.current?.();
    }
  };

  useEffect(() => {
    setCurrentUrl(url);
    setLoading(true);
    setCanBack(false);
    setCanForward(false);
    setFrameBlocked(false);
    frameBlockedNotifiedRef.current = false;
  }, [url]);

  useEffect(() => {
    const frame = webviewRef.current;
    if (!frame || !useWebview) return undefined;

    const syncNavState = () => {
      try {
        setCanBack(frame.canGoBack());
        setCanForward(frame.canGoForward());
        const liveUrl = frame.getURL();
        if (liveUrl) setCurrentUrl(liveUrl);
      } catch {
        /* webview may not be attached yet */
      }
    };

    const onStartLoading = () => setLoading(true);
    const onStopLoading = () => {
      setLoading(false);
      syncNavState();
    };
    const onDidNavigate = (event: Event) => {
      const detail = event as Event & { url?: string };
      if (detail.url) setCurrentUrl(detail.url);
      syncNavState();
    };
    const onDidFailLoad = () => {
      setLoading(false);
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
  }, [url, useWebview]);

  useEffect(() => {
    if (useWebview || frameBlocked || loading) return undefined;
    const timer = window.setTimeout(() => {
      const frame = iframeRef.current;
      if (!frame) return;
      if (iframeLooksBlocked(frame)) markFrameBlocked();
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [url, useWebview, frameBlocked, loading]);

  if (!isSafeHttpUrl(url)) {
    return (
      <div className="folio-browser-fallback">
        <Globe size={28} strokeWidth={1.5} />
        <p>This article does not have a valid web URL.</p>
      </div>
    );
  }

  const openExternally = () => {
    const target = isSafeHttpUrl(currentUrl) ? currentUrl : url;
    if (window.mmg?.shell?.openExternalUrl) {
      void window.mmg.shell.openExternalUrl(target);
    } else {
      window.open(target, '_blank', 'noopener,noreferrer');
    }
  };

  const reloadFrame = () => {
    if (useWebview) {
      webviewRef.current?.reload();
      return;
    }
    const frame = iframeRef.current;
    if (!frame) return;
    setFrameBlocked(false);
    frameBlockedNotifiedRef.current = false;
    setLoading(true);
    // Force reload without leaving BCC.
    frame.src = url;
  };

  const stopFrame = () => {
    if (useWebview) {
      webviewRef.current?.stop();
      return;
    }
    const frame = iframeRef.current;
    if (!frame) return;
    try {
      frame.contentWindow?.stop();
    } catch {
      /* cross-origin */
    }
    setLoading(false);
  };

  return (
    <div className="folio-browser-wrap" data-testid="folio-embedded-browser">
      <div className="folio-browser-bar">
        {onBackToPreview ? (
          <button
            type="button"
            className="folio-btn-subtle folio-browser-back-preview"
            title="Back to preview"
            aria-label="Back to preview"
            data-testid="folio-browser-back-preview"
            onClick={onBackToPreview}
          >
            <ArrowLeft size={14} />
            <span>Back to preview</span>
          </button>
        ) : null}
        <div className="folio-browser-nav">
          <button
            type="button"
            className="folio-icon-btn"
            title="Back"
            aria-label="Back"
            disabled={!canBack || !useWebview}
            onClick={() => webviewRef.current?.goBack()}
          >
            <ArrowLeft size={14} />
          </button>
          <button
            type="button"
            className="folio-icon-btn"
            title="Forward"
            aria-label="Forward"
            disabled={!canForward || !useWebview}
            onClick={() => webviewRef.current?.goForward()}
          >
            <ArrowRight size={14} />
          </button>
          <button
            type="button"
            className="folio-icon-btn"
            title={loading ? 'Stop loading' : 'Reload page'}
            aria-label={loading ? 'Stop loading' : 'Reload page'}
            onClick={() => {
              if (loading) stopFrame();
              else reloadFrame();
            }}
          >
            {loading ? <X size={14} /> : <RotateCw size={14} />}
          </button>
        </div>

        <div className="folio-browser-url" title={currentUrl}>
          <Globe size={12} />
          <span>{currentUrl}</span>
        </div>

        {!useWebview && !frameBlocked ? (
          <button
            type="button"
            className="folio-btn-subtle"
            title="Page blank? Publisher may block embedding"
            aria-label="Report page not loading in-app"
            data-testid="folio-frame-not-loading"
            onClick={markFrameBlocked}
          >
            <span>Not loading?</span>
          </button>
        ) : null}

        <button
          type="button"
          className="folio-btn-subtle"
          title="Open in external browser"
          onClick={openExternally}
        >
          <ExternalLink size={13} />
          <span>External</span>
        </button>
      </div>

      {frameBlocked && !useWebview ? (
        <div className="folio-browser-fallback" data-testid="folio-frame-blocked">
          <Globe size={28} strokeWidth={1.5} />
          <p>
            This publisher blocks in-app viewing. Stay in Folio Preview, or open the article externally.
          </p>
          <div className="folio-browser-fallback-actions">
            {onBackToPreview ? (
              <button type="button" className="folio-btn-primary" onClick={onBackToPreview}>
                <ArrowLeft size={14} />
                <span>Back to preview</span>
              </button>
            ) : null}
            <button type="button" className="folio-btn-subtle" onClick={openExternally}>
              <ExternalLink size={14} />
              <span>Open externally</span>
            </button>
          </div>
        </div>
      ) : useWebview ? (
        createElement('webview', {
          key: url,
          ref: webviewRef,
          className: 'folio-browser-webview',
          src: url,
          partition: 'persist:news-folio-browser',
          allowpopups: 'false',
        })
      ) : (
        <iframe
          key={url}
          ref={iframeRef}
          className="folio-browser-webview folio-browser-iframe"
          title="Original article"
          src={url}
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          referrerPolicy="no-referrer"
          onLoad={() => {
            setLoading(false);
            const frame = iframeRef.current;
            if (frame && iframeLooksBlocked(frame)) markFrameBlocked();
          }}
          onError={() => {
            markFrameBlocked();
          }}
        />
      )}
    </div>
  );
}
