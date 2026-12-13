import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { subscribeDataChanged } from '../mmg/api';

type DeskEmployee = {
  id: string;
  name?: string;
  title?: string;
  positionId?: string;
  unitId?: string;
  status?: string;
};

type DeskPosition = {
  id: string;
  title?: string;
};

type DeskUnit = {
  id: string;
  status?: string;
};

type DeskTask = {
  id: string;
  title: string;
  status?: string;
  assignment?: {
    assigneeEmployeeId?: string;
    lifecycle?: string;
    blockedReason?: string;
  };
};

type DeskPresence = {
  employeeId: string;
  presence?: string;
  note?: string;
};

type DeskPayload = {
  snapshot?: {
    units?: DeskUnit[];
    positions?: DeskPosition[];
    employees?: DeskEmployee[];
    tasks?: DeskTask[];
  };
  presence?: DeskPresence[];
  engineering?: {
    running?: string[];
    queued?: string[];
  };
};

type ChipSeverity = 'danger' | 'review' | 'working' | 'queued';

type WorkforceChip = {
  employeeId: string;
  shortName: string;
  statusLabel: string;
  severity: ChipSeverity;
  priority: number;
  tooltip: string;
};

const CLOSED_TASK_STATUSES = new Set(['completed', 'cancelled', 'canceled', 'archived', 'rejected', 'done']);
const CLOSED_LIFECYCLES = new Set(['completed', 'canceled']);

function shortStaffName(emp: DeskEmployee, positionTitle?: string): string {
  const name = emp.name?.trim();
  if (name) return name;
  const title = (emp.title?.trim() || positionTitle?.trim() || 'Staff');
  if (/^software engineer$/i.test(title)) return 'Softeng';
  if (/^chief of staff$/i.test(title)) return 'CoS';
  if (/^quality assurance/i.test(title)) return 'QA';
  if (/^audience review analyst$/i.test(title)) return 'Review Analyst';
  return title;
}

function buildWorkforceChips(desk: DeskPayload | null | undefined): WorkforceChip[] {
  const snap = desk?.snapshot;
  if (!snap) return [];
  const units = snap.units ?? [];
  const positions = snap.positions ?? [];
  const employees = snap.employees ?? [];
  const tasks = snap.tasks ?? [];
  const presenceList = desk?.presence ?? [];
  const runningIds = new Set(desk?.engineering?.running ?? []);
  const queuedIds = new Set(desk?.engineering?.queued ?? []);

  const activeUnitIds = new Set(units.filter((u) => u.status !== 'inactive').map((u) => u.id));
  const posById = new Map(positions.map((p) => [p.id, p.title ?? '']));
  const presenceByEmp = new Map(presenceList.map((p) => [p.employeeId, p]));

  const chips: WorkforceChip[] = [];

  for (const emp of employees) {
    if (emp.status !== 'active') continue;
    if (emp.unitId && activeUnitIds.size > 0 && !activeUnitIds.has(emp.unitId)) continue;

    const posTitle = emp.positionId ? posById.get(emp.positionId) : undefined;
    const shortName = shortStaffName(emp, posTitle);
    const fullName = emp.name?.trim()
      ? `${emp.name.trim()} · ${emp.title?.trim() || posTitle || ''}`.replace(/\s*·\s*$/, '')
      : (emp.title?.trim() || posTitle || 'Staff');

    const openTasks = tasks.filter(
      (t) =>
        t.assignment?.assigneeEmployeeId === emp.id &&
        !CLOSED_TASK_STATUSES.has(t.status ?? '') &&
        !CLOSED_LIFECYCLES.has(t.assignment?.lifecycle ?? ''),
    );

    const pres = presenceByEmp.get(emp.id);
    const presState = pres?.presence ?? 'idle';

    const blockedTasks = openTasks.filter(
      (t) => t.assignment?.lifecycle === 'blocked' || t.assignment?.lifecycle === 'failed',
    );
    const reviewTasks = openTasks.filter((t) => t.assignment?.lifecycle === 'awaiting_review');
    const runningTasks = openTasks.filter(
      (t) => runningIds.has(t.id) || t.assignment?.lifecycle === 'in_progress',
    );
    const queuedCount = openTasks.filter((t) => queuedIds.has(t.id)).length;

    let severity: ChipSeverity | null = null;
    let statusLabel = '';
    let priority = 99;

    if (blockedTasks.length > 0 || presState === 'blocked') {
      severity = 'danger';
      const failedOnly = blockedTasks.length > 0 && blockedTasks.every((t) => t.assignment?.lifecycle === 'failed');
      statusLabel = failedOnly ? 'Failed' : 'Blocked';
      if (blockedTasks.length > 1) statusLabel += ` (${blockedTasks.length})`;
      priority = 0;
    } else if (reviewTasks.length > 0 || presState === 'awaiting_review') {
      severity = 'review';
      statusLabel = reviewTasks.length > 1 ? `Review (${reviewTasks.length})` : 'Review';
      priority = 1;
    } else if (runningTasks.length > 0 || presState === 'working') {
      severity = 'working';
      statusLabel = openTasks.length > 1 ? `Working · ${openTasks.length}` : 'Working';
      priority = 2;
    } else if (openTasks.length > 0) {
      severity = 'queued';
      const count = Math.max(openTasks.length, queuedCount);
      statusLabel = `${count} queued`;
      priority = 3;
    }

    if (!severity) continue;

    const topTask = blockedTasks[0] ?? reviewTasks[0] ?? runningTasks[0] ?? openTasks[0];
    const tooltipLines = [
      `${fullName} — ${statusLabel}`,
      topTask ? `Current: ${topTask.title}` : pres?.note || '',
      openTasks.length > 1 ? `${openTasks.length} open assignments` : '',
      'Click to open in Workforce',
    ].filter(Boolean);

    chips.push({
      employeeId: emp.id,
      shortName,
      statusLabel,
      severity,
      priority,
      tooltip: tooltipLines.join('\n'),
    });
  }

  chips.sort((a, b) => a.priority - b.priority || a.shortName.localeCompare(b.shortName));
  return chips;
}

