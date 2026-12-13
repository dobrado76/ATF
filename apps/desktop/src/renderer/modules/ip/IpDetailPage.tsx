import { useEffect, useMemo, useState } from 'react';
import { FolderOpen, Layers, Plus } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { EntityDetail } from '../../../shared/contracts';
import { ASSET_TYPES } from '../../../shared/assetTypes';
import { commitDisplayOrder } from '../../components/displayOrder';
import { IpAssetTable, sortByDisplayOrder, swapOrdered } from '../../components/IpAssetTable';
import { DescriptionEditor } from '../../components/DescriptionEditor';
import { EntityEditor } from '../../components/EntityEditor';
import { EntityFacts } from '../../components/EntityFacts';
import { EntityLifecycleActions } from '../../components/EntityLifecycleActions';
import { formatLabel } from '../../lib/formatLabel';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';

export function IpDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const assets = useAppStore((s) => s.assets);
  const refresh = useAppStore((s) => s.refresh);
  const [detail, setDetail] = useState<EntityDetail | null>(null);
  const [description, setDescription] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [assetQ, setAssetQ] = useState('');
  const [assetType, setAssetType] = useState('');
  const [assetStatus, setAssetStatus] = useState('');

  const load = async (ipId: string) => {
    const entity = await window.mmg.entities.get(ipId);
    setDetail(entity);
    if (!entity) return;
    // IP manifest lives at ip/<slug>/ip.json — description beside it as summary.md
    const dir = entity.summary.path.replace(/\/[^/]+$/, '');
    const md = await window.mmg.entities.readMarkdown(`${dir}/summary.md`);
    setDescription(md);
    await window.mmg.uiState.set({ selectedEntityId: ipId });
  };

  useEffect(() => {
    if (!id) return;
    setEditing(false);
    void load(id);
  }, [id]);

  const assetStatuses = useMemo(
    () =>
      [
        ...new Set(
          assets.filter((a) => a.ipId === id).map((a) => a.status).filter(Boolean),
        ),
      ] as string[],
    [assets, id],
  );

  const orderedChildren = useMemo(() => {
    return sortByDisplayOrder(
      assets.filter((a) => {
        if (a.ipId !== id) return false;
        if (!showArchived && a.status === 'archived') return false;
        return true;
      }),
    );
  }, [assets, id, showArchived]);

  const children = useMemo(() => {
    const needle = assetQ.toLowerCase();
    return orderedChildren.filter((a) => {
      if (assetStatus && a.status !== assetStatus) return false;
      if (assetType && a.assetType !== assetType) return false;
      if (needle && !(a.title ?? '').toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [orderedChildren, assetQ, assetStatus, assetType]);

  const filtersDirty = showArchived || assetQ !== '' || assetType !== '' || assetStatus !== '';

  const clearFilters = () => {
    setShowArchived(false);
    setAssetQ('');
    setAssetType('');
    setAssetStatus('');
  };

  const moveAsset = (assetId: string, direction: -1 | 1) => {
    const next = swapOrdered(orderedChildren, assetId, direction);
    if (!next) return;
    commitDisplayOrder(next);
  };

  /** Code column: at least 4.5rem, wider for the longest code in this class. */
  const codeColWidth = useMemo(() => {
    let maxChars = 4; // header label "Code"
    for (const asset of orderedChildren) {
      const len = (asset.code ?? '').trim().length;
      if (len > maxChars) maxChars = len;
    }
    return `max(4.5rem, calc(${maxChars}ch + 1.25rem))`;
  }, [orderedChildren]);

  if (!id) return <div className="empty">Missing IP id</div>;
  if (!detail) return <div className="empty">Loading IP…</div>;

  const ipDir = detail.summary.path.replace(/\/[^/]+$/, '');

  return (
    <div style={{ ['--ip-code-col-width' as string]: codeColWidth }}>
      <p className="page-sub">
        <Link to="/ip">IP Explorer</Link>
      </p>
      <div className="page-header-row">
        <h1 className="page-title page-title-with-icon">
          <span className="asset-type-icon" title="IP class" aria-label="IP class" role="img">
            <Layers size={26} strokeWidth={1.75} aria-hidden />
          </span>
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
              void load(id);
            }}
            canArchive
            compact
          />
        </div>
      </div>

      <DescriptionEditor
        path={`${ipDir}/summary.md`}
        value={description}
        onSaved={(next) => setDescription(next)}
      />

      {editing ? (
        <EntityEditor
          detail={detail}
          closeAfterSave
          onCancel={() => setEditing(false)}
          onSaved={(next) => {
            setDetail(next);
            setEditing(false);
          }}
          onRemoved={() => navigate('/ip')}
        />
      ) : (
        <EntityFacts detail={detail} onEdit={() => setEditing(true)} />
      )}

      <section className="panel" style={{ marginTop: 16 }}>
        <div className="ip-class-header-wrap">
          <div className="ip-class-header">
            <h3 style={{ margin: 0 }}>
              Assets in this class
              <span className="ip-asset-count"> ({orderedChildren.length})</span>
            </h3>
            <div className="toolbar icon-action-group" style={{ marginBottom: 0 }}>
              <button
                type="button"
                className="btn icon success"
                title="New asset"
                aria-label="New asset"
                onClick={() => navigate(`/assets/new?ipId=${encodeURIComponent(id)}`)}
              >
                <Plus size={16} strokeWidth={2.25} aria-hidden />
              </button>
            </div>
          </div>
        </div>

        <div className="filters">
          <input
            placeholder="Filter assets by title"
            value={assetQ}
            onChange={(e) => setAssetQ(e.target.value)}
          />
          <select value={assetType} onChange={(e) => setAssetType(e.target.value)}>
            <option value="">All asset types</option>
            {ASSET_TYPES.map((t) => (
              <option key={t} value={t}>
                {formatLabel(t)}
              </option>
            ))}
          </select>
          <select value={assetStatus} onChange={(e) => setAssetStatus(e.target.value)}>
            <option value="">All asset statuses</option>
            {assetStatuses.map((s) => (
              <option key={s} value={s}>
                {formatLabel(s)}
              </option>
            ))}
          </select>
          <label className="filter-toggle">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
            />
            Show archived
          </label>
          <button
            type="button"
            className="btn"
            disabled={!filtersDirty}
            title="Reset filters to defaults"
            onClick={clearFilters}
          >
            Clear
          </button>
        </div>

        <IpAssetTable
          assets={children}
          orderedAssets={orderedChildren}
          showArchived={showArchived}
          onMove={(assetId, direction) => moveAsset(assetId, direction)}
          onDone={() => void refresh()}
        />
      </section>
    </div>
  );
}
