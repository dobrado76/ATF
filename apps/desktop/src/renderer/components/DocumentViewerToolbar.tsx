import {
  ChevronLeft,
  ChevronRight,
  Download,
  Minus,
  Plus,
  Printer,
} from 'lucide-react';

export type DocumentViewerToolbarProps = {
  fileName: string;
  page: number;
  pageCount: number;
  zoomPercent: number;
  disabled?: boolean;
  onPageChange: (page: number) => void;
  onZoomChange: (zoomPercent: number) => void;
  onDownload: () => void;
  onPrint: () => void;
};

const ZOOM_STEPS = [50, 75, 100, 125, 150, 175, 200, 250, 300] as const;

/** Basename of a path (keeps the extension). */
export function fileBaseName(fileName: string): string {
  return fileName.trim().split(/[/\\]/).pop() ?? fileName.trim();
}

function nearestZoomStep(value: number): number {
  let best: number = ZOOM_STEPS[0]!;
  let bestDist = Math.abs(value - best);
  for (const step of ZOOM_STEPS) {
    const dist = Math.abs(value - step);
    if (dist < bestDist) {
      best = step;
      bestDist = dist;
    }
  }
  return best;
}

/**
 * Compact viewer chrome inspired by Chromium’s PDF toolbar —
 * shared by DOCX (and PDF when using the custom shell).
 */
export function DocumentViewerToolbar({
  fileName,
  page,
  pageCount,
  zoomPercent,
  disabled = false,
  onPageChange,
  onZoomChange,
  onDownload,
  onPrint,
}: DocumentViewerToolbarProps) {
  const title = fileBaseName(fileName);
  const canPage = pageCount > 0 && !disabled;
  const zoom = nearestZoomStep(zoomPercent);

  const bumpZoom = (dir: -1 | 1) => {
    const idx = ZOOM_STEPS.indexOf(zoom as (typeof ZOOM_STEPS)[number]);
    const at = idx >= 0 ? idx : ZOOM_STEPS.indexOf(100);
    const next = ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, Math.max(0, at + dir))];
    if (next != null) onZoomChange(next);
  };

  return (
    <div className="doc-viewer-toolbar" role="toolbar" aria-label="Document viewer">
      <div className="doc-viewer-toolbar-start" title={fileName}>
        <span className="doc-viewer-toolbar-title">{title}</span>
      </div>

      <div className="doc-viewer-toolbar-center">
        <div className="doc-viewer-toolbar-group" aria-label="Page">
          <button
            type="button"
            className="doc-viewer-toolbar-btn"
            title="Previous page"
            aria-label="Previous page"
            disabled={!canPage || page <= 1}
            onClick={() => onPageChange(Math.max(1, page - 1))}
          >
            <ChevronLeft size={16} strokeWidth={2} aria-hidden />
          </button>
          <label className="doc-viewer-toolbar-page">
            <span className="visually-hidden">Page</span>
            <input
              type="number"
              min={1}
              max={Math.max(1, pageCount)}
              value={pageCount > 0 ? page : ''}
              disabled={!canPage}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (!Number.isFinite(n)) return;
                onPageChange(Math.min(pageCount, Math.max(1, Math.round(n))));
              }}
            />
            <span className="doc-viewer-toolbar-page-count">/ {Math.max(pageCount, 0)}</span>
          </label>
          <button
            type="button"
            className="doc-viewer-toolbar-btn"
            title="Next page"
            aria-label="Next page"
            disabled={!canPage || page >= pageCount}
            onClick={() => onPageChange(Math.min(pageCount, page + 1))}
          >
            <ChevronRight size={16} strokeWidth={2} aria-hidden />
          </button>
        </div>

        <div className="doc-viewer-toolbar-divider" aria-hidden />

        <div className="doc-viewer-toolbar-group" aria-label="Zoom">
          <button
            type="button"
            className="doc-viewer-toolbar-btn"
            title="Zoom out"
            aria-label="Zoom out"
            disabled={disabled || zoom <= ZOOM_STEPS[0]!}
            onClick={() => bumpZoom(-1)}
          >
            <Minus size={15} strokeWidth={2} aria-hidden />
          </button>
          <select
            className="doc-viewer-toolbar-zoom"
            value={zoom}
            disabled={disabled}
            aria-label="Zoom level"
            onChange={(e) => onZoomChange(Number(e.target.value))}
          >
            {ZOOM_STEPS.map((step) => (
              <option key={step} value={step}>
                {step}%
              </option>
            ))}
          </select>
          <button
            type="button"
            className="doc-viewer-toolbar-btn"
            title="Zoom in"
            aria-label="Zoom in"
            disabled={disabled || zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]!}
            onClick={() => bumpZoom(1)}
          >
            <Plus size={15} strokeWidth={2} aria-hidden />
          </button>
        </div>
      </div>

      <div className="doc-viewer-toolbar-end">
        <button
          type="button"
          className="doc-viewer-toolbar-btn"
          title="Download"
          aria-label="Download"
          disabled={disabled}
          onClick={onDownload}
        >
          <Download size={15} strokeWidth={1.75} aria-hidden />
        </button>
        <button
          type="button"
          className="doc-viewer-toolbar-btn"
          title="Print"
          aria-label="Print"
          disabled={disabled}
          onClick={onPrint}
        >
          <Printer size={15} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
    </div>
  );
}
