import { useEffect, useState } from 'react';

type Summary = {
  id: string;
  surface: string;
  title: string;
  blurb: string;
  teaches: string[];
};

type Detail = Summary & {
  narrative: string;
  snapshot: Record<string, unknown>;
  disclaimer: string;
  fictional: true;
  origin: string;
};

/**
 * Read-only bundled demonstration for a universal MCC surface.
 * Never writes to the open library.
 */
export function CapabilityIllustration({
  surface,
  emptyHint,
}: {
  surface: string;
  emptyHint?: string;
}) {
  const [items, setItems] = useState<Summary[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState<Detail | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!window.mmg?.illustrations?.list) return;
    void window.mmg.illustrations.list({ surface }).then((result) => {
      const row = result as { ok?: boolean; illustrations?: Summary[] };
      if (!row.ok) return;
      const list = row.illustrations ?? [];
      setItems(list);
      if (list[0]) setSelectedId(list[0].id);
    });
  }, [surface]);

  useEffect(() => {
    if (!open || !selectedId || !window.mmg?.illustrations?.get) {
      setDetail(null);
      return;
    }
    void window.mmg.illustrations.get({ id: selectedId }).then((result) => {
      const row = result as { ok?: boolean; illustration?: Detail };
      setDetail(row.ok && row.illustration ? row.illustration : null);
    });
  }, [open, selectedId]);

  if (items.length === 0) return emptyHint ? <p className="page-sub">{emptyHint}</p> : null;

  return (
    <div className="capability-probe" data-testid={`capability-illustration-${surface}`} style={{ marginTop: 12 }}>
      <div className="toolbar" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <strong>Explore how this works</strong>
        <span className="muted">Bundled demonstration — not your organisation’s data</span>
        <button type="button" className="btn" data-testid="capability-illustration-toggle" onClick={() => setOpen((value) => !value)}>
          {open ? 'Hide example' : 'Show example'}
        </button>
      </div>
      {open ? (
        <div className="workforce-org" style={{ gridTemplateColumns: 'minmax(200px, 32%) 1fr', gap: 12, marginTop: 12 }}>
          <ul className="workforce-assignment-list">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`btn linkish${item.id === selectedId ? ' primary' : ''}`}
                  onClick={() => setSelectedId(item.id)}
                >
                  {item.title}
                </button>
                <div className="muted">{item.blurb}</div>
              </li>
            ))}
          </ul>
          {detail ? (
            <div data-testid="capability-illustration-detail">
              <p className="muted">{detail.disclaimer}</p>
              <div style={{ whiteSpace: 'pre-wrap' }}>{detail.narrative}</div>
              {detail.teaches.length ? (
                <>
                  <h3>What this teaches</h3>
                  <ul>
                    {detail.teaches.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </>
              ) : null}
              <h3>Snapshot</h3>
              <pre className="code-block" style={{ whiteSpace: 'pre-wrap', maxHeight: 280, overflow: 'auto' }}>
                {JSON.stringify(detail.snapshot, null, 2)}
              </pre>
            </div>
          ) : (
            <p className="muted">Select an example.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
