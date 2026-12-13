import { useEffect, useMemo, useState } from 'react';
import type { EntityDetail, EntitySummary } from '../../../shared/contracts';
import {
  blockedDismissMessage,
  ModalBackdrop,
} from '../../components/ModalBackdrop';
import { flashStatus } from '../../state/statusBar';
import { MarketingChannelSelector } from './MarketingChannelSelector';

type IdeaDraft = {
  title: string;
  status: 'backlog' | 'library' | 'promoted' | 'archived';
  content: string;
  callToAction: string;
  targetUrl: string;
  tags: string;
  channels: string[];
  campaignId: string;
  assetId: string;
  marketingProfileId: string;
  notes: string;
};

function draftFrom(
  detail: EntityDetail | null,
  defaultCampaignId: string,
  defaultAssetId: string,
): IdeaDraft {
  const record = detail?.record ?? {};
  return {
    title: String(record.title ?? ''),
    status: String(record.status ?? 'backlog') as IdeaDraft['status'],
    content: String(record.content ?? ''),
    callToAction: String(record.callToAction ?? ''),
    targetUrl: String(record.targetUrl ?? ''),
    tags: Array.isArray(record.tags) ? record.tags.join(', ') : '',
    channels: Array.isArray(record.channels)
      ? record.channels.filter((value): value is string => typeof value === 'string')
      : ['linkedin'],
    campaignId: String(record.campaignId ?? defaultCampaignId),
    assetId: String(record.assetId ?? defaultAssetId),
    marketingProfileId: String(record.marketingProfileId ?? ''),
    notes: String(record.notes ?? ''),
  };
}

function optional(value: string): string | null {
  return value.trim() || null;
}

export function MarketingIdeaDialog({
  open,
  detail,
  campaigns,
  assets,
  profiles,
  defaultCampaignId,
  defaultAssetId,
  onClose,
  onChanged,
}: {
  open: boolean;
  detail: EntityDetail | null;
  campaigns: EntitySummary[];
  assets: EntitySummary[];
  profiles: EntityDetail[];
  defaultCampaignId: string;
  defaultAssetId: string;
  onClose: () => void;
  onChanged: (detail: EntityDetail) => void;
}) {
  const [draft, setDraft] = useState<IdeaDraft>(() =>
    draftFrom(detail, defaultCampaignId, defaultAssetId),
  );
  const [baseline, setBaseline] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const next = draftFrom(detail, defaultCampaignId, defaultAssetId);
    setDraft(next);
    setBaseline(detail ? JSON.stringify(next) : '');
    setMessage(null);
  }, [defaultAssetId, defaultCampaignId, detail, open]);

  const dirty = useMemo(
    () => (detail ? JSON.stringify(draft) !== baseline : open),
    [baseline, detail, draft, open],
  );
  if (!open) return null;

  const patch = <K extends keyof IdeaDraft>(key: K, value: IdeaDraft[K]) => {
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
    if (dirty && !window.confirm('Discard unsaved Idea changes?')) return;
    onClose();
  };
  const save = async () => {
    if (!draft.title.trim() || !draft.content.trim()) {
      setMessage('Title and idea content are required.');
      return;
    }
    setBusy(true);
    try {
      const sourceRecordIds = [
        draft.campaignId,
        draft.assetId,
      ].filter(Boolean);
      const record: Record<string, unknown> = {
        ...(detail?.record ?? {}),
        title: draft.title.trim(),
        status: draft.status,
        content: draft.content.trim(),
        tags: [...new Set(
          draft.tags
            .split(',')
            .map((tag) => tag.trim().toLowerCase())
            .filter(Boolean),
        )],
        channels: [...new Set(draft.channels)],
        campaignId: optional(draft.campaignId),
        assetId: optional(draft.assetId),
        marketingProfileId: optional(draft.marketingProfileId),
        callToAction: optional(draft.callToAction),
        targetUrl: optional(draft.targetUrl),
        notes: optional(draft.notes),
        sourceRecordIds,
      };
      for (const [key, value] of Object.entries(record)) {
        if (value === null || (Array.isArray(value) && value.length === 0)) delete record[key];
      }
      const result = detail
        ? await window.mmg.entities.save({
            id: detail.summary.id,
            expectedRevision: detail.revision,
            record,
          })
        : await window.mmg.entities.create({
            entityType: 'marketing_idea',
            record,
          });
      if (!result.ok) {
        setMessage(result.message ?? 'Idea could not be saved.');
        return;
      }
      flashStatus(detail ? 'Marketing Idea saved.' : 'Marketing Idea created.', 'success');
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
        aria-labelledby="marketing-idea-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="marketing-idea-title">{detail ? 'Edit marketing Idea' : 'New marketing Idea'}</h2>
          <button type="button" className="btn" onClick={explicitClose}>Close</button>
        </div>
        <div className="form-grid">
          <label className="form-field">
            <span>Title</span>
            <input value={draft.title} onChange={(event) => patch('title', event.target.value)} />
          </label>
          <label className="form-field">
            <span>Lifecycle</span>
            <select
              value={draft.status}
              onChange={(event) => patch('status', event.target.value as IdeaDraft['status'])}
            >
              <option value="backlog">Backlog</option>
              <option value="library">Evergreen Library</option>
              <option value="promoted">Promoted</option>
              <option value="archived">Archived</option>
            </select>
          </label>
          <label className="form-field">
            <span>Campaign</span>
            <select value={draft.campaignId} onChange={(event) => patch('campaignId', event.target.value)}>
              <option value="">No Campaign yet</option>
              {campaigns.map((campaign) => (
                <option key={campaign.id} value={campaign.id}>{campaign.title ?? campaign.id}</option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>Source Asset</span>
            <select value={draft.assetId} onChange={(event) => patch('assetId', event.target.value)}>
              <option value="">No Asset yet</option>
              {assets.map((asset) => (
                <option key={asset.id} value={asset.id}>{asset.title ?? asset.id}</option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>Marketing profile</span>
            <select
              value={draft.marketingProfileId}
              onChange={(event) => patch('marketingProfileId', event.target.value)}
            >
              <option value="">Campaign/default profile</option>
              {profiles
                .filter((profile) => profile.record.status !== 'archived')
                .map((profile) => (
                  <option key={profile.summary.id} value={profile.summary.id}>
                    {String(profile.record.title ?? profile.summary.id)}
                  </option>
                ))}
            </select>
          </label>
          <label className="form-field">
            <span>Tags</span>
            <input
              value={draft.tags}
              placeholder="evergreen, launch, connection"
              onChange={(event) => patch('tags', event.target.value)}
            />
          </label>
          <label className="form-field promotion-editor-wide">
            <span>Idea</span>
            <textarea rows={6} value={draft.content} onChange={(event) => patch('content', event.target.value)} />
          </label>
          <div className="promotion-editor-wide">
            <span className="field-label">Channels</span>
            <MarketingChannelSelector value={draft.channels} onChange={(value) => patch('channels', value)} />
          </div>
          <label className="form-field promotion-editor-wide">
            <span>Call to action</span>
            <input value={draft.callToAction} onChange={(event) => patch('callToAction', event.target.value)} />
          </label>
          <label className="form-field promotion-editor-wide">
            <span>Target URL</span>
            <input type="url" value={draft.targetUrl} onChange={(event) => patch('targetUrl', event.target.value)} />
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
            {busy ? 'Saving…' : 'Save Idea'}
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}
