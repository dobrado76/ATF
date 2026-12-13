import { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const MONTHS: readonly { value: string; label: string }[] = [
  { value: '01', label: 'Jan' },
  { value: '02', label: 'Feb' },
  { value: '03', label: 'Mar' },
  { value: '04', label: 'Apr' },
  { value: '05', label: 'May' },
  { value: '06', label: 'Jun' },
  { value: '07', label: 'Jul' },
  { value: '08', label: 'Aug' },
  { value: '09', label: 'Sep' },
  { value: '10', label: 'Oct' },
  { value: '11', label: 'Nov' },
  { value: '12', label: 'Dec' },
];

function clampDayOfMonth(year: number, month: number, day: number): string {
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const safeDay = Math.min(Math.max(1, day), maxDay);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

export function GanttTimelineControls({
  anchorDay,
  todayDay,
  onStep,
  onJumpToday,
  onJumpToDate,
  compact = false,
}: {
  anchorDay: string;
  todayDay: string;
  onStep: (direction: -1 | 1) => void;
  onJumpToday: () => void;
  onJumpToDate: (day: string) => void;
  compact?: boolean;
}) {
  const safeAnchor = /^\d{4}-\d{2}-\d{2}$/.test(anchorDay) ? anchorDay : todayDay;
  const activeYear = Number(safeAnchor.slice(0, 4)) || new Date().getUTCFullYear();
  const activeMonth = safeAnchor.slice(5, 7) || '01';
  const activeDayOfMonth = Number(safeAnchor.slice(8, 10)) || 1;
  const baseYear = Number(todayDay.slice(0, 4)) || new Date().getUTCFullYear();

  const yearOptions = useMemo(() => {
    const minY = Math.min(baseYear - 5, activeYear - 1);
    const maxY = Math.max(baseYear + 10, activeYear + 2);
    const years: number[] = [];
    for (let y = minY; y <= maxY; y += 1) {
      years.push(y);
    }
    return years;
  }, [activeYear, baseYear]);

  return (
    <div
      className={`gantt-timeline-nav${compact ? ' is-compact' : ''}`}
      data-testid="gantt-timeline-controls"
      role="group"
      aria-label="Timeline date navigation"
    >
      <button
        type="button"
        className="kf-icon-btn"
        title="Previous period"
        aria-label="Previous period"
        data-testid="gantt-nav-prev"
        onClick={() => onStep(-1)}
      >
        <ChevronLeft size={16} />
      </button>
      <button
        type="button"
        className="btn gantt-today-btn"
        title="Jump to today"
        data-testid="gantt-nav-today"
        onClick={onJumpToday}
      >
        Today
      </button>
      <button
        type="button"
        className="kf-icon-btn"
        title="Next period"
        aria-label="Next period"
        data-testid="gantt-nav-next"
        onClick={() => onStep(1)}
      >
        <ChevronRight size={16} />
      </button>

      {!compact ? (
        <>
          <select
            className="kf-select gantt-nav-month"
            value={activeMonth}
            title="Jump to month"
            aria-label="Jump to month"
            data-testid="gantt-jump-month"
            onChange={(e) => {
              const nextMonth = Number(e.currentTarget.value);
              if (nextMonth >= 1 && nextMonth <= 12) {
                onJumpToDate(clampDayOfMonth(activeYear, nextMonth, activeDayOfMonth));
              }
            }}
          >
            {MONTHS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>

          <select
            className="kf-select gantt-nav-year"
            value={String(activeYear)}
            title="Jump to year"
            aria-label="Jump to year"
            data-testid="gantt-jump-year"
            onChange={(e) => {
              const nextYear = Number(e.currentTarget.value);
              if (Number.isFinite(nextYear) && nextYear >= 1970 && nextYear <= 2100) {
                onJumpToDate(clampDayOfMonth(nextYear, Number(activeMonth) || 1, activeDayOfMonth));
              }
            }}
          >
            {yearOptions.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </select>
        </>
      ) : null}

      <input
        type="date"
        className="kf-input gantt-nav-date"
        value={safeAnchor}
        title="Jump to exact date"
        aria-label="Jump to exact date"
        data-testid="gantt-jump-date"
        onChange={(e) => {
          const value = e.currentTarget.value;
          if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
            onJumpToDate(value);
          }
        }}
      />
    </div>
  );
}