export function WorkforceTopbarStrip({ libraryId }: { libraryId?: string }) {
  const navigate = useNavigate();
  const [chips, setChips] = useState<WorkforceChip[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!libraryId) {
      setChips([]);
      setLoaded(false);
      return;
    }
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const refresh = async () => {
      const api = typeof window !== 'undefined' ? window.mmg?.workforce : undefined;
      if (!api?.snapshot) return;
      try {
        const res = (await api.snapshot()) as { ok?: boolean; desk?: DeskPayload };
        if (!alive) return;
        if (res?.ok && res.desk) {
          setChips(buildWorkforceChips(res.desk));
          setLoaded(true);
        }
      } catch {
        // Non-fatal: topbar status is best-effort
      }
    };

    void refresh();
    const unsub = subscribeDataChanged(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void refresh();
      }, 300);
    });

    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      unsub();
    };
  }, [libraryId]);

  if (!libraryId || !loaded) return null;

  return (
    <div className="topbar-workforce-strip" aria-label="Workforce live status" data-testid="topbar-workforce-strip">
      {chips.length === 0 ? (
        <button
          type="button"
          className="topbar-wf-chip is-idle"
          title="All active workforce staff are idle. Click to open Workforce."
          onClick={() => navigate('/workforce')}
        >
          <span className="topbar-wf-dot" aria-hidden />
          <span className="topbar-wf-name">Workforce idle</span>
        </button>
      ) : (
        chips.map((chip) => (
          <button
            key={chip.employeeId}
            type="button"
            className={`topbar-wf-chip is-${chip.severity}`}
            title={chip.tooltip}
            onClick={() => navigate(`/workforce?employee=${encodeURIComponent(chip.employeeId)}`)}
          >
            <span className="topbar-wf-dot" aria-hidden />
            <span className="topbar-wf-name">{chip.shortName}</span>
            <span className="topbar-wf-state">{chip.statusLabel}</span>
          </button>
        ))
      )}
    </div>
  );
}
