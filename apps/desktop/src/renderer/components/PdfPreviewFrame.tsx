import { useEffect, useState } from 'react';
import { dataUrlToObjectUrl } from '../lib/dataUrl';

type Props = {
  dataUrl: string;
  title: string;
  className?: string;
  /** Chromium PDF viewer zoom percent (default 100). */
  zoomPercent?: number;
};

/**
 * Chromium’s PDF viewer in Electron needs a blob: (or https:) URL in an iframe.
 * data: application/pdf is blocked by our CSP and often renders blank anyway.
 */
export function PdfPreviewFrame({
  dataUrl,
  title,
  className = 'documents-pdf-frame',
  zoomPercent = 100,
}: Props) {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let objectUrl: string | null = null;
    try {
      objectUrl = dataUrlToObjectUrl(dataUrl);
      // Hash params are consumed by Chromium’s built-in PDF viewer.
      setSrc(`${objectUrl}#zoom=${zoomPercent}`);
      setError(null);
    } catch (err) {
      setSrc(null);
      setError(err instanceof Error ? err.message : 'Could not prepare PDF preview');
    }
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [dataUrl, zoomPercent]);

  if (error) {
    return <div className="empty">{error}</div>;
  }
  if (!src) {
    return <div className="empty">Loading preview…</div>;
  }

  return <iframe className={className} title={title} src={src} />;
}
