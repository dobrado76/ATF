import { useEffect, useMemo, useRef, useState } from 'react';
import type { EntityDetail } from '../../shared/contracts';
import { hasMmg } from '../mmg/api';
import { formatLabel } from '../lib/formatLabel';
import { useAppStore } from '../state/appStore';
import { flashStatus } from '../state/statusBar';
import { EntityEditor } from './EntityEditor';
import { ModalBackdrop, blockedDismissMessage } from './ModalBackdrop';

export type JobEntityKind = 'job_request' | 'provider' | 'engagement';

type CreateMode = { kind: JobEntityKind };
type EditMode = { entityId: string };

/**
 * Modal create/edit for Jobs entities (request, provider, engagement).
 * Create writes nothing until Save; Cancel discards.
 */
export function JobEntityDialog({
  mode,
  onClose,
  onChanged,
}: {
  mode: CreateMode | EditMode | null;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setDirty(Boolean(mode && 'kind' in mode));
  }, [mode]);

  if (!mode) return null;

  const isCreate = 'kind' in mode;
  const label = isCreate
    ? mode.kind === 'job_request'
      ? 'New job request'
      : mode.kind === 'provider'
        ? 'New provider'
        : 'New engagement'
    : 'Edit';

  return (
    <ModalBackdrop
      onClose={onClose}
      allowBackdropDismiss={!dirty}
      onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
    >
      <div
        className="modal-dialog task-editor-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
      >
        {isCreate ? (
          <JobCreateForm
            kind={mode.kind}
            onClose={onClose}
            onChanged={onChanged}
            onDirtyChange={setDirty}
          />
        ) : (
          <JobEditForm
            entityId={mode.entityId}
            onClose={onClose}
            onChanged={onChanged}
            onDirtyChange={setDirty}
          />
        )}
      </div>
    </ModalBackdrop>
  );
}

