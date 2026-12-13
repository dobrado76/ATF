import type { ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { EntityDetail } from '../../shared/contracts';
import {
  externalLinkDisplayLabel,
  extractCustomExtensionFields,
  extractRecordExternalLinks,
} from '../lib/entityDetailLinks';
import { formatLabel } from '../lib/formatLabel';
import { isPhoneLocation, isPhoneSurfaceDocument } from '../phone/phoneLocation';
import { useAppStore } from '../state/appStore';

type FactRow = {
  label: string;
  content: ReactNode;
  breakAll?: boolean;
};

function renderExternalAnchor(href: string, text: string, title?: string): ReactNode {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={title ?? href}
      className="mmg-external-link"
      onClick={(event) => {
        if (!isPhoneLocation() && !isPhoneSurfaceDocument() && window.mmg?.shell?.openExternalUrl) {
          event.preventDefault();
          void window.mmg.shell.openExternalUrl(href);
        }
      }}
    >
      <span>{text}</span>
      <ExternalLink size={13} aria-hidden="true" className="mmg-external-link-icon" />
    </a>
  );
}

/** Compact read-only facts until the user opens Edit. */
export function EntityFacts({
  detail,
  onEdit,
}: {
  detail: EntityDetail;
  onEdit: () => void;
}) {
  const ips = useAppStore((s) => s.ips);
  const r = detail.record;
  const rows: FactRow[] = [
    { label: 'Title', content: String(r.title ?? r.name ?? detail.summary.title ?? '—') },
    { label: 'Status', content: formatLabel(String(r.status ?? detail.summary.status ?? '')) || '—' },
  ];

  if (detail.summary.entityType === 'asset') {
    const extensions =
      r.extensions && typeof r.extensions === 'object' && !Array.isArray(r.extensions)
        ? (r.extensions as Record<string, unknown>)
        : {};
    const code =
      (typeof r.code === 'string' && r.code) ||
      (typeof extensions.catalogCode === 'string' && extensions.catalogCode) ||
      '';
    const ipId = typeof r.ipId === 'string' ? r.ipId : '';
    const ipTitle = ips.find((ip) => ip.id === ipId)?.title ?? ipId;
    rows.push(
      { label: 'Code', content: code || '—' },
      { label: 'Type', content: formatLabel(String(r.assetType ?? '')) || '—' },
      { label: 'Priority', content: formatLabel(String(r.priority ?? '')) || '—' },
      {
        label: 'IP class',
        content: ipId ? <Link to={`/ip/${encodeURIComponent(ipId)}`}>{ipTitle}</Link> : '—',
      },
    );
  }

  if (detail.summary.entityType === 'ip') {
    const classification = typeof r.classification === 'string' ? r.classification.trim() : '';
    if (classification) {
      rows.push({ label: 'Access classification', content: formatLabel(classification) });
    }
  }

  const externalLinks = extractRecordExternalLinks(r);
  for (const link of externalLinks) {
    const displayText = externalLinkDisplayLabel(link);
    rows.push({
      label: link.kindLabel,
      breakAll: true,
      content: link.href
        ? renderExternalAnchor(link.href, displayText, link.href)
        : link.label
          ? `${link.label} — ${link.value}`
          : link.value,
    });
  }

  const extraFields = extractCustomExtensionFields(r).filter(
    (field) => field.key !== 'catalogCode' && !field.href,
  );
  for (const field of extraFields) {
    rows.push({
      label: field.label,
      content: field.value,
    });
  }

  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3>Details</h3>
        <button type="button" className="btn primary" onClick={onEdit}>
          Edit
        </button>
      </div>
      <table className="table">
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.label}-${index}`}>
              <td style={{ width: 160 }} className="topbar-meta">
                {row.label}
              </td>
              <td style={row.breakAll ? { wordBreak: 'break-all' } : undefined}>
                {row.content || '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
