import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CalendarOff,
  Diamond,
  GripVertical,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  GANTT_ZOOM_PX_PER_DAY,
  addGanttDays,
  canLinkDependency,
  formatGanttDragTooltip,
  isDependencyViolation,
  resizeGanttSpan,
  shiftGanttSpan,
  type DependencyLinkValidation,
  type GanttDateWindow,
  type GanttModel,
  type GanttTaskBar,
  type GanttZoomLevel,
} from '@mmg/domain/gantt';
import { formatLabel } from '../../lib/formatLabel';
import { taskColor } from '../../lib/taskColor';
import { GANTT_UNSCHEDULED_DRAG_MIME } from './GanttUnscheduledPanel';
import type { ScrollToDayRequest } from './useGanttTimelineWindow';

const STATUS_FALLBACK: Record<string, string> = {
  inbox: '#94a3b8',
  backlog: '#64748b',
  planned: '#a78bfa',
  in_progress: '#38bdf8',
  blocked: '#f87171',
  founder_review: '#fbbf24',
  approved: '#34d399',
  scheduled: '#f472b6',
  completed: '#4ade80',
};

type DragMode = 'move' | 'resize-start' | 'resize-end';

type BarGeometry = {
  startDay: string;
  endDay: string;
  offsetDays: number;
  durationDays: number;
};

type ActiveDrag = {
  taskId: string;
  mode: DragMode;
  originX: number;
  deltaDays: number;
  moved: boolean;
  startDay: string;
  endDay: string;
  offsetDays: number;
  durationDays: number;
};

type ActiveLinkDrag = {
  fromTaskId: string;
  startX: number;
  startY: number;
  currX: number;
  currY: number;
  hoverTargetId: string | null;
  validation: DependencyLinkValidation | null;
};

type SelectedEdgeInfo = {
  fromTaskId: string;
  toTaskId: string;
  fromTitle: string;
  toTitle: string;
  fromEndDay: string;
  toStartDay: string;
  violation: boolean;
  x: number;
  y: number;
};

function barColor(bar: GanttTaskBar): string {
  return STATUS_FALLBACK[bar.status] ?? taskColor({});
}

function dayLabel(day: string): string {
  return day.slice(5); // MM-DD
}

function monthHeading(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  const d = new Date(Date.UTC(y, m - 1, 1));
  return d.toLocaleString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function parseUtcDay(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y!, m! - 1, d!);
}

function diffDays(from: string, to: string): number {
  return Math.round((parseUtcDay(to) - parseUtcDay(from)) / 86_400_000);
}

/** Fraction of the visible track width where the anchor day sits (20% from the left edge). */
export const GANTT_SCROLL_ANCHOR_RATIO = 0.2;

/** Compute `scrollLeft` that places `dayOffsetDays` at the consistent anchor point in the viewport. */
export function computeGanttScrollLeftForDay(input: {
  dayOffsetDays: number;
  dayWidth: number;
  clientWidth: number;
  labelWidth: number;
}): number {
  const visibleTrack = Math.max(0, input.clientWidth - input.labelWidth);
  const anchorOffsetPx = Math.round(visibleTrack * GANTT_SCROLL_ANCHOR_RATIO);
  return Math.max(0, Math.round(input.dayOffsetDays * input.dayWidth - anchorOffsetPx));
}

/** Inverse of `computeGanttScrollLeftForDay`: compute the anchor day index for a given `scrollLeft`. */
export function computeGanttVisibleDayIndex(input: {
  scrollLeft: number;
  dayWidth: number;
  clientWidth: number;
  labelWidth: number;
  totalDays: number;
}): number {
  if (input.totalDays <= 0) return 0;
  const visibleTrack = Math.max(0, input.clientWidth - input.labelWidth);
  const anchorOffsetPx = Math.round(visibleTrack * GANTT_SCROLL_ANCHOR_RATIO);
  const rawIndex = Math.round((input.scrollLeft + anchorOffsetPx) / Math.max(1, input.dayWidth));
  return Math.max(0, Math.min(input.totalDays - 1, rawIndex));
}

function groupDaysByMonth(days: readonly string[]): Array<{ key: string; label: string; count: number }> {
  const groups: Array<{ key: string; label: string; count: number }> = [];
  for (const day of days) {
    const key = day.slice(0, 7);
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.count += 1;
    } else {
      groups.push({ key, label: monthHeading(key), count: 1 });
    }
  }
  return groups;
}

const MILESTONE_ANCHOR_HALF_PX = 10;

/** Compact sticky left rail width on phone viewports (~118px leaves ~70% width for timeline). */
export const GANTT_MOBILE_LABEL_WIDTH = 118;

