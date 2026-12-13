import { useCallback, useEffect, useRef, useState } from 'react';
import { renderAsync } from 'docx-preview';
import { dataUrlToBytes, dataUrlToObjectUrl } from '../lib/dataUrl';
import { DocumentViewerToolbar } from './DocumentViewerToolbar';

type Props = {
  dataUrl: string;
  fileName: string;
  className?: string;
};

function pageElements(host: HTMLElement): HTMLElement[] {
  return Array.from(host.querySelectorAll<HTMLElement>('section.docx'));
}

/**
 * Read-only Word (.docx) preview via docx-preview, with Chromium-PDF-like toolbar.
 */
export function DocxPreviewFrame({
  dataUrl,
  fileName,
  className = 'documents-docx-frame',
}: Props) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [zoomPercent, setZoomPercent] = useState(100);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;

    const run = async () => {
      setBusy(true);
      setError(null);
      setPage(1);
      setPageCount(0);
      setZoomPercent(100);
      host.replaceChildren();
      try {
        const bytes = dataUrlToBytes(dataUrl);
        if (cancelled) return;
        await renderAsync(bytes, host, undefined, {
          className: 'docx',
          inWrapper: true,
          breakPages: true,
          renderHeaders: true,
          renderFooters: true,
          useBase64URL: true,
          ignoreLastRenderedPageBreak: false,
        });
        if (cancelled) return;
        const pages = pageElements(host);
        setPageCount(Math.max(1, pages.length));
        setPage(1);
        setBusy(false);
      } catch (err) {
        if (cancelled) return;
        setBusy(false);
        setError(err instanceof Error ? err.message : 'Could not render Word document');
      }
    };

    void run();

    return () => {
      cancelled = true;
      host.replaceChildren();
    };
  }, [dataUrl]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    host.style.zoom = String(zoomPercent / 100);
  }, [zoomPercent, busy]);

  const goToPage = useCallback((nextPage: number) => {
    const host = hostRef.current;
    const scroll = scrollRef.current;
    if (!host || !scroll) return;
    const pages = pageElements(host);
    if (pages.length === 0) return;
    const clamped = Math.min(pages.length, Math.max(1, nextPage));
    const target = pages[clamped - 1];
    if (!target) return;
    setPage(clamped);
    const scale = Math.max(zoomPercent / 100, 0.01);
    const top =
      scroll.scrollTop + (target.getBoundingClientRect().top - scroll.getBoundingClientRect().top) / scale;
    scroll.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }, [zoomPercent]);

  // Keep page indicator in sync while scrolling.
  useEffect(() => {
    const scroll = scrollRef.current;
    const host = hostRef.current;
    if (!scroll || !host || busy) return;

    const onScroll = () => {
      const pages = pageElements(host);
      if (pages.length === 0) return;
      const mid = scroll.getBoundingClientRect().top + scroll.clientHeight * 0.35;
      let best = 1;
      let bestDist = Number.POSITIVE_INFINITY;
      pages.forEach((el, i) => {
        const rect = el.getBoundingClientRect();
        const dist = Math.abs(rect.top - mid);
        if (dist < bestDist) {
          bestDist = dist;
          best = i + 1;
        }
      });
      setPage((prev) => (prev === best ? prev : best));
    };

    scroll.addEventListener('scroll', onScroll, { passive: true });
    return () => scroll.removeEventListener('scroll', onScroll);
  }, [busy, dataUrl]);

  const onDownload = () => {
    const objectUrl = dataUrlToObjectUrl(dataUrl);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = fileName || 'document.docx';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  };

  const onPrint = () => {
    const host = hostRef.current;
    if (!host) return;
    const w = window.open('', '_blank', 'noopener,noreferrer,width=900,height=700');
    if (!w) return;
    w.document.write(
      `<!doctype html><html><head><title>${fileNameWithoutExt(fileName)}</title>
      <style>
        body{margin:0;background:#fff;color:#111}
        .docx-wrapper{background:#fff;padding:0}
        section.docx{box-shadow:none;margin:0 auto 16px}
        @media print{section.docx{break-after:page}}
      </style></head><body></body></html>`,
    );
    w.document.close();
    const clone = host.cloneNode(true) as HTMLElement;
    clone.style.zoom = '1';
    w.document.body.appendChild(clone);
    w.focus();
    window.setTimeout(() => {
      w.print();
      w.close();
    }, 250);
  };

  return (
    <div className={className}>
      <DocumentViewerToolbar
        fileName={fileName}
        page={page}
        pageCount={pageCount}
        zoomPercent={zoomPercent}
        disabled={busy || Boolean(error)}
        onPageChange={goToPage}
        onZoomChange={setZoomPercent}
        onDownload={onDownload}
        onPrint={onPrint}
      />
      {busy && !error ? <div className="empty documents-preview-empty">Loading preview…</div> : null}
      {error ? (
        <div className="empty documents-preview-empty">
          <p style={{ marginTop: 0 }}>{error}</p>
          <p className="documents-preview-hint">Use Open with system app for full fidelity.</p>
        </div>
      ) : null}
      <div ref={scrollRef} className="documents-docx-scroll" hidden={busy || Boolean(error)}>
        <div ref={hostRef} className="documents-docx-host" aria-label="Word document preview" />
      </div>
    </div>
  );
}

function fileNameWithoutExt(fileName: string): string {
  const base = fileName.trim().split(/[/\\]/).pop() ?? fileName;
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(0, dot) : base;
}
