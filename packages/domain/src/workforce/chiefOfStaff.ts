import { MANAGE_ORGANIZATION } from './organizationDocument.js';

type Staff = {
  id: string;
  status?: string;
  standingAuthority?: readonly string[];
};

/** The Chief of Staff is the active person who may manage the organisation. A CTO is not a substitute. */
export function selectChiefOfStaff<T extends Staff>(employees: readonly T[]): T | undefined {
  return employees.find((employee) =>
    employee.status !== 'disabled'
    && employee.status !== 'inactive'
    && employee.standingAuthority?.includes(MANAGE_ORGANIZATION),
  );
}
