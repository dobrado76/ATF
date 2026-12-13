import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { SearchHitDto } from '../../shared/contracts';
import { ModalBackdrop } from './ModalBackdrop';

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<SearchHitDto[]>([]);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!open) return;
    setQ('');
    setHits([]);
    setActive(0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handle = setTimeout(() => {
      void (async () => {
        if (!q.trim()) {
          setHits([]);
          return;
        }
        const result = await window.mmg.search.query({
          q,
          includeMarkdown: true,
          limit: 12,
        });
        setHits(result.hits);
        setActive(0);
      })();
    }, 120);
    return () => clearTimeout(handle);
  }, [q, open]);

  if (!open) return null;

  const go = (hit: SearchHitDto) => {
    onClose();
    if (hit.entityType === 'asset') navigate(`/assets/${hit.entityId}`);
    else navigate('/search');
  };

  return (
    <ModalBackdrop className="palette-backdrop" onClose={onClose}>
      <div
        className="palette"
        role="dialog"
        aria-label="Search palette"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((i) => Math.min(i + 1, Math.max(0, hits.length - 1)));
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          }
          if (e.key === 'Enter' && hits[active]) go(hits[active]!);
        }}
      >
        <input
          autoFocus
          className="palette-input"
          placeholder="Search ID, title, or phrase…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div className="palette-hint">Ctrl+F · Enter to open · Esc to close</div>
        <ul className="palette-list">
          {hits.map((hit, i) => (
            <li key={`${hit.entityId}-${hit.kind}-${i}`}>
              <button
                type="button"
                className={`palette-item${i === active ? ' active' : ''}`}
                onClick={() => go(hit)}
                onMouseEnter={() => setActive(i)}
              >
                <span className="badge info">{hit.kind}</span>
                <span>{hit.title ?? hit.entityId}</span>
                <span className="topbar-meta">{hit.entityType}</span>
              </button>
            </li>
          ))}
          {q && hits.length === 0 ? <li className="empty">No matches</li> : null}
        </ul>
        <button type="button" className="btn" onClick={() => { onClose(); navigate('/search'); }}>
          Open full Search
        </button>
      </div>
    </ModalBackdrop>
  );
}