export function SharedGanttChart({
  model,
  zoom = 'day',
  todayDay,
  assigneeLabel,
  scrollToDay,
  showDependencies = true,
  onExtendRange,
  onVisibleDayChange,
  onEditBar,
  onChangeBarDates,
  onRemoveFromChart,
  onDropUnscheduledTask,
  onReorderBars,
  onAddDependency,
  onRemoveDependency,
  onOpenTask,
  dense = false,
  mobile = false,
}: {
  model: GanttModel;
  zoom?: GanttZoomLevel;
  todayDay?: string;
  assigneeLabel?: (assigneeId: string) => string;
  scrollToDay?: ScrollToDayRequest | null;
  showDependencies?: boolean;
  onExtendRange?: (direction: 'left' | 'right', currentRange: GanttDateWindow) => void;
  onVisibleDayChange?: (day: string) => void;
  onEditBar?: (bar: GanttTaskBar) => void;
  onChangeBarDates?: (bar: GanttTaskBar, startDay: string, endDay: string) => void | Promise<void>;
  onRemoveFromChart?: (bar: GanttTaskBar) => void | Promise<void>;
  onDropUnscheduledTask?: (taskId: string, startDay: string, endDay: string) => void | Promise<void>;
  onReorderBars?: (fromIndex: number, toIndex: number) => void | Promise<void>;
  onAddDependency?: (fromTaskId: string, toTaskId: string) => void | Promise<void>;
  onRemoveDependency?: (fromTaskId: string, toTaskId: string) => void | Promise<void>;
  onOpenTask?: (taskId: string) => void;
  dense?: boolean;
  mobile?: boolean;
}) {
  const dayWidth = GANTT_ZOOM_PX_PER_DAY[zoom] ?? GANTT_ZOOM_PX_PER_DAY.day;
  const labelWidth = mobile ? GANTT_MOBILE_LABEL_WIDTH : dense ? 210 : 290;
  const rowHeight = mobile ? 38 : dense ? 36 : 42;
  const trackWidth = Math.max(model.days.length, 1) * dayWidth;
  const isHistorical = Boolean(model.historicalSprint);
  const resolvedToday = todayDay || new Date().toISOString().slice(0, 10);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const datedSectionRef = useRef<HTMLDivElement | null>(null);
  const prevRangeStartRef = useRef<string>(model.rangeStart);
  const lastScrollSeqRef = useRef<number>(0);
  const lastExtendKeyRef = useRef<string>('');
  const lastVisibleDayRef = useRef<string>('');
  const programmaticScrollLeftRef = useRef<number | null>(null);
  const lastPointerTypeRef = useRef<string>('mouse');

  const [activeDrag, setActiveDrag] = useState<ActiveDrag | null>(null);
  const [optimisticSpans, setOptimisticSpans] = useState<Record<string, { startDay: string; endDay: string }>>({});
  const [activeLink, setActiveLink] = useState<ActiveLinkDrag | null>(null);
  const [hoveredTaskId, setHoveredTaskId] = useState<string | null>(null);
  const [hoveredEdgeKey, setHoveredEdgeKey] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<SelectedEdgeInfo | null>(null);
  const [dragRowIdx, setDragRowIdx] = useState<number | null>(null);
  const [dropRowIdx, setDropRowIdx] = useState<number | null>(null);
  const [unscheduledDropActive, setUnscheduledDropActive] = useState(false);

  const monthGroups = useMemo(() => groupDaysByMonth(model.days), [model.days]);

  // Preserve horizontal scroll anchor when rangeStart extends backward (left-edge infinite scroll)
  useLayoutEffect(() => {
    const prevStart = prevRangeStartRef.current;
    prevRangeStartRef.current = model.rangeStart;
    if (prevStart && model.rangeStart && model.rangeStart < prevStart) {
      const el = scrollRef.current;
      if (el) {
        const addedDays = diffDays(model.rangeStart, prevStart);
        if (addedDays > 0) {
          el.scrollLeft += addedDays * dayWidth;
        }
      }
    }
    lastExtendKeyRef.current = '';
  }, [dayWidth, model.rangeEnd, model.rangeStart]);

  // Programmatic scroll to target day (Today, Month/Year jump, Exact date, Prev/Next, zoom change, initial mount)
  useLayoutEffect(() => {
    if (!scrollToDay || scrollToDay.seq === lastScrollSeqRef.current) return;
    const el = scrollRef.current;
    if (!el || !model.rangeStart) return;
    lastScrollSeqRef.current = scrollToDay.seq;
    const rawTarget = computeGanttScrollLeftForDay({
      dayOffsetDays: diffDays(model.rangeStart, scrollToDay.day),
      dayWidth,
      clientWidth: el.clientWidth,
      labelWidth,
    });
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const targetScrollLeft = maxScroll > 0 ? Math.min(rawTarget, maxScroll) : rawTarget;
    lastVisibleDayRef.current = scrollToDay.day;
    if (Math.abs(el.scrollLeft - targetScrollLeft) > 1) {
      programmaticScrollLeftRef.current = targetScrollLeft;
      el.scrollLeft = targetScrollLeft;
    } else {
      programmaticScrollLeftRef.current = null;
    }
  }, [dayWidth, labelWidth, model.rangeStart, scrollToDay]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el || model.days.length === 0) return;

    if (programmaticScrollLeftRef.current !== null) {
      const isProgrammatic = Math.abs(el.scrollLeft - programmaticScrollLeftRef.current) <= 2;
      programmaticScrollLeftRef.current = null;
      if (isProgrammatic) return;
    }

    if (onVisibleDayChange) {
      const dayIdx = computeGanttVisibleDayIndex({
        scrollLeft: el.scrollLeft,
        dayWidth,
        clientWidth: el.clientWidth,
        labelWidth,
        totalDays: model.days.length,
      });
      const visibleDay = model.days[dayIdx];
      if (visibleDay && visibleDay !== lastVisibleDayRef.current) {
        lastVisibleDayRef.current = visibleDay;
        onVisibleDayChange(visibleDay);
      }
    }

    if (!onExtendRange) return;
    const edgePx = Math.max(240, dayWidth * 10);
    if (el.scrollWidth <= el.clientWidth + edgePx) return;

    if (el.scrollLeft + el.clientWidth >= el.scrollWidth - edgePx) {
      const key = `right:${model.rangeEnd}`;
      if (lastExtendKeyRef.current !== key) {
        lastExtendKeyRef.current = key;
        onExtendRange('right', { rangeStart: model.rangeStart, rangeEnd: model.rangeEnd });
      }
    } else if (el.scrollLeft <= edgePx) {
      const key = `left:${model.rangeStart}`;
      if (lastExtendKeyRef.current !== key) {
        lastExtendKeyRef.current = key;
        onExtendRange('left', { rangeStart: model.rangeStart, rangeEnd: model.rangeEnd });
      }
    }
  }, [dayWidth, labelWidth, model.days, model.rangeEnd, model.rangeStart, onExtendRange, onVisibleDayChange]);

  const todayOffsetPx = useMemo(() => {
    if (!model.rangeStart || !model.rangeEnd) return null;
    if (resolvedToday < model.rangeStart || resolvedToday > model.rangeEnd) return null;
    return diffDays(model.rangeStart, resolvedToday) * dayWidth + dayWidth / 2;
  }, [dayWidth, model.rangeEnd, model.rangeStart, resolvedToday]);

  const resolveAssignee = (id: string): string => {
    if (!id) return '';
    return assigneeLabel ? assigneeLabel(id) || id : id;
  };

  const effectiveBarGeometry = useCallback(
    (bar: GanttTaskBar): BarGeometry => {
      if (activeDrag && activeDrag.taskId === bar.taskId) {
        return {
          startDay: activeDrag.startDay,
          endDay: activeDrag.endDay,
          offsetDays: activeDrag.offsetDays,
          durationDays: activeDrag.durationDays,
        };
      }
      const optimistic = optimisticSpans[bar.taskId];
      if (optimistic) {
        return {
          startDay: optimistic.startDay,
          endDay: optimistic.endDay,
          offsetDays: diffDays(model.rangeStart, optimistic.startDay),
          durationDays: Math.max(1, diffDays(optimistic.startDay, optimistic.endDay) + 1),
        };
      }
      return {
        startDay: bar.startDay,
        endDay: bar.endDay,
        offsetDays: bar.offsetDays,
        durationDays: bar.durationDays,
      };
    },
    [activeDrag, model.rangeStart, optimisticSpans],
  );

  const commitBarDates = useCallback(
    (bar: GanttTaskBar, startDay: string, endDay: string) => {
      if (!onChangeBarDates) return;
      setOptimisticSpans((prev) => ({
        ...prev,
        [bar.taskId]: { startDay, endDay },
      }));
      void Promise.resolve(onChangeBarDates(bar, startDay, endDay)).finally(() => {
        setOptimisticSpans((prev) => {
          if (!prev[bar.taskId]) return prev;
          const next = { ...prev };
          delete next[bar.taskId];
          return next;
        });
      });
    },
    [onChangeBarDates],
  );

  const beginBarPointerDrag = (
    event: ReactPointerEvent<HTMLElement>,
    bar: GanttTaskBar,
    mode: DragMode,
  ) => {
    lastPointerTypeRef.current = event.pointerType || 'mouse';
    if (mobile || event.pointerType === 'touch') {
      // Allow native touch-action: pan-x pan-y scrolling on mobile; taps are handled by onClick.
      return;
    }
    if (event.button !== 0) return;
    if (!onChangeBarDates && mode !== 'move') return;
    if (bar.isMilestone && mode !== 'move') return;
    event.stopPropagation();
    setSelectedEdge(null);

    const originX = event.clientX;
    const originScrollLeft = scrollRef.current?.scrollLeft ?? 0;
    const baseGeom = effectiveBarGeometry(bar);
    let lastClientX = originX;
    let cancelled = false;
    let rafId: number | null = null;

    let latestDrag: ActiveDrag = {
      taskId: bar.taskId,
      mode,
      originX,
      deltaDays: 0,
      moved: false,
      startDay: baseGeom.startDay,
      endDay: baseGeom.endDay,
      offsetDays: baseGeom.offsetDays,
      durationDays: baseGeom.durationDays,
    };
    setActiveDrag(latestDrag);

    const updateFromClientX = (clientX: number) => {
      const currentScrollLeft = scrollRef.current?.scrollLeft ?? originScrollLeft;
      const dx = clientX - originX + (currentScrollLeft - originScrollLeft);
      const moved = latestDrag.moved || Math.abs(dx) >= 4;
      const deltaDays = Math.round(dx / dayWidth);
      const nextSpan =
        mode === 'move' || bar.isMilestone
          ? shiftGanttSpan(baseGeom, deltaDays)
          : resizeGanttSpan(baseGeom, mode === 'resize-start' ? 'start' : 'end', deltaDays);
      const nextOffset = diffDays(model.rangeStart, nextSpan.startDay);
      const nextDuration = Math.max(1, diffDays(nextSpan.startDay, nextSpan.endDay) + 1);
      latestDrag = {
        ...latestDrag,
        deltaDays,
        moved,
        startDay: nextSpan.startDay,
        endDay: nextSpan.endDay,
        offsetDays: nextOffset,
        durationDays: nextDuration,
      };
      setActiveDrag(latestDrag);
    };

    const tickAutoScroll = () => {
      rafId = null;
      if (cancelled) return;
      const el = scrollRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const trackLeft = rect.left + labelWidth;
      const trackRight = rect.right;
      const edgeZone = 48;
      let scrollDelta = 0;

      if (lastClientX > trackRight - edgeZone) {
        const ratio = Math.min(1, (lastClientX - (trackRight - edgeZone)) / edgeZone);
        scrollDelta = Math.ceil(ratio * 14);
      } else if (lastClientX < trackLeft + edgeZone && lastClientX >= rect.left) {
        const ratio = Math.min(1, (trackLeft + edgeZone - lastClientX) / edgeZone);
        scrollDelta = -Math.ceil(ratio * 14);
      }

      if (scrollDelta !== 0) {
        const prev = el.scrollLeft;
        el.scrollLeft = Math.max(0, el.scrollLeft + scrollDelta);
        if (el.scrollLeft !== prev) {
          updateFromClientX(lastClientX);
          rafId = window.requestAnimationFrame(tickAutoScroll);
        }
      }
    };

    const handleMove = (moveEvent: PointerEvent) => {
      lastClientX = moveEvent.clientX;
      updateFromClientX(lastClientX);
      if (rafId === null && scrollRef.current) {
        rafId = window.requestAnimationFrame(tickAutoScroll);
      }
    };

    const cleanup = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleCancel);
      window.removeEventListener('keydown', handleKeyDown);
    };

    const handleCancel = () => {
      cancelled = true;
      cleanup();
      setActiveDrag(null);
    };

    const handleKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') {
        keyEvent.preventDefault();
        handleCancel();
      }
    };

    const handleUp = () => {
      cleanup();
      setActiveDrag(null);
      if (cancelled) return;
      if (!latestDrag.moved && mode === 'move') {
        onEditBar?.(bar);
        return;
      }
      if (latestDrag.deltaDays !== 0 && onChangeBarDates) {
        commitBarDates(bar, latestDrag.startDay, latestDrag.endDay);
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);
    window.addEventListener('keydown', handleKeyDown);
  };

  const beginLinkDrag = (
    event: ReactPointerEvent<HTMLElement>,
    fromBar: GanttTaskBar,
    fromIndex: number,
  ) => {
    if (event.button !== 0 || !onAddDependency) return;
    event.stopPropagation();
    setSelectedEdge(null);

    const geom = effectiveBarGeometry(fromBar);
    const startX = fromBar.isMilestone
      ? geom.offsetDays * dayWidth + dayWidth / 2 + MILESTONE_ANCHOR_HALF_PX
      : (geom.offsetDays + Math.max(geom.durationDays, 1)) * dayWidth;
    const startY = fromIndex * rowHeight + rowHeight / 2;

    let latestLink: ActiveLinkDrag = {
      fromTaskId: fromBar.taskId,
      startX,
      startY,
      currX: startX,
      currY: startY,
      hoverTargetId: null,
      validation: null,
    };
    setActiveLink(latestLink);

    const resolveTrackPoint = (clientX: number, clientY: number) => {
      const section = datedSectionRef.current;
      if (!section) return { x: startX, y: startY };
      const rect = section.getBoundingClientRect();
      return {
        x: clientX - rect.left - labelWidth,
        y: clientY - rect.top,
      };
    };

    const handleMove = (moveEvent: PointerEvent) => {
      const pt = resolveTrackPoint(moveEvent.clientX, moveEvent.clientY);
      const rowIdx = Math.floor(pt.y / rowHeight);
      const targetBar = rowIdx >= 0 && rowIdx < model.bars.length ? model.bars[rowIdx] : undefined;
      const hoverTargetId = targetBar ? targetBar.taskId : null;
      const validation = hoverTargetId
        ? canLinkDependency(model.edges, fromBar.taskId, hoverTargetId)
        : null;
      latestLink = {
        ...latestLink,
        currX: pt.x,
        currY: pt.y,
        hoverTargetId,
        validation,
      };
      setActiveLink(latestLink);
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleCancel);
      window.removeEventListener('keydown', handleKeyDown);
    };

    const handleCancel = () => {
      cleanup();
      setActiveLink(null);
    };

    const handleKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') {
        keyEvent.preventDefault();
        handleCancel();
      }
    };

    const handleUp = () => {
      cleanup();
      const finished = latestLink;
      setActiveLink(null);
      if (finished.hoverTargetId && finished.validation?.ok) {
        void onAddDependency(finished.fromTaskId, finished.hoverTargetId);
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);
    window.addEventListener('keydown', handleKeyDown);
  };

  const handleTrackDragOver = (e: ReactDragEvent<HTMLDivElement>) => {
    if (!onDropUnscheduledTask) return;
    if (!Array.from(e.dataTransfer.types).includes(GANTT_UNSCHEDULED_DRAG_MIME)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!unscheduledDropActive) setUnscheduledDropActive(true);
  };

  const handleTrackDragLeave = () => {
    if (unscheduledDropActive) setUnscheduledDropActive(false);
  };

  const handleTrackDrop = (e: ReactDragEvent<HTMLDivElement>) => {
    setUnscheduledDropActive(false);
    if (!onDropUnscheduledTask) return;
    const taskId = e.dataTransfer.getData(GANTT_UNSCHEDULED_DRAG_MIME);
    if (!taskId) return;
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const trackX = e.clientX - rect.left - labelWidth;
    const dayIdx = Math.max(
      0,
      Math.min(model.days.length - 1, Math.floor(trackX / dayWidth)),
    );
    const startDay = model.days[dayIdx] ?? model.rangeStart;
    const endDay = addGanttDays(startDay, 2);
    void onDropUnscheduledTask(taskId, startDay, endDay);
  };

  const barIndexById = useMemo(
    () => new Map(model.bars.map((bar, index) => [bar.taskId, index])),
    [model.bars],
  );

  const dependencyPaths = useMemo(() => {
    if (!showDependencies) return [];
    const paths: Array<{
      key: string;
      fromTaskId: string;
      toTaskId: string;
      fromTitle: string;
      toTitle: string;
      fromEndDay: string;
      toStartDay: string;
      d: string;
      midX: number;
      midY: number;
      highlighted: boolean;
      violation: boolean;
      tooltip: string;
    }> = [];
    for (const edge of model.edges) {
      const fromIdx = barIndexById.get(edge.fromTaskId);
      const toIdx = barIndexById.get(edge.toTaskId);
      if (fromIdx === undefined || toIdx === undefined) continue;
      const fromBar = model.bars[fromIdx]!;
      const toBar = model.bars[toIdx]!;
      const fromGeom = effectiveBarGeometry(fromBar);
      const toGeom = effectiveBarGeometry(toBar);
      const x1 = fromBar.isMilestone
        ? fromGeom.offsetDays * dayWidth + dayWidth / 2 + MILESTONE_ANCHOR_HALF_PX
        : (fromGeom.offsetDays + Math.max(fromGeom.durationDays, 1)) * dayWidth;
      const y1 = fromIdx * rowHeight + rowHeight / 2;
      const x2 = toBar.isMilestone
        ? toGeom.offsetDays * dayWidth + dayWidth / 2 - MILESTONE_ANCHOR_HALF_PX
        : toGeom.offsetDays * dayWidth;
      const y2 = toIdx * rowHeight + rowHeight / 2;
      const pad = 12;
      let d: string;
      let midX: number;
      let midY: number;
      if (x2 >= x1 + pad) {
        const elbowX = x1 + Math.min(18, (x2 - x1) / 2);
        d = `M ${x1} ${y1} L ${elbowX} ${y1} L ${elbowX} ${y2} L ${x2} ${y2}`;
        midX = elbowX;
        midY = (y1 + y2) / 2;
      } else {
        const jogY = y1 + (y2 >= y1 ? rowHeight / 2 : -rowHeight / 2);
        d = `M ${x1} ${y1} L ${x1 + pad} ${y1} L ${x1 + pad} ${jogY} L ${x2 - pad} ${jogY} L ${x2 - pad} ${y2} L ${x2} ${y2}`;
        midX = (x1 + x2) / 2;
        midY = jogY;
      }
      const key = `${edge.fromTaskId}->${edge.toTaskId}`;
      const violation = isDependencyViolation(fromGeom, toGeom);
      const highlighted =
        hoveredTaskId === edge.fromTaskId ||
        hoveredTaskId === edge.toTaskId ||
        hoveredEdgeKey === key ||
        (selectedEdge?.fromTaskId === edge.fromTaskId && selectedEdge?.toTaskId === edge.toTaskId);
      const tooltip = violation
        ? `Dependency violation: "${toBar.title}" starts ${toGeom.startDay} before "${fromBar.title}" ends ${fromGeom.endDay}. Click to inspect or remove.`
        : `Dependency: "${fromBar.title}" (${fromGeom.endDay}) → "${toBar.title}" (${toGeom.startDay}). Click to inspect or remove.`;

      paths.push({
        key,
        fromTaskId: edge.fromTaskId,
        toTaskId: edge.toTaskId,
        fromTitle: fromBar.title,
        toTitle: toBar.title,
        fromEndDay: fromGeom.endDay,
        toStartDay: toGeom.startDay,
        d,
        midX,
        midY,
        highlighted,
        violation,
        tooltip,
      });
    }
    return paths;
  }, [
    barIndexById,
    dayWidth,
    effectiveBarGeometry,
    hoveredEdgeKey,
    hoveredTaskId,
    model.bars,
    model.edges,
    rowHeight,
    selectedEdge,
    showDependencies,
  ]);

  const showSvgLayer = (showDependencies && dependencyPaths.length > 0) || activeLink !== null;

  return (
    <div
      ref={scrollRef}
      className={`gantt-scroll-viewport${unscheduledDropActive ? ' is-unscheduled-drop' : ''}`}
      data-testid="gantt-scroll-viewport"
      onScroll={handleScroll}
    >
      <div
        className={`gantt-chart is-zoom-${zoom}${isHistorical ? ' is-historical' : ''}${activeLink ? ' is-linking' : ''}${mobile ? ' is-mobile' : ''}`}
        data-testid="gantt-chart"
        data-zoom={zoom}
        data-mobile={mobile ? 'true' : undefined}
        data-label-width={labelWidth}
        data-range-start={model.rangeStart}
        data-range-end={model.rangeEnd}
        data-show-deps={showDependencies ? 'true' : 'false'}
        style={{ width: labelWidth + trackWidth }}
      >
        <div className="gantt-sprint-bands" data-testid="gantt-sprint-bands">
          <div className="gantt-label-col" style={{ width: labelWidth }}>
            <span className="topbar-meta">Sprints</span>
          </div>
          <div className="gantt-track" style={{ width: trackWidth }}>
            {model.sprintBands.length === 0 ? (
              <span className="topbar-meta gantt-empty-hint">No sprint windows in range</span>
            ) : (
              model.sprintBands.map((band) => (
                <div
                  key={band.sprintId}
                  className={`gantt-sprint-band${band.status === 'completed' ? ' is-completed' : ''}`}
                  data-testid={`gantt-sprint-band-${band.sprintId}`}
                  title={`${band.title} (${band.startDay} → ${band.endDay}) · ${formatLabel(band.status)}`}
                  style={{
                    left: band.offsetDays * dayWidth,
                    width: Math.max(band.durationDays, 1) * dayWidth,
                  }}
                >
                  <span className="gantt-sprint-band-label">{band.title}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="gantt-month-axis" data-testid="gantt-month-axis">
          <div className="gantt-label-col" style={{ width: labelWidth }}>
            <span className="topbar-meta">{isHistorical ? 'Historical window' : 'Timeline'}</span>
          </div>
          <div className="gantt-track gantt-axis-days" style={{ width: trackWidth }}>
            {monthGroups.map((group) => (
              <div
                key={group.key}
                className="gantt-month-cell"
                style={{ width: group.count * dayWidth }}
              >
                {group.label}
              </div>
            ))}
          </div>
        </div>

        {zoom !== 'month' ? (
          <div className="gantt-axis" data-testid="gantt-axis">
            <div className="gantt-label-col" style={{ width: labelWidth }}>
              <span className="topbar-meta">Tasks</span>
            </div>
            <div className="gantt-track gantt-axis-days" style={{ width: trackWidth }}>
              {model.days.map((day, idx) => {
                const isWeekStart = zoom === 'week' && new Date(parseUtcDay(day)).getUTCDay() === 1;
                return (
                  <div
                    key={day}
                    className={`gantt-day-cell${day === resolvedToday ? ' is-today' : ''}`}
                    data-testid={`gantt-day-${day}`}
                    title={day}
                    style={{ width: dayWidth }}
                  >
                    {zoom === 'day' ? dayLabel(day) : isWeekStart || idx === 0 ? day.slice(5) : ''}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="gantt-axis" data-testid="gantt-axis">
            <div className="gantt-label-col" style={{ width: labelWidth }}>
              <span className="topbar-meta">Tasks</span>
            </div>
            <div className="gantt-track gantt-axis-days" style={{ width: trackWidth }}>
              {monthGroups.map((group) => (
                <div
                  key={group.key}
                  className="gantt-day-cell"
                  style={{ width: group.count * dayWidth }}
                >
                  {group.key}
                </div>
              ))}
            </div>
          </div>
        )}

        <div
          className="gantt-rows"
          data-testid="gantt-rows"
          onDragOver={handleTrackDragOver}
          onDragLeave={handleTrackDragLeave}
          onDrop={handleTrackDrop}
        >
          {model.bars.length === 0 ? (
            <div className="gantt-empty-state" data-testid="gantt-empty">
              <div className="gantt-label-col" style={{ width: labelWidth }}>
                <span className="topbar-meta">No scheduled tasks</span>
              </div>
              <div className="gantt-track" style={{ width: trackWidth, padding: '12px 14px' }}>
                <span className="topbar-meta">
                  No scheduled tasks match these filters.
                  {model.undated.length > 0
                    ? ` ${model.undated.length} unscheduled ${model.undated.length === 1 ? 'task is' : 'tasks are'} available in the Unscheduled sidebar.`
                    : ' Use + to schedule or create a task.'}
                </span>
              </div>
            </div>
          ) : (
            <div
              ref={datedSectionRef}
              className="gantt-dated-section"
              style={{ position: 'relative' }}
              onClick={() => {
                if (selectedEdge) setSelectedEdge(null);
              }}
            >
              {todayOffsetPx !== null ? (
                <div
                  className="gantt-today-line"
                  data-testid="gantt-today-line"
                  style={{ left: labelWidth + todayOffsetPx }}
                  aria-hidden
                />
              ) : null}

              {showSvgLayer ? (
                <svg
                  className="gantt-deps-svg"
                  data-testid="gantt-deps-svg"
                  width={trackWidth}
                  height={model.bars.length * rowHeight}
                  style={{ left: labelWidth }}
                >
                  <defs>
                    <marker
                      id="gantt-dep-arrow"
                      viewBox="0 0 10 10"
                      refX="8.5"
                      refY="5"
                      markerWidth="7"
                      markerHeight="7"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1.2 L 9.5 5 L 0 8.8 z" className="gantt-dep-arrow-fill" />
                    </marker>
                    <marker
                      id="gantt-dep-arrow-highlighted"
                      viewBox="0 0 10 10"
                      refX="8.5"
                      refY="5"
                      markerWidth="7"
                      markerHeight="7"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1.2 L 9.5 5 L 0 8.8 z" className="gantt-dep-arrow-fill is-highlighted" />
                    </marker>
                    <marker
                      id="gantt-dep-arrow-violation"
                      viewBox="0 0 10 10"
                      refX="8.5"
                      refY="5"
                      markerWidth="7"
                      markerHeight="7"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1.2 L 9.5 5 L 0 8.8 z" className="gantt-dep-arrow-fill is-violation" />
                    </marker>
                  </defs>
                  {dependencyPaths.map((edge) => {
                    const markerUrl = edge.violation
                      ? 'url(#gantt-dep-arrow-violation)'
                      : edge.highlighted
                        ? 'url(#gantt-dep-arrow-highlighted)'
                        : 'url(#gantt-dep-arrow)';
                    return (
                      <g key={edge.key} className="gantt-dep-group">
                        <path
                          d={edge.d}
                          className={`gantt-dep-path${edge.highlighted ? ' is-highlighted' : ''}${edge.violation ? ' is-violation' : ''}`}
                          data-testid={`gantt-edge-${edge.fromTaskId}-${edge.toTaskId}`}
                          data-violation={edge.violation ? 'true' : undefined}
                          markerEnd={markerUrl}
                        />
                        <path
                          d={edge.d}
                          className="gantt-dep-hit"
                          data-testid={`gantt-edge-hit-${edge.fromTaskId}-${edge.toTaskId}`}
                          onMouseEnter={() => setHoveredEdgeKey(edge.key)}
                          onMouseLeave={() => setHoveredEdgeKey((prev) => (prev === edge.key ? null : prev))}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedEdge({
                              fromTaskId: edge.fromTaskId,
                              toTaskId: edge.toTaskId,
                              fromTitle: edge.fromTitle,
                              toTitle: edge.toTitle,
                              fromEndDay: edge.fromEndDay,
                              toStartDay: edge.toStartDay,
                              violation: edge.violation,
                              x: edge.midX,
                              y: edge.midY,
                            });
                          }}
                        >
                          <title>{edge.tooltip}</title>
                        </path>
                      </g>
                    );
                  })}
                  {activeLink ? (
                    <line
                      x1={activeLink.startX}
                      y1={activeLink.startY}
                      x2={activeLink.currX}
                      y2={activeLink.currY}
                      className={`gantt-link-preview${activeLink.validation && !activeLink.validation.ok ? ' is-invalid' : ''}`}
                      data-testid="gantt-link-preview"
                      markerEnd={
                        activeLink.validation && !activeLink.validation.ok
                          ? 'url(#gantt-dep-arrow-violation)'
                          : 'url(#gantt-dep-arrow-highlighted)'
                      }
                    />
                  ) : null}
                </svg>
              ) : null}

              {selectedEdge ? (
                <div
                  className={`gantt-edge-popover${selectedEdge.violation ? ' is-violation' : ''}`}
                  data-testid="gantt-edge-popover"
                  role="dialog"
                  aria-label="Dependency link details"
                  style={{
                    left: Math.max(labelWidth + 8, labelWidth + selectedEdge.x - 110),
                    top: Math.max(4, selectedEdge.y - 44),
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="gantt-edge-popover-head">
                    <span className="gantt-edge-popover-title">
                      {selectedEdge.fromTitle} → {selectedEdge.toTitle}
                    </span>
                    <button
                      type="button"
                      className="kf-icon-btn"
                      title="Close"
                      aria-label="Close dependency popover"
                      onClick={() => setSelectedEdge(null)}
                    >
                      <X size={12} />
                    </button>
                  </div>
                  {selectedEdge.violation ? (
                    <div className="gantt-edge-popover-warn" data-testid="gantt-edge-violation-note">
                      <AlertTriangle size={12} aria-hidden />
                      <span>
                        Starts {selectedEdge.toStartDay} before predecessor ends {selectedEdge.fromEndDay}
                      </span>
                    </div>
                  ) : (
                    <div className="topbar-meta">
                      Ends {selectedEdge.fromEndDay} → Starts {selectedEdge.toStartDay}
                    </div>
                  )}
                  {onRemoveDependency ? (
                    <div className="gantt-edge-popover-actions">
                      <button
                        type="button"
                        className="btn gantt-edge-remove-btn"
                        data-testid="gantt-edge-remove-btn"
                        onClick={() => {
                          const target = selectedEdge;
                          setSelectedEdge(null);
                          void onRemoveDependency(target.fromTaskId, target.toTaskId);
                        }}
                      >
                        <Trash2 size={12} aria-hidden />
                        <span>Remove link</span>
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {model.bars.map((bar, index) => {
                const geom = effectiveBarGeometry(bar);
                const isDragging = activeDrag?.taskId === bar.taskId;
                const isSaving = Boolean(optimisticSpans[bar.taskId]);
                const assigneeName = resolveAssignee(bar.assignee);
                const linkState: 'none' | 'source' | 'valid' | 'invalid' = !activeLink
                  ? 'none'
                  : activeLink.fromTaskId === bar.taskId
                    ? 'source'
                    : activeLink.hoverTargetId === bar.taskId
                      ? activeLink.validation?.ok
                        ? 'valid'
                        : 'invalid'
                      : 'none';

                return (
                  <GanttBarRow
                    key={bar.taskId}
                    bar={bar}
                    index={index}
                    totalBars={model.bars.length}
                    geom={geom}
                    dayWidth={dayWidth}
                    labelWidth={labelWidth}
                    trackWidth={trackWidth}
                    rowHeight={rowHeight}
                    dense={dense}
                    mobile={mobile}
                    isHistorical={isHistorical}
                    isDragging={isDragging}
                    isSaving={isSaving}
                    linkState={linkState}
                    isDropTarget={dropRowIdx === index && dragRowIdx !== null && dragRowIdx !== index}
                    assigneeName={assigneeName}
                    canResize={Boolean(onChangeBarDates) && !bar.isMilestone && !mobile}
                    canLink={Boolean(onAddDependency) && !mobile}
                    canReorder={Boolean(onReorderBars) && !mobile}
                    onPointerDownBar={(e, mode) => beginBarPointerDrag(e, bar, mode)}
                    onTapBar={() => {
                      if (mobile || lastPointerTypeRef.current === 'touch') {
                        onEditBar?.(bar);
                      }
                    }}
                    onPointerDownLink={(e) => beginLinkDrag(e, bar, index)}
                    onKeyboardResize={(edge, deltaDays) => {
                      if (!onChangeBarDates || bar.isMilestone) return;
                      const nextSpan = resizeGanttSpan(geom, edge, deltaDays);
                      if (nextSpan.startDay !== geom.startDay || nextSpan.endDay !== geom.endDay) {
                        commitBarDates(bar, nextSpan.startDay, nextSpan.endDay);
                      }
                    }}
                    onEditBar={onEditBar}
                    onRemoveFromChart={onRemoveFromChart}
                    onOpenTask={onOpenTask}
                    onHoverChange={(hovering) => setHoveredTaskId(hovering ? bar.taskId : null)}
                    onDragRowStart={() => setDragRowIdx(index)}
                    onDragRowOver={() => setDropRowIdx(index)}
                    onDropRow={() => {
                      if (dragRowIdx !== null && dragRowIdx !== index && onReorderBars) {
                        void onReorderBars(dragRowIdx, index);
                      }
                      setDragRowIdx(null);
                      setDropRowIdx(null);
                    }}
                    onDragRowEnd={() => {
                      setDragRowIdx(null);
                      setDropRowIdx(null);
                    }}
                    onMoveRowStep={
                      onReorderBars
                        ? (dir) => {
                            const target = index + dir;
                            if (target >= 0 && target < model.bars.length) {
                              void onReorderBars(index, target);
                            }
                          }
                        : undefined
                    }
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function GanttBarRow({
  bar,
  index,
  totalBars,
  geom,
  dayWidth,
  labelWidth,
  trackWidth,
  rowHeight,
  dense,
  mobile,
  isHistorical,
  isDragging,
  isSaving,
  linkState,
  isDropTarget,
  assigneeName,
  canResize,
  canLink,
  canReorder,
  onPointerDownBar,
  onTapBar,
  onPointerDownLink,
  onKeyboardResize,
  onEditBar,
  onRemoveFromChart,
  onOpenTask,
  onHoverChange,
  onDragRowStart,
  onDragRowOver,
  onDropRow,
  onDragRowEnd,
  onMoveRowStep,
}: {
  bar: GanttTaskBar;
  index: number;
  totalBars: number;
  geom: BarGeometry;
  dayWidth: number;
  labelWidth: number;
  trackWidth: number;
  rowHeight: number;
  dense: boolean;
  mobile: boolean;
  isHistorical: boolean;
  isDragging: boolean;
  isSaving: boolean;
  linkState: 'none' | 'source' | 'valid' | 'invalid';
  isDropTarget: boolean;
  assigneeName: string;
  canResize: boolean;
  canLink: boolean;
  canReorder: boolean;
  onPointerDownBar: (e: ReactPointerEvent<HTMLElement>, mode: DragMode) => void;
  onTapBar: () => void;
  onPointerDownLink: (e: ReactPointerEvent<HTMLElement>) => void;
  onKeyboardResize: (edge: 'start' | 'end', deltaDays: number) => void;
  onEditBar?: (bar: GanttTaskBar) => void;
  onRemoveFromChart?: (bar: GanttTaskBar) => void | Promise<void>;
  onOpenTask?: (taskId: string) => void;
  onHoverChange: (hovering: boolean) => void;
  onDragRowStart: () => void;
  onDragRowOver: () => void;
  onDropRow: () => void;
  onDragRowEnd: () => void;
  onMoveRowStep?: (delta: -1 | 1) => void;
}) {
  const color = barColor(bar);
  const depLabel =
    bar.dependsOn.length > 0
      ? `Depends on: ${bar.dependsOn.join(', ')}`
      : 'No predecessors';
  const sourceLabel =
    bar.source === 'completed_fallback'
      ? 'completed fallback'
      : bar.source;
  const dragTooltip = formatGanttDragTooltip(geom.startDay, geom.endDay, bar.isMilestone);
  const barTooltip = [
    bar.isMilestone ? `◆ ${bar.title} (Milestone)` : bar.title,
    bar.isMilestone ? geom.startDay : `${geom.startDay} → ${geom.endDay} (${geom.durationDays}d)`,
    `Status: ${formatLabel(bar.status)}`,
    assigneeName ? `Assignee: ${assigneeName}` : '',
    `Source: ${sourceLabel}`,
  ]
    .filter(Boolean)
    .join('\n');

  const leftPx = geom.offsetDays * dayWidth;
  const widthPx = Math.max(geom.durationDays * dayWidth, Math.max(dayWidth, 24));
  const milestoneCenterPx = geom.offsetDays * dayWidth + dayWidth / 2;

  const linkClass =
    linkState === 'valid'
      ? ' is-link-target'
      : linkState === 'invalid'
        ? ' is-link-invalid'
        : linkState === 'source'
          ? ' is-link-source'
          : '';

  return (
    <div
      className={`gantt-row${isDropTarget ? ' is-drop-target' : ''}${bar.status === 'completed' ? ' is-completed' : ''}${bar.isMilestone ? ' is-milestone-row' : ''}`}
      data-testid={`gantt-row-${bar.taskId}`}
      style={{ height: rowHeight }}
      onDragOver={
        canReorder
          ? (e) => {
              if (Array.from(e.dataTransfer.types).includes(GANTT_UNSCHEDULED_DRAG_MIME)) return;
              e.preventDefault();
              onDragRowOver();
            }
          : undefined
      }
      onDrop={
        canReorder
          ? (e) => {
              if (Array.from(e.dataTransfer.types).includes(GANTT_UNSCHEDULED_DRAG_MIME)) return;
              e.preventDefault();
              onDropRow();
            }
          : undefined
      }
    >
      <div className="gantt-label-col" style={{ width: labelWidth }}>
        {mobile ? (
          <>
            <span
              className="gantt-mobile-status-dot"
              style={{ background: color }}
              title={`Status: ${formatLabel(bar.status)}`}
              aria-hidden
            />
            {bar.isMilestone ? (
              <span
                className="gantt-milestone-row-badge"
                data-testid={`gantt-milestone-badge-${bar.taskId}`}
                title="Milestone"
                aria-label="Milestone"
              >
                <Diamond size={10} aria-hidden />
              </span>
            ) : null}
            <button
              type="button"
              className="gantt-task-link is-mobile-rail"
              title={`${bar.title} (${formatLabel(bar.status)})`}
              aria-label={`Edit or open ${bar.title}`}
              onClick={() => (onEditBar ? onEditBar(bar) : onOpenTask?.(bar.taskId))}
            >
              {bar.title}
            </button>
          </>
        ) : (
          <>
            {canReorder && !dense ? (
              <span
                className="gantt-row-grip"
                draggable
                data-testid={`gantt-drag-row-${bar.taskId}`}
                title="Drag to reorder row"
                aria-label={`Reorder ${bar.title}`}
                onDragStart={onDragRowStart}
                onDragEnd={onDragRowEnd}
              >
                <GripVertical size={13} aria-hidden />
              </span>
            ) : null}
            {canReorder && dense && onMoveRowStep ? (
              <span className="gantt-row-step-btns">
                <button
                  type="button"
                  className="gantt-step-btn"
                  title="Move row up"
                  aria-label={`Move ${bar.title} up`}
                  disabled={index === 0}
                  onClick={() => onMoveRowStep(-1)}
                >
                  <ArrowUp size={11} />
                </button>
                <button
                  type="button"
                  className="gantt-step-btn"
                  title="Move row down"
                  aria-label={`Move ${bar.title} down`}
                  disabled={index === totalBars - 1}
                  onClick={() => onMoveRowStep(1)}
                >
                  <ArrowDown size={11} />
                </button>
              </span>
            ) : null}
            {bar.isMilestone ? (
              <span
                className="gantt-milestone-row-badge"
                data-testid={`gantt-milestone-badge-${bar.taskId}`}
                title="Milestone"
                aria-label="Milestone"
              >
                <Diamond size={11} aria-hidden />
              </span>
            ) : null}
            <button
              type="button"
              className="gantt-task-link"
              title={`Open task ${bar.title}`}
              aria-label={`Open task ${bar.title}`}
              onClick={() => onOpenTask?.(bar.taskId)}
            >
              {bar.title}
            </button>
            {assigneeName ? (
              <span
                className="kf-badge gantt-assignee-badge"
                data-testid={`gantt-assignee-${bar.taskId}`}
                title={`Assignee: ${assigneeName}`}
              >
                <User size={10} aria-hidden />
                <span>{assigneeName}</span>
              </span>
            ) : null}
            {bar.dependsOn.length > 0 ? (
              <span
                className="kf-badge-icon gantt-dep-marker"
                data-testid={`gantt-dep-${bar.taskId}`}
                title={depLabel}
                aria-label={depLabel}
              >
                ←{bar.dependsOn.length}
              </span>
            ) : null}
            <span
              className={`kf-badge ${bar.status === 'completed' ? 'is-ok' : 'is-muted'}`}
              title={`Status: ${formatLabel(bar.status)}`}
            >
              {formatLabel(bar.status)}
            </span>
            {onRemoveFromChart && !isHistorical ? (
              <button
                type="button"
                className="gantt-remove-btn"
                data-testid={`gantt-remove-bar-${bar.taskId}`}
                title="Remove from chart (clears schedule dates without deleting task)"
                aria-label={`Remove ${bar.title} from chart`}
                onClick={(e) => {
                  e.stopPropagation();
                  void onRemoveFromChart(bar);
                }}
              >
                <CalendarOff size={13} />
              </button>
            ) : null}
          </>
        )}
      </div>
      <div className="gantt-track" style={{ width: trackWidth, height: rowHeight }}>
        {bar.isMilestone ? (
          <div
            className={`gantt-milestone${isDragging ? ' is-dragging' : ''}${isSaving ? ' is-saving' : ''}${linkClass}`}
            role="button"
            tabIndex={0}
            data-testid={`gantt-bar-${bar.taskId}`}
            data-milestone="true"
            data-source={bar.source}
            title={barTooltip}
            aria-label={`Edit milestone ${bar.title} (${geom.startDay})`}
            style={{ left: milestoneCenterPx }}
            onPointerDown={(e) => onPointerDownBar(e, 'move')}
            onClick={onTapBar}
            onMouseEnter={() => onHoverChange(true)}
            onMouseLeave={() => onHoverChange(false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onEditBar?.(bar);
              }
            }}
          >
            <span
              className="gantt-milestone-diamond"
              data-testid={`gantt-milestone-${bar.taskId}`}
              aria-hidden
            />
            {canLink ? (
              <span
                className="gantt-link-handle is-milestone-handle"
                data-testid={`gantt-link-handle-${bar.taskId}`}
                title="Drag to link successor task"
                aria-label={`Link dependency from ${bar.title}`}
                onPointerDown={onPointerDownLink}
              />
            ) : null}
            <span className="gantt-milestone-label">
              <span>{bar.title}</span>
              <span className="gantt-milestone-date">{geom.startDay}</span>
            </span>
          </div>
        ) : (
          <div
            className={`gantt-bar${isDragging ? ' is-dragging' : ''}${isSaving ? ' is-saving' : ''}${linkClass}`}
            role="button"
            tabIndex={0}
            data-testid={`gantt-bar-${bar.taskId}`}
            data-source={bar.source}
            title={barTooltip}
            aria-label={`Edit dates for ${bar.title}`}
            style={{
              left: leftPx,
              width: widthPx,
              background: color,
            }}
            onPointerDown={(e) => onPointerDownBar(e, 'move')}
            onClick={onTapBar}
            onMouseEnter={() => onHoverChange(true)}
            onMouseLeave={() => onHoverChange(false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onEditBar?.(bar);
              }
            }}
          >
            {canResize ? (
              <span
                className="gantt-resize-handle is-start"
                role="separator"
                aria-orientation="vertical"
                tabIndex={0}
                data-testid={`gantt-resize-start-${bar.taskId}`}
                title="Drag to adjust start date (or use Left/Right arrows)"
                aria-label={`Resize start date of ${bar.title}`}
                onPointerDown={(e) => onPointerDownBar(e, 'resize-start')}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    e.stopPropagation();
                    onKeyboardResize('start', -1);
                  } else if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    e.stopPropagation();
                    onKeyboardResize('start', 1);
                  }
                }}
              >
                <span className="gantt-resize-grip" aria-hidden />
              </span>
            ) : null}
            <span className="gantt-bar-label">
              {bar.title}
              {isHistorical && assigneeName ? ` · ${assigneeName}` : ''}
              {isHistorical ? ` (${geom.startDay} → ${geom.endDay})` : ''}
            </span>
            {canResize ? (
              <span
                className="gantt-resize-handle is-end"
                role="separator"
                aria-orientation="vertical"
                tabIndex={0}
                data-testid={`gantt-resize-end-${bar.taskId}`}
                title="Drag to adjust end date (or use Left/Right arrows)"
                aria-label={`Resize end date of ${bar.title}`}
                onPointerDown={(e) => onPointerDownBar(e, 'resize-end')}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    e.stopPropagation();
                    onKeyboardResize('end', -1);
                  } else if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    e.stopPropagation();
                    onKeyboardResize('end', 1);
                  }
                }}
              >
                <span className="gantt-resize-grip" aria-hidden />
              </span>
            ) : null}
            {canLink ? (
              <span
                className="gantt-link-handle"
                data-testid={`gantt-link-handle-${bar.taskId}`}
                title="Drag to link successor task"
                aria-label={`Link dependency from ${bar.title}`}
                onPointerDown={onPointerDownLink}
              />
            ) : null}
          </div>
        )}
        {isDragging ? (
          <span
            className="gantt-drag-preview"
            data-testid="gantt-drag-preview"
            style={{ left: Math.max(0, bar.isMilestone ? milestoneCenterPx - 40 : leftPx) }}
          >
            {dragTooltip}
          </span>
        ) : null}
      </div>
    </div>
  );
}
