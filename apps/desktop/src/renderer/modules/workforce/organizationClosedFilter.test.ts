import { describe, expect, it } from 'vitest';

/** Mirrors OrganizationPanel chart/directory closed filtering. */
function visibleEmployees(
  employees: Array<{ id: string; status: string }>,
  showClosed: boolean,
): Array<{ id: string; status: string }> {
  const active = employees.filter((employee) => employee.status !== 'disabled');
  return showClosed ? employees : active;
}

describe('organization closed filter', () => {
  const people = [
    { id: 'a', status: 'active' },
    { id: 'b', status: 'paused' },
    { id: 'c', status: 'disabled' },
  ];

  it('hides deactivated people when Show closed is off', () => {
    expect(visibleEmployees(people, false).map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('includes deactivated people when Show closed is on', () => {
    expect(visibleEmployees(people, true).map((item) => item.id)).toEqual(['a', 'b', 'c']);
  });
});
