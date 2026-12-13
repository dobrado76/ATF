import type { IdentityLayer } from './types.js';

/**
 * Changing an employee's model does not create a new employee.
 * Replacing an employee does not erase the position.
 * Retiring a position does not erase historical records.
 */
export function identitySeparationRules(): Array<{ layer: IdentityLayer; rule: string }> {
  return [
    { layer: 'organisational_position', rule: 'Positions outlive occupants; retirement archives the seat, not its history.' },
    { layer: 'employee_identity', rule: 'Employee id stays stable across model/runtime swaps.' },
    { layer: 'model_runtime', rule: 'Preferred model/provider is configuration on the employee — not a new identity.' },
    { layer: 'assigned_capabilities', rule: 'Skills and capability graph bindings travel with the employee or position assignment, not the model id.' },
    { layer: 'current_responsibilities', rule: 'Open assignments and Work Spec steps can transfer via handoff; they are not deleted on retirement.' },
    { layer: 'historical_work', rule: 'Decision journal, contribution history and past evidence keep original employee/position refs.' },
  ];
}

export function describeModelReplacement(input: {
  employeeId: string;
  previousModelId?: string;
  nextModelId?: string;
}): string {
  return `Model/runtime change on employee ${input.employeeId}: ${input.previousModelId ?? 'unset'} → ${input.nextModelId ?? 'unset'}. Employee identity unchanged.`;
}

export function describeEmployeeRetirement(input: {
  employeeId: string;
  positionId: string;
}): string {
  return `Employee ${input.employeeId} retired/disabled; position ${input.positionId} remains. Historical records retained.`;
}

export function describePositionRetirement(input: {
  positionId: string;
  openAssignmentCount: number;
}): string {
  const guard = input.openAssignmentCount > 0
    ? `Blocked while ${input.openAssignmentCount} assignment(s) would orphan — reassign first.`
    : 'No open assignments to orphan.';
  return `Position ${input.positionId} retirement. ${guard} Historical records retained.`;
}
