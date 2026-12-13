import { useEffect, useMemo, useRef, useState } from 'react';
import {
  labelForMarketingChannel,
  type AssetLinkRecord,
  type StoredMarketingChannel,
} from '@mmg/schemas';
import type {
  EntityDetail,
  IntegrationChannel,
  PromotionReviewAction,
} from '../../../shared/contracts';
import { loadIntegrationChannels } from '../settings/loadIntegrationChannels';
import { ModalBackdrop, blockedDismissMessage } from '../../components/ModalBackdrop';
import { fromDatetimeLocalValue, toDatetimeLocalValue } from '../../lib/datetimeLocal';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';
import {
  allowImplicitPromotionEditorDismiss,
  buildPromotionTrackingPreview,
  promotionEditorConflictMessage,
  type PromotionTrackingDraft,
} from './promotionEditorModel';
import { PromotionTransportControls } from './PromotionTransportControls';

type PromotionEditorDraft = {
  title: string;
  campaignId: string;
  assetId: string;
  channel: StoredMarketingChannel;
  destinationKey: string;
  body: string;
  callToAction: string;
  targetUrl: string;
  tracking: PromotionTrackingDraft;
  scheduledAt: string;
  mediaLinks: AssetLinkRecord[];
  tags: string;
};

const EMPTY_TRACKING: PromotionTrackingDraft = {
  source: '',
  medium: '',
  campaign: '',
  content: '',
  term: '',
};

function createDraft(defaultCampaignId: string, defaultAssetId: string): PromotionEditorDraft {
  return {
    title: 'New Promotion',
    campaignId: defaultCampaignId,
    assetId: defaultAssetId,
    channel: 'linkedin',
    destinationKey: '',
    body: '',
    callToAction: '',
    targetUrl: '',
    tracking: { ...EMPTY_TRACKING },
    scheduledAt: '',
    mediaLinks: [],
    tags: '',
  };
}

function draftFromDetail(detail: EntityDetail): PromotionEditorDraft {
  const record = detail.record;
  const tracking =
    record.tracking && typeof record.tracking === 'object' && !Array.isArray(record.tracking)
      ? (record.tracking as Record<string, unknown>)
      : {};
  const mediaLinks = Array.isArray(record.mediaLinks)
    ? (record.mediaLinks as AssetLinkRecord[]).map((link) => ({ ...link }))
    : [];
  return {
    title: String(record.title ?? ''),
    campaignId: String(record.campaignId ?? ''),
    assetId: String(record.assetId ?? ''),
    channel: String(record.channel ?? 'linkedin') as StoredMarketingChannel,
    destinationKey: String(record.destinationKey ?? ''),
    body: String(record.body ?? ''),
    callToAction: String(record.callToAction ?? ''),
    targetUrl: String(record.targetUrl ?? ''),
    tracking: {
      source: String(tracking.source ?? ''),
      medium: String(tracking.medium ?? ''),
      campaign: String(tracking.campaign ?? ''),
      content: String(tracking.content ?? ''),
      term: String(tracking.term ?? ''),
    },
    scheduledAt: String(record.scheduledAt ?? ''),
    mediaLinks,
    tags: Array.isArray(record.tags)
      ? record.tags.filter((value): value is string => typeof value === 'string').join(', ')
      : '',
  };
}

function setOptionalString(
  record: Record<string, unknown>,
  key: string,
  value: string,
): void {
  const normalized = value.trim();
  if (normalized) record[key] = normalized;
  else if (key in record) record[key] = null;
  else delete record[key];
}

function formatLineageMarker(value: unknown): string {
  return String(value ?? 'unknown').replaceAll('_', ' ');
}

