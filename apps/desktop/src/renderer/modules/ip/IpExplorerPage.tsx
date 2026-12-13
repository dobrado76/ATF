import { useMemo } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Library, Plus } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import type { EntitySummary } from '../../../shared/contracts';
import { ASSET_TYPES } from '../../../shared/assetTypes';
import { commitDisplayOrder } from '../../components/displayOrder';
import { IpAssetTable, sortByDisplayOrder, swapOrdered } from '../../components/IpAssetTable';
import { EntityLifecycleActions } from '../../components/EntityLifecycleActions';
import { PageTitle } from '../../components/PageTitle';
import { DEFAULT_IP_EXPLORER_VIEW, usePersistedView } from '../../hooks/usePersistedView';
import { formatLabel } from '../../lib/formatLabel';
import { useAppStore } from '../../state/appStore';

export function IpExplorerPage() {
  const navigate = useNavigate();
  const ips = useAppStore((s) => s.ips);
  const assets = useAppStore((s) => s.assets);
  const refresh = useAppStore((s) => s.refresh);
  const [view, setView, clearView] = usePersistedView('ipExplorerView', DEFAULT_IP_EXPLORER_VIEW);

  const { showArchived, ipFilter, ipStatus, assetQ, assetStatus, assetType } = view;
  const collapsedIpIds = view.collapsedIpIds ?? [];
  const collapsedSet = useMemo(() => new Set(collapsedIpIds), [collapsedIpIds]);

  const ipStatuses = useMemo(
    () => [...new Set(ips.map((ip) => ip.status).filter(Boolean))] as string[],
    [ips],
  );

  const assetStatuses = useMemo(
    () => [...new Set(assets.map((a) => a.status).filter(Boolean))] as string[],
    [assets],
  );

  /** Canonical order basis (ignore filters so Move Up/Down stays stable). */
  const orderedIps = useMemo(() => {
    return sortByDisplayOrder(ips.filter((ip) => showArchived || ip.status !== 'archived'));
  }, [ips, showArchived]);

  const assetsByIp = useMemo(() => {
    const map = new Map<string, EntitySummary[]>();
    for (const asset of assets) {
      if (!asset.ipId) continue;
      if (!showArchived && asset.status === 'archived') continue;
      const list = map.get(asset.ipId) ?? [];
      list.push(asset);
      map.set(asset.ipId, list);
    }
    for (const [ipId, list] of map) {
      map.set(ipId, sortByDisplayOrder(list));
    }
    return map;
  }, [assets, showArchived]);

  const visibleIps = useMemo(() => {
    const needle = ipFilter.toLowerCase();
    return orderedIps.filter((ip) => {
      if (ipStatus && ip.status !== ipStatus) return false;
      if (
        needle &&
        !(ip.title ?? '').toLowerCase().includes(needle) &&
        !ip.id.toLowerCase().includes(needle)
      ) {
        return false;
      }
      return true;
    });
  }, [orderedIps, ipFilter, ipStatus]);

  const assetTotal = useMemo(
    () => visibleIps.reduce((total, ip) => total + (assetsByIp.get(ip.id)?.length ?? 0), 0),
    [visibleIps, assetsByIp],
  );

  const filtersDirty =
    showArchived !== DEFAULT_IP_EXPLORER_VIEW.showArchived ||
    ipFilter !== DEFAULT_IP_EXPLORER_VIEW.ipFilter ||
    ipStatus !== DEFAULT_IP_EXPLORER_VIEW.ipStatus ||
    assetQ !== DEFAULT_IP_EXPLORER_VIEW.assetQ ||
    assetStatus !== DEFAULT_IP_EXPLORER_VIEW.assetStatus ||
    assetType !== DEFAULT_IP_EXPLORER_VIEW.assetType;

  const toggleIpCollapsed = (ipId: string) => {
    const next = new Set(collapsedIpIds);
    if (next.has(ipId)) next.delete(ipId);
    else next.add(ipId);
    setView({ collapsedIpIds: [...next] });
  };

  const moveIp = (id: string, direction: -1 | 1) => {
    const next = swapOrdered(orderedIps, id, direction);
    if (!next) return;
    commitDisplayOrder(next);
  };

  const moveAsset = (ipId: string, assetId: string, direction: -1 | 1) => {
    const ordered = assetsByIp.get(ipId) ?? [];
    const next = swapOrdered(ordered, assetId, direction);
    if (!next) return;
    commitDisplayOrder(next);
  };

  /** Shared Code column width: at least 4.5rem, wider for the longest code on screen. */
  const codeColWidth = useMemo(() => {
    let maxChars = 4; // header label "Code"
    for (const asset of assets) {
      if (!showArchived && asset.status === 'archived') continue;
      const len = (asset.code ?? '').trim().length;
      if (len > maxChars) maxChars = len;
    }
    return `max(4.5rem, calc(${maxChars}ch + 1.25rem))`;
  }, [assets, showArchived]);

  return (
    <div style={{ ['--ip-code-col-width' as string]: codeColWidth }}>
      <div className="page-header-row">
        <PageTitle className="ip-explorer-title" hint="Browse IP classes and works; reorder, create, archive, or delete." style={{ marginBottom: 0 }}>
          IP Explorer
          <span className="ip-asset-count">({assetTotal})</span>
        </PageTitle>
        <div className="toolbar icon-action-group" style={{ marginBottom: 0 }}>
          <button
            type="button"
            className="btn icon"
            title="New IP class"
            aria-label="New IP class"
            onClick={() => navigate('/ip/new')}
          >
            <Library size={15} strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            className="btn icon success"
            title="New asset"
            aria-label="New asset"
            onClick={() => navigate('/assets/new')}
          >
            <Plus size={16} strokeWidth={2.25} aria-hidden />
          </button>
        </div>
      </div>

      <div className="filters">
        <input
          placeholder="Filter IP by title"
          value={ipFilter}
          onChange={(e) => setView({ ipFilter: e.target.value })}
        />
        <select value={ipStatus} onChange={(e) => setView({ ipStatus: e.target.value })}>
          <option value="">All IP statuses</option>
          {ipStatuses.map((s) => (
            <option key={s} value={s}>
              {formatLabel(s)}
            </option>
          ))}
        </select>
        <input
          placeholder="Filter assets by title"
          value={assetQ}
          onChange={(e) => setView({ assetQ: e.target.value })}
        />
        <select value={assetType} onChange={(e) => setView({ assetType: e.target.value })}>
          <option value="">All asset types</option>
          {ASSET_TYPES.map((t) => (
            <option key={t} value={t}>
              {formatLabel(t)}
            </option>
          ))}
        </select>
        <select value={assetStatus} onChange={(e) => setView({ assetStatus: e.target.value })}>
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
            onChange={(e) => setView({ showArchived: e.target.checked })}
          />
          Show archived
        </label>
        <button
          type="button"
          className="btn"
          disabled={!filtersDirty}
          title="Reset filters to defaults"
          onClick={clearView}
        >
          Clear
        </button>
      </div>

      {visibleIps.length === 0 ? <div className="empty">No IP collections found.</div> : null}
      {visibleIps.map((ip) => {
        const orderIndex = orderedIps.findIndex((row) => row.id === ip.id);
        const orderedChildren = assetsByIp.get(ip.id) ?? [];
        const children = orderedChildren.filter((a) => {
          if (assetStatus && a.status !== assetStatus) return false;
          if (assetType && a.assetType !== assetType) return false;
          if (assetQ && !(a.title ?? '').toLowerCase().includes(assetQ.toLowerCase())) return false;
          return true;
        });
        const collapsed = collapsedSet.has(ip.id);
        return (
          <section
            key={ip.id}
            className={`panel ip-explorer-panel${collapsed ? ' is-collapsed' : ''}`}
            style={{ marginBottom: 16 }}
          >
            <div className="ip-class-header-wrap">
              <div className="ip-class-header">
                <div className="ip-class-title-row">
                  <button
                    type="button"
                    className="ip-class-collapse-btn"
                    title={collapsed ? 'Expand' : 'Collapse'}
                    aria-label={collapsed ? 'Expand IP class' : 'Collapse IP class'}
                    aria-expanded={!collapsed}
                    onClick={() => toggleIpCollapsed(ip.id)}
                  >
                    {collapsed ? (
                      <ChevronRight size={18} strokeWidth={2} aria-hidden />
                    ) : (
                      <ChevronDown size={18} strokeWidth={2} aria-hidden />
                    )}
                  </button>
                  <h3 className="ip-class-title">
                    <Link to={`/ip/${ip.id}`}>{ip.title ?? ip.id}</Link>
                    <span className="ip-asset-count">({orderedChildren.length})</span>
                  </h3>
                </div>
                <div className="toolbar icon-action-group" style={{ marginBottom: 0 }}>
                  <button
                    type="button"
                    className="btn icon success"
                    title="New asset"
                    aria-label="New asset"
                    onClick={() => navigate(`/assets/new?ipId=${encodeURIComponent(ip.id)}`)}
                  >
                    <Plus size={16} strokeWidth={2.25} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="btn icon"
                    title="Move up"
                    aria-label="Move up"
                    disabled={orderIndex <= 0}
                    onClick={() => moveIp(ip.id, -1)}
                  >
                    <ArrowUp size={15} strokeWidth={1.75} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="btn icon"
                    title="Move down"
                    aria-label="Move down"
                    disabled={orderIndex < 0 || orderIndex >= orderedIps.length - 1}
                    onClick={() => moveIp(ip.id, 1)}
                  >
                    <ArrowDown size={15} strokeWidth={1.75} aria-hidden />
                  </button>
                  <EntityLifecycleActions
                    id={ip.id}
                    editTo={`/ip/${ip.id}`}
                    onDone={() => void refresh()}
                    compact
                  />
                </div>
              </div>
            </div>
            {collapsed ? null : (
              <IpAssetTable
                assets={children}
                orderedAssets={orderedChildren}
                showArchived={showArchived}
                onMove={(assetId, direction) => moveAsset(ip.id, assetId, direction)}
                onDone={() => void refresh()}
              />
            )}
          </section>
        );
      })}
    </div>
  );
}
