export type PreferencePrincipal =
  | { kind: 'owner' }
  | { kind: 'employee'; employeeId: string; standingAuthority?: string[]; templateKey?: string; allowedProjectIds?: string[] };

export type PreferenceAction = 'read' | 'mutate' | 'confirm' | 'brief_advisor' | 'brief_employee';

/**
 * Owner mutates. Advisor may receive a bounded brief. Employees only see prefs
 * marked shareWithEmployees that overlap their project scope.
 */
export function authorizePreference(
  principal: PreferencePrincipal,
  action: PreferenceAction,
): { ok: true } | { ok: false; message: string } {
  if (principal.kind === 'owner') return { ok: true };
  if (action === 'mutate' || action === 'confirm') {
    return { ok: false, message: 'Only the library owner can change preference records.' };
  }
  if (action === 'brief_advisor') {
    if (/advisor/i.test(principal.templateKey ?? '') || (principal.standingAuthority ?? []).includes('prepare_draft')) {
      return { ok: true };
    }
    return { ok: false, message: 'Advisor brief is limited to Advisor roles.' };
  }
  if (action === 'brief_employee' || action === 'read') return { ok: true };
  return { ok: false, message: 'Not authorised for this preference action.' };
}

export function preferenceVisibleToEmployee(
  shareWithEmployees: boolean,
  scope: { kind: string; id?: string },
  employee: { allowedProjectIds?: string[] },
): boolean {
  if (!shareWithEmployees) return false;
  if (scope.kind === 'organisation' || scope.kind === 'global') return true;
  if (scope.kind === 'project' && scope.id) {
    if (!employee.allowedProjectIds?.length) return true;
    return employee.allowedProjectIds.includes(scope.id);
  }
  return false;
}
