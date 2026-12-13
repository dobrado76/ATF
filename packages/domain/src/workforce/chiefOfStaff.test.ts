import { describe, expect, it } from 'vitest';
import { selectChiefOfStaff } from './chiefOfStaff.js';

describe('selectChiefOfStaff', () => {
  const cto = { id: 'cto', status: 'active', standingAuthority: ['delegate_task'] };
  const cos = { id: 'cos', status: 'active', standingAuthority: ['manage_organization', 'delegate_task'] };

  it('selects the person who can manage the organisation', () => {
    expect(selectChiefOfStaff([cto, cos])?.id).toBe('cos');
  });

  it('does not substitute the CTO when there is no Chief of Staff', () => {
    expect(selectChiefOfStaff([cto])).toBeUndefined();
    expect(selectChiefOfStaff([{ ...cos, status: 'disabled' }])).toBeUndefined();
  });
});
