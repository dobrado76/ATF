import { useEffect, useMemo } from 'react';
import { Check, Users, X } from 'lucide-react';
import { employeeLabel } from '@mmg/domain/workforce/labels';
import { ModalBackdrop } from '../components/ModalBackdrop';
import { presenceWord, resolvePresencePhase } from '../modules/workforce/workforceLabels';

export type PhoneEmployeePickerDesk = {
  snapshot: {
    units?: Array<{ id: string; title: string; status?: string; sortOrder?: number }>;
    positions: Array<{ id: string; title?: string; unitId?: string; status?: string }>;
    employees: Array<{
      id: string;
      name?: string;
      title?: string;
      status?: string;
      positionId?: string;
    }>;
  };
  presence?: Array<{
    employeeId: string;
    presence: string;
    note?: string;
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

export type PhoneEmployeePickerItem = {
  id: string;
  label: string;
  presenceKey: string;
  presenceText: string;
  openCount: number;
  paused: boolean;
};

export type PhoneEmployeePickerGroup = {
  id: string;
  title: string;
  items: PhoneEmployeePickerItem[];
};

/**
 * Pure helper: group active employees by department (matching Desktop Workforce
 * sidebar hierarchy: active units sorted by sortOrder then title, with any
 * unassigned active employees placed in a trailing "Other" group).
 */
export function groupPhoneEmployeesByDepartment(
  desk: PhoneEmployeePickerDesk,
): PhoneEmployeePickerGroup[] {
  const units = (desk.snapshot.units ?? [])
    .filter((u) => u.status !== 'inactive')
    .slice()
    .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || a.title.localeCompare(b.title));
  const positions = desk.snapshot.positions ?? [];
  const employees = (desk.snapshot.employees ?? []).filter((e) => e.status !== 'disabled');
  const presenceById = new Map((desk.presence ?? []).map((p) => [p.employeeId, p]));
  const workloadById = new Map(
    (desk.workload ?? []).map((w) => [w.employeeId, w.openAssignments.length]),
  );

  const toItem = (
    emp: PhoneEmployeePickerDesk['snapshot']['employees'][number],
    posTitle?: string,
  ): PhoneEmployeePickerItem => {
    const row = presenceById.get(emp.id);
    const presenceKey = row?.presence ?? 'idle';
    const { phaseLabel } = resolvePresencePhase(row, desk.engineering?.phases);
    return {
      id: emp.id,
      label: employeeLabel(emp, posTitle),
      presenceKey,
      presenceText: presenceWord(presenceKey, phaseLabel),
      openCount: workloadById.get(emp.id) ?? 0,
      paused: emp.status === 'paused',
    };
  };

  const assignedEmpIds = new Set<string>();
  const groups: PhoneEmployeePickerGroup[] = [];

  for (const unit of units) {
    const unitPositions = positions.filter((p) => p.unitId === unit.id && p.status !== 'inactive');
    const items: PhoneEmployeePickerItem[] = [];
    for (const pos of unitPositions) {
      const people = employees.filter((e) => e.positionId === pos.id);
      for (const emp of people) {
        assignedEmpIds.add(emp.id);
        items.push(toItem(emp, pos.title));
      }
    }
    if (items.length > 0) {
      groups.push({ id: unit.id, title: unit.title, items });
    }
  }

  const ungrouped = employees.filter((e) => !assignedEmpIds.has(e.id));
  if (ungrouped.length > 0) {
    groups.push({
      id: '__other__',
      title: 'Other',
      items: ungrouped.map((emp) => {
        const pos = positions.find((p) => p.id === emp.positionId);
        return toItem(emp, pos?.title);
      }),
    });
  }

  return groups;
}

export function PhoneEmployeePickerSheet({
  open,
  desk,
  activeEmployeeId,
  onSelect,
  onClose,
}: {
  open: boolean;
  desk: PhoneEmployeePickerDesk;
  activeEmployeeId: string;
  onSelect: (employeeId: string) => void;
  onClose: () => void;
}) {
  const groups = useMemo(() => groupPhoneEmployeesByDepartment(desk), [desk]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <ModalBackdrop onClose={onClose} ignoreDismissMs={220}>
      <div
        className="phone-sheet phone-emp-picker-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Choose Workforce employee"
        data-testid="phone-employee-picker-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="phone-sheet-head phone-emp-picker-head">
          <h2 className="phone-sheet-title">
            <Users size={15} aria-hidden="true" />
            <span>Switch employee</span>
          </h2>
          <button
            type="button"
            className="kf-icon-btn"
            title="Close"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </header>

        <div className="phone-sheet-body phone-emp-picker-body" role="listbox" aria-label="Workforce employees">
          {groups.map((group) => (
            <section key={group.id} className="phone-emp-picker-group">
              <h3 className="phone-emp-picker-dept">{group.title}</h3>
              <div className="phone-emp-picker-list">
                {group.items.map((item) => {
                  const selected = item.id === activeEmployeeId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      data-testid={`phone-emp-option-${item.id}`}
                      className={`phone-emp-picker-row${selected ? ' is-selected' : ''}${item.paused ? ' is-paused' : ''}`}
                      onClick={() => {
                        onSelect(item.id);
                        onClose();
                      }}
                    >
                      <span
                        className={`phone-emp-picker-dot is-${item.presenceKey}`}
                        title={item.presenceText}
                        aria-hidden="true"
                      />
                      <span className="phone-emp-picker-label">{item.label}</span>
                      <span className="phone-emp-picker-meta">
                        {item.openCount > 0 ? (
                          <span
                            className="phone-emp-picker-count"
                            title={`${item.openCount} open assignment(s)`}
                          >
                            {item.openCount}
                          </span>
                        ) : null}
                        {selected ? (
                          <Check size={14} className="phone-emp-picker-check" aria-hidden="true" />
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </ModalBackdrop>
  );
}
