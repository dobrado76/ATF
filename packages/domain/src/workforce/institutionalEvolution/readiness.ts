import type { ReadinessCheck, SuccessorReadiness } from './types.js';

export type SuccessorProfile = {
  employeeId: string;
  status: string;
  preferredProviderId?: string;
  preferredModelId?: string;
  standingAuthority?: string[];
  allowedCapabilities?: string[];
  knowledgeScope?: { organization?: boolean; projectIds?: string[]; restricted?: boolean };
  skillIds?: string[];
  toolAccess?: string[];
  openAssignmentCount?: number;
};

export type ReadinessRequirements = {
  requiredCapabilities: string[];
  requiredSkills: string[];
  requiredTools: string[];
  requiredPermissions: string[];
  requireRuntime: boolean;
  knowledgeProjectIds?: string[];
  capabilityTestPassedIds?: string[];
  /** When transferring critical work, at least one capability test id must be present. */
  critical: boolean;
};

/**
 * Verify successor can continue work using capability signals (and Workforce Capability Tests when provided).
 */
export function verifySuccessorReadiness(input: {
  successor: SuccessorProfile;
  requirements: ReadinessRequirements;
  now: string;
}): SuccessorReadiness {
  const checks: ReadinessCheck[] = [];
  const emp = input.successor;

  checks.push({
    id: 'status_active',
    label: 'Successor employee is active',
    passed: emp.status === 'active',
    evidence: `status=${emp.status}`,
  });

  if (input.requirements.requireRuntime) {
    const hasRuntime = Boolean(emp.preferredProviderId || emp.preferredModelId);
    checks.push({
      id: 'runtime_access',
      label: 'Required runtime access configured',
      passed: hasRuntime,
      evidence: hasRuntime
        ? `provider=${emp.preferredProviderId ?? 'n/a'}; model=${emp.preferredModelId ?? 'n/a'}`
        : 'No preferred provider/model',
    });
  }

  for (const cap of input.requirements.requiredCapabilities) {
    const allowed = (emp.allowedCapabilities ?? []).map((c) => c.toLowerCase());
    const passed = allowed.length === 0 || allowed.includes(cap.toLowerCase()) || allowed.includes('*');
    checks.push({
      id: `capability:${cap}`,
      label: `Capability: ${cap}`,
      passed,
      evidence: passed ? 'present or unrestricted' : 'missing from allowedCapabilities',
    });
  }

  for (const skill of input.requirements.requiredSkills) {
    const skills = emp.skillIds ?? [];
    const passed = skills.length === 0 || skills.includes(skill);
    checks.push({
      id: `skill:${skill}`,
      label: `Skill: ${skill}`,
      passed: skills.length === 0 ? true : passed,
      evidence: skills.length === 0 ? 'skill inventory not bound — treated as unchecked soft pass' : passed ? 'assigned' : 'missing',
    });
  }

  for (const tool of input.requirements.requiredTools) {
    const tools = emp.toolAccess ?? [];
    const passed = tools.length === 0 || tools.includes(tool);
    checks.push({
      id: `tool:${tool}`,
      label: `Tool: ${tool}`,
      passed: tools.length === 0 ? true : passed,
      evidence: tools.length === 0 ? 'tool inventory not bound — soft pass' : passed ? 'available' : 'missing',
    });
  }

  for (const perm of input.requirements.requiredPermissions) {
    const auth = emp.standingAuthority ?? [];
    const passed = auth.includes(perm) || auth.includes('*');
    checks.push({
      id: `permission:${perm}`,
      label: `Permission: ${perm}`,
      passed,
      evidence: passed ? 'authorised' : 'missing standing authority',
    });
  }

  if (input.requirements.knowledgeProjectIds?.length) {
    const scope = emp.knowledgeScope;
    const orgWide = scope?.organization === true;
    const projects = new Set(scope?.projectIds ?? []);
    const missing = input.requirements.knowledgeProjectIds.filter((id) => !orgWide && !projects.has(id));
    const restrictedBlock = scope?.restricted === true && missing.length > 0;
    checks.push({
      id: 'knowledge_permissions',
      label: 'Knowledge permissions adequate',
      passed: !restrictedBlock && missing.length === 0,
      evidence: missing.length ? `missing projects: ${missing.join(', ')}` : 'scope covers required projects',
    });
  }

  const tests = input.requirements.capabilityTestPassedIds ?? [];
  if (input.requirements.critical) {
    checks.push({
      id: 'capability_test',
      label: 'Workforce Capability Test evidence for critical handoff',
      passed: tests.length > 0,
      evidence: tests.length ? tests.join(', ') : 'No capability test evidence attached',
    });
  }

  const ready = checks.every((item) => item.passed);
  return {
    ready,
    checks,
    capabilityTestIds: tests,
    verifiedAt: input.now,
    note: ready
      ? 'Successor verified to continue work with evidence.'
      : `Successor not ready: ${checks.filter((c) => !c.passed).map((c) => c.label).join('; ')}.`,
  };
}
