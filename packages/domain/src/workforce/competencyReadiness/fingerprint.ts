import type { CapEmployeeView, CapSkillView } from '../capabilityGraph/types.js';

/** Stable fingerprint of the execution configuration that competency evidence depends on. */
export function employeeConfigFingerprint(input: {
  employee: CapEmployeeView;
  skillIds: string[];
  skillVersions?: Record<string, string | undefined>;
  toolIds?: string[];
}): string {
  const skills = [...input.skillIds].sort().map((id) => {
    const ver = input.skillVersions?.[id];
    return ver ? `${id}@${ver}` : id;
  });
  const tools = [...(input.toolIds ?? [])].sort();
  return [
    input.employee.preferredProviderId ?? '',
    input.employee.preferredModelId ?? '',
    skills.join(','),
    tools.join(','),
  ].join('::');
}

export function skillIdsForEmployee(
  employeeId: string,
  skills: CapSkillView[],
): { skillIds: string[]; versions: Record<string, string | undefined> } {
  const skillIds: string[] = [];
  const versions: Record<string, string | undefined> = {};
  for (const skill of skills) {
    if (skill.enabled === false || skill.status === 'retired') continue;
    const assigned = skill.assignedTo.some(
      (ref) => ref.kind === 'employee' && ref.id === employeeId,
    );
    if (!assigned) continue;
    skillIds.push(skill.id);
    versions[skill.id] = skill.version;
  }
  return { skillIds, versions };
}

export function fingerprintsDiffer(a: string, b: string): boolean {
  return a.trim() !== b.trim();
}
