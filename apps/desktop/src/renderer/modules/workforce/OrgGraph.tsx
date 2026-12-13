import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { Briefcase, Building2, UserRound } from 'lucide-react';

export type GraphCard = {
  key: string;
  kind: 'unit' | 'position' | 'employee';
  title: string;
  meta: string;
  detail?: string;
  facts?: string;
  parentKey: string | null;
  hasChildren: boolean;
  open: boolean;
  selected: boolean;
  draggable: boolean;
};

const CARD_W = 248;
const CARD_H = 118;
const GAP_X = 36;
const GAP_Y = 78;
const MIN_ZOOM = 0.45;
const MAX_ZOOM = 1.6;
const RESET_PAN = { x: 32, y: 28 };

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

type Placed = GraphCard & { x: number; y: number };
type Edge = { from: string; to: string; x1: number; y1: number; x2: number; y2: number };

function layout(cards: GraphCard[]): { placed: Placed[]; edges: Edge[]; width: number; height: number } {
  const children = new Map<string | null, GraphCard[]>();
  for (const card of cards) {
    const list = children.get(card.parentKey) ?? [];
    list.push(card);
    children.set(card.parentKey, list);
  }
  const widthOf = new Map<string, number>();
  const measure = (card: GraphCard): number => {
    const kids = card.open ? children.get(card.key) ?? [] : [];
    if (!kids.length) {
      widthOf.set(card.key, CARD_W);
      return CARD_W;
    }
    const total = kids.reduce((sum, kid, index) => sum + measure(kid) + (index ? GAP_X : 0), 0);
    const width = Math.max(CARD_W, total);
    widthOf.set(card.key, width);
    return width;
  };
  const placed: Placed[] = [];
  const edges: Edge[] = [];
  const place = (card: GraphCard, left: number, top: number): { x: number; y: number } => {
    const width = widthOf.get(card.key) ?? CARD_W;
    const x = left + (width - CARD_W) / 2;
    placed.push({ ...card, x, y: top });
    const kids = card.open ? children.get(card.key) ?? [] : [];
    const kidsWidth = kids.reduce((sum, kid, index) => sum + (widthOf.get(kid.key) ?? CARD_W) + (index ? GAP_X : 0), 0);
    let cursor = left + (width - kidsWidth) / 2;
    for (const kid of kids) {
      const kidWidth = widthOf.get(kid.key) ?? CARD_W;
      const child = place(kid, cursor, top + CARD_H + GAP_Y);
      edges.push({
        from: card.key,
        to: kid.key,
        x1: x + CARD_W / 2,
        y1: top + CARD_H,
        x2: child.x + CARD_W / 2,
        y2: child.y,
      });
      cursor += kidWidth + GAP_X;
    }
    return { x, y: top };
  };
  const roots = children.get(null) ?? [];
  for (const root of roots) measure(root);
  let cursor = 0;
  let height = CARD_H;
  for (const root of roots) {
    const before = placed.length;
    place(root, cursor, 0);
    const branch = placed.slice(before);
    height = Math.max(height, ...branch.map((card) => card.y + CARD_H));
    cursor += (widthOf.get(root.key) ?? CARD_W) + GAP_X * 2;
  }
  return { placed, edges, width: Math.max(cursor, CARD_W), height };
}

function curve(edge: Edge): string {
  const mid = (edge.y1 + edge.y2) / 2;
  return `M ${edge.x1} ${edge.y1} C ${edge.x1} ${mid}, ${edge.x2} ${mid}, ${edge.x2} ${edge.y2}`;
}

type Props = {
  cards: GraphCard[];
  empty: string;
  onSelect: (card: GraphCard) => void;
  onToggle: (card: GraphCard) => void;
  onDragStart: (card: GraphCard) => void;
  onDragEnd: () => void;
  onDropOn: (card: GraphCard) => void;
  onContextMenu: (card: GraphCard, x: number, y: number) => void;
};

