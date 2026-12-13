import { resolveRoleEmployee } from '../workforce/workEngine/intake.js';
import type { WorkRosterEntry } from '../workforce/workEngine/types.js';
import type { PasdEscalationPolicy, PasdEscalationRecipient } from './escalationTypes.js';

/**
 * Resolve who receives a privileged product-improvement escalation.
 * Cosner is only MMG's default when hired as chief_of_staff — never hardcoded by name.
 */
export function resolveOrganisationalEscalationRecipient(input: {
  roster: readonly WorkRosterEntry[];
  policy: PasdEscalationPolicy;
}): PasdEscalationRecipient {
  const keys = input.policy.escalationRoleKeys.length
    ? input.policy.escalationRoleKeys
    : ['chief_of_staff', 'cto'];

  for (const roleKey of keys) {
    const employee = resolveRoleEmployee(input.roster, roleKey);
    if (!employee) continue;
    return {
      resolution: 'role',
      roleKey,
      employeeId: employee.id,
      employeeName: employee.name,
      employeeTitle: employee.title,
      honesty:
        `Resolved escalation recipient via workforce role key "${roleKey}" (template/title match). Not a hardcoded personal name.`,
    };
  }

  return {
    resolution: 'admin_review',
    honesty:
      'No active employee matched configured escalationRoleKeys. Escalation stays in an administrator review queue — a Chief of Staff is not invented.',
  };
}
