import type { Page } from '@playwright/test';
import { openWorkspace, workforceCommandRaw, workforceSnapshot, type DeskSnapshot } from './workforce.js';
import {
  checkAssert,
  failureMessage,
  prepareCommand,
  selectPath,
  substitute,
  type Scenario,
  type ScenarioStep,
} from './scenarioEngine.js';

export async function runScenario(input: {
  scenario: Scenario;
  getPage: () => Page;
  relaunch: () => Promise<Page>;
  vars: Record<string, string>;
}): Promise<void> {
  let snapshot = (await workforceSnapshot(input.getPage())).snapshot;
  for (let index = 0; index < input.scenario.steps.length; index += 1) {
    const step = input.scenario.steps[index] as ScenarioStep;
    const stepNo = index + 1;
    if ('restart' in step) {
      const page = await input.relaunch();
      await openWorkspace(page);
      snapshot = (await workforceSnapshot(page)).snapshot;
      continue;
    }
    if ('assert' in step) {
      for (const check of step.assert) {
        const problem = checkAssert(snapshot, check, input.vars);
        if (problem) throw new Error(failureMessage(input.scenario.id, stepNo, problem));
      }
      continue;
    }
    const command = prepareCommand(input.scenario.id, step.do, input.vars);
    const result = await workforceCommandRaw(input.getPage(), command);
    const expectOk = step.expect?.ok ?? true;
    if (result.ok !== expectOk) {
      throw new Error(failureMessage(
        input.scenario.id,
        stepNo,
        `command ${String(command.action)} expected ok ${expectOk} but was ${result.ok}${result.ok ? '' : `: ${result.message}`}`,
      ));
    }
    if (!result.ok && step.expect?.messageIncludes && !result.message.includes(step.expect.messageIncludes)) {
      throw new Error(failureMessage(
        input.scenario.id,
        stepNo,
        `message did not include ${JSON.stringify(step.expect.messageIncludes)} (was ${JSON.stringify(result.message)})`,
      ));
    }
    if (result.ok) snapshot = result.desk.snapshot as DeskSnapshot;
    if (step.capture) {
      for (const [name, path] of Object.entries(step.capture)) {
        const resolved = String(substitute(path, input.vars));
        const prefixed = resolved.replace(/title=([^.\]]+)/g, (_match, title: string) => `title=${input.scenario.id}: ${title.replace(new RegExp(`^${input.scenario.id}: `), '')}`);
        const value = selectPath(snapshot, prefixed, input.vars);
        if (typeof value !== 'string' || !value) {
          throw new Error(failureMessage(input.scenario.id, stepNo, `capture ${name} from ${prefixed} was empty`));
        }
        input.vars[name] = value;
      }
    }
  }
}
