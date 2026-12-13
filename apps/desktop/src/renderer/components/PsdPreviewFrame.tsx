import { useEffect, useMemo, useState } from 'react';
import { readPsd } from 'ag-psd';
import { dataUrlToBytes } from '../lib/dataUrl';
import { fileBaseName } from './DocumentViewerToolbar';

type Props = {
  dataUrl: string;
  fileName: string;
  sizeBytes?: number;
  className?: string;
};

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

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/**
 * Read-only Photoshop (.psd) composite preview via ag-psd.
 * Flat raster only — not a layered editor.
 */
export function PsdPreviewFrame({
  dataUrl,
  fileName,
  sizeBytes,
  className = 'documents-image-frame',
}: Props) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);

  const resolvedBytes = useMemo(() => {
    if (typeof sizeBytes === 'number' && Number.isFinite(sizeBytes) && sizeBytes >= 0) {
      return sizeBytes;
    }
    return 0;
  }, [sizeBytes]);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;

    const run = async () => {
      setBusy(true);
      setError(null);
      setPreviewUrl(null);
      setDims(null);
      try {
        const bytes = dataUrlToBytes(dataUrl);
        if (cancelled) return;
        const psd = readPsd(toArrayBuffer(bytes), {
          skipLayerImageData: true,
          skipThumbnail: true,
        });
        if (cancelled) return;
        const canvas = psd.canvas;
        if (!canvas) {
          throw new Error(
            'No composite image in this PSD (unsupported color mode or missing preview data).',
          );
        }
        const w = canvas.width;
        const h = canvas.height;
        objectUrl = await new Promise<string>((resolve, reject) => {
          canvas.toBlob(
            (blob) => {
              if (!blob) {
                reject(new Error('Could not encode PSD preview'));
                return;
              }
              resolve(URL.createObjectURL(blob));
            },
            'image/png',
          );
        });
        if (cancelled) {
          URL.revokeObjectURL(objectUrl);
          return;
        }
        setDims({ w, h });
        setPreviewUrl(objectUrl);
        setBusy(false);
      } catch (err) {
        if (cancelled) return;
        setBusy(false);
        setError(
          err instanceof Error
            ? err.message
            : 'Could not render Photoshop document (try Open with system app).',
        );
      }
    };

    void run();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [dataUrl]);

  const title = fileBaseName(fileName);
  const dimLabel = dims ? `${dims.w} × ${dims.h} px` : busy ? '…' : '—';
  const sizeLabel = formatFileSize(resolvedBytes);

  return (
    <div className={className}>
      <div className="doc-viewer-toolbar" role="toolbar" aria-label="Photoshop preview">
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
        {busy ? (
          <p className="empty documents-preview-empty" style={{ margin: 0 }}>
            Rendering Photoshop preview…
          </p>
        ) : error ? (
          <p className="empty documents-preview-empty" style={{ margin: 0 }}>
            {error}
          </p>
        ) : previewUrl ? (
          <img className="documents-preview-image" src={previewUrl} alt={fileName} />
        ) : null}
      </div>
    </div>
  );
}
