import {
  useCallback,
  useEffect,
  useRef,
  useState,
  Fragment,
  type CSSProperties,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  FileText,
  LayoutGrid,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type {
  DailyChecksActivityDto,
  DailyChecksCategoryDto,
  DailyChecksResonanceDto,
  DailyChecksSnapshotDto,
  DailyChecksBalanceIconKey,
} from '../../../shared/contracts';
import {
  DEFAULT_DAILY_CHECKS_RESONANCE_DOMAINS,
  DEFAULT_DAILY_CHECKS_RESONANCE_DOMAIN_ICONS,
} from '../../../shared/contracts';
import { hasMmg } from '../../mmg/api';
import { ModalBackdrop, blockedDismissMessage } from '../../components/ModalBackdrop';
import { PageTitle } from '../../components/PageTitle';
import { useCalendarDayRefresh } from '../../hooks/useCalendarDayRefresh';
import { DEFAULT_DAILY_CHECKS_VIEW, usePersistedView } from '../../hooks/usePersistedView';
import { flashStatus } from '../../state/statusBar';
import { useAppStore } from '../../state/appStore';
import { ResonancePanel } from './ResonancePanel';
import { BalanceIcon } from './balanceIcons';

type ViewMode = 'pages' | 'all';

const VIEW_MODE_KEY = 'mmg.dailyChecks.viewMode';
const DEFAULT_SCORE_GREEN_AT_PCT = 100;
const DEFAULT_ACTIVITY_FONT_PX = 16;
const SPLIT_LIST_MIN = 35;
const SPLIT_LIST_MAX = 80;

function clampSplitListPercent(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DAILY_CHECKS_VIEW.splitListPercent;
  return Math.min(SPLIT_LIST_MAX, Math.max(SPLIT_LIST_MIN, Math.round(value * 10) / 10));
}

function loadViewMode(): ViewMode {
  try {
    const v = localStorage.getItem(VIEW_MODE_KEY);
    return v === 'all' ? 'all' : 'pages';
  } catch {
    return 'pages';
  }
}

function monthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return new Date(y, m - 1, 1).toLocaleString(undefined, { month: 'long', year: 'numeric' });
}