function JobEditForm({
  entityId,
  onClose,
  onChanged,
  onDirtyChange,
}: {
  entityId: string;
  onClose: () => void;
  onChanged?: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [detail, setDetail] = useState<EntityDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const closedRef = useRef(false);

  const closeOnce = (discardDraft: boolean) => {
    if (closedRef.current) return;
    closedRef.current = true;
    if (discardDraft) void window.mmg.drafts.discard(entityId);
    onClose();
  };
  const closeOnceRef = useRef(closeOnce);
  closeOnceRef.current = closeOnce;

  useEffect(() => {
    closedRef.current = false;
    onDirtyChange(false);
    if (!hasMmg()) {
      setDetail(null);
      setLoading(false);
      flashStatus('Backend unavailable', 'error');
      return;
    }
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const next = await window.mmg.entities.get(entityId);
        if (cancelled) return;
        if (!next) {
          setDetail(null);
          flashStatus('Record not found', 'error');
          return;
        }
        setDetail(next);
      } catch (err) {
        if (!cancelled) {
          setDetail(null);
          flashStatus(err instanceof Error ? err.message : String(err), 'error');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [entityId, onDirtyChange]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeOnceRef.current(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [entityId]);

  if (loading) return <div className="empty">Loading…</div>;
  if (!detail) return <div className="empty">Record not found.</div>;

  return (
    <EntityEditor
      key={detail.summary.id + detail.revision}
      detail={detail}
      closeAfterSave
      onDirtyChange={onDirtyChange}
      onCancel={() => closeOnce(true)}
      onSaved={() => {
        closeOnce(false);
        onChanged?.();
      }}
      onRemoved={() => {
        closeOnce(false);
        onChanged?.();
      }}
    />
  );
}

function JobCreateForm({
  kind,
  onClose,
  onChanged,
  onDirtyChange,
}: {
  kind: JobEntityKind;
  onClose: () => void;
  onChanged?: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const ips = useAppStore((s) => s.ips);
  const [title, setTitle] = useState(
    kind === 'job_request' ? 'New job request' : kind === 'provider' ? 'New provider' : 'New engagement',
  );
  const [status, setStatus] = useState(
    kind === 'job_request' ? 'draft' : kind === 'provider' ? 'prospect' : 'draft',
  );
  const [priority, setPriority] = useState('medium');
  const [jobType, setJobType] = useState('');
  const [providerType, setProviderType] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [ipId, setIpId] = useState(() => ips.find((ip) => ip.status !== 'archived')?.id ?? ips[0]?.id ?? '');
  const [providerId, setProviderId] = useState('');
  const [jobRequestId, setJobRequestId] = useState('');
  const [providers, setProviders] = useState<Array<{ id: string; title: string }>>([]);
  const [requests, setRequests] = useState<Array<{ id: string; title: string }>>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onDirtyChange(true);
  }, [onDirtyChange]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (kind !== 'engagement' || !hasMmg()) return;
    void (async () => {
      const [prov, req] = await Promise.all([
        window.mmg.jobs.list('provider'),
        window.mmg.jobs.list('job_request'),
      ]);
      setProviders(
        (prov ?? []).map((p) => ({
          id: p.id,
          title: typeof p.record.title === 'string' ? p.record.title : p.id,
        })),
      );
      setRequests(
        (req ?? []).map((r) => ({
          id: r.id,
          title: typeof r.record.title === 'string' ? r.record.title : r.id,
        })),
      );
      setProviderId((prev) => prev || (prov?.[0]?.id ?? ''));
      setJobRequestId((prev) => prev || (req?.[0]?.id ?? ''));
    })();
  }, [kind]);

  const activeIps = useMemo(
    () =>
      [...ips]
        .filter((ip) => ip.status !== 'archived')
        .sort((a, b) =>
          (a.title ?? a.id).localeCompare(b.title ?? b.id, undefined, { sensitivity: 'base' }),
        ),
    [ips],
  );

  const statusOptions =
    kind === 'job_request'
      ? ['draft', 'open', 'sourcing', 'evaluating', 'awarded', 'closed', 'cancelled']
      : kind === 'provider'
        ? ['prospect', 'active', 'preferred', 'on_hold', 'blocked', 'archived']
        : ['draft', 'active', 'on_hold', 'completed', 'terminated'];

  const save = async () => {
    setError(null);
    if (!hasMmg()) {
      const msg = 'Backend unavailable';
      setError(msg);
      flashStatus(msg, 'error');
      return;
    }

    const record: Record<string, unknown> = {
      title: title.trim() || (kind === 'provider' ? 'New provider' : kind === 'engagement' ? 'New engagement' : 'New job request'),
      status,
    };

    if (kind === 'job_request') {
      record.priority = priority;
      if (jobType.trim()) record.jobType = jobType.trim();
      if (ipId) record.ipId = ipId;
    } else if (kind === 'provider') {
      if (providerType.trim()) record.providerType = providerType.trim();
      if (contactEmail.trim()) record.contactEmail = contactEmail.trim();
    } else {
      if (!providerId) {
        const msg = 'Select a provider for the engagement.';
        setError(msg);
        flashStatus(msg, 'error');
        return;
      }
      record.providerId = providerId;
      if (jobRequestId) record.jobRequestId = jobRequestId;
    }

    setSaving(true);
    try {
      const result = await window.mmg.entities.create({
        entityType: kind,
        record,
      });
      if (!result.ok) {
        const msg =
          result.findings?.map((f) => f.message).filter(Boolean).join('; ') ||
          result.message ||
          'Create failed';
        setError(msg);
        flashStatus(msg, 'error');
        return;
      }
      flashStatus(`Created: ${result.detail.summary.title ?? result.detail.summary.id}`, 'success');
      onClose();
      onChanged?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      flashStatus(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const heading =
    kind === 'job_request' ? 'New job request' : kind === 'provider' ? 'New provider' : 'New engagement';

  return (
    <section className="panel" style={{ marginTop: 0, border: 0, background: 'transparent', boxShadow: 'none' }}>
      <h3>{heading}</h3>
      <div className="form-grid">
        <label className="form-field" style={{ gridColumn: '1 / -1' }}>
          <span>Title</span>
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void save();
            }}
          />
        </label>
        <label className="form-field">
          <span>Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            {statusOptions.map((s) => (
              <option key={s} value={s}>
                {formatLabel(s)}
              </option>
            ))}
          </select>
        </label>
        {kind === 'job_request' ? (
          <>
            <label className="form-field">
              <span>Priority</span>
              <select value={priority} onChange={(e) => setPriority(e.target.value)}>
                {['critical', 'high', 'medium', 'low', 'someday'].map((p) => (
                  <option key={p} value={p}>
                    {formatLabel(p)}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>Job type</span>
              <input value={jobType} onChange={(e) => setJobType(e.target.value)} placeholder="e.g. illustration" />
            </label>
            <label className="form-field">
              <span>IP class</span>
              <select value={ipId} onChange={(e) => setIpId(e.target.value)}>
                <option value="">—</option>
                {activeIps.map((ip) => (
                  <option key={ip.id} value={ip.id}>
                    {ip.title ?? ip.id}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : null}
        {kind === 'provider' ? (
          <>
            <label className="form-field">
              <span>Provider type</span>
              <input
                value={providerType}
                onChange={(e) => setProviderType(e.target.value)}
                placeholder="e.g. freelancer, studio"
              />
            </label>
            <label className="form-field">
              <span>Contact email</span>
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
              />
            </label>
          </>
        ) : null}
        {kind === 'engagement' ? (
          <>
            <label className="form-field">
              <span>Provider</span>
              <select value={providerId} onChange={(e) => setProviderId(e.target.value)}>
                <option value="">Select provider…</option>
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>Job request</span>
              <select value={jobRequestId} onChange={(e) => setJobRequestId(e.target.value)}>
                <option value="">— optional —</option>
                {requests.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : null}
      </div>
      <div className="toolbar" style={{ marginTop: 16, marginBottom: 0 }}>
        <button type="button" className="btn primary" disabled={saving} onClick={() => void save()}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="btn" disabled={saving} onClick={onClose}>
          Cancel
        </button>
      </div>
      {error ? (
        <div className="fixture-banner" style={{ marginTop: 12 }} role="alert">
          {error}
        </div>
      ) : null}
    </section>
  );
}
