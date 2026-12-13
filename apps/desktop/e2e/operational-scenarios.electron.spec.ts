/**
 * Data-driven workforce scenarios. Each file under e2e/scenarios is one test.
 * Failures name the scenario, the step, and the selector.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from '@playwright/test';
import { useMcc, type LaunchedApp } from './harness/launch.js';
import { runScenario } from './harness/scenarioDriver.js';
import type { Scenario } from './harness/scenarioEngine.js';
import { openWorkspace, seedCosToEngineerOrg, workforceCommand } from './harness/workforce.js';

const scenarioDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'scenarios');
const scenarios = fs.readdirSync(scenarioDir)
  .filter((name) => name.endsWith('.scenario.json'))
  .sort()
  .map((name) => JSON.parse(fs.readFileSync(path.join(scenarioDir, name), 'utf8')) as Scenario);

test.describe.configure({ mode: 'serial' });

const mcc = useMcc({ prefix: 'operational-scenarios', fixture: 'workforce' });
let ctx: LaunchedApp;
const vars: Record<string, string> = {};

test.beforeAll(async () => {
  ctx = mcc.ctx;
  await openWorkspace(ctx.page);
  const seeded = await seedCosToEngineerOrg(ctx.page);
  const hired = await workforceCommand(ctx.page, {
    action: 'applyTemplate',
    templateKey: 'software_engineer',
    unitId: seeded.unitId,
  });
  const positionId = hired.snapshot.positions.filter((item) => item.templateKey === 'software_engineer').at(-1)?.id;
  const withPerson = await workforceCommand(ctx.page, {
    action: 'createEmployee',
    title: 'Field Analyst',
    actorKind: 'virtual',
    unitId: seeded.unitId,
    positionId,
    standingAuthority: [],
  });
  const outsiderId = withPerson.snapshot.employees.find((item) => item.title === 'Field Analyst')?.id;
  if (!outsiderId) throw new Error('Field Analyst was not hired.');
  vars.cos = seeded.cosId;
  vars.eng = seeded.engineerId;
  vars.outsider = outsiderId;
});

for (const scenario of scenarios) {
  test(`@scenario ${scenario.id}`, async () => {
    test.setTimeout(180_000);
    await runScenario({
      scenario,
      getPage: () => ctx.page,
      relaunch: () => ctx.relaunch(),
      vars,
    });
  });
}
