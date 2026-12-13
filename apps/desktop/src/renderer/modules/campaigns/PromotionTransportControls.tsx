import { useEffect, useState } from 'react';
import type {
  EntityDetail,
  MarketingTransportActionDto,
  MarketingTransportCheckDto,
  MarketingTransportOperationDto,
  MarketingTransportResultDto,
} from '../../../shared/contracts';
import { flashStatus } from '../../state/statusBar';

export function PromotionTransportControls({
  detail,
  dirty,
  onChanged,
}: {
  detail: EntityDetail;
  dirty: boolean;
  onChanged: (detail?: EntityDetail) => void;
}) {
  const [history, setHistory] = useState<MarketingTransportOperationDto[]>([]);
  const [check, setCheck] = useState<MarketingTransportCheckDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<
    Array<{ id: string; dueAt?: string; status: string }>
  >([]);
  const [candidateOperationId, setCandidateOperationId] = useState('');
  const [publishedUrl, setPublishedUrl] = useState('');

  const reloadHistory = async () => {
    setHistory(await window.mmg.marketing.transportHistory(detail.summary.id));
  };

  useEffect(() => {
    void reloadHistory();
    setCandidates([]);
    void window.mmg.marketing.checkTransport(detail.summary.id, 'publish_now').then(setCheck);
  }, [detail.revision, detail.summary.id]);

  const inspect = async (
    action: MarketingTransportActionDto,
  ): Promise<MarketingTransportCheckDto> => {
    const next = await window.mmg.marketing.checkTransport(detail.summary.id, action);
    setCheck(next);
    return next;
  };

  const handle = async (result: MarketingTransportResultDto) => {
    setMessage(result.message);
    if (result.operation) setCandidateOperationId(result.operation.id);
    setCandidates(result.candidates ?? []);
    await reloadHistory();
    if (result.ok) {
      flashStatus(result.message, 'success');
      onChanged(result.detail);
    } else {
      flashStatus(result.message, 'error');
    }
  };

  const execute = async (action: MarketingTransportActionDto) => {
    if (dirty) {
      setMessage('Save editorial changes before publishing.');
      return;
    }
    setBusy(true);
    try {
      const preview = await inspect(action);
      if (!preview.ok) {
        setMessage(preview.issues.join(' '));
        return;
      }
      if (action === 'update') {
        const exact = preview.differences
          .map(
            (difference) =>
              `${difference.field}: ${JSON.stringify(difference.before)} → ${JSON.stringify(difference.after)}`,
          )
          .join('\n');
        if (!window.confirm(`Update the ${preview.providerId} post with these exact changes?\n\n${exact}`)) {
          return;
        }
      }
      if (action === 'publish_now' && preview.providerId === 'manual') {
        if (!window.confirm('Opening the import page does not mark this published. Record that it is waiting for a URL?')) {
          return;
        }
      } else if (
        action === 'publish_now' &&
        !window.confirm(`Publish this approved Promotion now through ${preview.providerId}?`)
      ) {
        return;
      }
      if (
        action === 'cancel' &&
        !window.confirm(`Cancel the linked ${preview.providerId} post? Canonical copy will be retained.`)
      ) {
        return;
      }
      await handle(
        await window.mmg.marketing.executeTransport({
          promotionId: detail.summary.id,
          expectedRevision: detail.revision,
          action,
          ...(action === 'update' ? { confirmedFingerprint: preview.fingerprint } : {}),
          ...(action === 'confirm' ? { publishedUrl } : {}),
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  const reconcile = async () => {
    setBusy(true);
    try {
      await handle(await window.mmg.marketing.reconcileTransport(detail.summary.id));
    } finally {
      setBusy(false);
    }
  };

  const resolveCandidate = async (remotePostId: string) => {
    setBusy(true);
    try {
      await handle(
        await window.mmg.marketing.resolveTransportCandidate(
          candidateOperationId,
          remotePostId,
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const transport =
    detail.record.transport &&
    typeof detail.record.transport === 'object' &&
    !Array.isArray(detail.record.transport)
      ? (detail.record.transport as Record<string, unknown>)
      : null;
  const capabilities = new Set(check?.capabilities ?? []);

  return (
    <section className="promotion-editor-section transport-controls">
      <div className="panel-header-row">
        <div>
          <h3>{check?.providerId ?? 'Publishing'} transport</h3>
          <p className="topbar-meta">
            {detail.record.channel ? `${String(detail.record.channel)} · ` : ''}
            {detail.record.destinationKey ? `${String(detail.record.destinationKey)} · ` : ''}
            {check?.schedulingMode === 'local'
              ? 'Scheduled posts run while the MCC process is running, including when the window is closed.'
              : 'Editorial approval and external publishing are separate explicit actions.'}
            {check?.providerId === 'linkedin' ? ' Live LinkedIn posting is unverified until the member app is approved.' : ''}
          </p>
        </div>
        {capabilities.has('reconcile') ? (
          <button type="button" className="btn" disabled={busy} onClick={() => void reconcile()}>
            Reconcile
          </button>
        ) : null}
      </div>
      <div className="button-row">
        {!transport?.remotePostId && (capabilities.has('scheduleNative') || capabilities.has('scheduleLocal')) ? (
          <button type="button" className="btn primary" disabled={busy || dirty} onClick={() => void execute('schedule')}>
            {check?.schedulingMode === 'local' ? 'Schedule while MCC is open' : `Schedule through ${check?.providerId ?? 'provider'}`}
          </button>
        ) : null}
        {!transport?.remotePostId && capabilities.has('publish') ? (
          <button type="button" className="btn" disabled={busy || dirty} onClick={() => void execute('publish_now')}>
            Publish now
          </button>
        ) : null}
        {transport?.remotePostId && capabilities.has('update') ? (
          <button type="button" className="btn primary" disabled={busy || dirty} onClick={() => void execute('update')}>
            Update post
          </button>
        ) : null}
        {transport?.remotePostId && capabilities.has('cancel') ? (
          <button type="button" className="btn danger" disabled={busy || dirty} onClick={() => void execute('cancel')}>
            Cancel post
          </button>
        ) : null}
        {capabilities.has('manualConfirm') && String(detail.record.channel) === 'medium' ? (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => {
              const target = String(detail.record.targetUrl ?? '');
              if (target.startsWith('https://')) void navigator.clipboard.writeText(target);
              void window.mmg.shell.openExternalUrl('https://medium.com/p/import');
              void execute('publish_now');
            }}
          >
            Open Medium import
          </button>
        ) : null}
      </div>
      {capabilities.has('manualConfirm') ? (
        <div className="button-row">
          <input
            value={publishedUrl}
            placeholder="https:// published URL"
            aria-label="Published URL"
            onChange={(event) => setPublishedUrl(event.target.value)}
          />
          <button type="button" className="btn primary" disabled={busy || dirty} onClick={() => void execute('confirm')}>
            Confirm published URL
          </button>
        </div>
      ) : null}
      {check?.issues.length ? (
        <ul className="inline-error">
          {check.issues.map((issue) => <li key={issue}>{issue}</li>)}
        </ul>
      ) : null}
      {message ? <div className="notice">{message}</div> : null}
      {candidates.length > 0 ? (
        <div className="transport-candidates">
          <strong>Possible Buffer posts</strong>
          {candidates.map((candidate) => (
            <button key={candidate.id} type="button" className="btn" disabled={busy} onClick={() => void resolveCandidate(candidate.id)}>
              Use {candidate.id} · {candidate.status} · {candidate.dueAt ?? 'no due time'}
            </button>
          ))}
        </div>
      ) : null}
      <details>
        <summary>Redacted operation history ({history.length})</summary>
        {history.length === 0 ? (
          <div className="empty">No external operations recorded.</div>
        ) : (
          <ul className="transport-history">
            {history.map((operation) => (
              <li key={operation.id}>
                <span className={`badge ${operation.state}`}>{operation.state}</span>{' '}
                {operation.action} · {new Date(operation.updatedAt).toLocaleString()}
                {operation.error ? ` · ${operation.error.message}` : ''}
              </li>
            ))}
          </ul>
        )}
      </details>
    </section>
  );
}