export function OrgGraph({ cards, empty, onSelect, onToggle, onDragStart, onDragEnd, onDropOn, onContextMenu }: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState(RESET_PAN);
  const view = useRef({ zoom: 1, pan: { ...RESET_PAN } });
  const drag = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const graph = useMemo(() => layout(cards), [cards]);

  const commit = (nextZoom: number, nextPan: { x: number; y: number }) => {
    view.current = { zoom: nextZoom, pan: nextPan };
    setZoom(nextZoom);
    setPan(nextPan);
  };

  const zoomAt = (nextZoom: number, anchorX: number, anchorY: number) => {
    const current = view.current;
    const next = clampZoom(nextZoom);
    if (next === current.zoom) return;
    const ratio = next / current.zoom;
    commit(next, {
      x: anchorX - (anchorX - current.pan.x) * ratio,
      y: anchorY - (anchorY - current.pan.y) * ratio,
    });
  };

  useEffect(() => {
    const node = viewport.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = node.getBoundingClientRect();
      const line = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? rect.height : 1;
      const next = view.current.zoom * Math.exp(-event.deltaY * line * 0.0015);
      zoomAt(next, event.clientX - rect.left, event.clientY - rect.top);
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 1) return;
    event.preventDefault();
    drag.current = { x: event.clientX, y: event.clientY, panX: view.current.pan.x, panY: view.current.pan.y };
    event.currentTarget.classList.add('is-panning');
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Capture is unavailable if the pointer has already been released.
    }
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    commit(view.current.zoom, {
      x: drag.current.panX + event.clientX - drag.current.x,
      y: drag.current.panY + event.clientY - drag.current.y,
    });
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    drag.current = null;
    event.currentTarget.classList.remove('is-panning');
  };

  return (
    <div className="org-graph">
      <div
        ref={viewport}
        className="org-graph-viewport"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onMouseDown={(event) => { if (event.button === 1) event.preventDefault(); }}
        onAuxClick={(event) => { if (event.button === 1) event.preventDefault(); }}
      >
        {graph.placed.length === 0 ? <p className="page-sub org-graph-empty">{empty}</p> : null}
        <div
          className="org-graph-stage"
          style={{
            width: graph.width,
            height: graph.height,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          <svg className="org-graph-wires" width={graph.width} height={graph.height} aria-hidden="true">
            {graph.edges.map((edge) => {
              const hot = graph.placed.some((card) => card.selected && (card.key === edge.from || card.key === edge.to));
              return (
                <g key={`${edge.from}-${edge.to}`}>
                  <path d={curve(edge)} className={hot ? 'is-hot' : ''} />
                  <circle cx={edge.x1} cy={edge.y1} r="4" className={hot ? 'is-hot' : ''} />
                  <circle cx={edge.x2} cy={edge.y2} r="4" className={hot ? 'is-hot' : ''} />
                </g>
              );
            })}
          </svg>
          {graph.placed.map((card) => (
            <div
              key={card.key}
              className={`org-graph-card is-${card.kind}${card.selected ? ' is-selected' : ''}`}
              style={{ left: card.x, top: card.y, width: CARD_W, height: CARD_H }}
              draggable={card.draggable}
              onDragStart={() => onDragStart(card)}
              onDragEnd={onDragEnd}
              onDragOver={(event) => { event.preventDefault(); }}
              onDrop={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onDropOn(card);
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onContextMenu(card, event.clientX, event.clientY);
              }}
            >
              <button type="button" className="org-graph-hit" title={`${card.title}${card.meta ? ` · ${card.meta}` : ''}`} onClick={() => onSelect(card)}>
                <span className="org-graph-kind">
                  {card.kind === 'unit' ? <Building2 aria-hidden="true" /> : card.kind === 'position' ? <Briefcase aria-hidden="true" /> : <UserRound aria-hidden="true" />}
                  {card.kind === 'unit' ? 'Department' : card.kind === 'position' ? 'Role' : 'Employee'}
                </span>
                <strong>{card.title}</strong>
                {card.meta ? <small>{card.meta}</small> : null}
                {card.detail ? <small className="org-graph-detail">{card.detail}</small> : null}
                {card.facts ? <small className="org-graph-detail">{card.facts}</small> : null}
              </button>
              {card.hasChildren ? (
                <button
                  type="button"
                  className="org-graph-fold"
                  aria-expanded={card.open}
                  title={card.open ? 'Collapse' : 'Expand'}
                  onClick={() => onToggle(card)}
                >
                  {card.open ? '−' : '+'}
                </button>
              ) : null}
            </div>
          ))}
        </div>
      </div>
      <div className="org-graph-zoom" aria-label="Chart zoom">
        <button type="button" className="btn" onClick={() => commit(clampZoom(Math.round((view.current.zoom + 0.1) * 10) / 10), view.current.pan)}>+</button>
        <button type="button" className="btn" onClick={() => commit(clampZoom(Math.round((view.current.zoom - 0.1) * 10) / 10), view.current.pan)}>−</button>
        <button type="button" className="btn" title="Reset view" onClick={() => commit(1, { ...RESET_PAN })}>Reset</button>
      </div>
    </div>
  );
}
