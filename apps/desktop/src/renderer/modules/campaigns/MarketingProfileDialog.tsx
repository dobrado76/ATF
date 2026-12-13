import { useEffect, useMemo, useState } from 'react';
import type { EntityDetail } from '../../../shared/contracts';
import {
  blockedDismissMessage,
  ModalBackdrop,
} from '../../components/ModalBackdrop';
import { flashStatus } from '../../state/statusBar';
import { MarketingChannelSelector } from './MarketingChannelSelector';

type ProfileDraft = {
  title: string;
  status: 'active' | 'archived';
  voiceRules: string;
  exclusions: string;
  defaultChannels: string[];
  documentRefs: string;
  notes: string;
};

function lines(value: unknown): string {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string').join('\n')
    : '';
}

function draftFrom(detail: EntityDetail | null): ProfileDraft {
  const record = detail?.record ?? {};
  return {
    title: String(record.title ?? ''),
    status: String(record.status ?? 'active') as ProfileDraft['status'],
    voiceRules: lines(record.voiceRules),
    exclusions: lines(record.exclusions),
    defaultChannels: Array.isArray(record.defaultChannels)
      ? record.defaultChannels.filter((value): value is string => typeof value === 'string')
      : ['linkedin'],
    documentRefs: Array.isArray(record.documentRefs)
      ? record.documentRefs
          .flatMap((candidate) => {
            if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return [];
            const ref = candidate as Record<string, unknown>;
            return typeof ref.categoryId === 'string' && typeof ref.entryId === 'string'
              ? [`${ref.categoryId}/${ref.entryId}`]
              : [];
          })
          .join('\n')
      : '',
    notes: String(record.notes ?? ''),
  };
}

function uniqueLines(value: string): string[] {
  return [...new Set(value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean))];
}

export function MarketingProfileDialog({
  open,
  detail,
  onClose,
  onChanged,
}: {
  open: boolean;
  detail: EntityDetail | null;
  onClose: () => void;
  onChanged: (detail: EntityDetail) => void;
}) {
  const [draft, setDraft] = useState<ProfileDraft>(() => draftFrom(detail));
  const [baseline, setBaseline] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const next = draftFrom(detail);
    setDraft(next);
    setBaseline(detail ? JSON.stringify(next) : '');
    setMessage(null);
  }, [detail, open]);
  const dirty = useMemo(
    () => (detail ? JSON.stringify(draft) !== baseline : open),
    [baseline, detail, draft, open],
  );
  if (!open) return null;

  const patch = <K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setMessage(null);
  };
  const close = () => {
    if (dirty) {
      setMessage(blockedDismissMessage());
      return;
    }
    onClose();
  };
  const explicitClose = () => {
    if (dirty && !window.confirm('Discard unsaved marketing profile changes?')) return;
    onClose();
  };
  const save = async () => {
    const voiceRules = uniqueLines(draft.voiceRules);
    const exclusions = uniqueLines(draft.exclusions);
    if (!draft.title.trim() || voiceRules.length === 0) {
      setMessage('Title and at least one voice rule are required.');
      return;
    }
    const documentRefs = uniqueLines(draft.documentRefs).flatMap((line) => {
      const separator = line.indexOf('/');
      if (separator <= 0 || separator === line.length - 1) return [];
      return [{
        categoryId: line.slice(0, separator).trim(),
        entryId: line.slice(separator + 1).trim(),
      }];
    });
    setBusy(true);
    try {
      const record: Record<string, unknown> = {
        ...(detail?.record ?? {}),
        title: draft.title.trim(),
        status: draft.status,
        voiceRules,
        exclusions,
        defaultChannels: [...new Set(draft.defaultChannels)],
        documentRefs,
        ...(draft.notes.trim() ? { notes: draft.notes.trim() } : {}),
      };
      if (!draft.notes.trim()) delete record.notes;
      const result = detail
        ? await window.mmg.entities.save({
            id: detail.summary.id,
            expectedRevision: detail.revision,
            record,
          })
        : await window.mmg.entities.create({
            entityType: 'marketing_profile',
            record,
          });
      if (!result.ok) {
        setMessage(result.message ?? 'Marketing profile could not be saved.');
        return;
      }
      flashStatus(detail ? 'Marketing profile saved.' : 'Marketing profile created.', 'success');
      onChanged(result.detail);
      onClose();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalBackdrop
      onClose={close}
      allowBackdropDismiss={!dirty}
      onBlockedDismiss={() => setMessage(blockedDismissMessage())}
    >
      <div
        className="modal-dialog marketing-knowledge-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="marketing-profile-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="marketing-profile-title">{detail ? 'Edit marketing profile' : 'New marketing profile'}</h2>
          <button type="button" className="btn" onClick={explicitClose}>Close</button>
        </div>
        <div className="form-grid">
          <label className="form-field">
            <span>Profile title</span>
            <input value={draft.title} onChange={(event) => patch('title', event.target.value)} />
          </label>
          <label className="form-field">
            <span>Status</span>
            <select
              value={draft.status}
              onChange={(event) => patch('status', event.target.value as ProfileDraft['status'])}
            >
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
          </label>
          <label className="form-field promotion-editor-wide">
            <span>Voice rules (one per line)</span>
            <textarea rows={5} value={draft.voiceRules} onChange={(event) => patch('voiceRules', event.target.value)} />
          </label>
          <label className="form-field promotion-editor-wide">
            <span>Exclusions (one per line)</span>
            <textarea rows={4} value={draft.exclusions} onChange={(event) => patch('exclusions', event.target.value)} />
          </label>
          <div className="promotion-editor-wide">
            <span className="field-label">Default channels</span>
            <MarketingChannelSelector value={draft.defaultChannels} onChange={(value) => patch('defaultChannels', value)} />
          </div>
          <label className="form-field promotion-editor-wide">
            <span>Brand document references (category/entry, one per line)</span>
            <textarea rows={4} value={draft.documentRefs} onChange={(event) => patch('documentRefs', event.target.value)} />
          </label>
          <label className="form-field promotion-editor-wide">
            <span>Notes</span>
            <textarea rows={3} value={draft.notes} onChange={(event) => patch('notes', event.target.value)} />
          </label>
        </div>
        {message ? <p className="inline-error" role="alert">{message}</p> : null}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={explicitClose}>Cancel</button>
          <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save profile'}
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}
