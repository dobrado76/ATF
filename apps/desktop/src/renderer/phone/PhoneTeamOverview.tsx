import { useState } from 'react';
import { Briefcase, Building2, ChevronDown, ChevronRight, ClipboardList, LayoutList, Rows3, Settings2, ShieldAlert, User } from 'lucide-react';
import { employeeLabel } from '@mmg/domain/workforce/labels';
import {
  presencePillModifier,
  presenceWord,
  resolvePresencePhase,
} from '../modules/workforce/workforceLabels';
import {
  compactEmployeeDisplay,
  normalizeSidebarDetail,
  providerModelLine,
  shouldShowPositionHeader,
  sidebarDetailTooltip,
  toggleCollapsedUnit,
  toggleSidebarDetailMode,
  type SidebarDetailMode,
} from '../modules/workforce/compactSidebar';
import type { PhoneReviewTask } from './PhoneEngineeringReview';

const PHONE_ORG_DETAIL_KEY = 'mmg.phone.orgDetail';
const PHONE_ORG_COLLAPSED_KEY = 'mmg.phone.orgCollapsedUnits';

function readStoredDetailMode(): SidebarDetailMode {
  try {
    return normalizeSidebarDetail(window.localStorage.getItem(PHONE_ORG_DETAIL_KEY));
  } catch {
    return 'minimal';
  }
}

