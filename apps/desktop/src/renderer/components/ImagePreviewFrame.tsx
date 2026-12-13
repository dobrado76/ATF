import { useEffect, useMemo, useState } from 'react';
import { fileBaseName } from './DocumentViewerToolbar';

type Props = {
  dataUrl: string;
  fileName: string;
  sizeBytes?: number;
  className?: string;
};

function sizeFromDataUrl(dataUrl: string): number | null {
  const match = /^data:[^;,]+;base64,([\s\S]*)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const b64 = match[1].replace(/\s/g, '');
  if (!b64) return null;
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) {
    const rounded = kb < 10 ? kb.toFixed(1) : String(Math.round(kb));
    return `${rounded} KB`;
  }
  const mb = kb / 1024;
  const rounded = mb < 10 ? mb.toFixed(2) : mb < 100 ? mb.toFixed(1) : String(Math.round(mb));
  return `${rounded} MB`;
}

/**
 * Image preview with a slim meta bar (pixel dimensions + file size).
 */
export function ImagePreviewFrame({
  dataUrl,
  fileName,
  sizeBytes,
  className = 'documents-image-frame',
}: Props) {
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);

  const resolvedBytes = useMemo(() => {
    if (typeof sizeBytes === 'number' && Number.isFinite(sizeBytes) && sizeBytes >= 0) {
      return sizeBytes;
    }
    return sizeFromDataUrl(dataUrl) ?? 0;
  }, [dataUrl, sizeBytes]);

  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      setDims({ w: img.naturalWidth, h: img.naturalHeight });
    };
    img.onerror = () => {
      if (!cancelled) setDims(null);
    };
    img.src = dataUrl;
    return () => {
      cancelled = true;
    };
  }, [dataUrl]);

  const title = fileBaseName(fileName);
  const dimLabel = dims ? `${dims.w} × ${dims.h} px` : '…';
  const sizeLabel = formatFileSize(resolvedBytes);

  return (
    <div className={className}>
      <div className="doc-viewer-toolbar" role="toolbar" aria-label="Image preview">
        <div className="doc-viewer-toolbar-start" title={fileName}>
          <span className="doc-viewer-toolbar-title">{title}</span>
        </div>
        <div className="doc-viewer-toolbar-center">
          <span className="doc-viewer-toolbar-meta" title={`${dimLabel} · ${sizeLabel}`}>
            <span>{dimLabel}</span>
            <span className="doc-viewer-toolbar-divider" aria-hidden />
            <span>{sizeLabel}</span>
          </span>
        </div>
        <div className="doc-viewer-toolbar-end" aria-hidden />
      </div>
      <div className="documents-image-stage">
        <img className="documents-preview-image" src={dataUrl} alt={fileName} />
      </div>
    </div>
  );
}
