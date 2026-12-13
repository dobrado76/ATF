/** Name and role, or only the role when no personal name is set. Role falls back to the position title. */
export function employeeLabel(
  employee: { name?: string; title?: string },
  positionTitle?: string,
): string {
  const name = employee.name?.trim() ?? '';
  const role = employee.title?.trim() || positionTitle?.trim() || '';
  if (name && role && name.localeCompare(role, undefined, { sensitivity: 'accent' }) !== 0) return `${name} · ${role}`;
  return name || role || 'Employee';
}

/**
 * Label for an employee id that is no longer in the snapshot (permanently removed).
 * Historical tasks/events may keep the id; UI must not crash or show a bare id.
 */
export function formerEmployeeLabel(_employeeId?: string): string {
  return 'Former employee';
}
