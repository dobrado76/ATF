import type { ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

type Props = {
  label: ReactNode;
  column: string;
  activeColumn: string;
  direction: 'asc' | 'desc';
  onSort: (column: string) => void;
  title?: string;
  className?: string;
};

/** Detail-view style column header: click to sort; arrow only on the active column. */
export function SortableTh({
  label,
  column,
  activeColumn,
  direction,
  onSort,
  title,
  className,
}: Props) {
  const active = activeColumn === column;
  return (
    <th
      className={`sortable-th${active ? ' is-sorted' : ''}${className ? ` ${className}` : ''}`}
      title={title ?? `Sort by ${typeof label === 'string' ? label : column}`}
      aria-sort={active ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button type="button" className="sortable-th-btn" onClick={() => onSort(column)}>
        <span>{label}</span>
        {active ? (
          direction === 'asc' ? (
            <ChevronUp size={14} strokeWidth={2.25} aria-hidden className="sortable-th-arrow" />
          ) : (
            <ChevronDown size={14} strokeWidth={2.25} aria-hidden className="sortable-th-arrow" />
          )
        ) : null}
      </button>
    </th>
  );
}