function previousMonthKey(monthKey: string): string | null {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return null;
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function shortMonthName(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return new Date(y, m - 1, 1).toLocaleString(undefined, { month: 'short' });
}

function weekdayShort(monthKey: string, day: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return '';
  return new Date(y, m - 1, day).toLocaleString(undefined, { weekday: 'short' });
}

/** Consistent hover tooltip: "Title: description" when a description exists, else the title. */
function activityTooltip(act: DailyChecksActivityDto): string {
  const desc = act.description?.trim();
  return desc ? `${act.title}: ${desc}` : act.title;
}

function clampScoreGreenAtPct(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return DEFAULT_SCORE_GREEN_AT_PCT;
  return Math.max(1, Math.min(100, Math.round(n)));
}

function clampActivityFontPx(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return DEFAULT_ACTIVITY_FONT_PX;
  return Math.max(10, Math.min(28, Math.round(n)));
}

function scoreCellStyle(pct: number, greenAtPct: number): CSSProperties {
  // Red (~1%) → yellow → green at the configured threshold; above it stays green.
  const max = clampScoreGreenAtPct(greenAtPct);
  const scaled = Math.max(1, Math.min(100, (Math.max(0, pct) / max) * 100));
  const hue = Math.round(((scaled - 1) / 99) * 120);
  return { background: `hsl(${hue} 70% 42% / 0.32)` };
}

function formatPctLabel(pct: number): string {
  if (pct > 0 && pct < 0.5) return '<1%';
  return `${Math.round(pct)}%`;
}

function categoryScorePct(
  activities: DailyChecksActivityDto[],
  checkedActivityIds: string[],
  isFuture: boolean,
): number | null {
  if (isFuture || activities.length === 0) return null;
  const set = new Set(checkedActivityIds);
  const n = activities.filter((a) => set.has(a.id)).length;
  return Math.round((n / activities.length) * 100);
}

function categoryColSpan(cat: DailyChecksCategoryDto): number {
  return Math.max(1, cat.activities.length) + (cat.activities.length > 0 ? 1 : 0);
}

type NameDialog =
  | { kind: 'category-create' }
  | { kind: 'category-rename'; id: string; title: string }
  | { kind: 'activity-create'; categoryId: string }
  | {
      kind: 'activity-rename';
      categoryId: string;
      id: string;
      title: string;
      description?: string;
      domain?: string;
    };

type ActivityMenu = {
  categoryId: string;
  activityId: string;
  title: string;
  description?: string;
  domain?: string;
  x: number;
  y: number;
};

type CategoryMenu = {
  categoryId: string;
  title: string;
  x: number;
  y: number;
};

type DayMenu = {
  day: number;
  x: number;
  y: number;
};

type CellMenu = {
  day: number;
  activityId: string;
  activityTitle: string;
  categoryId: string;
  note: string;
  x: number;
  y: number;
};

type DomainMenu = {
  categoryId: string;
  activity: DailyChecksActivityDto;
  x: number;
  y: number;
};

type NoteDialog = {
  day: number;
  activityId: string;
  activityTitle: string;
  categoryId: string;
};

type ActivityDrag = {
  categoryId: string;
  activityId: string;
};

export function DailyChecksPage() {
  const navigate = useNavigate();
  const libraryRoot = useAppStore((s) =>
    s.status?.libraryId && s.status.availability !== 'offline' && s.status.availability !== 'denied'
      ? s.status.libraryId
      : null,
  );
  const [dailyChecksView, setDailyChecksView] = usePersistedView(
    'dailyChecksView',
    DEFAULT_DAILY_CHECKS_VIEW,
  );
  const [snap, setSnap] = useState<DailyChecksSnapshotDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>(loadViewMode);
  const [scoreGreenAtPct, setScoreGreenAtPct] = useState(DEFAULT_SCORE_GREEN_AT_PCT);
  const [activityFontPx, setActivityFontPx] = useState(DEFAULT_ACTIVITY_FONT_PX);
  const [resonanceDomains, setResonanceDomains] = useState<string[]>([
    ...DEFAULT_DAILY_CHECKS_RESONANCE_DOMAINS,
  ]);
  const [resonanceDomainIcons, setResonanceDomainIcons] = useState<
    Record<string, DailyChecksBalanceIconKey>
  >({ ...DEFAULT_DAILY_CHECKS_RESONANCE_DOMAIN_ICONS });
  const [hoverDay, setHoverDay] = useState<number | null>(null);
  const [hoverActivityId, setHoverActivityId] = useState<string | null>(null);
  const [hoverCategoryId, setHoverCategoryId] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [resonance, setResonance] = useState<DailyChecksResonanceDto | null>(null);
  const [resonanceLoading, setResonanceLoading] = useState(false);
  const [nameDialog, setNameDialog] = useState<NameDialog | null>(null);
  const [nameValue, setNameValue] = useState('');
  const [descriptionValue, setDescriptionValue] = useState('');
  const [domainValue, setDomainValue] = useState('');
  const [nameDirty, setNameDirty] = useState(false);
  const [nameBaseline, setNameBaseline] = useState({
    title: '',
    description: '',
    domain: '',
  });
  const [activityMenu, setActivityMenu] = useState<ActivityMenu | null>(null);
  const [categoryMenu, setCategoryMenu] = useState<CategoryMenu | null>(null);
  const [dayMenu, setDayMenu] = useState<DayMenu | null>(null);
  const [cellMenu, setCellMenu] = useState<CellMenu | null>(null);
  const [domainMenu, setDomainMenu] = useState<DomainMenu | null>(null);
  const [noteDialog, setNoteDialog] = useState<NoteDialog | null>(null);
  const [noteValue, setNoteValue] = useState('');
  const [noteBaseline, setNoteBaseline] = useState('');
  const [dragActivity, setDragActivity] = useState<ActivityDrag | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  /** Previous-month check rates (activityId → 0–100). Loaded separately so HMR/main lag cannot blank the row. */
  const [priorAvg, setPriorAvg] = useState<{
    monthKey: string;
    dayCount: number;
    rates: Record<string, number>;
  } | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const splitRef = useRef<HTMLDivElement>(null);
  const splitPercentRef = useRef(DEFAULT_DAILY_CHECKS_VIEW.splitListPercent);
  const cellClickTimersRef = useRef<Map<string, number>>(new Map());
  const [splitDragPercent, setSplitDragPercent] = useState<number | null>(null);
  const [splitDragging, setSplitDragging] = useState(false);
  // Activity-name header height feeds the sticky offset of the Balance icon row.
  const actHeadRowRef = useRef<HTMLTableRowElement | null>(null);
  const [actHeadRowH, setActHeadRowH] = useState(72);

  useEffect(() => {
    const row = actHeadRowRef.current;
    if (!row) return;
    const measure = () => setActHeadRowH(row.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
    // Re-attach when the grid (and thus the header row element) is re-created.
  }, [snap, viewMode]);

  useEffect(
    () => () => {
      for (const timer of cellClickTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      cellClickTimersRef.current.clear();
    },
    [],
  );

  const splitListPercent = clampSplitListPercent(
    splitDragPercent ?? dailyChecksView.splitListPercent ?? DEFAULT_DAILY_CHECKS_VIEW.splitListPercent,
  );
  splitPercentRef.current = splitListPercent;

  const setMode = (mode: ViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem(VIEW_MODE_KEY, mode);
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    if (!activityMenu && !dayMenu && !categoryMenu && !cellMenu && !domainMenu) return;
    const close = (e: Event) => {
      const target = e.target;
      if (target instanceof Element && target.closest('.daily-checks-ctx')) return;
      setActivityMenu(null);
      setDayMenu(null);
      setCategoryMenu(null);
      setCellMenu(null);
      setDomainMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActivityMenu(null);
        setDayMenu(null);
        setCategoryMenu(null);
        setCellMenu(null);
        setDomainMenu(null);
      }
    };
    // Defer so the opening contextmenu click does not immediately dismiss the menu.
    const bindTimer = window.setTimeout(() => {
      window.addEventListener('pointerdown', close);
      window.addEventListener('scroll', close, true);
      window.addEventListener('keydown', onKey);
    }, 0);
    return () => {
      window.clearTimeout(bindTimer);
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [activityMenu, dayMenu, categoryMenu, cellMenu, domainMenu]);

  useEffect(() => {
    void (async () => {
      if (!hasMmg() || !libraryRoot) {
        setSnap(null);
        setSelectedDay(null);
        setResonance(null);
        return;
      }
      setBusy(true);
      try {
        const settings = await window.mmg.settings.get().catch(() => null);
        setScoreGreenAtPct(clampScoreGreenAtPct(settings?.dailyChecksScoreGreenAtPct));
        setActivityFontPx(clampActivityFontPx(settings?.dailyChecksActivityFontPx));
        const domains = Array.isArray(settings?.dailyChecksResonanceDomains)
          ? settings.dailyChecksResonanceDomains.filter(
              (d): d is string => typeof d === 'string' && d.trim().length > 0,
            )
          : [];
        setResonanceDomains(
          domains.length > 0 ? domains : [...DEFAULT_DAILY_CHECKS_RESONANCE_DOMAINS],
        );
        setResonanceDomainIcons({
          ...DEFAULT_DAILY_CHECKS_RESONANCE_DOMAIN_ICONS,
          ...(settings?.dailyChecksResonanceDomainIcons ?? {}),
        });
        const next = await window.mmg.dailyChecks.snapshot({});
        setSnap(next);
        const today = next.days.find((d) => d.isToday && !d.isFuture);
        setSelectedDay(today?.day ?? null);
      } catch (err) {
        flashStatus(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    })();
  }, [libraryRoot]);

  /** When left open overnight, roll the grid to the new local "today" while this section is active. */
  const refreshForNewDay = useCallback(async () => {
    if (!hasMmg() || !libraryRoot) return;
    try {
      const next = await window.mmg.dailyChecks.snapshot({});
      setSnap(next);
      const today = next.days.find((d) => d.isToday && !d.isFuture);
      setSelectedDay(today?.day ?? null);
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    }
  }, [libraryRoot]);

  useCalendarDayRefresh(() => {
    void refreshForNewDay();
  });

  const viewableMonthsKey = snap?.viewableMonths.join(',') ?? '';

  // Colour the prior-month row from that month's own snapshot (works even if main
  // has not yet shipped priorDayCount / priorCheckedDays).
  useEffect(() => {
    if (!hasMmg() || !snap) {
      setPriorAvg(null);
      return;
    }
    const prevKey = previousMonthKey(snap.monthKey);
    if (!prevKey || !snap.viewableMonths.includes(prevKey)) {
      setPriorAvg(prevKey ? { monthKey: prevKey, dayCount: 0, rates: {} } : null);
      return;
    }
    let cancelled = false;
    void window.mmg.dailyChecks
      .snapshot({ month: prevKey, categoryId: snap.categoryId ?? undefined })
      .then((prevSnap) => {
        if (cancelled) return;
        const days = prevSnap.days.filter((d) => !d.isFuture);
        const dayCount = days.length;
        const counts: Record<string, number> = {};
        for (const day of days) {
          for (const id of day.checkedActivityIds) {
            counts[id] = (counts[id] ?? 0) + 1;
          }
        }
        const rates: Record<string, number> = {};
        if (dayCount > 0) {
          for (const [id, n] of Object.entries(counts)) {
            rates[id] = (n / dayCount) * 100;
          }
        }
        setPriorAvg({ monthKey: prevKey, dayCount, rates });
      })
      .catch(() => {
        if (!cancelled) setPriorAvg({ monthKey: prevKey, dayCount: 0, rates: {} });
      });
    return () => {
      cancelled = true;
    };
    // viewableMonthsKey tracks membership changes without refetching on every toggle.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional stable key
  }, [snap?.monthKey, snap?.categoryId, viewableMonthsKey]);

  useEffect(() => {
    if (!hasMmg() || !snap || selectedDay == null) {
      setResonance(null);
      return;
    }
    const row = snap.days.find((d) => d.day === selectedDay);
    if (!row || row.isFuture) {
      setResonance(null);
      return;
    }
    let cancelled = false;
    setResonanceLoading(true);
    void (async () => {
      try {
        const next = await window.mmg.dailyChecks.resonance({
          month: snap.monthKey,
          day: selectedDay,
        });
        if (!cancelled) setResonance(next);
      } catch (err) {
        if (!cancelled) {
          setResonance(null);
          flashStatus(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled) setResonanceLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [snap, selectedDay]);

  // Opening from a context menu races autoFocus (menu unmount + click settle). Focus after paint.
  useEffect(() => {
    if (!nameDialog) return;
    const focusInput = () => {
      const el = nameInputRef.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      if (nameDialog.kind === 'category-rename' || nameDialog.kind === 'activity-rename') {
        el.select();
      }
    };
    const raf = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(focusInput);
    });
    const fallback = window.setTimeout(focusInput, 50);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(fallback);
    };
  }, [nameDialog]);

  const openNameDialog = (dialog: NameDialog) => {
    if (dialog.kind === 'category-rename') {
      const cat = snap?.catalogue.categories.find((c) => c.id === dialog.id);
      if (cat?.locked) {
        flashStatus('The Global category cannot be renamed.', 'warning');
        return;
      }
    }
    setActivityMenu(null);
    setCategoryMenu(null);
    setDayMenu(null);
    setCellMenu(null);
    setNameDialog(dialog);
    const initialTitle =
      dialog.kind === 'category-rename' || dialog.kind === 'activity-rename' ? dialog.title : '';
    const initialDescription =
      dialog.kind === 'activity-rename' ? (dialog.description ?? '') : '';
    const initialDomain =
      dialog.kind === 'activity-rename'
        ? dialog.domain && resonanceDomains.includes(dialog.domain)
          ? dialog.domain
          : ''
        : resonanceDomains[0] ?? '';
    setNameValue(initialTitle);
    setDescriptionValue(initialDescription);
    setDomainValue(initialDomain);
    setNameBaseline({
      title: initialTitle,
      description: initialDescription,
      domain: initialDomain,
    });
    setNameDirty(false);
  };

  const closeNameDialog = () => {
    setNameDialog(null);
    setNameValue('');
    setDescriptionValue('');
    setDomainValue('');
    setNameBaseline({ title: '', description: '', domain: '' });
    setNameDirty(false);
  };

  const markNameDirty = (title: string, description: string, domain: string) => {
    setNameDirty(
      title !== nameBaseline.title ||
        description !== nameBaseline.description ||
        domain !== nameBaseline.domain,
    );
  };

  const submitNameDialog = async () => {
    if (!nameDialog || !nameValue.trim()) {
      flashStatus('Enter a name.', 'warning');
      return;
    }
    setBusy(true);
    try {
      let next: DailyChecksSnapshotDto;
      if (nameDialog.kind === 'category-create') {
        next = await window.mmg.dailyChecks.upsertCategory({ title: nameValue });
      } else if (nameDialog.kind === 'category-rename') {
        next = await window.mmg.dailyChecks.upsertCategory({
          id: nameDialog.id,
          title: nameValue,
        });
      } else if (nameDialog.kind === 'activity-create') {
        next = await window.mmg.dailyChecks.upsertActivity({
          categoryId: nameDialog.categoryId,
          title: nameValue,
          description: descriptionValue,
          domain: domainValue || undefined,
        });
      } else {
        next = await window.mmg.dailyChecks.upsertActivity({
          categoryId: nameDialog.categoryId,
          id: nameDialog.id,
          title: nameValue,
          description: descriptionValue,
          domain: domainValue || undefined,
        });
      }
      setSnap(next);
      closeNameDialog();
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const deleteCategory = async (categoryId: string, title: string) => {
    const cat = snap?.catalogue.categories.find((c) => c.id === categoryId);
    if (cat?.locked) {
      flashStatus('The Global category cannot be deleted.', 'warning');
      return;
    }
    if (!window.confirm(`Delete category “${title}” and its activities?`)) return;
    setBusy(true);
    try {
      setSnap(await window.mmg.dailyChecks.deleteCategory(categoryId));
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const deleteActivity = async (categoryId: string, activityId: string, title: string) => {
    if (!window.confirm(`Delete activity “${title}”?`)) return;
    setBusy(true);
    try {
      setSnap(
        await window.mmg.dailyChecks.deleteActivity({
          categoryId,
          activityId,
        }),
      );
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const reorderActivities = async (
    categoryId: string,
    activityId: string,
    beforeActivityId: string,
  ) => {
    if (!snap || activityId === beforeActivityId) return;
    const cat = snap.catalogue.categories.find((c) => c.id === categoryId);
    if (!cat) return;
    const ids = cat.activities.map((a) => a.id);
    const from = ids.indexOf(activityId);
    const to = ids.indexOf(beforeActivityId);
    if (from < 0 || to < 0) return;
    const next = [...ids];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved!);
    setBusy(true);
    try {
      setSnap(
        await window.mmg.dailyChecks.reorderActivities({
          categoryId,
          orderedIds: next,
        }),
      );
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const moveCategory = async (categoryId: string, direction: -1 | 1) => {
    if (!snap) return;
    const ids = snap.catalogue.categories.map((c) => c.id);
    const from = ids.indexOf(categoryId);
    if (from < 0) return;
    const to = from + direction;
    if (to < 0 || to >= ids.length) return;
    const next = [...ids];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved!);
    setBusy(true);
    try {
      setSnap(await window.mmg.dailyChecks.reorderCategories({ orderedIds: next }));
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleCell = async (
    day: number,
    activityId: string,
    isFuture: boolean,
    categoryId?: string,
  ) => {
    if (!snap || isFuture || busy) return;
    setBusy(true);
    try {
      setSnap(
        await window.mmg.dailyChecks.toggle({
          month: snap.monthKey,
          day,
          activityId,
          categoryId: categoryId ?? snap.categoryId ?? undefined,
        }),
      );
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const openCategoryPage = async (categoryId: string) => {
    if (!snap || busy) return;
    setMode('pages');
    setBusy(true);
    try {
      setSnap(
        await window.mmg.dailyChecks.snapshot({
          month: snap.monthKey,
          categoryId,
        }),
      );
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const setDay = async (day: number, checked: boolean, categoryId?: string) => {
    if (!snap || busy) return;
    setBusy(true);
    try {
      setSnap(
        await window.mmg.dailyChecks.setDay({
          month: snap.monthKey,
          day,
          categoryId,
          checked,
        }),
      );
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const goMonth = async (dir: -1 | 1) => {
    if (!snap) return;
    const idx = snap.viewableMonths.indexOf(snap.monthKey);
    const next = snap.viewableMonths[idx + dir];
    if (!next) return;
    setBusy(true);
    try {
      const nextSnap = await window.mmg.dailyChecks.snapshot({
        month: next,
        categoryId: snap.categoryId ?? undefined,
      });
      setSnap(nextSnap);
      const today = nextSnap.days.find((d) => d.isToday && !d.isFuture);
      const fallback = [...nextSnap.days].reverse().find((d) => !d.isFuture);
      setSelectedDay(today?.day ?? fallback?.day ?? null);
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const onSplitPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const splitEl = splitRef.current;
    if (!splitEl) return;
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    setSplitDragging(true);
    const updateFromClientX = (clientX: number) => {
      const rect = splitEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const next = clampSplitListPercent(((clientX - rect.left) / rect.width) * 100);
      splitPercentRef.current = next;
      setSplitDragPercent(next);
    };
    updateFromClientX(e.clientX);
    const onMove = (ev: PointerEvent) => updateFromClientX(ev.clientX);
    const onUp = (ev: PointerEvent) => {
      handle.releasePointerCapture(ev.pointerId);
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      setDailyChecksView({ splitListPercent: splitPercentRef.current });
      setSplitDragPercent(null);
      setSplitDragging(false);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  };

  const openDayMenu = (e: ReactMouseEvent, day: number, isFuture: boolean) => {
    e.preventDefault();
    e.stopPropagation();
    if (isFuture) return;
    setDayMenu({ day, x: e.clientX, y: e.clientY });
  };

  const openActivityMenu = (e: ReactMouseEvent, act: DailyChecksActivityDto, categoryId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setActivityMenu({
      categoryId,
      activityId: act.id,
      title: act.title,
      description: act.description,
      domain: act.domain,
      x: e.clientX,
      y: e.clientY,
    });
  };

  const openCellMenu = (
    e: ReactMouseEvent,
    act: DailyChecksActivityDto,
    categoryId: string,
    day: number,
    note: string,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setActivityMenu(null);
    setCategoryMenu(null);
    setDayMenu(null);
    setCellMenu({
      day,
      activityId: act.id,
      activityTitle: act.title,
      categoryId,
      note,
      x: e.clientX,
      y: e.clientY,
    });
  };

  const assignActivityDomain = async (
    categoryId: string,
    activity: DailyChecksActivityDto,
    domain?: string,
  ) => {
    if (busy) return;
    setDomainMenu(null);
    setBusy(true);
    try {
      setSnap(
        await window.mmg.dailyChecks.upsertActivity({
          categoryId,
          id: activity.id,
          title: activity.title,
          description: activity.description,
          domain,
        }),
      );
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const openNoteDialog = (menu: CellMenu) => {
    setCellMenu(null);
    setNoteDialog({
      day: menu.day,
      activityId: menu.activityId,
      activityTitle: menu.activityTitle,
      categoryId: menu.categoryId,
    });
    setNoteValue(menu.note);
    setNoteBaseline(menu.note);
  };

  const closeNoteDialog = () => {
    setNoteDialog(null);
    setNoteValue('');
    setNoteBaseline('');
  };

  const saveNote = async () => {
    if (!noteDialog || !snap) return;
    setBusy(true);
    try {
      setSnap(
        await window.mmg.dailyChecks.setNote({
          month: snap.monthKey,
          day: noteDialog.day,
          activityId: noteDialog.activityId,
          note: noteValue,
          categoryId: viewMode === 'all' ? undefined : snap.categoryId ?? undefined,
        }),
      );
      closeNoteDialog();
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (!libraryRoot) {
    return (
      <div className="page">
        <PageTitle hint="Personal done-tracker for the active library.">Daily Checks</PageTitle>
        <p className="dash-empty">Open a library to use Daily Checks.</p>
      </div>
    );
  }

  const categories = snap?.catalogue.categories ?? [];
  const activities = snap?.activities ?? [];
  const isAll = viewMode === 'all';
  const gridCategories = isAll
    ? categories
    : categories.filter((c) => c.id === snap?.categoryId);
  const hasAnyActivities = gridCategories.some((c) => c.activities.length > 0);
  const showGrid = gridCategories.length > 0 && (isAll || hasAnyActivities);
  const selectedRow = snap?.days.find((row) => row.day === selectedDay);
  const globalActivities = categories.find((cat) => cat.locked)?.activities ?? [];
  const remainingGlobalActivities = selectedRow
    ? globalActivities
        .filter((act) => !selectedRow.checkedActivityIds.includes(act.id))
        .map((act) => ({
          id: act.id,
          title: act.title,
          description: act.description,
          mirrorCategoryId: act.mirrorCategoryId ?? undefined,
        }))
    : [];

  const renderScoreCell = (pct: number | null, titleOverride?: string) => (
    <td
      className="daily-checks-score"
      title={
        titleOverride ?? (pct == null || pct === 0 ? undefined : formatPctLabel(pct))
      }
      style={pct != null && pct > 0 ? scoreCellStyle(pct, scoreGreenAtPct) : undefined}
    />
  );

  const renderActivityHead = (cat: DailyChecksCategoryDto, act: DailyChecksActivityDto) => {
    const dragging = dragActivity?.activityId === act.id;
    const dropTarget =
      dropTargetId === act.id &&
      dragActivity != null &&
      dragActivity.categoryId === cat.id &&
      dragActivity.activityId !== act.id;
    const isMirror = Boolean(act.mirrorCategoryId);
    return (
      <th
        key={act.id}
        className={[
          'daily-checks-act-head',
          hoverActivityId === act.id ? 'is-col-hover' : '',
          dragging ? 'is-dragging' : '',
          dropTarget ? 'is-drop-target' : '',
          isMirror ? 'is-mirror' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        title={activityTooltip(act)}
        draggable={!busy}
        onMouseEnter={() => setHoverActivityId(act.id)}
        onDoubleClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (busy) return;
          if (act.mirrorCategoryId) {
            void openCategoryPage(act.mirrorCategoryId);
            return;
          }
          openNameDialog({
            kind: 'activity-rename',
            categoryId: cat.id,
            id: act.id,
            title: act.title,
            description: act.description,
            domain: act.domain,
          });
        }}
        onContextMenu={(e) => openActivityMenu(e, act, cat.id)}
        onDragStart={(e: DragEvent) => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', act.id);
          setDragActivity({ categoryId: cat.id, activityId: act.id });
          setDropTargetId(null);
        }}
        onDragEnd={() => {
          setDragActivity(null);
          setDropTargetId(null);
        }}
        onDragOver={(e: DragEvent) => {
          if (!dragActivity || dragActivity.categoryId !== cat.id) return;
          if (dragActivity.activityId === act.id) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (dropTargetId !== act.id) setDropTargetId(act.id);
        }}
        onDragLeave={() => {
          if (dropTargetId === act.id) setDropTargetId(null);
        }}
        onDrop={(e: DragEvent) => {
          e.preventDefault();
          const from = dragActivity;
          setDragActivity(null);
          setDropTargetId(null);
          if (!from || from.categoryId !== cat.id || from.activityId === act.id) return;
          void reorderActivities(cat.id, from.activityId, act.id);
        }}
      >
        <div className="daily-checks-act-head-inner">
          <span className="daily-checks-act-title">{act.title}</span>
        </div>
      </th>
    );
  };

  const renderActivityCells = (
    cat: DailyChecksCategoryDto,
    row: DailyChecksSnapshotDto['days'][number],
  ) => {
    if (cat.activities.length === 0) {
      return (
        <td key={`${cat.id}-empty`} className="daily-checks-cell is-empty-cat">
          —
        </td>
      );
    }
    return (
      <>
        {cat.activities.map((act) => {
          const checked = row.checkedActivityIds.includes(act.id);
          const colHover = hoverActivityId === act.id;
          const note = row.notes[act.id] ?? '';
          const isMirror = Boolean(act.mirrorCategoryId);
          const tooltip = note ? `${act.title}: ${note}` : activityTooltip(act);
          const clickKey = `${snap?.monthKey ?? ''}:${row.day}:${act.id}`;
          return (
            <td
              key={act.id}
              className={[
                'daily-checks-cell',
                checked ? 'is-checked' : '',
                colHover ? 'is-col-hover' : '',
                row.isFuture ? 'is-locked' : '',
                note ? 'has-note' : '',
                isMirror ? 'is-mirror' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              title={tooltip}
              onMouseEnter={() => {
                setHoverDay(row.day);
                setHoverActivityId(act.id);
              }}
              onContextMenu={(e) => {
                if (row.isFuture) return;
                openCellMenu(e, act, cat.id, row.day, note);
              }}
              onDoubleClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const timer = cellClickTimersRef.current.get(clickKey);
                if (timer != null) window.clearTimeout(timer);
                cellClickTimersRef.current.delete(clickKey);
                if (row.isFuture || busy) return;
                openNoteDialog({
                  day: row.day,
                  activityId: act.id,
                  activityTitle: act.title,
                  categoryId: cat.id,
                  note,
                  x: e.clientX,
                  y: e.clientY,
                });
              }}
            >
              <button
                type="button"
                className="daily-checks-toggle"
                disabled={row.isFuture || busy}
                aria-pressed={checked}
                aria-readonly={isMirror || undefined}
                aria-label={
                  isMirror
                    ? `${act.title} on day ${row.day} (auto)`
                    : `${act.title} on day ${row.day}${checked ? ' done' : ''}`
                }
                onClick={() => {
                  if (isMirror) return;
                  const existing = cellClickTimersRef.current.get(clickKey);
                  if (existing != null) window.clearTimeout(existing);
                  const timer = window.setTimeout(() => {
                    cellClickTimersRef.current.delete(clickKey);
                    void toggleCell(row.day, act.id, row.isFuture, cat.id);
                  }, 220);
                  cellClickTimersRef.current.set(clickKey, timer);
                }}
              >
                {checked ? <Check size={14} strokeWidth={2.5} /> : null}
              </button>
            </td>
          );
        })}
        {renderScoreCell(categoryScorePct(cat.activities, row.checkedActivityIds, row.isFuture))}
      </>
    );
  };

  const renderPriorAverageRow = () => {
    const prevKey = snap ? previousMonthKey(snap.monthKey) : null;
    const label = prevKey ? shortMonthName(prevKey) : '—';
    const dayCount = priorAvg?.dayCount ?? 0;
    const rate = (activityId: string) => priorAvg?.rates[activityId] ?? 0;
    return (
      <tr className="is-prior" onMouseEnter={() => setHoverDay(null)}>
        <th
          colSpan={2}
          scope="row"
          className="daily-checks-prior-label"
          title={
            dayCount > 0
              ? `${label} average across all ${dayCount} days. Blank means 0%.`
              : 'No previous month data yet'
          }
        >
          {label}
        </th>
        {gridCategories.map((cat) => {
          if (cat.activities.length === 0) {
            return (
              <td key={`${cat.id}-empty`} className="daily-checks-cell is-empty-cat">
                —
              </td>
            );
          }
          const scorePct =
            dayCount === 0
              ? null
              : cat.activities.reduce((sum, act) => sum + rate(act.id), 0) / cat.activities.length;
          return (
            <Fragment key={cat.id}>
              {cat.activities.map((act) => {
                const pct = rate(act.id);
                return (
                  <td
                    key={act.id}
                    className={[
                      'daily-checks-cell',
                      'daily-checks-prior-cell',
                      hoverActivityId === act.id ? 'is-col-hover' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    title={
                      pct > 0
                        ? `${activityTooltip(act)} — ${formatPctLabel(pct)} in ${label}`
                        : undefined
                    }
                    style={pct > 0 ? scoreCellStyle(pct, scoreGreenAtPct) : undefined}
                    onMouseEnter={() => {
                      setHoverDay(null);
                      setHoverActivityId(act.id);
                    }}
                  />
                );
              })}
              {renderScoreCell(
                scorePct,
                scorePct != null && scorePct > 0
                  ? `Score — ${formatPctLabel(scorePct)} in ${label}`
                  : undefined,
              )}
            </Fragment>
          );
        })}
      </tr>
    );
  };

  return (
    <div className="page daily-checks-page">
      <div className="daily-checks-header">
        <PageTitle hint="Global is the top tracker. Daily Score counts Global only; category-named Global activities auto-tick from their panels.">
          Daily Checks
        </PageTitle>
        <div className="toolbar daily-checks-month-nav">
          <button
            type="button"
            className="btn icon"
            disabled={!snap?.canGoPrev || busy}
            title="Previous month with data"
            aria-label="Previous month"
            onClick={() => void goMonth(-1)}
          >
            <ChevronLeft size={16} />
          </button>
          <strong className="daily-checks-month-label">{snap ? monthLabel(snap.monthKey) : '…'}</strong>
          <button
            type="button"
            className="btn icon"
            disabled={!snap?.canGoNext || busy}
            title="Next month"
            aria-label="Next month"
            onClick={() => void goMonth(1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div className="toolbar daily-checks-cat-bar">
        {!isAll ? (
          <div className="daily-checks-cat-tabs" role="tablist" aria-label="Categories">
            {categories.length === 0 ? (
              <span className="topbar-meta">No categories yet</span>
            ) : (
              categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={cat.id === snap?.categoryId}
                  className={`btn${cat.id === snap?.categoryId ? ' primary' : ''}`}
                  disabled={busy}
                  onClick={() => {
                    void (async () => {
                      setBusy(true);
                      try {
                        setSnap(
                          await window.mmg.dailyChecks.snapshot({
                            month: snap?.monthKey,
                            categoryId: cat.id,
                          }),
                        );
                      } catch (err) {
                        flashStatus(err instanceof Error ? err.message : String(err));
                      } finally {
                        setBusy(false);
                      }
                    })();
                  }}
                >
                  {cat.title}
                </button>
              ))
            )}
          </div>
        ) : null}

        <div className="toolbar daily-checks-cat-actions" style={{ marginBottom: 0 }}>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => openNameDialog({ kind: 'category-create' })}
          >
            <Plus size={14} /> Category
          </button>
          {!isAll && snap?.categoryId ? (
            <>
              {(() => {
                const selectedCat = categories.find((c) => c.id === snap.categoryId);
                const locked = Boolean(selectedCat?.locked);
                return (
                  <>
                    <button
                      type="button"
                      className="btn icon"
                      title={locked ? 'Global cannot be renamed' : 'Rename category'}
                      aria-label="Rename category"
                      disabled={busy || locked}
                      onClick={() => {
                        if (!selectedCat || selectedCat.locked) return;
                        openNameDialog({
                          kind: 'category-rename',
                          id: selectedCat.id,
                          title: selectedCat.title,
                        });
                      }}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn icon"
                      title={locked ? 'Global cannot be deleted' : 'Delete category'}
                      aria-label="Delete category"
                      disabled={busy || locked}
                      onClick={() => {
                        if (!selectedCat || selectedCat.locked) return;
                        void deleteCategory(selectedCat.id, selectedCat.title);
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </>
                );
              })()}
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() =>
                  openNameDialog({ kind: 'activity-create', categoryId: snap.categoryId! })
                }
              >
                <Plus size={14} /> Activity
              </button>
            </>
          ) : null}
          <button
            type="button"
            className="btn icon"
            disabled={busy || !snap}
            title="Generate report for this month"
            aria-label="Generate report for this month"
            onClick={() => {
              if (!snap || !hasMmg()) return;
              void (async () => {
                setBusy(true);
                try {
                  const request = {
                    kind: 'daily-checks-monthly' as const,
                    month: snap.monthKey,
                  };
                  const result = await window.mmg.reports.generate(request);
                  const saved = await window.mmg.reports.save(request);
                  if (saved.ok) {
                    flashStatus(`Saved to library: ${saved.path}`, 'success');
                  } else {
                    flashStatus(saved.message ?? 'Save failed', 'error');
                  }
                  navigate('/reports', {
                    state: {
                      kind: 'daily-checks-monthly' as const,
                      month: snap.monthKey,
                      markdown: result.markdown,
                      savedPath: saved.path,
                    },
                  });
                } catch (err) {
                  flashStatus(err instanceof Error ? err.message : String(err));
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            <FileText size={14} />
          </button>
          <button
            type="button"
            className="btn icon"
            disabled={busy}
            title={isAll ? 'Switch to pages (one category)' : 'Switch to all categories'}
            aria-label={isAll ? 'Switch to pages (one category)' : 'Switch to all categories'}
            aria-pressed={isAll}
            onClick={() => setMode(isAll ? 'pages' : 'all')}
          >
            {isAll ? <LayoutGrid size={14} /> : <Columns2 size={14} />}
          </button>
        </div>
      </div>

      {categories.length === 0 ? (
        <p className="dash-empty">Add a category to start tracking.</p>
      ) : !isAll && activities.length === 0 ? (
        <p className="dash-empty">Add activities for this category to build the month grid.</p>
      ) : showGrid && snap ? (
        <div
          ref={splitRef}
          className={`daily-checks-split${splitDragging ? ' is-resizing' : ''}`}
          style={{
            gridTemplateColumns: `minmax(280px, ${splitListPercent}%) 16px minmax(240px, 1fr)`,
          }}
        >
          <section className="daily-checks-split-main" aria-label="Daily Checks grid">
            <div className="daily-checks-scroll">
              <table
                className={`daily-checks-grid${isAll ? ' is-all-mode' : ''}`}
                style={
                  {
                    '--daily-checks-act-font-size': `${activityFontPx}px`,
                    '--daily-checks-act-head-h': `${actHeadRowH}px`,
                  } as CSSProperties
                }
                onMouseLeave={() => {
                  setHoverDay(null);
                  setHoverActivityId(null);
                  setHoverCategoryId(null);
                }}
              >
                <colgroup>
                  <col className="daily-checks-col-weekday" />
                  <col className="daily-checks-col-daynum" />
                  {gridCategories.flatMap((cat) =>
                    cat.activities.length === 0
                      ? [
                          <col
                            key={`${cat.id}-empty`}
                            className="daily-checks-col-empty-cat"
                            style={{
                              // Title + reserved space for hover reorder arrows.
                              width: `calc(${Math.max(cat.title.trim().length, 4)}ch + 4.5rem)`,
                            }}
                          />,
                        ]
                      : [
                          ...cat.activities.map((act) => (
                            <col key={act.id} className="daily-checks-col-act" />
                          )),
                          <col key={`${cat.id}-score`} className="daily-checks-col-score" />,
                        ],
                  )}
                </colgroup>
                <thead>
                  {isAll ? (
                    <tr className="daily-checks-cat-row">
                      <th className="daily-checks-corner daily-checks-date-head" colSpan={2}>
                        Date
                      </th>
                      {gridCategories.map((cat, catIndex) => {
                        const locked = Boolean(cat.locked);
                        const isEmptyPanel = cat.activities.length === 0;
                        const showReorder =
                          !locked && hoverCategoryId === cat.id && gridCategories.length > 1;
                        // Global is pinned first — never swap into its slot.
                        const canLeft =
                          catIndex > 0 && !gridCategories[catIndex - 1]?.locked;
                        const canRight = catIndex < gridCategories.length - 1;
                        return (
                          <th
                            key={cat.id}
                            className={[
                              'daily-checks-cat-band',
                              locked ? 'is-locked-cat' : '',
                              isEmptyPanel ? 'is-empty-panel' : '',
                            ]
                              .filter(Boolean)
                              .join(' ')}
                            colSpan={categoryColSpan(cat)}
                            title={
                              locked
                                ? `${cat.title} — reserved top tracker`
                                : `${cat.title} — right-click to manage`
                            }
                            onMouseEnter={() => setHoverCategoryId(cat.id)}
                            onMouseLeave={() =>
                              setHoverCategoryId((cur) => (cur === cat.id ? null : cur))
                            }
                            onContextMenu={(e: ReactMouseEvent) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setCategoryMenu({
                                categoryId: cat.id,
                                title: cat.title,
                                x: e.clientX,
                                y: e.clientY,
                              });
                            }}
                          >
                            <div className="daily-checks-cat-band-inner">
                              {!locked ? (
                                <button
                                  type="button"
                                  className={`daily-checks-cat-move${showReorder && canLeft ? ' is-visible' : ''}`}
                                  aria-label={`Move ${cat.title} left`}
                                  disabled={busy || !canLeft}
                                  tabIndex={showReorder && canLeft ? 0 : -1}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void moveCategory(cat.id, -1);
                                  }}
                                >
                                  <ChevronLeft size={14} />
                                </button>
                              ) : null}
                              <span className="daily-checks-cat-band-title">{cat.title}</span>
                              {!locked ? (
                                <button
                                  type="button"
                                  className={`daily-checks-cat-move${showReorder && canRight ? ' is-visible' : ''}`}
                                  aria-label={`Move ${cat.title} right`}
                                  disabled={busy || !canRight}
                                  tabIndex={showReorder && canRight ? 0 : -1}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void moveCategory(cat.id, 1);
                                  }}
                                >
                                  <ChevronRight size={14} />
                                </button>
                              ) : null}
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  ) : null}
                  <tr ref={actHeadRowRef}>
                    <th
                      className={`daily-checks-corner${isAll ? ' daily-checks-month-corner' : ''}`}
                      colSpan={2}
                    >
                      {monthLabel(snap.monthKey)}
                    </th>
                    {gridCategories.map((cat) =>
                      cat.activities.length === 0 ? (
                        <th key={`${cat.id}-empty`} className="daily-checks-act-head is-empty-cat">
                          —
                        </th>
                      ) : (
                        <Fragment key={cat.id}>
                          {cat.activities.map((act) => renderActivityHead(cat, act))}
                          <th className="daily-checks-score-head">Score</th>
                        </Fragment>
                      ),
                    )}
                  </tr>
                  <tr className="daily-checks-domain-row">
                    <th className="daily-checks-corner daily-checks-domain-corner" colSpan={2}>
                      Balance
                    </th>
                    {gridCategories.map((cat) =>
                      cat.activities.length === 0 ? (
                        <th
                          key={`${cat.id}-empty`}
                          className="daily-checks-domain-head is-empty-cat"
                        />
                      ) : (
                        <Fragment key={cat.id}>
                          {cat.activities.map((act) => (
                            <th
                              key={act.id}
                              className={[
                                'daily-checks-domain-head',
                                hoverActivityId === act.id ? 'is-col-hover' : '',
                                act.mirrorCategoryId ? 'is-mirror' : '',
                              ]
                                .filter(Boolean)
                                .join(' ')}
                              title={
                                act.domain?.trim()
                                  ? `${act.title} — Balance: ${act.domain.trim()} · right-click to change`
                                  : `${act.title} — no Balance category · right-click to set`
                              }
                              onMouseEnter={() => setHoverActivityId(act.id)}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setActivityMenu(null);
                                setCategoryMenu(null);
                                setDayMenu(null);
                                setCellMenu(null);
                                setDomainMenu({
                                  categoryId: cat.id,
                                  activity: act,
                                  x: e.clientX,
                                  y: e.clientY,
                                });
                              }}
                            >
                              {act.domain?.trim() ? (
                                <BalanceIcon
                                  iconKey={
                                    resonanceDomainIcons[
                                      act.domain.trim().toLowerCase()
                                    ]
                                  }
                                  size={14}
                                />
                              ) : null}
                            </th>
                          ))}
                          <th className="daily-checks-domain-head daily-checks-domain-score" />
                        </Fragment>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {renderPriorAverageRow()}
                  {snap.days.map((row) => {
                    const rowHover = hoverDay === row.day;
                    const rowSelected = selectedDay === row.day;
                    return (
                      <tr
                        key={row.day}
                        className={[
                          row.isToday ? 'is-today' : '',
                          row.isFuture ? 'is-future' : '',
                          rowHover ? 'is-row-hover' : '',
                          rowSelected ? 'is-selected' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onMouseEnter={() => setHoverDay(row.day)}
                        onClick={() => {
                          if (row.isFuture) return;
                          setSelectedDay(row.day);
                        }}
                      >
                        <th
                          scope="row"
                          className="daily-checks-weekday"
                          title={row.isFuture ? undefined : 'Right-click to select or deselect all'}
                          onContextMenu={(e) => openDayMenu(e, row.day, row.isFuture)}
                        >
                          {weekdayShort(snap.monthKey, row.day)}
                        </th>
                        <th
                          scope="row"
                          className="daily-checks-daynum"
                          title={row.isFuture ? undefined : 'Right-click to select or deselect all'}
                          onContextMenu={(e) => openDayMenu(e, row.day, row.isFuture)}
                        >
                          {row.day}
                        </th>
                        {gridCategories.map((cat) => (
                          <Fragment key={cat.id}>{renderActivityCells(cat, row)}</Fragment>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <div
            className="daily-checks-split-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Daily Checks and Resonance"
            aria-valuemin={SPLIT_LIST_MIN}
            aria-valuemax={SPLIT_LIST_MAX}
            aria-valuenow={Math.round(splitListPercent)}
            tabIndex={0}
            onPointerDown={onSplitPointerDown}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              e.preventDefault();
              const delta = e.key === 'ArrowLeft' ? -2 : 2;
              const next = clampSplitListPercent(splitPercentRef.current + delta);
              splitPercentRef.current = next;
              setDailyChecksView({ splitListPercent: next });
            }}
          />

          <aside className="panel panel-titled daily-checks-resonance-pane" aria-label="Resonance Summary">
            <div className="panel-titlebar">
              <h3>
                {resonance
                  ? `Resonance · ${resonance.dayLabel}`
                  : selectedDay != null
                    ? `Resonance · Day ${selectedDay}`
                    : 'Resonance Summary'}
              </h3>
            </div>
            <div className="panel-titled-body">
              <ResonancePanel
                resonance={resonance}
                loading={resonanceLoading}
                scoreGreenAtPct={scoreGreenAtPct}
                remainingActivities={remainingGlobalActivities}
                remainingActionsDisabled={busy}
                onRemainingActivityClick={(activity) => {
                  if (activity.mirrorCategoryId) {
                    void openCategoryPage(activity.mirrorCategoryId);
                    return;
                  }
                  if (selectedDay != null) {
                    void toggleCell(selectedDay, activity.id, false);
                  }
                }}
              />
            </div>
          </aside>
        </div>
      ) : (
        <p className="dash-empty">Add activities to build the month grid.</p>
      )}

      {domainMenu ? (
        <div
          className="daily-checks-ctx daily-checks-domain-menu"
          style={{ left: domainMenu.x, top: domainMenu.y }}
          role="menu"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div className="daily-checks-ctx-label">
            Balance · {domainMenu.activity.title}
          </div>
          {resonanceDomains.map((domain) => {
            const selected =
              domainMenu.activity.domain?.trim().toLowerCase() ===
              domain.toLowerCase();
            return (
              <button
                key={domain}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                className={`daily-checks-ctx-item daily-checks-domain-menu-item${
                  selected ? ' is-selected' : ''
                }`}
                onClick={() =>
                  void assignActivityDomain(
                    domainMenu.categoryId,
                    domainMenu.activity,
                    domain,
                  )
                }
              >
                <BalanceIcon
                  iconKey={resonanceDomainIcons[domain.toLowerCase()]}
                  size={15}
                />
                <span>{domain}</span>
                {selected ? <Check size={13} /> : null}
              </button>
            );
          })}
          <button
            type="button"
            role="menuitemradio"
            aria-checked={!domainMenu.activity.domain?.trim()}
            className={`daily-checks-ctx-item daily-checks-domain-menu-item${
              !domainMenu.activity.domain?.trim() ? ' is-selected' : ''
            }`}
            onClick={() =>
              void assignActivityDomain(
                domainMenu.categoryId,
                domainMenu.activity,
                undefined,
              )
            }
          >
            <BalanceIcon iconKey="CircleDot" size={15} />
            <span>No Balance category</span>
            {!domainMenu.activity.domain?.trim() ? <Check size={13} /> : null}
          </button>
        </div>
      ) : null}

      {activityMenu ? (
        <div
          className="daily-checks-ctx"
          style={{ left: activityMenu.x, top: activityMenu.y }}
          role="menu"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          <button
            type="button"
            role="menuitem"
            className="daily-checks-ctx-item"
            onClick={() => {
              const categoryId = activityMenu.categoryId;
              setActivityMenu(null);
              window.setTimeout(
                () => openNameDialog({ kind: 'activity-create', categoryId }),
                0,
              );
            }}
          >
            Add activity…
          </button>
          <button
            type="button"
            role="menuitem"
            className="daily-checks-ctx-item"
            onClick={() => {
              const { categoryId, activityId, title, description, domain } = activityMenu;
              setActivityMenu(null);
              window.setTimeout(
                () =>
                  openNameDialog({
                    kind: 'activity-rename',
                    categoryId,
                    id: activityId,
                    title,
                    description,
                    domain,
                  }),
                0,
              );
            }}
          >
            Edit…
          </button>
          <button
            type="button"
            role="menuitem"
            className="daily-checks-ctx-item is-danger"
            onClick={() => {
              const { categoryId, activityId, title } = activityMenu;
              setActivityMenu(null);
              void deleteActivity(categoryId, activityId, title);
            }}
          >
            Delete…
          </button>
        </div>
      ) : null}

      {categoryMenu ? (
        <div
          className="daily-checks-ctx"
          style={{ left: categoryMenu.x, top: categoryMenu.y }}
          role="menu"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          <button
            type="button"
            role="menuitem"
            className="daily-checks-ctx-item"
            onClick={() => {
              const categoryId = categoryMenu.categoryId;
              setCategoryMenu(null);
              window.setTimeout(
                () => openNameDialog({ kind: 'activity-create', categoryId }),
                0,
              );
            }}
          >
            Add activity…
          </button>
          {(() => {
            const locked = Boolean(
              categories.find((c) => c.id === categoryMenu.categoryId)?.locked,
            );
            if (locked) return null;
            return (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="daily-checks-ctx-item"
                  onClick={() => {
                    const { categoryId, title } = categoryMenu;
                    setCategoryMenu(null);
                    window.setTimeout(
                      () => openNameDialog({ kind: 'category-rename', id: categoryId, title }),
                      0,
                    );
                  }}
                >
                  Rename category…
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="daily-checks-ctx-item is-danger"
                  onClick={() => {
                    const { categoryId, title } = categoryMenu;
                    setCategoryMenu(null);
                    void deleteCategory(categoryId, title);
                  }}
                >
                  Delete category…
                </button>
              </>
            );
          })()}
        </div>
      ) : null}

      {dayMenu ? (
        <div
          className="daily-checks-ctx"
          style={{ left: dayMenu.x, top: dayMenu.y }}
          role="menu"
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          <button
            type="button"
            role="menuitem"
            className="daily-checks-ctx-item"
            onClick={() => {
              const { day } = dayMenu;
              setDayMenu(null);
              void setDay(day, true, isAll ? undefined : snap?.categoryId ?? undefined);
            }}
          >
            Select All
          </button>
          <button
            type="button"
            role="menuitem"
            className="daily-checks-ctx-item"
            onClick={() => {
              const { day } = dayMenu;
              setDayMenu(null);
              void setDay(day, false, isAll ? undefined : snap?.categoryId ?? undefined);
            }}
          >
            Deselect All
          </button>
        </div>
      ) : null}

      {cellMenu ? (
        <div
          className="daily-checks-ctx"
          style={{ left: cellMenu.x, top: cellMenu.y }}
          role="menu"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          <button
            type="button"
            role="menuitem"
            className="daily-checks-ctx-item"
            onClick={() => {
              const menu = cellMenu;
              setCellMenu(null);
              window.setTimeout(() => openNoteDialog(menu), 0);
            }}
          >
            {cellMenu.note ? 'Edit description…' : 'Add description…'}
          </button>
          {cellMenu.note ? (
            <button
              type="button"
              role="menuitem"
              className="daily-checks-ctx-item is-danger"
              onClick={() => {
                const menu = cellMenu;
                setCellMenu(null);
                if (!snap) return;
                setBusy(true);
                window.mmg.dailyChecks
                  .setNote({
                    month: snap.monthKey,
                    day: menu.day,
                    activityId: menu.activityId,
                    note: '',
                    categoryId: viewMode === 'all' ? undefined : snap.categoryId ?? undefined,
                  })
                  .then(setSnap)
                  .catch((err: unknown) =>
                    flashStatus(err instanceof Error ? err.message : String(err)),
                  )
                  .finally(() => setBusy(false));
              }}
            >
              Remove description
            </button>
          ) : null}
        </div>
      ) : null}

      {noteDialog ? (
        <ModalBackdrop
          onClose={closeNoteDialog}
          allowBackdropDismiss={noteValue === noteBaseline}
          onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
        >
          <form
            className="modal-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Tick description"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              void saveNote();
            }}
          >
            <h3 style={{ marginTop: 0 }}>
              {noteDialog.activityTitle} · {monthLabel(snap?.monthKey ?? '')} {noteDialog.day}
            </h3>
            <label className="form-field">
              <span>Description</span>
              <textarea
                rows={3}
                autoFocus
                value={noteValue}
                placeholder="e.g. what you cooked, where you walked…"
                onChange={(e) => setNoteValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    void saveNote();
                  }
                }}
              />
            </label>
            <div className="toolbar" style={{ marginTop: 12, marginBottom: 0 }}>
              <button type="submit" className="btn primary" disabled={busy}>
                Save
              </button>
              <button type="button" className="btn" onClick={closeNoteDialog}>
                Cancel
              </button>
            </div>
          </form>
        </ModalBackdrop>
      ) : null}

      {nameDialog ? (
        <ModalBackdrop
          onClose={closeNameDialog}
          allowBackdropDismiss={!nameDirty}
          onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
        >
          <form
            className="modal-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Name"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              void submitNameDialog();
            }}
          >
            <h3 style={{ marginTop: 0 }}>
              {nameDialog.kind === 'category-create'
                ? 'New category'
                : nameDialog.kind === 'category-rename'
                  ? 'Rename category'
                  : nameDialog.kind === 'activity-create'
                    ? `New Activity in ${
                        categories.find((c) => c.id === nameDialog.categoryId)?.title ?? 'category'
                      }`
                    : 'Edit activity'}
            </h3>
            <label className="form-field">
              <span>Name</span>
              <input
                ref={nameInputRef}
                value={nameValue}
                onChange={(e) => {
                  const next = e.target.value;
                  setNameValue(next);
                  markNameDirty(next, descriptionValue, domainValue);
                }}
              />
            </label>
            {nameDialog.kind === 'activity-create' || nameDialog.kind === 'activity-rename' ? (
              <>
                <label className="form-field" style={{ marginTop: 10 }}>
                  <span>Balance category</span>
                  <select
                    value={domainValue}
                    onChange={(e) => {
                      const next = e.target.value;
                      setDomainValue(next);
                      markNameDirty(nameValue, descriptionValue, next);
                    }}
                  >
                    <option value="">— None —</option>
                    {resonanceDomains.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="form-field" style={{ marginTop: 10 }}>
                  <span>Description</span>
                  <textarea
                    rows={3}
                    value={descriptionValue}
                    placeholder="Shown as tooltip on the activity column"
                    onChange={(e) => {
                      const next = e.target.value;
                      setDescriptionValue(next);
                      markNameDirty(nameValue, next, domainValue);
                    }}
                  />
                </label>
              </>
            ) : null}
            <div className="toolbar" style={{ marginTop: 12, marginBottom: 0 }}>
              <button type="submit" className="btn primary" disabled={busy}>
                Save
              </button>
              <button type="button" className="btn" onClick={closeNameDialog}>
                Cancel
              </button>
            </div>
          </form>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}
