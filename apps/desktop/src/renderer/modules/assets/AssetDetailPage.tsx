import { useEffect, useRef, useState } from 'react';
import { FolderOpen } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import type { EntityDetail, EntitySummary } from '../../../shared/contracts';
import { AssetTypeIcon } from '../../components/AssetTypeIcon';
import { DescriptionEditor } from '../../components/DescriptionEditor';
import { EntityEditor } from '../../components/EntityEditor';
import { EntityFacts } from '../../components/EntityFacts';
import { EntityLifecycleActions } from '../../components/EntityLifecycleActions';
import { ModalBackdrop, blockedDismissMessage } from '../../components/ModalBackdrop';
import { ScientificPaperPlatformsPanel } from './ScientificPaperPlatformsPanel';
import { PromotionChannelChecklist } from './PromotionChannelChecklist';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';
import { formatLabel } from '../../lib/formatLabel';

function editReturnToFrom(state: unknown): string | null {
  if (!state || typeof state !== 'object') return null;
  const value = (state as { editReturnTo?: unknown }).editReturnTo;
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return null;
  return value;
}

export function AssetDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const coverage = useAppStore((s) => s.coverage);
  const ips = useAppStore((s) => s.ips);
  const refresh = useAppStore((s) => s.refresh);
  const [detail, setDetail] = useState<EntityDetail | null>(null);
  const [summaryMd, setSummaryMd] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [related, setRelated] = useState<{
    sources: EntitySummary[];
    pubs: EntitySummary[];
    promos: EntitySummary[];
    tasks: EntitySummary[];
    relationships: EntitySummary[];
  }>({ sources: [], pubs: [], promos: [], tasks: [], relationships: [] });
  const [editingRelatedId, setEditingRelatedId] = useState<string | null>(null);
  const [relatedDetail, setRelatedDetail] = useState<EntityDetail | null>(null);
  const [relatedDirty, setRelatedDirty] = useState(false);
  const [checklistVersion, setChecklistVersion] = useState(0);
  // Row Edit opens with ?edit=1. That request stays in force until Save, Close, or Cancel,
  // including the history replace that removes the query.
  const keepEditorFor = useRef<string | null>(null);
  // Set only when Edit was a navigation (IP Explorer, IP class). In-page Edit leaves this empty.
  const editReturnTo = useRef<string | null>(null);
  const closingRef = useRef(false);

  const closeEditor = () => {
    if (closingRef.current) return;
    keepEditorFor.current = null;
    const returnTo = editReturnTo.current;
    editReturnTo.current = null;
    if (returnTo) {
      closingRef.current = true;
      // The edit URL was pushed on top of the list, then replaced without the query.
      // One step back lands on the page that opened Edit.
      navigate(-1);
      return;
    }
    setEditing(false);
  };

  const editOnThisPage = () => {
    editReturnTo.current = null;
    closingRef.current = false;
    setEditing(true);
  };

  const load = async (assetId: string) => {
    const entity = await window.mmg.entities.get(assetId);
    setDetail(entity);
    if (!entity) return;
    const dir = entity.summary.path.replace(/\/[^/]+$/, '');
    const md = await window.mmg.entities.readMarkdown(`${dir}/summary.md`);
    setSummaryMd(md);
    const [sources, pubs, promos, tasks, relationships] = await Promise.all([
      window.mmg.entities.query({ entityType: 'source' }),
      window.mmg.entities.query({ entityType: 'publication' }),
      window.mmg.entities.query({ entityType: 'promotion' }),
      window.mmg.entities.query({ entityType: 'task' }),
      window.mmg.entities.query({ entityType: 'relationship' }),
    ]);
    setRelated({
      sources: sources.filter((s) => s.assetId === assetId),
      pubs: pubs.filter((s) => s.assetId === assetId),
      promos: promos.filter((s) => s.assetId === assetId),
      tasks: tasks.filter((s) => s.assetId === assetId),
      relationships: relationships.filter((r) => {
        // relationships don't carry assetId in index; filter by path prefix
        return r.path.startsWith(dir + '/');
      }),
    });
    await window.mmg.uiState.set({ selectedEntityId: assetId });
  };

  useEffect(() => {
    if (!id) return;
    const params = new URLSearchParams(location.search);
    if (params.get('edit') === '1') {
      setEditing(true);
      closingRef.current = false;
      // Drop the query so a later visit cannot force the form open after Save or Close.
      keepEditorFor.current = id;
      editReturnTo.current = editReturnToFrom(location.state);
      params.delete('edit');
      const search = params.toString();
      navigate(`${location.pathname}${search ? `?${search}` : ''}`, {
        replace: true,
        state: editReturnTo.current ? { editReturnTo: editReturnTo.current } : null,
      });
    } else if (keepEditorFor.current !== id) {
      editReturnTo.current = null;
      setEditing(false);
    }
    void load(id);
    // location.key changes on each visit, including Edit (?edit=1) versus the title link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, location.key]);

  useEffect(() => {
    if (!editingRelatedId) {
      setRelatedDetail(null);
      setRelatedDirty(false);
      return;
    }
    setRelatedDirty(false);
    let cancelled = false;
    void window.mmg.entities.get(editingRelatedId).then((next) => {
      if (cancelled) return;
      if (!next) {
        flashStatus('That record could not be opened.', 'error');
        setEditingRelatedId(null);
        return;
      }
      setRelatedDetail(next);
    });
    return () => {
      cancelled = true;
    };
  }, [editingRelatedId]);

  useEffect(() => {
    if (!editingRelatedId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (relatedDirty) {
        flashStatus(blockedDismissMessage(), 'warning');
        return;
      }
      setEditingRelatedId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editingRelatedId, relatedDirty]);

  if (!id) return <div className="empty">Missing asset id</div>;
  if (!detail) return <div className="empty">Loading asset…</div>;

  const assetCoverage = coverage.filter(
    (c) => c.assetId === id && String(c.state).toLowerCase() !== 'missing',
  );
  const assetDir = detail.summary.path.replace(/\/[^/]+$/, '');
  const ipSlug = assetDir.split('/')[1] ?? '';
  const ipId = typeof detail.record.ipId === 'string' ? detail.record.ipId : undefined;
  const ipTitle = (ipId ? ips.find((ip) => ip.id === ipId)?.title : undefined) || ipSlug || 'IP';
  const isScientificPaper = String(detail.record.assetType ?? '') === 'scientific_paper';

  return (
    <div>
      <p className="page-sub">
        <Link to="/ip">IP Explorer</Link>
        {ipId ? (
          <>
            {' / '}
            <Link to={`/ip/${ipId}`}>{ipTitle}</Link>
          </>
        ) : null}
      </p>
      <div className="page-header-row">
        <h1 className="page-title page-title-with-icon">
          <AssetTypeIcon assetType={String(detail.record.assetType ?? '')} size={26} />
          <span>{detail.summary.title}</span>
        </h1>
        <div className="toolbar icon-action-group" style={{ marginBottom: 0 }}>
          <button
            type="button"
            className="btn icon"
            title="Reveal in My File Explorer"
            aria-label="Reveal in My File Explorer"
            onClick={() => {
              void window.mmg.shell.revealInFolder(detail.absolutePath).then((result) => {
                if (!result.ok) flashStatus(result.message ?? 'Could not reveal that file.', 'error');
                else if (result.message) flashStatus(result.message, 'info');
              });
            }}
          >
            <FolderOpen size={18} strokeWidth={1.75} aria-hidden />
          </button>
          <EntityLifecycleActions
            id={detail.summary.id}
            onDone={() => {
              void refresh();
              void (async () => {
                if (!id) return;
                const next = await window.mmg.entities.get(id);
                if (!next || next.summary.status === 'archived') {
                  navigate(ipId ? `/ip/${ipId}` : '/ip');
                  return;
                }
                void load(id);
              })();
            }}
            canArchive
            compact
          />
        </div>
      </div>

      <DescriptionEditor
        path={`${assetDir}/summary.md`}
        value={summaryMd}
        onSaved={(next) => setSummaryMd(next)}
      />

      {editing ? (
        <EntityEditor
          detail={detail}
          closeAfterSave
          onCancel={closeEditor}
          onSaved={(next) => setDetail(next)}
          onRemoved={() => navigate(ipId ? `/ip/${ipId}` : '/ip')}
        />
      ) : (
        <EntityFacts detail={detail} onEdit={editOnThisPage} />
      )}

      {isScientificPaper ? (
        <>
          <ScientificPaperPlatformsPanel
            assetId={id}
            assetTitle={detail.summary.title ?? id}
            assetDir={assetDir}
            ipSlug={ipSlug}
            refreshToken={checklistVersion}
            onChanged={() => void load(id)}
            onEditPublication={setEditingRelatedId}
          />
          <PromotionChannelChecklist
            title="Shout-out checklist"
            description="Track social and content-platform posts promoting this paper — LinkedIn, X, Instagram, Facebook, Medium, Substack, and your website."
            assetId={id}
            assetTitle={detail.summary.title ?? id}
            assetDir={assetDir}
            ipSlug={ipSlug}
            kind="shoutout"
            refreshToken={checklistVersion}
            onChanged={() => void load(id)}
            onEditPromotion={setEditingRelatedId}
          />
          <PromotionChannelChecklist
            title="Video explainer checklist"
            description="Track published video explainers for this article on Spotify, YouTube, Dailymotion, and TikTok."
            assetId={id}
            assetTitle={detail.summary.title ?? id}
            assetDir={assetDir}
            ipSlug={ipSlug}
            kind="video"
            refreshToken={checklistVersion}
            onChanged={() => void load(id)}
            onEditPromotion={setEditingRelatedId}
          />
        </>
      ) : null}

      <CreateNested
        assetId={id}
        assetDir={assetDir}
        ipId={String(detail.record.ipId ?? '')}
        onCreated={() => void load(id)}
      />

      <Section
        title="Publications"
        rows={related.pubs}
        onEdit={setEditingRelatedId}
      />
      <Section title="Promotions" rows={related.promos} onEdit={setEditingRelatedId} />
      <Section title="Tasks" rows={related.tasks} onEdit={setEditingRelatedId} />
      <Section
        title="Relationships"
        rows={related.relationships}
        onEdit={setEditingRelatedId}
      />
      <Section title="Sources" rows={related.sources} onEdit={setEditingRelatedId} />

      {editingRelatedId ? (
        <ModalBackdrop
          onClose={() => setEditingRelatedId(null)}
          allowBackdropDismiss={!relatedDirty}
          onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
        >
          <div
            className="modal-dialog related-editor-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={relatedDetail ? `Edit ${relatedDetail.summary.entityType}` : 'Edit record'}
            onClick={(event) => event.stopPropagation()}
          >
            {relatedDetail ? (
              <EntityEditor
                detail={relatedDetail}
                closeAfterSave
                onDirtyChange={setRelatedDirty}
                onCancel={() => setEditingRelatedId(null)}
                onSaved={() => {
                  setEditingRelatedId(null);
                  setChecklistVersion((version) => version + 1);
                  void load(id);
                }}
                onRemoved={() => {
                  setEditingRelatedId(null);
                  setChecklistVersion((version) => version + 1);
                  void load(id);
                }}
              />
            ) : (
              <p className="page-sub">Loading…</p>
            )}
          </div>
        </ModalBackdrop>
      ) : null}

      {assetCoverage.length > 0 ? (
        <section className="panel" style={{ marginTop: 16 }}>
          <h3>Coverage</h3>
          <table className="table">
            <thead>
              <tr>
                <th>Kind</th>
                <th>Expectation</th>
                <th>State</th>
                <th>Evidence</th>
              </tr>
            </thead>
            <tbody>
              {assetCoverage.map((row, i) => (
                <tr key={`${row.kind}-${row.expectation}-${i}`}>
                  <td>{formatLabel(row.kind)}</td>
                  <td>{formatLabel(row.expectation)}</td>
                  <td>
                    <span className={`badge ${stateClass(row.state)}`}>{formatLabel(row.state)}</span>
                  </td>
                  <td>{formatLabel(row.evidence)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </div>
  );
}

function Section({
  title,
  rows,
  onEdit,
}: {
  title: string;
  rows: EntitySummary[];
  onEdit?: (id: string) => void;
}) {
  if (rows.length === 0) return null;
  const showCampaign = rows.some((row) => Boolean(row.campaignId));
  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <h3>
        {title} ({rows.length})
      </h3>
      <table className="table">
        <thead>
          <tr>
            <th>Title</th>
            <th>Status</th>
            {showCampaign ? <th>Campaign</th> : null}
            <th>ID</th>
            {onEdit ? <th /> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{row.title ?? row.id}</td>
              <td>{formatLabel(row.status)}</td>
              {showCampaign ? (
                <td>
                  {row.campaignId ? (
                    <Link to={`/campaigns/${encodeURIComponent(row.campaignId)}`}>
                      {row.campaignId}
                    </Link>
                  ) : (
                    '—'
                  )}
                </td>
              ) : null}
              <td className="topbar-meta">{row.id}</td>
              {onEdit ? (
                <td>
                  <button type="button" className="btn" onClick={() => onEdit(row.id)}>
                    Edit
                  </button>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function CreateNested({
  assetId,
  assetDir,
  ipId,
  onCreated,
}: {
  assetId: string;
  assetDir: string;
  ipId: string;
  onCreated: () => void;
}) {
  const [busy, setBusy] = useState(false);

  const create = async (
    entityType: 'publication' | 'promotion' | 'relationship' | 'task' | 'source',
  ) => {
    setBusy(true);
    const base =
      entityType === 'publication'
        ? {
            title: 'New publication',
            assetId,
            platform: 'mmg_website',
            status: 'draft',
          }
        : entityType === 'promotion'
          ? {
              title: 'New promotion',
              assetId,
              channel: 'x',
              status: 'planned',
            }
          : entityType === 'source'
            ? {
                title: 'New source',
                assetId,
                sourceType: 'url',
                managementMode: 'external_reference',
              }
            : entityType === 'task'
              ? {
                  title: 'New task',
                  status: 'inbox',
                  priority: 'medium',
                  assetId,
                  ipId,
                }
              : {
                  relationshipType: 'related_media',
                  from: { entityId: assetId },
                  to: { entityId: assetId },
                };

    const ipSlug = assetDir.split('/')[1];
    const result = await window.mmg.entities.create({
      entityType,
      record: base,
      assetDir: entityType === 'task' ? undefined : assetDir,
      ipSlug: entityType === 'task' ? ipSlug : undefined,
    });
    setBusy(false);
    if (!result.ok) {
      flashStatus(result.message);
      return;
    }
    flashStatus(`Created ${entityType}: ${result.detail.summary.id}`);
    onCreated();
  };

  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <h3>Create related record</h3>
      <div className="toolbar" style={{ marginBottom: 0 }}>
        <button type="button" className="btn" disabled={busy} onClick={() => void create('publication')}>
          Add publication
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => void create('promotion')}>
          Add promotion
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => void create('task')}>
          Add task
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => void create('source')}>
          Add source
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => void create('relationship')}
        >
          Add relationship
        </button>
      </div>
    </section>
  );
}

function stateClass(state: string): string {
  if (state === 'satisfied') return 'success';
  if (state === 'missing') return 'danger';
  if (state === 'planned' || state === 'scheduled') return 'warning';
  return 'info';
}
