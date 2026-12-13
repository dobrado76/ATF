import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ExternalLink, File, FolderOpen, GitBranch } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import {
  externalLinkKindLabel,
  externalLinksFromRecord,
  primaryOpenLinkFromRecord,
  type ExternalLink as ExternalLinkRow,
  type ExternalLinkKind,
  type OpenLink,
} from '@mmg/domain/externalLinks';
import type { EntitySummary } from '../../shared/contracts';
import { githubWebUrl, openAssetLink, resolveAssetLinkPresentation } from '../lib/assetLinks';
import { AssetTypeIcon } from './AssetTypeIcon';
import { EntityLifecycleActions } from './EntityLifecycleActions';
import { SortableTh } from './SortableTh';
import { formatLabel } from '../lib/formatLabel';
import { flashStatus } from '../state/statusBar';

function ExternalLinkKindIcon({ kind }: { kind: ExternalLinkKind }) {
  if (kind === 'external_folder') return <FolderOpen size={15} strokeWidth={1.75} aria-hidden />;
  if (kind === 'external_file') return <File size={15} strokeWidth={1.75} aria-hidden />;
  if (kind === 'github_repo') return <GitBranch size={15} strokeWidth={1.75} aria-hidden />;
  return <ExternalLink size={15} strokeWidth={1.75} aria-hidden />;
}

function openLinkDestination(link: OpenLink): string {
  if (link.kind === 'github_repo') return githubWebUrl(link.value);
  return link.value;
}

function AssetTypeCell({ asset }: { asset: EntitySummary }) {
  const navigate = useNavigate();
  const link =
    asset.openLink ??
    primaryOpenLinkFromRecord({
      links: asset.externalLinks,
      externalAssetFolder: asset.externalAssetFolder,
    });
  const label = formatLabel(asset.assetType);
  const [tooltip, setTooltip] = useState(() => (link ? openLinkDestination(link) : ''));

  useEffect(() => {
    if (!link) return;
    if (link.kind !== 'document') {
      setTooltip(openLinkDestination(link));
      return;
    }
    let cancelled = false;
    setTooltip(link.label?.trim() || 'Document');
    void resolveAssetLinkPresentation(link).then((presentation) => {
      if (!cancelled) setTooltip(presentation.tooltip);
    });
    return () => {
      cancelled = true;
    };
  }, [link?.kind, link?.value, link?.label]);

  if (!link) return label;

  return (
    <button
      type="button"
      className="asset-type-link"
      title={tooltip}
      onClick={() => {
        if (link.kind === 'document') {
          navigate(`/documents?open=${encodeURIComponent(link.value)}`);
          return;
        }
        void openAssetLink(link).then((result) => {
          if (!result.ok) flashStatus(result.message ?? 'Could not open link', 'error');
        });
      }}
    >
      {label}
    </button>
  );
}

function AssetExternalLinkButton({ link }: { link: ExternalLinkRow }) {
  const title = link.label?.trim()
    ? `${link.label.trim()} — ${link.value}`
    : `${externalLinkKindLabel(link.kind)} — ${link.value}`;
  return (
    <button
      type="button"
      className="btn icon"
      title={title}
      aria-label={`Open ${title}`}
      onClick={() => {
        void openAssetLink(link).then((result) => {
          if (!result.ok) flashStatus(result.message ?? 'Could not open link', 'error');
        });
      }}
    >
      <ExternalLinkKindIcon kind={link.kind} />
    </button>
  );
}

export function sortByDisplayOrder(list: EntitySummary[]): EntitySummary[] {
  return [...list].sort((a, b) => {
    const ao = typeof a.displayOrder === 'number' ? a.displayOrder : Number.MAX_SAFE_INTEGER;
    const bo = typeof b.displayOrder === 'number' ? b.displayOrder : Number.MAX_SAFE_INTEGER;
    if (ao !== bo) return ao - bo;
    return (a.title ?? a.id).localeCompare(b.title ?? b.id, undefined, { sensitivity: 'base' });
  });
}

export function swapOrdered(
  ordered: EntitySummary[],
  id: string,
  direction: -1 | 1,
): EntitySummary[] | null {
  const idx = ordered.findIndex((row) => row.id === id);
  if (idx < 0) return null;
  const swap = idx + direction;
  if (swap < 0 || swap >= ordered.length) return null;
  const next = ordered.slice();
  const a = next[idx]!;
  next[idx] = next[swap]!;
  next[swap] = a;
  return next;
}

export type IpAssetSortColumn = 'rank' | 'asset' | 'code' | 'type' | 'status' | 'priority';

type IpAssetTableProps = {
  /** Visible (possibly filtered) rows. */
  assets: EntitySummary[];
  /** Full ordered list for this IP — used for rank + Move up/down indices. */
  orderedAssets: EntitySummary[];
  showArchived?: boolean;
  emptyLabel?: string;
  onMove: (assetId: string, direction: -1 | 1) => void;
  onDone: () => void;
};

function cmpStr(a: string | undefined, b: string | undefined, dir: number): number {
  return (a ?? '').localeCompare(b ?? '', undefined, { sensitivity: 'base' }) * dir;
}

