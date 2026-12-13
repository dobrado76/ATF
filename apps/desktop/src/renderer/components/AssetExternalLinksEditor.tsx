import { useRef, useState } from 'react';
import { ExternalLink, FolderOpen, FolderSearch, X } from 'lucide-react';
import {
  applyExternalLinks,
  externalLinkKindLabel,
  externalLinksFromRecord,
  EXTERNAL_LINK_KINDS,
  type ExternalLink as ExternalLinkRow,
  type ExternalLinkKind,
} from '@mmg/domain/externalLinks';
import { newAssetLinkId, openAssetLink } from '../lib/assetLinks';
import { flashStatus } from '../state/statusBar';

const PLACEHOLDER: Record<ExternalLinkKind, string> = {
  external_folder: 'Absolute folder path',
  external_file: 'Absolute file path',
  url: 'https://…',
  github_repo: 'owner/repo or https://github.com/owner/repo',
};

/**
 * Folder, file, URL, and GitHub links for one asset.
 * Document links and any LSM link already stored on the asset stay put.
 */
export function AssetExternalLinksEditor({
  links,
  externalAssetFolder,
  onChange,
}: {
  links: unknown;
  externalAssetFolder: unknown;
  onChange: (next: { links: unknown[] | null; externalAssetFolder: string | null }) => void;
}) {
  const linksRef = useRef(links);
  linksRef.current = links;
  const [rows, setRows] = useState(() => externalLinksFromRecord({ links, externalAssetFolder }));

  const commit = (next: ExternalLinkRow[]) => {
    setRows(next);
    onChange(applyExternalLinks(linksRef.current, next));
  };

  return (
    <div className="form-field" style={{ marginTop: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span>External links</span>
        <button
          type="button"
          className="btn"
          onClick={() => commit([...rows, { id: newAssetLinkId(), kind: 'url', value: '' }])}
        >
          Add link
        </button>
      </div>
      {rows.length === 0 ? (
        <p className="field-hint" style={{ margin: '6px 0 0' }}>
          A folder, a file, a web address, or a GitHub repository.
        </p>
      ) : null}
      {rows.map((row, index) => (
        <div key={row.id} className="path-field-row" style={{ marginTop: 8 }}>
          <select
            className="external-link-kind"
            aria-label="Link kind"
            value={row.kind}
            onChange={(event) => {
              const kind = event.target.value as ExternalLinkKind;
              commit(rows.map((item, itemIndex) => (itemIndex === index ? { ...item, kind } : item)));
            }}
          >
            {EXTERNAL_LINK_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {externalLinkKindLabel(kind)}
              </option>
            ))}
          </select>
          <input
            type={row.kind === 'url' ? 'url' : 'text'}
            value={row.value}
            spellCheck={false}
            aria-label={`${externalLinkKindLabel(row.kind)} value`}
            placeholder={PLACEHOLDER[row.kind]}
            onChange={(event) => {
              const value = event.target.value;
              commit(rows.map((item, itemIndex) => (itemIndex === index ? { ...item, value } : item)));
            }}
          />
          {row.kind === 'external_folder' || row.kind === 'external_file' ? (
            <button
              type="button"
              className="btn icon"
              title={row.kind === 'external_file' ? 'Browse for file' : 'Browse for folder'}
              aria-label={row.kind === 'external_file' ? 'Browse for file' : 'Browse for folder'}
              onClick={() => {
                void (async () => {
                  if (row.kind === 'external_file') {
                    const picked = await window.mmg.shell.pickFiles({ title: 'Select file' });
                    const file = picked[0];
                    if (!file) return;
                    commit(rows.map((item, itemIndex) => (itemIndex === index ? { ...item, value: file } : item)));
                    return;
                  }
                  const picked = await window.mmg.shell.pickDirectory({ title: 'Select folder' });
                  if (!picked) return;
                  commit(rows.map((item, itemIndex) => (itemIndex === index ? { ...item, value: picked } : item)));
                })();
              }}
            >
              <FolderSearch size={15} strokeWidth={1.75} aria-hidden />
            </button>
          ) : null}
          <button
            type="button"
            className="btn icon"
            disabled={!row.value.trim()}
            title="Open"
            aria-label="Open link"
            onClick={() => {
              void openAssetLink(row).then((result) => {
                if (!result.ok) flashStatus(result.message ?? 'Could not open link', 'error');
              });
            }}
          >
            {row.kind === 'external_folder' ? (
              <FolderOpen size={15} strokeWidth={1.75} aria-hidden />
            ) : (
              <ExternalLink size={15} strokeWidth={1.75} aria-hidden />
            )}
          </button>
          <button
            type="button"
            className="btn icon"
            title="Remove link"
            aria-label="Remove link"
            onClick={() => commit(rows.filter((item) => item.id !== row.id))}
          >
            <X size={15} strokeWidth={1.75} aria-hidden />
          </button>
        </div>
      ))}
    </div>
  );
}