function recordFromDraft(
  draft: PromotionEditorDraft,
  existing: Record<string, unknown> | null,
): Record<string, unknown> {
  const record: Record<string, unknown> = existing
    ? { ...existing }
    : {
        title: draft.title.trim(),
        assetId: draft.assetId,
        channel: draft.channel,
        status: 'planned',
        approvalState: 'draft',
        provenance: { sourceKind: 'human' },
      };
  record.title = draft.title.trim();
  record.assetId = draft.assetId;
  record.channel = draft.channel;
  setOptionalString(record, 'campaignId', draft.campaignId);
  setOptionalString(record, 'destinationKey', draft.destinationKey);
  setOptionalString(record, 'body', draft.body);
  setOptionalString(record, 'callToAction', draft.callToAction);
  setOptionalString(record, 'targetUrl', draft.targetUrl);
  setOptionalString(record, 'scheduledAt', draft.scheduledAt);

  const tracking = Object.fromEntries(
    Object.entries(draft.tracking)
      .map(([key, value]) => [key, value.trim()])
      .filter(([, value]) => Boolean(value)),
  );
  if (Object.keys(tracking).length > 0) record.tracking = tracking;
  else if ('tracking' in record) record.tracking = null;

  const mediaLinks = draft.mediaLinks
    .map((link, index) => ({
      id: link.id.trim() || `media-${index + 1}`,
      kind: link.kind,
      ...(link.label?.trim() ? { label: link.label.trim() } : {}),
      value: link.value.trim(),
    }))
    .filter((link) => link.value);
  if (mediaLinks.length > 0) record.mediaLinks = mediaLinks;
  else if ('mediaLinks' in record) record.mediaLinks = null;
  const tags = [
    ...new Set(
      draft.tags
        .split(',')
        .map((tag) => tag.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  if (tags.length > 0) record.tags = tags;
  else if ('tags' in record) record.tags = null;
  return record;
}

export function PromotionEditorDialog({
  open,
  promotionId,
  defaultCampaignId = '',
  defaultAssetId = '',
  onClose,
  onChanged,
}: {
  open: boolean;
  promotionId: string | null;
  defaultCampaignId?: string;
  defaultAssetId?: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const campaigns = useAppStore((state) => state.campaigns);
  const assets = useAppStore((state) => state.assets);
  const [detail, setDetail] = useState<EntityDetail | null>(null);
  const [draft, setDraft] = useState<PromotionEditorDraft>(() =>
    createDraft(defaultCampaignId, defaultAssetId),
  );
  const [baseline, setBaseline] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const titleRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setSaveError(null);
    setConflict(null);
    if (!promotionId) {
      const next = createDraft(defaultCampaignId, defaultAssetId);
      setDetail(null);
      setDraft(next);
      setBaseline('');
      setLoading(false);
      queueMicrotask(() => titleRef.current?.focus());
      return;
    }
    setLoading(true);
    void window.mmg.entities.get(promotionId).then((next) => {
      if (cancelled) return;
      if (!next || next.summary.entityType !== 'promotion') {
        setDetail(null);
        setSaveError('Promotion not found.');
        setLoading(false);
        return;
      }
      const nextDraft = draftFromDetail(next);
      setDetail(next);
      setDraft(nextDraft);
      setBaseline(JSON.stringify(nextDraft));
      setLoading(false);
      queueMicrotask(() => titleRef.current?.focus());
    });
    return () => {
      cancelled = true;
    };
  }, [defaultAssetId, defaultCampaignId, open, promotionId, reloadToken]);

  const dirty = promotionId ? JSON.stringify(draft) !== baseline : open;
  const trackingPreview = useMemo(
    () => buildPromotionTrackingPreview(draft.targetUrl, draft.tracking),
    [draft.targetUrl, draft.tracking],
  );
  const ineligibleTransportMedia = draft.mediaLinks.filter(
    (link) => link.value.trim() && (link.kind !== 'url' || !/^https:\/\//i.test(link.value)),
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (!allowImplicitPromotionEditorDismiss(dirty)) {
        flashStatus(blockedDismissMessage(), 'warning');
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dirty, onClose, open]);

  const [channels, setChannels] = useState<IntegrationChannel[]>([]);
  useEffect(() => {
    if (!open) return;
    void loadIntegrationChannels().then(setChannels);
  }, [open]);

  if (!open) return null;

  const update = <K extends keyof PromotionEditorDraft>(
    key: K,
    value: PromotionEditorDraft[K],
  ) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setSaveError(null);
    setConflict(null);
  };

  const updateTracking = (key: keyof PromotionTrackingDraft, value: string) => {
    setDraft((current) => ({
      ...current,
      tracking: { ...current.tracking, [key]: value },
    }));
    setSaveError(null);
    setConflict(null);
  };

  const requestCancel = () => {
    if (dirty && !window.confirm('Discard unsaved Promotion changes?')) return;
    onClose();
  };

  const runReviewAction = async (action: PromotionReviewAction) => {
    if (!detail || dirty) {
      flashStatus('Save editorial changes before changing review state.', 'warning');
      return;
    }
    setReviewing(true);
    setSaveError(null);
    setConflict(null);
    try {
      const result = await window.mmg.marketing.reviewPromotion({
        promotionId: detail.summary.id,
        action,
        expectedRevision: detail.revision,
      });
      if (!result.ok) {
        const conflictMessage = promotionEditorConflictMessage(result);
        if (conflictMessage) setConflict(conflictMessage);
        else setSaveError(result.message);
        return;
      }
      const nextDraft = draftFromDetail(result.detail);
      setDetail(result.detail);
      setDraft(nextDraft);
      setBaseline(JSON.stringify(nextDraft));
      onChanged();
      flashStatus(`Promotion review state changed to ${String(result.detail.record.approvalState)}.`);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : String(error));
    } finally {
      setReviewing(false);
    }
  };

  const save = async () => {
    if (!draft.title.trim()) {
      setSaveError('Title is required.');
      return;
    }
    const asset = assets.find((candidate) => candidate.id === draft.assetId);
    if (!asset) {
      setSaveError('Select a source Asset.');
      return;
    }
    setSaving(true);
    setSaveError(null);
    setConflict(null);
    try {
      const record = recordFromDraft(draft, detail?.record ?? null);
      const result = detail
        ? await window.mmg.entities.save({
            id: detail.summary.id,
            record,
            expectedRevision: detail.revision,
          })
        : await window.mmg.entities.create({
            entityType: 'promotion',
            record,
            assetDir: asset.path.replace(/\/asset\.json$/i, ''),
            ipSlug: asset.path.split('/')[1],
          });
      if (!result.ok) {
        const conflictMessage = promotionEditorConflictMessage(result);
        if (conflictMessage) setConflict(conflictMessage);
        else setSaveError(result.message);
        return;
      }
      onChanged();
      onClose();
      flashStatus(detail ? 'Promotion saved.' : 'Promotion created.');
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  const approvalState = String(detail?.record.approvalState ?? 'draft');
  const deliveryState = String(detail?.record.status ?? 'planned');
  const provenance =
    detail?.record.provenance &&
    typeof detail.record.provenance === 'object' &&
    !Array.isArray(detail.record.provenance)
      ? (detail.record.provenance as Record<string, unknown>)
      : null;

  return (
    <ModalBackdrop
      onClose={onClose}
      allowBackdropDismiss={allowImplicitPromotionEditorDismiss(dirty)}
      onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
    >
      <div
        className="modal-dialog promotion-editor-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="promotion-editor-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="promotion-editor-title">
            {promotionId ? 'Edit Promotion' : 'New Promotion'}
          </h2>
          <button type="button" className="btn" onClick={requestCancel}>
            Close
          </button>
        </div>

        {loading ? (
          <div className="empty">Loading Promotion…</div>
        ) : (
          <>
            <div className="promotion-state-row" aria-label="Promotion workflow states">
              <span className="badge">Approval: {approvalState}</span>
              <span className="badge">Delivery: {deliveryState}</span>
              {detail?.record.transport &&
              typeof detail.record.transport === 'object' &&
              !Array.isArray(detail.record.transport) ? (
                <span className="badge">
                  Transport:{' '}
                  {String(
                    (detail.record.transport as Record<string, unknown>).remoteStatus ??
                      'not synchronized',
                  )}
                </span>
              ) : null}
            </div>
            {detail ? (
              <div className="toolbar" aria-label="Promotion review actions">
                {approvalState === 'draft' || approvalState === 'rejected' ? (
                  <button
                    type="button"
                    className="btn"
                    disabled={dirty || reviewing}
                    onClick={() => void runReviewAction('submit')}
                  >
                    Submit for review
                  </button>
                ) : null}
                {approvalState === 'pending_review' ? (
                  <>
                    <button
                      type="button"
                      className="btn primary"
                      disabled={dirty || reviewing}
                      onClick={() => void runReviewAction('approve')}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      className="btn danger"
                      disabled={dirty || reviewing}
                      onClick={() => void runReviewAction('reject')}
                    >
                      Reject
                    </button>
                  </>
                ) : null}
                {approvalState !== 'draft' ? (
                  <button
                    type="button"
                    className="btn"
                    disabled={dirty || reviewing}
                    onClick={() => void runReviewAction('reopen')}
                  >
                    Reopen as draft
                  </button>
                ) : null}
                {dirty ? (
                  <span className="topbar-meta">Save changes before review actions.</span>
                ) : null}
              </div>
            ) : null}

            <div className="form-grid">
              <label className="form-field">
                <span>Title</span>
                <input
                  ref={titleRef}
                  value={draft.title}
                  onChange={(event) => update('title', event.target.value)}
                />
              </label>
              <label className="form-field">
                <span>Campaign</span>
                <select
                  value={draft.campaignId}
                  onChange={(event) => update('campaignId', event.target.value)}
                >
                  <option value="">No campaign</option>
                  {campaigns.map((campaign) => (
                    <option key={campaign.id} value={campaign.id}>
                      {campaign.title ?? campaign.id}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                <span>Source Asset</span>
                <select
                  value={draft.assetId}
                  onChange={(event) => update('assetId', event.target.value)}
                >
                  <option value="">Select Asset…</option>
                  {assets.map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.title ?? asset.id}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                <span>Destination</span>
                <select
                  aria-label="Destination"
                  value={
                    channels.find((channel) =>
                      (channel.destinationKey && channel.destinationKey === draft.destinationKey) || channel.id === draft.destinationKey,
                    )?.id ?? (draft.destinationKey ? `current:${draft.destinationKey}` : '')
                  }
                  onChange={(event) => {
                    const selected = channels.find((channel) => channel.id === event.target.value);
                    if (!selected) return;
                    update('channel', selected.platform as StoredMarketingChannel);
                    update('destinationKey', selected.destinationKey || selected.id);
                  }}
                >
                  <option value="">Select a channel…</option>
                  {draft.destinationKey && !channels.some((channel) =>
                    channel.destinationKey === draft.destinationKey || channel.id === draft.destinationKey,
                  ) ? (
                    <option value={`current:${draft.destinationKey}`}>{draft.destinationKey}</option>
                  ) : null}
                  {channels.map((channel) => (
                    <option key={channel.id} value={channel.id}>
                      {channel.label} · {labelForMarketingChannel(channel.platform as StoredMarketingChannel)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                <span>Schedule</span>
                <input
                  type="datetime-local"
                  value={toDatetimeLocalValue(draft.scheduledAt)}
                  onChange={(event) =>
                    update(
                      'scheduledAt',
                      event.target.value ? fromDatetimeLocalValue(event.target.value) : '',
                    )
                  }
                />
              </label>
              <label className="form-field promotion-editor-wide">
                <span>Tags</span>
                <input
                  value={draft.tags}
                  placeholder="launch, evergreen, reader-question"
                  onChange={(event) => update('tags', event.target.value)}
                />
              </label>
              <label className="form-field promotion-editor-wide">
                <span>Post body</span>
                <textarea
                  rows={7}
                  value={draft.body}
                  onChange={(event) => update('body', event.target.value)}
                />
              </label>
              <label className="form-field promotion-editor-wide">
                <span>Call to action</span>
                <textarea
                  rows={2}
                  value={draft.callToAction}
                  onChange={(event) => update('callToAction', event.target.value)}
                />
              </label>
              <label className="form-field promotion-editor-wide">
                <span>Target URL</span>
                <input
                  type="url"
                  value={draft.targetUrl}
                  placeholder="https://…"
                  onChange={(event) => update('targetUrl', event.target.value)}
                />
              </label>
            </div>

            <section className="promotion-editor-section">
              <h3>Tracking parameters</h3>
              <div className="form-grid">
                {(Object.keys(EMPTY_TRACKING) as Array<keyof PromotionTrackingDraft>).map(
                  (key) => (
                    <label className="form-field" key={key}>
                      <span>{key}</span>
                      <input
                        value={draft.tracking[key]}
                        onChange={(event) => updateTracking(key, event.target.value)}
                      />
                    </label>
                  ),
                )}
              </div>
              <div className="promotion-tracking-preview">
                <strong>Tracked URL preview</strong>
                {trackingPreview.ok ? (
                  <code>{trackingPreview.url}</code>
                ) : (
                  <span className="topbar-meta">{trackingPreview.reason}</span>
                )}
              </div>
            </section>

            {detail ? (
              <PromotionTransportControls
                detail={detail}
                dirty={dirty}
                onChanged={(next) => {
                  if (next) {
                    const nextDraft = draftFromDetail(next);
                    setDetail(next);
                    setDraft(nextDraft);
                    setBaseline(JSON.stringify(nextDraft));
                  } else {
                    setReloadToken((value) => value + 1);
                  }
                  onChanged();
                }}
              />
            ) : null}

            <section className="promotion-editor-section">
              <div className="panel-header-row">
                <h3>Media and creative links</h3>
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    update('mediaLinks', [
                      ...draft.mediaLinks,
                      {
                        id: `media-${draft.mediaLinks.length + 1}`,
                        kind: 'url',
                        value: '',
                      },
                    ])
                  }
                >
                  Add link
                </button>
              </div>
              <p className="topbar-meta">
                Only stable, unauthenticated public HTTPS URL links will be eligible for the destination provider.
                Local creative references remain canonical but cannot be sent.
              </p>
              {ineligibleTransportMedia.length > 0 ? (
                <div className="inline-error">
                  {ineligibleTransportMedia.length} creative link(s) will remain canonical but
                  block transport until public HTTPS media is selected.
                </div>
              ) : null}
              {draft.mediaLinks.length === 0 ? (
                <div className="empty">No media links.</div>
              ) : (
                <div className="promotion-media-list">
                  {draft.mediaLinks.map((link, index) => (
                    <div className="promotion-media-row" key={`${link.id}-${index}`}>
                      <select
                        aria-label={`Media ${index + 1} kind`}
                        value={link.kind}
                        onChange={(event) => {
                          const next = [...draft.mediaLinks];
                          next[index] = {
                            ...link,
                            kind: event.target.value as AssetLinkRecord['kind'],
                          };
                          update('mediaLinks', next);
                        }}
                      >
                        {[
                          'url',
                          'external_file',
                          'document',
                          'external_folder',
                          'lsm_project',
                          'github_repo',
                        ].map((kind) => (
                          <option value={kind} key={kind}>
                            {kind}
                          </option>
                        ))}
                      </select>
                      <input
                        aria-label={`Media ${index + 1} label`}
                        placeholder="Label"
                        value={link.label ?? ''}
                        onChange={(event) => {
                          const next = [...draft.mediaLinks];
                          next[index] = { ...link, label: event.target.value };
                          update('mediaLinks', next);
                        }}
                      />
                      <input
                        aria-label={`Media ${index + 1} value`}
                        placeholder="Public URL or canonical creative reference"
                        value={link.value}
                        onChange={(event) => {
                          const next = [...draft.mediaLinks];
                          next[index] = { ...link, value: event.target.value };
                          update('mediaLinks', next);
                        }}
                      />
                      <button
                        type="button"
                        className="btn danger"
                        onClick={() =>
                          update(
                            'mediaLinks',
                            draft.mediaLinks.filter((_, candidate) => candidate !== index),
                          )
                        }
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {detail &&
            (detail.record.sourceIdeaId ||
              detail.record.selectedAngle ||
              detail.record.claimLineage) ? (
              <section className="promotion-editor-section">
                <h3>Canonical content lineage</h3>
                {typeof detail.record.sourceIdeaId === 'string' ? (
                  <p>
                    Source Idea: <code>{detail.record.sourceIdeaId}</code>
                  </p>
                ) : null}
                {detail.record.selectedAngle &&
                typeof detail.record.selectedAngle === 'object' &&
                !Array.isArray(detail.record.selectedAngle) ? (
                  <div>
                    <strong>
                      {String(
                        (detail.record.selectedAngle as Record<string, unknown>)
                          .title ?? 'Selected angle',
                      )}
                    </strong>
                    <p className="topbar-meta">
                      {String(
                        (detail.record.selectedAngle as Record<string, unknown>)
                          .rationale ?? '',
                      )}
                    </p>
                  </div>
                ) : null}
                {Array.isArray(detail.record.claimLineage) ? (
                  <ul className="composer-claims">
                    {detail.record.claimLineage.map((candidate, index) => {
                      const claim =
                        candidate &&
                        typeof candidate === 'object' &&
                        !Array.isArray(candidate)
                          ? (candidate as Record<string, unknown>)
                          : {};
                      return (
                        <li key={`${String(claim.text ?? '')}-${index}`}>
                          <span className={`badge ${String(claim.grounding ?? '')}`}>
                            {formatLineageMarker(claim.grounding)}
                          </span>{' '}
                          {String(claim.text ?? 'Unlabelled claim')}
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
                <p className="topbar-meta">
                  Lineage is explanatory review context and is not sent to the provider.
                </p>
              </section>
            ) : null}

            <section className="promotion-editor-section">
              <h3>Provenance</h3>
              {provenance ? (
                <dl className="promotion-provenance">
                  <dt>Source</dt>
                  <dd>{String(provenance.sourceKind ?? 'unknown')}</dd>
                  <dt>Proposal</dt>
                  <dd>{String(provenance.proposalId ?? '—')}</dd>
                  <dt>Provider / model</dt>
                  <dd>
                    {String(provenance.provider ?? '—')} / {String(provenance.model ?? '—')}
                  </dd>
                  <dt>Accepted</dt>
                  <dd>{String(provenance.acceptedAt ?? '—')}</dd>
                </dl>
              ) : (
                <div className="topbar-meta">
                  New Promotions record human provenance automatically.
                </div>
              )}
            </section>

            {saveError ? <div className="inline-error">{saveError}</div> : null}
            {conflict ? (
              <div className="inline-error">
                {conflict}{' '}
                <button type="button" className="btn" onClick={() => setReloadToken((n) => n + 1)}>
                  Reload latest
                </button>
              </div>
            ) : null}

            <div className="toolbar promotion-editor-actions">
              <button type="button" className="btn primary" disabled={saving} onClick={() => void save()}>
                {saving ? 'Saving…' : promotionId ? 'Save Promotion' : 'Create Promotion'}
              </button>
              <button type="button" className="btn" disabled={saving} onClick={requestCancel}>
                Cancel
              </button>
            </div>
          </>
        )}
      </div>
    </ModalBackdrop>
  );
}
