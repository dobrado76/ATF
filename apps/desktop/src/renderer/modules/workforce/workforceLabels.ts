export { employeeLabel, formerEmployeeLabel } from '@mmg/domain/workforce/labels';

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

export function presenceWord(value: string | undefined): string {
  if (!value) return 'Unknown';
  if (value === 'waiting_for_dependency') return 'Waiting';
  if (value === 'awaiting_your_approval' || value === 'awaiting_approval') return 'Awaiting you';
  if (value === 'queued') return 'Queued';
  if (value === 'stalled') return 'Stalled';
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function personStatusLine(actorKind: string, presence: string | undefined, status: string): string {
  return `${actorLabel(actorKind)} · ${presenceWord(presence)} · ${statusLabel(status)}`;
}
