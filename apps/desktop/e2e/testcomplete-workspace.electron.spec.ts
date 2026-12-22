import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { commitTestCompleteImport, prepareTestCompleteImport } from '../src/main/testing/testCompleteImport.js';
import { useMcc } from './harness/launch.js';

const mcc = useMcc({
  prefix: 'testcomplete',
  prepare(root) {
    const project = path.join(root, 'testing', 'fixtures', 'example-project');
    fs.mkdirSync(path.join(project, 'Script'), { recursive: true });
    fs.writeFileSync(path.join(project, 'Example.mds'), '<Root><children><child type="Script" path="Script\\Script.tcScript"/></children></Root>');
    fs.writeFileSync(path.join(project, 'Script', 'Script.tcScript'), '<Root><children><child name="Main" path="Main.js"/></children></Root>');
    fs.writeFileSync(path.join(project, 'Script', 'Main.js'), 'function ExampleRoutine() { LogStep("mock example"); }\n');
    const preview = prepareTestCompleteImport(root, path.join(project, 'Example.mds'));
    commitTestCompleteImport(root, preview.token);
  },
});

test('opens a persisted project script in the editor without running it', async () => {
  const page = mcc.page;
  await page.evaluate(() => { window.location.hash = '#/tests'; });
  await page.getByRole('button', { name: 'Scripts', exact: true }).click();
  const explorer = page.getByRole('region', { name: 'TestComplete project explorer' });
  await expect(explorer).toBeVisible();
  await explorer.getByText('Example project', { exact: true }).click();
  await explorer.getByText('Script (1)', { exact: true }).click();
  await explorer.getByRole('button', { name: 'Main.js' }).click();
  await expect(page.locator('.cm-content')).toContainText('ExampleRoutine');
  await expect(explorer).toContainText('No source JavaScript executes');
  await explorer.getByRole('button', { name: 'Run mock' }).click();
  const results = page.getByRole('region', { name: 'TestComplete results' });
  await expect(results).toContainText('Mock run results: blocked');
  await expect(results).toContainText('mock example');
  await expect(results).toContainText('no comparison passed');
  await expect(results).toContainText('junit.xml');
});
