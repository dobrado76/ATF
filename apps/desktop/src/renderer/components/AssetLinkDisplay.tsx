import { useEffect, useState } from 'react';
import { ExternalLink, FileText, GitBranch } from 'lucide-react';
import type { AssetLink } from '../lib/assetLinks';
import {
  linkKindLabel,
  pathBaseName,
  resolveAssetLinkPresentation,
  type AssetLinkPresentation,
} from '../lib/assetLinks';
import { DocumentFileTypeIcon } from './DocumentFileTypeIcon';
import { ExplorerFolderIcon } from './ExplorerFolderIcon';

type Props = {
  link: AssetLink;
  /** Icon edge length in px. */
  iconSize?: number;
  className?: string;
  /** When set, the whole summary acts as the Open control. */
  onOpen?: () => void;
};

/**
 * User-facing asset-link summary: type icon + title; hover shows real path/URL
 * (never the `mmg://documents/…` storage value).
 */
export function AssetLinkDisplay({ link, iconSize = 22, className = '', onOpen }: Props) {
  const [pres, setPres] = useState<AssetLinkPresentation>(() =>
    resolveAssetLinkPresentationSyncFallback(link),
  );

  useEffect(() => {
    let cancelled = false;
    setPres(resolveAssetLinkPresentationSyncFallback(link));
    void resolveAssetLinkPresentation(link).then((next) => {
      if (!cancelled) setPres(next);
    });
    return () => {
      cancelled = true;
    };
  }, [link.id, link.kind, link.label, link.value]);

  const kindLabel = linkKindLabel(link.kind);
  const body = (
    <>
      <span className="asset-link-display-icon" aria-label={kindLabel}>
        <AssetLinkTypeIcon
          link={link}
          absolutePath={pres.absolutePath}
          targetKind={pres.targetKind}
          size={iconSize}
        />
      </span>
      <div className="asset-link-display-text">
        <div className="asset-link-display-title">{pres.title}</div>
      </div>
    </>
  );

  if (onOpen) {
    return (
      <button
        type="button"
        className={`asset-link-display asset-link-display--button ${className}`.trim()}
        title={pres.tooltip}
        aria-label={`Open ${pres.title}`}
        onClick={onOpen}
      >
        {body}
      </button>
    );
  }

  return (
    <div className={`asset-link-display ${className}`.trim()} title={pres.tooltip}>
      {body}
    </div>
  );
}

function AssetLinkTypeIcon({
  link,
  absolutePath,
  targetKind,
  size,
}: {
  link: AssetLink;
  absolutePath?: string;
  targetKind?: 'file' | 'folder';
  size: number;
}) {
  if (link.kind === 'document') {
    if (targetKind === 'folder') {
      return <ExplorerFolderIcon size={size} />;
    }
    if (absolutePath) {
      return <DocumentFileTypeIcon filePath={absolutePath} size={size} />;
    }
    return <FileText size={size} strokeWidth={1.75} aria-hidden />;
  }
  if (link.kind === 'external_file') {
    return <DocumentFileTypeIcon filePath={link.value} size={size} />;
  }
  if (link.kind === 'external_folder' || link.kind === 'lsm_project') {
    return <ExplorerFolderIcon size={size} />;
  }
  if (link.kind === 'github_repo') {
    return <GitBranch size={size} strokeWidth={1.75} aria-hidden />;
  }
  return <ExternalLink size={size} strokeWidth={1.75} aria-hidden />;
}

/** Immediate paint before async resolve (paths / URLs / labeled docs). */
function resolveAssetLinkPresentationSyncFallback(link: AssetLink): AssetLinkPresentation {
  const label = link.label?.trim();
  if (link.kind === 'document') {
    return {
      title: label || 'Document',
      tooltip: label || 'Resolving document…',
    };
  }
  if (link.kind === 'external_file' || link.kind === 'external_folder' || link.kind === 'lsm_project') {
    return {
      title: label || pathBaseName(link.value) || link.value,
      tooltip: link.value,
      absolutePath: link.value,
      targetKind: link.kind === 'external_file' ? 'file' : 'folder',
    };
  }
  if (link.kind === 'url' || link.kind === 'github_repo') {
    return {
      title: label || link.value,
      tooltip: link.value,
    };
  }
  return { title: label || link.value, tooltip: link.value };
}
