import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { DocumentAdsProjectionRecordDto } from '../../../shared/contracts';
import { flashStatus } from '../../state/statusBar';

function statusLabel(status?: DocumentAdsProjectionRecordDto['status']): string {
  switch (status) {
    case 'up_to_date':
      return 'Filesystem metadata up to date';
    case 'pending':
      return 'Filesystem metadata pending';
    case 'unsupported_filesystem':
      return 'ADS not supported on this volume';
    case 'permission_denied':
      return 'Permission denied writing ADS';
    case 'conflict':
      return 'mfe_meta conflict — left unchanged';
    case 'file_unavailable':
      return 'File unavailable';
    case 'failed':
      return 'Filesystem metadata sync failed';
    case 'stale':
      return 'Filesystem metadata stale';
    case 'not_managed':
      return 'No longer managed for ADS';
    default:
      return 'No ADS projection yet';
  }
}

/**
 * Per-file ADS status in the Documents preview.
 * Projection policy (Write NTFS / mfe_meta / Copy MFE pack) lives under Settings → General.
 */
export function DocumentAdsStatusStrip(props: {
  entryId: string | null;
  categoryId: string | null;
}) {
  const [status, setStatus] = useState<DocumentAdsProjectionRecordDto | undefined>();
  const [eligible, setEligible] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!props.entryId || !window.mmg?.documentAds) {
      setStatus(undefined);
      setEligible(false);
      return;
    }
    let cancelled = false;
    void window.mmg.documentAds.preview(props.entryId).then((result) => {
      if (cancelled || !result.ok) return;
      setEligible(result.eligible);
      setStatus(result.status);
    });
    return () => {
      cancelled = true;
    };
  }, [props.entryId]);

  if (!props.entryId || !window.mmg?.documentAds) return null;

  return (
    <div
      className="documents-ads-status"
      style={{
        display: 'flex',
        gap: 8,
        alignItems: 'center',
        flexWrap: 'wrap',
        padding: '6px 10px',
        borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        fontSize: 12,
      }}
    >
      <span style={{ opacity: 0.85 }}>
        {eligible ? statusLabel(status?.status) : 'Not eligible for ADS (uncategorised or disabled)'}
        {status?.lastSuccessAt ? ` · synced ${new Date(status.lastSuccessAt).toLocaleString()}` : ''}
        {status?.lastError ? ` · ${status.lastError}` : ''}
      </span>
      <button
        type="button"
        className="btn icon"
        title="Refresh filesystem metadata"
        aria-label="Refresh filesystem metadata"
        disabled={busy || !eligible}
        onClick={() => {
          if (!props.entryId) return;
          setBusy(true);
          void window.mmg.documentAds
            .sync({ force: true, documentId: props.entryId, categoryId: props.categoryId ?? undefined })
            .then((result) => {
              const next = result.store.projections.find((p) => p.documentId === props.entryId);
              setStatus(next);
              setEligible(true);
              flashStatus(
                next?.status === 'up_to_date'
                  ? 'Filesystem metadata refreshed'
                  : statusLabel(next?.status),
                next?.status === 'up_to_date' ? 'success' : 'warning',
              );
            })
            .catch((err) =>
              flashStatus(err instanceof Error ? err.message : 'Refresh failed', 'error'),
            )
            .finally(() => setBusy(false));
        }}
      >
        <RefreshCw size={14} strokeWidth={1.75} aria-hidden />
      </button>
    </div>
  );
}
