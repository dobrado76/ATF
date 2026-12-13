import { useCallback, useEffect, useReducer, useRef } from 'react';
import {
  addGanttDays,
  computeInitialGanttWindow,
  extendGanttRange,
  jumpGanttRangeToDate,
  stepGanttAnchorDay,
  type GanttDateWindow,
  type GanttZoomLevel,
} from '@mmg/domain/gantt';

export type ScrollToDayRequest = {
  day: string;
  seq: number;
};

export type GanttTimelineWindowState = {
  windowRange: GanttDateWindow | null;
  anchorDay: string;
  scrollToDay: ScrollToDayRequest;
};

export type GanttTimelineWindowAction =
  | { type: 'extend'; direction: 'left' | 'right'; currentRange: GanttDateWindow; zoom: GanttZoomLevel }
  | { type: 'jump'; targetDay: string; zoom: GanttZoomLevel }
  | { type: 'step'; direction: -1 | 1; zoom: GanttZoomLevel }
  | { type: 'visible_day'; day: string }
  | { type: 'zoom_change'; zoom: GanttZoomLevel; historicalSprintId?: string | null }
  | { type: 'recenter' }
  | {
      type: 'historical_change';
      historicalSprintId: string | null;
      historicalStartDay: string | null;
      todayDay: string;
      zoom: GanttZoomLevel;
    };

export function createInitialGanttTimelineState(input: {
  todayDay: string;
  zoom: GanttZoomLevel;
  historicalSprintId?: string | null;
  historicalStartDay?: string | null;
}): GanttTimelineWindowState {
  const anchor = input.historicalStartDay || input.todayDay;
  return {
    windowRange: input.historicalSprintId ? null : computeInitialGanttWindow(input.todayDay, input.zoom),
    anchorDay: anchor,
    scrollToDay: { day: anchor, seq: 1 },
  };
}

export function ganttTimelineWindowReducer(
  state: GanttTimelineWindowState,
  action: GanttTimelineWindowAction,
): GanttTimelineWindowState {
  switch (action.type) {
    case 'extend': {
      const base = state.windowRange ?? action.currentRange;
      const next = extendGanttRange(base, action.direction, undefined, action.zoom);
      return {
        ...state,
        windowRange: { rangeStart: next.rangeStart, rangeEnd: next.rangeEnd },
      };
    }
    case 'jump': {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(action.targetDay)) return state;
      const prev = state.windowRange;
      const nextRange =
        prev &&
        action.targetDay >= addGanttDays(prev.rangeStart, 14) &&
        action.targetDay <= addGanttDays(prev.rangeEnd, -14)
          ? prev
          : (() => {
              const jumped = jumpGanttRangeToDate(action.targetDay, action.zoom);
              return { rangeStart: jumped.rangeStart, rangeEnd: jumped.rangeEnd };
            })();
      return {
        windowRange: nextRange,
        anchorDay: action.targetDay,
        scrollToDay: { day: action.targetDay, seq: state.scrollToDay.seq + 1 },
      };
    }
    case 'step': {
      const nextDay = stepGanttAnchorDay(state.anchorDay, action.zoom, action.direction);
      return ganttTimelineWindowReducer(state, {
        type: 'jump',
        targetDay: nextDay,
        zoom: action.zoom,
      });
    }
    case 'visible_day': {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(action.day) || action.day === state.anchorDay) return state;
      return {
        ...state,
        anchorDay: action.day,
      };
    }
    case 'zoom_change': {
      const nextRange = action.historicalSprintId
        ? null
        : (() => {
            const jumped = jumpGanttRangeToDate(state.anchorDay, action.zoom);
            return { rangeStart: jumped.rangeStart, rangeEnd: jumped.rangeEnd };
          })();
      return {
        windowRange: nextRange,
        anchorDay: state.anchorDay,
        scrollToDay: { day: state.anchorDay, seq: state.scrollToDay.seq + 1 },
      };
    }
    case 'recenter': {
      return {
        ...state,
        scrollToDay: { day: state.anchorDay, seq: state.scrollToDay.seq + 1 },
      };
    }
    case 'historical_change': {
      if (action.historicalSprintId) {
        const target = action.historicalStartDay || action.todayDay;
        return {
          windowRange: null,
          anchorDay: target,
          scrollToDay: { day: target, seq: state.scrollToDay.seq + 1 },
        };
      }
      return {
        windowRange: computeInitialGanttWindow(action.todayDay, action.zoom),
        anchorDay: action.todayDay,
        scrollToDay: { day: action.todayDay, seq: state.scrollToDay.seq + 1 },
      };
    }
  }
}

/**
 * Shared viewport-window & navigation state for both Desktop GanttPage and PhoneGantt.
 * Keeps infinite scroll range extensions, global Month/Year/date jumps, Prev/Next,
 * Today recenter, and historical sprint framing in sync.
 */
export function useGanttTimelineWindow(options: {
  zoom: GanttZoomLevel;
  todayDay?: string;
  historicalSprintId?: string | null;
  historicalStartDay?: string | null;
}) {
  const todayDay = options.todayDay || new Date().toISOString().slice(0, 10);
  const { zoom, historicalSprintId, historicalStartDay } = options;

  const [state, dispatch] = useReducer(
    ganttTimelineWindowReducer,
    { todayDay, zoom, historicalSprintId, historicalStartDay },
    createInitialGanttTimelineState,
  );

  const prevHistoricalIdRef = useRef<string | null | undefined>(historicalSprintId);
  const prevZoomRef = useRef<GanttZoomLevel>(zoom);

  // Re-frame cleanly when entering or leaving a historical sprint retrospective
  useEffect(() => {
    if (prevHistoricalIdRef.current === historicalSprintId) return;
    prevHistoricalIdRef.current = historicalSprintId;
    dispatch({
      type: 'historical_change',
      historicalSprintId: historicalSprintId ?? null,
      historicalStartDay: historicalStartDay ?? null,
      todayDay,
      zoom,
    });
  }, [historicalSprintId, historicalStartDay, todayDay, zoom]);

  // Keep visible timeline ticks locked to anchorDay when switching Day / Week / Month zoom
  useEffect(() => {
    if (prevZoomRef.current === zoom) return;
    prevZoomRef.current = zoom;
    dispatch({
      type: 'zoom_change',
      zoom,
      historicalSprintId: historicalSprintId ?? null,
    });
  }, [historicalSprintId, zoom]);

  const handleExtendRange = useCallback(
    (direction: 'left' | 'right', currentRange: GanttDateWindow) => {
      dispatch({ type: 'extend', direction, currentRange, zoom });
    },
    [zoom],
  );

  const handleJumpToDate = useCallback(
    (targetDay: string) => {
      dispatch({ type: 'jump', targetDay, zoom });
    },
    [zoom],
  );

  const handleStep = useCallback(
    (direction: -1 | 1) => {
      dispatch({ type: 'step', direction, zoom });
    },
    [zoom],
  );

  const handleJumpToday = useCallback(() => {
    dispatch({ type: 'jump', targetDay: todayDay, zoom });
  }, [todayDay, zoom]);

  const handleVisibleDayChange = useCallback((day: string) => {
    dispatch({ type: 'visible_day', day });
  }, []);

  const handleRecenterAnchor = useCallback(() => {
    dispatch({ type: 'recenter' });
  }, []);

  return {
    todayDay,
    windowRange: state.windowRange,
    anchorDay: state.anchorDay,
    scrollToDay: state.scrollToDay,
    handleExtendRange,
    handleJumpToDate,
    handleStep,
    handleJumpToday,
    handleVisibleDayChange,
    handleRecenterAnchor,
  };
}
