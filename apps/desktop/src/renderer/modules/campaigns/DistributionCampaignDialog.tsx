import { useEffect, useState } from 'react';
import { ModalBackdrop, blockedDismissMessage } from '../../components/ModalBackdrop';
import { flashStatus } from '../../state/statusBar';

type Pack = {
  source: { title: string };
  warnings: string[];
  variants: Array<{
    id: string;
    title: string;
    body: string;
    platform: string;
    providerId: string;
    scheduledAt: string;
    angleId: string;
  }>;
};

export function DistributionCampaignDialog({
  campaignId,
  sources,
  campaigns,
  onChanged,
}: {
  campaignId?: string;
  sources: Array<{ id: string; title: string }>;
  campaigns: Array<{ id: string; title?: string }>;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [sourceId, setSourceId] = useState(sources[0]?.id ?? '');
  const [selectedCampaign, setSelectedCampaign] = useState(campaignId ?? campaigns[0]?.id ?? '');
  const [pack, setPack] = useState<Pack | null>(null);
  const [accepted, setAccepted] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const dirty = Boolean(pack);

  useEffect(() => {
    if (campaignId) setSelectedCampaign(campaignId);
  }, [campaignId]);

  const close = () => {
    setOpen(false);
    setPack(null);
    setAccepted([]);
  };

  const preview = async () => {
    if (!hasMarketing()) return;
    setBusy(true);
    try {
      const result = await window.mmg.marketing.previewDistributionCampaign({ sourceId, campaignId: selectedCampaign });
      if (!result.ok) {
        flashStatus(result.message, 'error');
        return;
      }
      const next = result.pack as Pack;
      setPack(next);
      setAccepted(next.variants.map((variant) => variant.id));
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    if (!hasMarketing() || !pack) return;
    setBusy(true);
    try {
      const result = await window.mmg.marketing.applyDistributionCampaign({
        sourceId,
        campaignId: selectedCampaign,
        acceptedVariantIds: accepted,
      });
      if (!result.ok) {
        flashStatus(result.message, 'error');
        return;
      }
      flashStatus(`Created ${result.created.length} draft promotions. Review them as a package.`);
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const approve = async () => {
    if (!hasMarketing() || !selectedCampaign) return;
    setBusy(true);
    try {
      const result = await window.mmg.marketing.reviewCampaignPromotions(selectedCampaign);
      flashStatus(
        result.ok
          ? `Approved ${result.reviewed} promotions. Publishing still needs the schedule to run.`
          : result.failures.join(' '),
        result.ok ? 'success' : 'error',
      );
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>
        Prepare distribution campaign
      </button>
      {open ? (
        <ModalBackdrop
          onClose={close}
          allowBackdropDismiss={!dirty}
          onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
        >
            <div className="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="distribution-campaign-title" onClick={(event) => event.stopPropagation()}>
            <div className="toolbar">
              <h2 id="distribution-campaign-title">Prepare distribution campaign</h2>
              <button type="button" className="btn" onClick={close}>Close</button>
            </div>
            <p className="page-sub">
              MCC gathers the source facts and proposes distinct posts. Accepting this package does not publish.
            </p>
            <label className="form-field">
              <span>Source</span>
              <select aria-label="Source" value={sourceId} onChange={(event) => setSourceId(event.target.value)}>
                {sources.map((source) => (
                  <option key={source.id} value={source.id}>{source.title}</option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>Campaign</span>
              <select aria-label="Campaign" value={selectedCampaign} onChange={(event) => setSelectedCampaign(event.target.value)}>
                {campaigns.map((campaign) => (
                  <option key={campaign.id} value={campaign.id}>{campaign.title ?? campaign.id}</option>
                ))}
              </select>
            </label>
            <div className="toolbar">
              <button type="button" className="btn" disabled={busy || !sourceId} onClick={() => void preview()}>
                Build package
              </button>
              <button type="button" className="btn primary" disabled={busy || accepted.length === 0} onClick={() => void apply()}>
                Create selected drafts
              </button>
              <button type="button" className="btn" disabled={busy || !selectedCampaign} onClick={() => void approve()}>
                Approve campaign package
              </button>
            </div>
            {pack?.warnings.length ? <p className="page-sub">{pack.warnings.join(' ')}</p> : null}
            {pack ? (
              <ul className="marketing-attribution-list">
                {pack.variants.map((variant) => (
                  <li key={variant.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={accepted.includes(variant.id)}
                        onChange={(event) => {
                          setAccepted((current) =>
                            event.target.checked
                              ? [...current, variant.id]
                              : current.filter((id) => id !== variant.id),
                          );
                        }}
                      />
                      <strong>{variant.title}</strong>
                      <span className="muted"> {variant.platform} · {variant.providerId} · {variant.scheduledAt.slice(0, 16)}</span>
                      <p className="page-sub">{variant.body}</p>
                    </label>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </ModalBackdrop>
      ) : null}
    </>
  );
}

function hasMarketing(): boolean {
  return Boolean(window.mmg?.marketing?.previewDistributionCampaign);
}
