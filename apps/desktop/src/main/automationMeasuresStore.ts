import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import {
  addAutomationMeasures,
  EMPTY_AUTOMATION_MEASURES,
  type AutomationMeasures,
} from '@mmg/domain/marketing/automationMeasures';
import { renameSyncWithRetry } from '@mmg/domain';

function filePath(): string {
  return path.join(app.getPath('userData'), 'publishing-automation-measures.v1.json');
}

export function loadAutomationMeasures(): AutomationMeasures {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath(), 'utf8')) as AutomationMeasures;
    return { ...EMPTY_AUTOMATION_MEASURES, ...parsed };
  } catch {
    return { ...EMPTY_AUTOMATION_MEASURES };
  }
}

export function recordAutomationMeasures(delta: Partial<AutomationMeasures>): AutomationMeasures {
  const next = addAutomationMeasures(loadAutomationMeasures(), delta);
  const file = filePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(next));
  renameSyncWithRetry(temp, file);
  return next;
}
