import { employeeLabel } from '@mmg/domain/workforce/labels';
import { presenceWord } from './workforceLabels';

export const RAIL_WIDTH_MIN = 180;
export const RAIL_WIDTH_MAX = 440;
export const RAIL_WIDTH_DEFAULT = 256;

export type SidebarDetailMode = 'minimal' | 'full';

export function normalizeSidebarDetail(value: unknown): SidebarDetailMode {
  return value === 'full' ? 'full' : 'minimal';
}

export function toggleSidebarDetailMode(current: SidebarDetailMode): SidebarDetailMode {
  return current === 'full' ? 'minimal' : 'full';
}

export function sidebarDetailTooltip(detail: SidebarDetailMode): string {
  return detail === 'full'
    ? 'Sidebar: full info — click to switch to minimal single-line rows'
    : 'Sidebar: minimal info — click to show full info (provider, model, positions)';
}

const PROVIDER_DISPLAY_NAMES: Record<string, string> = {
  cursor: 'Cursor',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
};

/** Display-only title for provider ids like openai, claude_code, lm_studio. */
export function providerDisplayName(providerId: string): string {
  const key = providerId.trim().toLowerCase();
  if (PROVIDER_DISPLAY_NAMES[key]) return PROVIDER_DISPLAY_NAMES[key];
  return providerId
    .trim()
    .replace(/[_-]+/g, ' ')
    .replace(/[A-Za-z0-9]+/g, (chunk) => chunk.charAt(0).toUpperCase() + chunk.slice(1).toLowerCase());
}

/**
 * Compact AI backend line for Workforce full-detail rows (Desktop rail, Organization directory, Phone org).
 * Returns `No provider` only when both preferred provider and model are unset.
 */
export function providerModelLine(emp: {
  preferredProviderId?: string;
  preferredModelId?: string;
  modelSelection?: 'fixed' | 'router';
}): string {
  const provider = emp.preferredProviderId?.trim();
  const model = emp.preferredModelId?.trim();
  if (emp.modelSelection === 'router') {
    const home = provider
      ? (provider.toLowerCase() === 'cursor' ? 'Cursor' : providerDisplayName(provider))
      : '';
    if (home && model) return `${home} · JEV (${model})`;
    if (home) return `${home} · JEV`;
    if (model) return `JEV (${model})`;
    return 'JEV';
  }
  if (!provider && !model) return 'No provider';
  if (!provider) return model!;
  const key = provider.toLowerCase();
  if (key === 'cursor') {
    return model ? `Cursor · ${model}` : 'Cursor · auto';
  }
  const label = providerDisplayName(provider);
  return model ? `${label} · ${model}` : label;
}

export function clampRailWidth(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return RAIL_WIDTH_DEFAULT;
  return Math.round(Math.min(RAIL_WIDTH_MAX, Math.max(RAIL_WIDTH_MIN, value)));
}

function norm(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Show the yellow position header only when:
 * - the position is vacant (0 holders), OR
 * - multiple employees share the position, OR
 * - the single holder's title differs from the position title.
 *
 * When a single holder has the exact same title as their position
 * (e.g. Position "Software Engineer" + Employee "Software Engineer", or
 * Position "Chief of Staff" + Employee "Cosner · Chief of Staff"),
 * omit the duplicate position line so the sidebar stays compact.
 */
export function shouldShowPositionHeader(
  positionTitle: string,
  holders: ReadonlyArray<{ name?: string; title?: string }>,
  detail: SidebarDetailMode = 'minimal',
): boolean {
  if (detail === 'full') return true;
  if (holders.length !== 1) return true;
  const holder = holders[0]!;
  const posNorm = norm(positionTitle);
  const effectiveTitle = norm(holder.title) || posNorm;
  if (!posNorm) return true;
  return posNorm !== effectiveTitle;
}

/**
 * Single-line display title + full tooltip title for an employee row in the compact sidebar.
 */
export function compactEmployeeDisplay(
  employee: { name?: string; title?: string },
  positionTitle?: string,
): { display: string; full: string } {
  const full = employeeLabel(employee, positionTitle);
  return { display: full, full };
}

export function toggleCollapsedUnit(collapsedIds: readonly string[], unitId: string): string[] {
  const set = new Set(collapsedIds);
  if (set.has(unitId)) set.delete(unitId);
  else set.add(unitId);
  return [...set];
}

export type AssignmentBadgeTone = 'amber' | 'red' | 'neutral';

/**
 * Semantic badge colour for a per-employee open-assignment count in the sidebar:
 * - amber: awaiting owner approval/review
 * - red: blocked, stalled, or failed
 * - neutral: working, queued, waiting, etc.
 */
export function assignmentBadgeTone(presence: string | undefined): AssignmentBadgeTone {
  if (presence === 'awaiting_your_approval' || presence === 'awaiting_approval') return 'amber';
  if (presence === 'blocked' || presence === 'stalled' || presence === 'failed') return 'red';
  return 'neutral';
}

export function assignmentBadgeTooltip(
  count: number,
  presence: string | undefined,
  note?: string,
): string {
  const noun = count === 1 ? 'open assignment' : 'open assignments';
  const word = presence ? presenceWord(presence) : 'Open';
  const summary = `${count} ${noun} (${word})`;
  return note ? `${summary}. ${note}` : summary;
}