function readStoredCollapsedUnits(): string[] {
  try {
    const raw = window.localStorage.getItem(PHONE_ORG_COLLAPSED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export type PhoneOrgDesk = {
  snapshot: {
    units?: Array<{ id: string; title: string; status?: string; sortOrder?: number }>;
    positions: Array<{ id: string; title?: string; unitId?: string; status?: string }>;
    employees: Array<{
      id: string;
      name?: string;
      title?: string;
      status?: string;
      actorKind?: string;
      positionId?: string;
      preferredProviderId?: string;
      preferredModelId?: string;
    }>;
    intents?: Array<{ id: string; employeeId: string; state: string }>;
  };
  presence?: Array<{
    employeeId: string;
    presence: string;
    title: string;
    note?: string;
    sessionLine?: string;
    assignmentTaskId?: string;
    phase?: string;
    phaseLabel?: string;
  }>;
  engineering?: {
    phases?: Record<string, { phase: string; label: string; qaName?: string }>;
  };
  workload?: Array<{
    employeeId: string;
    openAssignments: Array<{ id: string; title: string }>;
  }>;
};

export function PhoneTeamOverview({
  desk,
  activeEmployeeId,
  pendingReviews,
  totalQueued,
  onSelectEmployee,
  onOpenReview,
  onOpenQueue,
  onEditEmployee,
  initialDetailMode,
}: {
  desk: PhoneOrgDesk;
  activeEmployeeId: string;
  pendingReviews: PhoneReviewTask[];
  totalQueued: number;
  onSelectEmployee: (employeeId: string) => void;
  onOpenReview: (taskId: string) => void;
  onOpenQueue: () => void;
  onEditEmployee?: (employeeId: string) => void;
  initialDetailMode?: SidebarDetailMode;
}) {
  const [detailMode, setDetailMode] = useState<SidebarDetailMode>(() =>
    initialDetailMode ? normalizeSidebarDetail(initialDetailMode) : readStoredDetailMode(),
  );
  const [collapsedUnitIds, setCollapsedUnitIds] = useState<string[]>(readStoredCollapsedUnits);
  const collapsedSet = new Set(collapsedUnitIds);

  const handleToggleDetail = () => {
    setDetailMode((prev) => {
      const next = toggleSidebarDetailMode(prev);
      try {
        window.localStorage.setItem(PHONE_ORG_DETAIL_KEY, next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleToggleUnit = (unitId: string) => {
    setCollapsedUnitIds((prev) => {
      const next = toggleCollapsedUnit(prev, unitId);
      try {
        window.localStorage.setItem(PHONE_ORG_COLLAPSED_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const detailTitle = sidebarDetailTooltip(detailMode);
  const isCompact = detailMode === 'minimal';
  const units = (desk.snapshot.units ?? [])
    .filter((u) => u.status !== 'inactive')
    .slice()
    .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || a.title.localeCompare(b.title));
  const positions = desk.snapshot.positions ?? [];
  const employees = (desk.snapshot.employees ?? []).filter((e) => e.status !== 'disabled');
  const presenceById = new Map((desk.presence ?? []).map((p) => [p.employeeId, p]));
  const workloadById = new Map((desk.workload ?? []).map((w) => [w.employeeId, w.openAssignments.length]));
  const queuedIntentsByEmp = new Map<string, number>();
  for (const intent of desk.snapshot.intents ?? []) {
    if (intent.state !== 'queued') continue;
    queuedIntentsByEmp.set(intent.employeeId, (queuedIntentsByEmp.get(intent.employeeId) ?? 0) + 1);
  }

  const assignedEmpIds = new Set<string>();
  const groups = units.map((unit) => {
    const unitPositions = positions.filter((p) => p.unitId === unit.id && p.status !== 'inactive');
    const roles = unitPositions
      .map((pos) => {
        const people = employees.filter((e) => e.positionId === pos.id);
        for (const p of people) assignedEmpIds.add(p.id);
        return { pos, people };
      })
      .filter((r) => r.people.length > 0);
    return { unit, roles };
  }).filter((g) => g.roles.length > 0);

  const ungrouped = employees.filter((e) => !assignedEmpIds.has(e.id));

  const renderEmployeeRow = (emp: PhoneOrgDesk['snapshot']['employees'][number], posTitle?: string) => {
    const row = presenceById.get(emp.id);
    const presenceKey = row?.presence ?? 'idle';
    const { phase, phaseLabel } = resolvePresencePhase(row, desk.engineering?.phases);
    const label = presenceWord(presenceKey, phaseLabel);
    const pillModifier = presencePillModifier(presenceKey, phase);
    const detailLine = row?.sessionLine || row?.note || '';
    const modelLine = providerModelLine(emp);
    const openCount = workloadById.get(emp.id) ?? 0;
    const queuedCount = queuedIntentsByEmp.get(emp.id) ?? 0;
    const isSelected = emp.id === activeEmployeeId;
    const paused = emp.status === 'paused' || emp.status === 'disabled';
    const { display, full } = compactEmployeeDisplay(emp, posTitle);

    return (
      <div
        key={emp.id}
        className={`phone-org-person${isCompact ? ' is-compact' : ''}${isSelected ? ' is-selected' : ''}${presenceKey === 'working' || Boolean(phase) ? ' is-working' : ''}${paused ? ' is-paused' : ''}`}
      >
        <button
          type="button"
          className="phone-org-person-main"
          title={full}
          onClick={() => onSelectEmployee(emp.id)}
        >
          <div className="phone-org-person-top">
            <span className="phone-org-person-name">
              <User size={13} aria-hidden="true" />
              <span>{isCompact ? display : employeeLabel(emp, posTitle)}</span>
            </span>
            <span className="phone-org-person-badges">
              {isCompact && openCount > 0 ? (
                <span className="phone-org-open-pill" title={`${openCount} open`}>
                  {openCount}
                </span>
              ) : null}
              <span className={`workforce-presence-tag${pillModifier ? ` ${pillModifier}` : ''}`}>{label}</span>
            </span>
          </div>
          {!isCompact && modelLine ? <p className="phone-org-person-line phone-org-person-model">{modelLine}</p> : null}
          {!isCompact && detailLine ? <p className="phone-org-person-line">{detailLine}</p> : null}
          {!isCompact ? (
            <div className="phone-org-person-meta">
              {paused ? <span>{emp.status === 'disabled' ? 'Off' : 'Paused'}</span> : null}
              {openCount > 0 ? <span>{paused ? '· ' : ''}{openCount} open</span> : null}
              {queuedCount > 0 ? <span>{paused || openCount > 0 ? '· ' : ''}{queuedCount} queued</span> : null}
              <ChevronRight size={13} style={{ marginLeft: 'auto', opacity: 0.6 }} aria-hidden="true" />
            </div>
          ) : null}
        </button>
        {onEditEmployee ? (
          <button
            type="button"
            className="kf-icon-btn phone-org-person-edit"
            title="Edit provider, model, status, or assign work"
            aria-label={`Edit ${employeeLabel(emp, posTitle)}`}
            onClick={(e) => {
              e.stopPropagation();
              onEditEmployee(emp.id);
            }}
          >
            <Settings2 size={14} />
          </button>
        ) : null}
      </div>
    );
  };

  return (
    <div className="phone-org-view" data-testid="phone-org-view" data-detail-mode={detailMode}>
      <div className="phone-org-head">
        <h2 className="phone-org-head-title">Organization</h2>
        <button
          type="button"
          className={`kf-icon-btn${detailMode === 'full' ? ' is-accent' : ''}`}
          data-testid="phone-org-detail-toggle"
          aria-pressed={detailMode === 'full'}
          aria-label={detailTitle}
          title={detailTitle}
          onClick={handleToggleDetail}
        >
          {detailMode === 'full' ? <LayoutList size={15} aria-hidden="true" /> : <Rows3 size={15} aria-hidden="true" />}
        </button>
      </div>

      {pendingReviews.length > 0 ? (
        <section className="phone-org-section">
          <div className="phone-section-label" style={{ color: '#fbbf24' }}>
            <ShieldAlert size={13} aria-hidden="true" />
            <span>Waiting for you ({pendingReviews.length})</span>
          </div>
          <div className="phone-verify-banner-list">
            {pendingReviews.map((item) => (
              <button
                key={item.id}
                type="button"
                className="phone-verify-chip"
                onClick={() => onOpenReview(item.id)}
              >
                <span className="phone-verify-chip-title">{item.title}</span>
                <span className={`kf-badge ${item.lifecycle === 'failed' ? 'is-danger' : 'is-warn'}`}>
                  {item.lifecycle === 'failed' ? 'Failed' : 'Verify'}
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {totalQueued > 0 ? (
        <button type="button" className="phone-org-queue-btn" onClick={onOpenQueue}>
          <ClipboardList size={14} aria-hidden="true" />
          <span>{totalQueued} open in queue — tap to reorder, edit, or manage</span>
          <ChevronRight size={14} style={{ marginLeft: 'auto' }} aria-hidden="true" />
        </button>
      ) : null}

      {groups.map(({ unit, roles }) => {
        const collapsed = collapsedSet.has(unit.id);
        const memberCount = roles.reduce((sum, r) => sum + r.people.length, 0);
        return (
          <section key={unit.id} className="phone-org-section">
            <div className="phone-org-unit-head">
              <button
                type="button"
                className="phone-org-unit-toggle"
                data-testid={`phone-org-dept-toggle-${unit.id}`}
                aria-expanded={!collapsed}
                onClick={() => handleToggleUnit(unit.id)}
              >
                {collapsed ? <ChevronRight size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
                <Building2 size={13} aria-hidden="true" />
                <span>{unit.title}</span>
                {collapsed ? <span className="phone-org-unit-count">{memberCount}</span> : null}
              </button>
            </div>
            {collapsed ? null : roles.map(({ pos, people }) => {
              const showPosHeader = shouldShowPositionHeader(pos.title || '', people, detailMode);
              return (
                <div key={pos.id} className="phone-org-role">
                  {showPosHeader ? (
                    <div className="phone-org-role-head">
                      <Briefcase size={12} aria-hidden="true" />
                      <span>{pos.title || 'Role'}</span>
                    </div>
                  ) : null}
                  <div className="phone-org-people">
                    {people.map((emp) => renderEmployeeRow(emp, pos.title))}
                  </div>
                </div>
              );
            })}
          </section>
        );
      })}

      {ungrouped.length > 0 ? (
        <section className="phone-org-section">
          <div className="phone-org-unit-head">
            <User size={13} aria-hidden="true" />
            <span>Team</span>
          </div>
          <div className="phone-org-people">
            {ungrouped.map((emp) => {
              const pos = positions.find((p) => p.id === emp.positionId);
              return renderEmployeeRow(emp, pos?.title);
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
