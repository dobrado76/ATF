import { useEffect, useMemo, useState } from 'react';
import {
  isMarketingVariantsPayload,
  MAX_MARKETING_BRAND_GUIDANCE,
  MAX_MARKETING_IDEAS,
  MAX_MARKETING_SOURCE_DOCUMENTS,
  type MarketingDocumentRef,
  type MarketingVariantDraft,
  type MarketingVariantsPayload,
} from '@mmg/domain/ai/marketingGeneration';
import {
  labelForMarketingChannel,
  resolveMarketingChannel,
} from '@mmg/schemas';
import type {
  AiDisclosureDto,
  AiProposalDto,
  DocumentsCatalogueDto,
  EntityDetail,
  EntitySummary,
  MarketingGenerationRequestDto,
  MarketingVariantPatchDto,
} from '../../../shared/contracts';
import {
  blockedDismissMessage,
  ModalBackdrop,
} from '../../components/ModalBackdrop';
import { flashStatus } from '../../state/statusBar';
import { MarketingChannelSelector } from './MarketingChannelSelector';

type ComposerDocument = {
  ref: MarketingDocumentRef;
  title: string;
  relativePath: string;
};

function refKey(ref: MarketingDocumentRef): string {
  return `${ref.categoryId}/${ref.entryId}`;
}

function proposalPayload(proposal: AiProposalDto | null): MarketingVariantsPayload | null {
  return proposal && isMarketingVariantsPayload(proposal.payload) ? proposal.payload : null;
}

function variantPatch(
  variant: MarketingVariantDraft,
  edits: Record<string, MarketingVariantPatchDto>,
): MarketingVariantPatchDto {
  return edits[variant.id] ?? {
    title: variant.title,
    body: variant.body,
    callToAction: variant.callToAction ?? '',
    targetUrl: variant.targetUrl ?? '',
  };
}