export function IpAssetTable({
  assets,
  orderedAssets,
  showArchived = false,
  emptyLabel,
  onMove,
  onDone,
}: IpAssetTableProps) {
  const [sortColumn, setSortColumn] = useState<IpAssetSortColumn>('rank');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const empty =
    emptyLabel ??
    `No assets in this IP${showArchived ? '' : ' (archived hidden)'}.`;

  const rankOf = (id: string) => {
    const idx = orderedAssets.findIndex((row) => row.id === id);
    return idx < 0 ? Number.MAX_SAFE_INTEGER : idx + 1;
  };

  const toggleSort = (column: string) => {
    const next = column as IpAssetSortColumn;
    if (sortColumn === next) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setSortColumn(next);
    setSortDir('asc');
  };

  const displayed = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    const rankIndex = (id: string) => {
      const idx = orderedAssets.findIndex((row) => row.id === id);
      return idx < 0 ? Number.MAX_SAFE_INTEGER : idx;
    };
    return [...assets].sort((a, b) => {
      switch (sortColumn) {
        case 'rank':
          return (rankIndex(a.id) - rankIndex(b.id)) * dir;
        case 'asset':
          return cmpStr(a.title ?? a.id, b.title ?? b.id, dir);
        case 'code':
          return cmpStr(a.code, b.code, dir);
        case 'type':
          return cmpStr(a.assetType, b.assetType, dir);
        case 'status':
          return cmpStr(a.status, b.status, dir);
        case 'priority':
          return cmpStr(a.priority, b.priority, dir);
        default:
          return 0;
      }
    });
  }, [assets, orderedAssets, sortColumn, sortDir]);

  const canReorder = sortColumn === 'rank';

  return (
    <table className="table ip-asset-table">
      <colgroup>
        <col className="col-rank" />
        <col className="col-asset" />
        <col className="col-code" />
        <col className="col-type" />
        <col className="col-links" />
        <col className="col-status" />
        <col className="col-priority" />
        <col className="col-actions" />
      </colgroup>
      <thead>
        <tr>
          <SortableTh
            label="Rank"
            column="rank"
            activeColumn={sortColumn}
            direction={sortDir}
            onSort={toggleSort}
            title="Sort by display rank (move up/down order)"
            className="col-rank-th"
          />
          <SortableTh
            label="Asset"
            column="asset"
            activeColumn={sortColumn}
            direction={sortDir}
            onSort={toggleSort}
          />
          <SortableTh
            label="Code"
            column="code"
            activeColumn={sortColumn}
            direction={sortDir}
            onSort={toggleSort}
          />
          <SortableTh
            label="Type"
            column="type"
            activeColumn={sortColumn}
            direction={sortDir}
            onSort={toggleSort}
          />
          <th>Links</th>
          <SortableTh
            label="Status"
            column="status"
            activeColumn={sortColumn}
            direction={sortDir}
            onSort={toggleSort}
          />
          <SortableTh
            label="Priority"
            column="priority"
            activeColumn={sortColumn}
            direction={sortDir}
            onSort={toggleSort}
          />
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        {displayed.length === 0 ? (
          <tr>
            <td colSpan={8} className="topbar-meta">
              {empty}
            </td>
          </tr>
        ) : null}
        {displayed.map((asset) => {
          const assetOrderIndex = orderedAssets.findIndex((row) => row.id === asset.id);
          const rank = assetOrderIndex < 0 ? '—' : String(assetOrderIndex + 1);
          const links = externalLinksFromRecord({
            links: asset.externalLinks,
            externalAssetFolder: asset.externalAssetFolder,
          });
          return (
            <tr key={asset.id}>
              <td className="col-rank-cell">{rank}</td>
              <td className="col-asset-cell">
                <span className="asset-title-with-icon">
                  <AssetTypeIcon assetType={asset.assetType} />
                  <Link to={`/assets/${asset.id}`}>{asset.title ?? asset.id}</Link>
                </span>
              </td>
              <td className="col-code-cell">{asset.code ?? ''}</td>
              <td>
                <AssetTypeCell asset={asset} />
              </td>
              <td className="col-links-cell">
                {links.length > 0 ? (
                  <div className="asset-row-links">
                    {links.map((link) => (
                      <AssetExternalLinkButton key={link.id} link={link} />
                    ))}
                  </div>
                ) : null}
              </td>
              <td>{formatLabel(asset.status)}</td>
              <td>{formatLabel(asset.priority)}</td>
              <td>
                <div className="asset-row-actions">
                  <EntityLifecycleActions
                    id={asset.id}
                    editTo={`/assets/${asset.id}?edit=1`}
                    onDone={onDone}
                    compact
                  />
                  {canReorder ? (
                    <span className="reorder-actions">
                      <button
                        type="button"
                        className="btn icon"
                        title="Move up"
                        aria-label="Move up"
                        disabled={assetOrderIndex <= 0}
                        onClick={() => onMove(asset.id, -1)}
                      >
                        <ArrowUp size={15} strokeWidth={1.75} aria-hidden />
                      </button>
                      <button
                        type="button"
                        className="btn icon"
                        title="Move down"
                        aria-label="Move down"
                        disabled={assetOrderIndex < 0 || assetOrderIndex >= orderedAssets.length - 1}
                        onClick={() => onMove(asset.id, 1)}
                      >
                        <ArrowDown size={15} strokeWidth={1.75} aria-hidden />
                      </button>
                    </span>
                  ) : null}
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
