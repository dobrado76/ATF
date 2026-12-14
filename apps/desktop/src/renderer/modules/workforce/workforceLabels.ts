export { employeeLabel, formerEmployeeLabel } from '@mmg/domain/workforce/labels';

export type EngineeringPhaseKey = 'coding' | 'committing' | 'checking' | 'qa_reviewing' | 'auto_merging';

export type EngineeringPhaseInfo = {
  phase: EngineeringPhaseKey | string;
  label: string;
  qaName?: string;
};

export function statusLabel(status: string): string {
  if (status === 'paused') return 'Paused';
  if (status === 'disabled') return 'Disabled';
  if (status === 'inactive') return 'Inactive';
  return 'Active';
}

export function actorLabel(kind: string): string {
  if (kind === 'human') return 'Human';
  if (kind === 'service') return 'Service';
  return 'Virtual';
}

export function resolvePresencePhase(
  row?: { presence?: string; assignmentTaskId?: string; phase?: string; phaseLabel?: string },
  phases?: Record<string, EngineeringPhaseInfo>,
): { phase?: string; phaseLabel?: string } {
  if (!row) return {};
  const isPhaseEligible = row.presence === 'working' || row.presence === 'waiting_for_dependency';
  if (!isPhaseEligible) return {};
  if (row.phaseLabel?.trim()) {
    return {
      ...(row.phase ? { phase: row.phase } : {}),
      phaseLabel: row.phaseLabel.trim(),
    };
  }
  const fromDesk = row.assignmentTaskId ? phases?.[row.assignmentTaskId] : undefined;
  if (fromDesk?.label?.trim()) {
    return {
      phase: fromDesk.phase,
      phaseLabel: fromDesk.label.trim(),
    };
  }
  return {};
}

export function presenceWord(value: string | undefined, phaseLabel?: string): string {
  if (!value) return 'Unknown';
  const trimmedPhase = phaseLabel?.trim();
  if (trimmedPhase && (value === 'working' || value === 'waiting_for_dependency')) {
    return trimmedPhase;
  }
  if (value === 'waiting_for_dependency') return 'Waiting';
  if (value === 'awaiting_your_approval' || value === 'awaiting_approval') return 'Awaiting you';
  if (value === 'queued') return 'Queued';
  if (value === 'stalled') return 'Stalled';
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function presencePillModifier(presence: string | undefined, phase?: string): string {
  if (!presence) return '';
  const trimmedPhase = phase?.trim();
  if (trimmedPhase && (presence === 'working' || presence === 'waiting_for_dependency')) {
    return `is-working is-phase-${trimmedPhase}`;
  }
  return `is-${presence}`;
}

export function personStatusLine(
  actorKind: string,
  presence: string | undefined,
  status: string,
  phaseLabel?: string,
): string {
  return `${actorLabel(actorKind)} · ${presenceWord(presence, phaseLabel)} · ${statusLabel(status)}`;
}