export function MarketingComposerDialog({
  campaign,
  assets,
  ideas,
  profile,
  defaultAssetId,
  onChanged,
}: {
  campaign: EntityDetail;
  assets: EntitySummary[];
  ideas: EntityDetail[];
  profile?: EntityDetail;
  defaultAssetId: string;
  onChanged: () => Promise<void> | void;
}) {
  const initialChannels = useMemo(() => {
    const values = Array.isArray(campaign.record.channels)
      ? campaign.record.channels.filter((value): value is string => typeof value === 'string')
      : [];
    const resolved = values.flatMap((value) => {
      const channel = resolveMarketingChannel(value)?.channel;
      return channel ? [channel] : [];
    });
    return [...new Set(resolved)].length > 0 ? [...new Set(resolved)] : ['linkedin'];
  }, [campaign.record.channels]);
  const [open, setOpen] = useState(false);
  const [catalogue, setCatalogue] = useState<DocumentsCatalogueDto | null>(null);
  const [assetId, setAssetId] = useState(defaultAssetId || assets[0]?.id || '');
  const [channels, setChannels] = useState<string[]>(initialChannels);
  const [sourceKeys, setSourceKeys] = useState<string[]>([]);
  const [guidanceKeys, setGuidanceKeys] = useState<string[]>([]);
  const [ideaIds, setIdeaIds] = useState<string[]>([]);
  const [disclosure, setDisclosure] = useState<AiDisclosureDto | null>(null);
  const [disclosureAccepted, setDisclosureAccepted] = useState(false);
  const [proposal, setProposal] = useState<AiProposalDto | null>(null);
  const [edits, setEdits] = useState<Record<string, MarketingVariantPatchDto>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const documents = useMemo<ComposerDocument[]>(() => {
    if (!catalogue) return [];
    return catalogue.categories.flatMap((category) =>
      category.entries
        .filter((entry) => entry.kind === 'file' && !entry.missing && !entry.hidden)
        .map((entry) => ({
          ref: { categoryId: category.id, entryId: entry.id },
          title: `${category.title} · ${entry.title ?? entry.relativePath}`,
          relativePath: entry.relativePath,
        })),
    );
  }, [catalogue]);
  const documentsByKey = useMemo(
    () => new Map(documents.map((document) => [refKey(document.ref), document])),
    [documents],
  );
  const relevantIdeas = useMemo(
    () =>
      ideas.filter(
        (idea) =>
          idea.record.status !== 'archived' &&
          (!idea.record.campaignId ||
            idea.record.campaignId === campaign.summary.id),
      ),
    [campaign.summary.id, ideas],
  );
  const payload = proposalPayload(proposal);
  const dirty = Boolean(
    payload?.variants.some((variant) => {
      const edit = edits[variant.id];
      return (
        edit &&
        (edit.title !== variant.title ||
          edit.body !== variant.body ||
          (edit.callToAction ?? '') !== (variant.callToAction ?? '') ||
          (edit.targetUrl ?? '') !== (variant.targetUrl ?? ''))
      );
    }),
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void Promise.all([window.mmg.documents.get(), window.mmg.ai.listProposals()]).then(
      ([nextCatalogue, proposals]) => {
        if (cancelled) return;
        setCatalogue(nextCatalogue);
        const latest =
          proposals.find(
            (candidate) =>
              candidate.task === 'generate_marketing_variants' &&
              candidate.entityId === campaign.summary.id &&
              isMarketingVariantsPayload(candidate.payload),
          ) ?? null;
        setProposal(latest);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [campaign.summary.id, open]);

  useEffect(() => {
    setAssetId(defaultAssetId || assets[0]?.id || '');
  }, [assets, defaultAssetId]);

  const invalidateDisclosure = () => {
    setDisclosure(null);
    setDisclosureAccepted(false);
  };

  const selectedRefs = (keys: string[]): MarketingDocumentRef[] =>
    keys.flatMap((key) => {
      const document = documentsByKey.get(key);
      return document ? [{ ...document.ref }] : [];
    });

  const request = (): MarketingGenerationRequestDto => ({
    campaignId: campaign.summary.id,
    assetId,
    sourceDocuments: selectedRefs(sourceKeys),
    brandGuidance: selectedRefs(guidanceKeys),
    ideaIds,
    channels: channels.flatMap((value) => {
      const channel = resolveMarketingChannel(value)?.channel;
      return channel ? [channel] : [];
    }),
  });

  const reviewDisclosure = async () => {
    if (!assetId || channels.length === 0) {
      setMessage('Select a source Asset and at least one channel.');
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const next = await window.mmg.ai.describeMarketingDisclosure(request());
      setDisclosure(next);
      setDisclosureAccepted(!next.sentExternally);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const generate = async () => {
    if (!disclosure) {
      setMessage('Review the disclosure before generation.');
      return;
    }
    if (disclosure.sentExternally && !disclosureAccepted) {
      setMessage('Confirm the external disclosure before generation.');
      return;
    }
    setBusy(true);
    setMessage(null);
    const result = await window.mmg.ai.runMarketingGeneration({
      request: request(),
      disclosureAccepted,
    });
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setProposal(result.proposal);
    setEdits({});
    setMessage('Generated a reviewable strategy and channel variants.');
  };

  const updateVariant = async (variant: MarketingVariantDraft) => {
    setBusy(true);
    setMessage(null);
    try {
      const next = await window.mmg.ai.updateMarketingVariant(
        proposal!.id,
        variant.id,
        variantPatch(variant, edits),
      );
      setProposal(next);
      setEdits((current) => {
        const nextEdits = { ...current };
        delete nextEdits[variant.id];
        return nextEdits;
      });
      setMessage('Variant edits saved to the proposal.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const setVariantStatus = async (
    variant: MarketingVariantDraft,
    status: 'accepted' | 'rejected',
  ) => {
    if (edits[variant.id]) {
      setMessage('Save or discard this variant’s edits before changing its status.');
      return;
    }
    setBusy(true);
    try {
      setProposal(
        await window.mmg.ai.setMarketingVariantStatus(proposal!.id, variant.id, status),
      );
      setMessage(status === 'accepted' ? 'Variant accepted for draft creation.' : 'Variant rejected.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const applyVariant = async (variant: MarketingVariantDraft) => {
    setBusy(true);
    const result = await window.mmg.ai.applyMarketingVariant(proposal!.id, variant.id);
    setBusy(false);
    setMessage(result.message);
    if (result.proposal) setProposal(result.proposal);
    if (result.ok) {
      flashStatus('AI variant created as a draft Promotion. It was not approved or scheduled.', 'success');
      await onChanged();
    }
  };

  const applyStrategy = async () => {
    setBusy(true);
    const result = await window.mmg.ai.applyMarketingStrategy(proposal!.id);
    setBusy(false);
    setMessage(result.message);
    if (result.proposal) setProposal(result.proposal);
    if (result.ok) {
      flashStatus('AI strategy draft applied to the Campaign.', 'success');
      await onChanged();
    }
  };

  const toggleDocument = (
    key: string,
    role: 'source' | 'guidance',
    checked: boolean,
  ) => {
    const mine = role === 'source' ? sourceKeys : guidanceKeys;
    const other = role === 'source' ? guidanceKeys : sourceKeys;
    const max =
      role === 'source' ? MAX_MARKETING_SOURCE_DOCUMENTS : MAX_MARKETING_BRAND_GUIDANCE;
    if (checked && mine.length >= max) {
      setMessage(`Select at most ${max} ${role === 'source' ? 'source documents' : 'brand guides'}.`);
      return;
    }
    const next = checked ? [...mine, key] : mine.filter((value) => value !== key);
    if (role === 'source') setSourceKeys(next);
    else setGuidanceKeys(next);
    if (checked && other.includes(key)) {
      if (role === 'source') setGuidanceKeys(other.filter((value) => value !== key));
      else setSourceKeys(other.filter((value) => value !== key));
    }
    invalidateDisclosure();
  };

  const toggleIdea = (id: string, checked: boolean) => {
    if (checked && ideaIds.length >= MAX_MARKETING_IDEAS) {
      setMessage(`Select at most ${MAX_MARKETING_IDEAS} marketing Ideas.`);
      return;
    }
    setIdeaIds((current) =>
      checked ? [...new Set([...current, id])] : current.filter((value) => value !== id),
    );
    invalidateDisclosure();
  };

  const close = () => {
    if (dirty) {
      setMessage(blockedDismissMessage());
      return;
    }
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        className="btn primary"
        disabled={assets.length === 0}
        onClick={() => setOpen(true)}
      >
        Compose with AI
      </button>

      {open ? (
        <ModalBackdrop
          onClose={close}
          allowBackdropDismiss={!dirty}
          onBlockedDismiss={() => setMessage(blockedDismissMessage())}
        >
          <div
            className="modal-dialog marketing-composer-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="marketing-composer-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h2 id="marketing-composer-title">AI Campaign Composer</h2>
                <p className="topbar-meta">
                  Grounded proposals only. Acceptance never approves, schedules, or publishes.
                </p>
              </div>
              <button type="button" className="btn" onClick={close}>
                Close
              </button>
            </div>

            <section className="composer-setup">
              <label>
                Source Asset
                <select
                  value={assetId}
                  onChange={(event) => {
                    setAssetId(event.target.value);
                    invalidateDisclosure();
                  }}
                >
                  <option value="">Select an Asset</option>
                  {assets.map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.title ?? asset.id}
                    </option>
                  ))}
                </select>
              </label>
              <div>
                <span className="field-label">Target channels</span>
                <MarketingChannelSelector
                  value={channels}
                  onChange={(next) => {
                    setChannels(next);
                    invalidateDisclosure();
                  }}
                />
              </div>
              <div className="disclosure-card">
                <strong>Automatic Campaign context</strong>
                <div>
                  Campaign, IP, selected Asset, linked Project, and related Publications
                  are included when available.
                </div>
                {profile ? (
                  <div>
                    Profile: {String(profile.record.title ?? profile.summary.id)} ·{' '}
                    {Array.isArray(profile.record.voiceRules)
                      ? profile.record.voiceRules.length
                      : 0}{' '}
                    voice rule(s) ·{' '}
                    {Array.isArray(profile.record.exclusions)
                      ? profile.record.exclusions.length
                      : 0}{' '}
                    exclusion(s)
                  </div>
                ) : (
                  <div>No marketing profile is linked to this Campaign.</div>
                )}
              </div>
              <fieldset className="composer-document-list">
                <legend>
                  Marketing Ideas ({ideaIds.length}/{MAX_MARKETING_IDEAS})
                </legend>
                {relevantIdeas.length === 0 ? (
                  <p className="empty">No current Ideas are linked or reusable for this Campaign.</p>
                ) : (
                  relevantIdeas.map((idea) => (
                    <label key={idea.summary.id}>
                      <input
                        type="checkbox"
                        checked={ideaIds.includes(idea.summary.id)}
                        onChange={(event) =>
                          toggleIdea(idea.summary.id, event.target.checked)
                        }
                      />{' '}
                      {String(idea.record.title ?? idea.summary.id)}
                    </label>
                  ))
                )}
              </fieldset>
              <div className="composer-source-grid">
                <DocumentChecklist
                  title={`Grounding sources (${sourceKeys.length}/${MAX_MARKETING_SOURCE_DOCUMENTS})`}
                  documents={documents}
                  checked={sourceKeys}
                  disabledKeys={guidanceKeys}
                  onToggle={(key, checked) => toggleDocument(key, 'source', checked)}
                />
                <DocumentChecklist
                  title={`Brand guidance (${guidanceKeys.length}/${MAX_MARKETING_BRAND_GUIDANCE})`}
                  documents={documents}
                  checked={guidanceKeys}
                  disabledKeys={sourceKeys}
                  onToggle={(key, checked) => toggleDocument(key, 'guidance', checked)}
                />
              </div>
              <div className="button-row">
                <button type="button" className="btn" disabled={busy} onClick={() => void reviewDisclosure()}>
                  Review disclosure
                </button>
                <button
                  type="button"
                  className="btn primary"
                  disabled={
                    busy ||
                    !disclosure ||
                    (disclosure.sentExternally && !disclosureAccepted)
                  }
                  onClick={() => void generate()}
                >
                  {busy ? 'Working…' : 'Generate strategy & content'}
                </button>
              </div>
              {disclosure ? (
                <div className={`disclosure-card ${disclosure.sentExternally ? 'warning' : ''}`}>
                  <strong>{disclosure.warning}</strong>
                  <div>{disclosure.entityCount} records; {disclosure.paths.length} disclosed paths.</div>
                  {disclosure.truncated ? <div>Some document excerpts were truncated to fit safe limits.</div> : null}
                  {disclosure.marketingProfile ? (
                    <div>
                      Profile: {disclosure.marketingProfile.title} ·{' '}
                      {disclosure.marketingProfile.voiceRuleCount} voice rule(s) ·{' '}
                      {disclosure.marketingProfile.exclusionCount} exclusion(s)
                    </div>
                  ) : null}
                  <details>
                    <summary>Exact disclosed records and paths</summary>
                    <ul>
                      {disclosure.contextRecords?.map((record) => (
                        <li key={`${record.role}-${record.id}`}>
                          <strong>{record.role}</strong>: {record.title ?? record.id}{' '}
                          <code>{record.id}</code>
                        </li>
                      ))}
                      {disclosure.paths.map((item) => <li key={item}><code>{item}</code></li>)}
                    </ul>
                  </details>
                  {disclosure.sentExternally ? (
                    <label>
                      <input
                        type="checkbox"
                        checked={disclosureAccepted}
                        onChange={(event) => setDisclosureAccepted(event.target.checked)}
                      />{' '}
                      I confirm this selected content may be sent to the configured provider.
                    </label>
                  ) : null}
                </div>
              ) : null}
            </section>

            {message ? <div className="notice">{message}</div> : null}

            {payload ? (
              <div className="composer-results">
                <section className="panel composer-strategy">
                  <div className="panel-header-row">
                    <h3>Proposed Campaign strategy</h3>
                    <span className={`badge ${payload.strategy.status}`}>
                      {payload.strategy.status}
                    </span>
                  </div>
                  <dl>
                    <dt>Objective</dt><dd>{payload.strategy.objective}</dd>
                    <dt>Audience</dt><dd>{payload.strategy.audience}</dd>
                    <dt>Key message</dt><dd>{payload.strategy.keyMessage}</dd>
                    <dt>Call to action</dt><dd>{payload.strategy.callToAction}</dd>
                  </dl>
                  <p className="topbar-meta">{payload.strategy.rationale}</p>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy || payload.strategy.status === 'applied'}
                    onClick={() => void applyStrategy()}
                  >
                    {payload.strategy.status === 'applied' ? 'Applied to Campaign' : 'Apply strategy to Campaign'}
                  </button>
                </section>

                <div className="composer-variants">
                  {payload.variants.map((variant) => {
                    const edit = variantPatch(variant, edits);
                    return (
                      <section className="panel composer-variant" key={variant.id}>
                        <div className="panel-header-row">
                          <h3>{labelForMarketingChannel(variant.channel)}</h3>
                          <span className={`badge ${variant.status}`}>{variant.status}</span>
                        </div>
                        <label>
                          Title
                          <input
                            value={edit.title ?? ''}
                            disabled={variant.status === 'applied'}
                            onChange={(event) =>
                              setEdits((current) => ({
                                ...current,
                                [variant.id]: { ...edit, title: event.target.value },
                              }))
                            }
                          />
                        </label>
                        <label>
                          Copy
                          <textarea
                            rows={6}
                            value={edit.body ?? ''}
                            disabled={variant.status === 'applied'}
                            onChange={(event) =>
                              setEdits((current) => ({
                                ...current,
                                [variant.id]: { ...edit, body: event.target.value },
                              }))
                            }
                          />
                        </label>
                        <label>
                          Call to action
                          <input
                            value={edit.callToAction ?? ''}
                            disabled={variant.status === 'applied'}
                            onChange={(event) =>
                              setEdits((current) => ({
                                ...current,
                                [variant.id]: { ...edit, callToAction: event.target.value },
                              }))
                            }
                          />
                        </label>
                        <label>
                          Target URL
                          <input
                            value={edit.targetUrl ?? ''}
                            disabled={variant.status === 'applied'}
                            onChange={(event) =>
                              setEdits((current) => ({
                                ...current,
                                [variant.id]: { ...edit, targetUrl: event.target.value },
                              }))
                            }
                          />
                        </label>
                        {variant.claims.length > 0 ? (
                          <ul className="composer-claims">
                            {variant.claims.map((claim, index) => (
                              <li key={`${claim.text}-${index}`}>
                                <span className={`badge ${claim.grounding}`}>
                                  {claim.grounding.replaceAll('_', ' ')}
                                </span>{' '}
                                {claim.text}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                        <div className="button-row">
                          <button type="button" className="btn" disabled={busy || variant.status === 'applied'} onClick={() => void updateVariant(variant)}>
                            Save edits
                          </button>
                          <button type="button" className="btn" disabled={busy || variant.status === 'applied'} onClick={() => void setVariantStatus(variant, 'accepted')}>
                            Accept
                          </button>
                          <button type="button" className="btn" disabled={busy || variant.status === 'applied'} onClick={() => void setVariantStatus(variant, 'rejected')}>
                            Reject
                          </button>
                          <button type="button" className="btn primary" disabled={busy || variant.status !== 'accepted'} onClick={() => void applyVariant(variant)}>
                            Create draft Promotion
                          </button>
                        </div>
                      </section>
                    );
                  })}
                </div>
                <p className="topbar-meta">
                  Generated by {proposal?.provider}/{proposal?.model} · task {payload.taskVersion} · proposal {proposal?.id}
                </p>
              </div>
            ) : null}
          </div>
        </ModalBackdrop>
      ) : null}
    </>
  );
}

function DocumentChecklist({
  title,
  documents,
  checked,
  disabledKeys,
  onToggle,
}: {
  title: string;
  documents: ComposerDocument[];
  checked: string[];
  disabledKeys: string[];
  onToggle: (key: string, checked: boolean) => void;
}) {
  return (
    <fieldset className="composer-document-list">
      <legend>{title}</legend>
      {documents.length === 0 ? (
        <p className="empty">No indexed document files are available. Asset metadata and its summary remain in scope.</p>
      ) : (
        documents.slice(0, 120).map((document) => {
          const key = refKey(document.ref);
          return (
            <label key={key} title={document.relativePath}>
              <input
                type="checkbox"
                checked={checked.includes(key)}
                disabled={disabledKeys.includes(key)}
                onChange={(event) => onToggle(key, event.target.checked)}
              />{' '}
              {document.title}
            </label>
          );
        })
      )}
    </fieldset>
  );
}
