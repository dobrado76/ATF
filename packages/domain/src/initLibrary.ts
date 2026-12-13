import fs from 'node:fs';
import path from 'node:path';
import { generateEntityId, serializeCanonicalJson, SCHEMA_VERSION } from '@mmg/schemas';
import type { LibraryRecord } from '@mmg/schemas';
import { seedAtfSoftwareWiki } from './wiki/atfSoftwareWiki.js';
import { seedNxLaunchExamples } from './testing/nxLaunchExamples.js';

export interface InitLibraryOptions {
  root: string;
  name?: string;
  timeZone?: string;
}

export function initLibrary(options: InitLibraryOptions): { root: string; libraryId: string } {
  const root = path.resolve(options.root);
  const manifestPath = path.join(root, 'mmg.json');

  if (fs.existsSync(manifestPath)) {
    throw new Error(`Library already exists at ${root}`);
  }

  fs.mkdirSync(root, { recursive: true });
  fs.mkdirSync(path.join(root, 'ip'), { recursive: true });
  fs.mkdirSync(path.join(root, 'company'), { recursive: true });
  fs.mkdirSync(path.join(root, '.generated'), { recursive: true });

  const libraryId = generateEntityId('LIB');
  const orgId = generateEntityId('ORG');
  const now = new Date().toISOString();

  const library: LibraryRecord = {
    $schema: 'mmg://schemas/library/1.0.0',
    schemaVersion: SCHEMA_VERSION,
    id: libraryId,
    entityType: 'library',
    name: options.name ?? 'My library',
    organisationId: orgId,
    createdAt: now,
    defaultTimeZone: options.timeZone ?? 'UTC',
    onboarding: { state: 'empty' },
  };

  fs.writeFileSync(manifestPath, serializeCanonicalJson(library), 'utf8');
  fs.writeFileSync(
    path.join(root, 'company', 'company.json'),
    serializeCanonicalJson({
      $schema: 'mmg://schemas/company/1.0.0',
      schemaVersion: SCHEMA_VERSION,
      id: orgId,
      entityType: 'company',
      name: 'My company',
      status: 'active',
      createdAt: now,
    }),
    'utf8',
  );
  fs.writeFileSync(
    path.join(root, 'README.md'),
    '# ATF library\n\nCanonical JSON for this Automated Testing Framework library. Generated data lives in `.generated/` and is disposable.\n',
    'utf8',
  );

  const managementUnitId = generateEntityId('UNIT');
  const engineeringUnitId = generateEntityId('UNIT');
  const deskUnitId = generateEntityId('UNIT');
  const leadPositionId = generateEntityId('POSITION');
  const engineerPositionId = generateEntityId('POSITION');
  const qaPositionId = generateEntityId('POSITION');
  const scriptPositionId = generateEntityId('POSITION');
  const operatorPositionId = generateEntityId('POSITION');
  const librarianPositionId = generateEntityId('POSITION');
  const leadEmployeeId = generateEntityId('EMP');
  const engineerEmployeeId = generateEntityId('EMP');
  const qaEmployeeId = generateEntityId('EMP');
  const scriptEmployeeId = generateEntityId('EMP');
  const operatorEmployeeId = generateEntityId('EMP');
  const librarianEmployeeId = generateEntityId('EMP');
  const routed = {
    actorKind: 'virtual' as const,
    status: 'active' as const,
    preferredProviderId: 'lm_studio',
    modelSelection: 'router' as const,
  };
  fs.mkdirSync(path.join(root, 'workforce'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'workforce', 'organization.json'),
    serializeCanonicalJson({
      $schema: 'mmg://schemas/workforce-organization/1.0.0',
      schemaVersion: SCHEMA_VERSION,
      organizationId: orgId,
      units: [
        { id: managementUnitId, title: 'Management', status: 'active', sortOrder: 0 },
        { id: engineeringUnitId, title: 'Engineering', status: 'active', sortOrder: 1 },
        { id: deskUnitId, title: 'Test Desk', status: 'active', sortOrder: 2 },
      ],
      positions: [
        {
          id: leadPositionId,
          title: 'Test Lead',
          unitId: managementUnitId,
          templateKey: 'test_lead',
          status: 'active',
          responsibilities: [
            'Supervise the workforce',
            'Plan what this build must prove, and what a pass looks like',
            'Give deterministic checks to the Scripted Tester and GUI passes to the Computer Use Operator',
            'Keep most coverage in scripts that run with no model',
            'Read the evidence. Do not drive the product',
            'Every distinct test failure becomes one investigation. A reproducible ATF defect becomes a repair for the Software Engineer and waits for approval',
            'Add cases for workflows the suite does not prove yet. A case ATF correctly reports as failed is a pass of the self-check',
          ],
          requiredCapabilities: ['plan', 'delegate', 'review'],
        },
        {
          id: engineerPositionId,
          title: 'Software Engineer',
          unitId: engineeringUnitId,
          templateKey: 'software_engineer',
          status: 'active',
          responsibilities: [
            'After approval, add a regression that fails on the current build, then implement the fix on a branch',
            'Do not merge from the proposal',
            'Do not mark a run passed, and do not change the external harness, baselines, skips, or quarantines unless the approved proposal names that change',
            'Record the diff and the independent self-check',
          ],
          requiredCapabilities: ['code', 'tests'],
        },
        {
          id: qaPositionId,
          title: 'QA Engineer',
          unitId: engineeringUnitId,
          templateKey: 'qa_engineer',
          status: 'active',
          responsibilities: [
            'Independently verify the Software Engineer’s branch',
            'Read the diff and the checks. Do not edit the branch',
            'Report findings. Do not merge unless Approve engineering QA has been granted',
          ],
          requiredCapabilities: ['review', 'tests'],
        },
        {
          id: scriptPositionId,
          title: 'Scripted Tester',
          unitId: deskUnitId,
          templateKey: 'scripted_tester',
          status: 'active',
          responsibilities: [
            'Write and run Playwright and other algorithmic checks',
            'Those runs use no model',
            'Ask JEV for a model only when authoring or repairing a script',
            'Use selectors from the wiki UI map. Do not start Computer Use',
          ],
          requiredCapabilities: ['code', 'tests'],
        },
        {
          id: operatorPositionId,
          title: 'Computer Use Operator',
          unitId: deskUnitId,
          templateKey: 'computer_use_operator',
          status: 'active',
          responsibilities: [
            'Drive web, Electron, and Windows UI for cases scripts cannot cover',
            'Wait for owner approval before any session',
            'Let JEV pick the model for each pass: a local model when it can perform, a stronger model only when the case needs it',
            'Follow the wiki UI map and stop at the approved step limit',
          ],
          requiredCapabilities: ['computer_use'],
        },
        {
          id: librarianPositionId,
          title: 'Product Librarian',
          unitId: deskUnitId,
          templateKey: 'knowledge_curator',
          status: 'active',
          responsibilities: [
            'Keep the software overview, user manual, and UI map true for this build',
            'Keep category notes separate from this product’s facts',
            'Computer Use and Playwright cite that map. Do not drive the product',
          ],
          requiredCapabilities: ['research', 'knowledge'],
        },
      ],
      employees: [
        {
          id: leadEmployeeId,
          title: 'Test Lead',
          name: 'Test Lead',
          positionId: leadPositionId,
          unitId: managementUnitId,
          ...routed,
          allowedCapabilities: ['plan', 'delegate', 'review'],
        },
        {
          id: engineerEmployeeId,
          title: 'Software Engineer',
          name: 'Software Engineer',
          positionId: engineerPositionId,
          unitId: engineeringUnitId,
          reportsToEmployeeId: leadEmployeeId,
          actorKind: 'virtual' as const,
          status: 'active' as const,
          preferredProviderId: 'cursor',
          modelSelection: 'router' as const,
          allowedCapabilities: ['code', 'tests'],
        },
        {
          id: qaEmployeeId,
          title: 'QA Engineer',
          name: 'QA Engineer',
          positionId: qaPositionId,
          unitId: engineeringUnitId,
          reportsToEmployeeId: leadEmployeeId,
          actorKind: 'virtual' as const,
          status: 'active' as const,
          preferredProviderId: 'cursor',
          modelSelection: 'router' as const,
          allowedCapabilities: ['review', 'tests'],
        },
        {
          id: scriptEmployeeId,
          title: 'Scripted Tester',
          name: 'Scripted Tester',
          positionId: scriptPositionId,
          unitId: deskUnitId,
          reportsToEmployeeId: leadEmployeeId,
          ...routed,
          allowedCapabilities: ['code', 'tests'],
        },
        {
          id: operatorEmployeeId,
          title: 'Computer Use Operator',
          name: 'Computer Use Operator',
          positionId: operatorPositionId,
          unitId: deskUnitId,
          reportsToEmployeeId: leadEmployeeId,
          ...routed,
          allowedCapabilities: ['computer_use'],
        },
        {
          id: librarianEmployeeId,
          title: 'Product Librarian',
          name: 'Product Librarian',
          positionId: librarianPositionId,
          unitId: deskUnitId,
          reportsToEmployeeId: leadEmployeeId,
          ...routed,
          allowedCapabilities: ['research', 'knowledge'],
        },
      ],
    }),
    'utf8',
  );

  seedAtfSoftwareWiki(root);
  seedNxLaunchExamples(root);

  return { root, libraryId };
}
