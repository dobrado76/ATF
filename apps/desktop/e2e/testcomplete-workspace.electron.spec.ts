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
    fs.mkdirSync(path.join(project, 'KeywordTests'), { recursive: true });
    fs.mkdirSync(path.join(project, 'TestedApps'), { recursive: true });
    fs.writeFileSync(path.join(project, 'Example.mds'), '<Root><children><child type="Script" path="Script\\Script.tcScript"/><child type="Keyword Testing" path="KeywordTests\\KeywordTests.tcKDT"/><child type="Tested Applications" path="TestedApps\\TestedApps.tcTAs"/></children></Root>');
    fs.writeFileSync(path.join(project, 'Script', 'Script.tcScript'), '<Root><children><child name="Main" path="Main.js"/></children></Root>');
    fs.writeFileSync(path.join(project, 'Script', 'Main.js'), 'function ExampleRoutine() { LogStep("mock example"); }\n');
    fs.writeFileSync(path.join(project, 'KeywordTests', 'KeywordTests.tcKDT'), '<Root><children><child name="ExampleKeyword" path="Example.tcKDTest"/></children></Root>');
    fs.writeFileSync(path.join(project, 'KeywordTests', 'Example.tcKDTest'), '<Root><TestData><Children><Operation Type="{206B0810-0B42-45AB-90F5-9F8DF0D669D2}"><Data Unit="Main" TestName="Missing"/></Operation></Children></TestData></Root>');
    fs.writeFileSync(path.join(project, 'TestedApps', 'TestedApps.tcTAs'), '<Root><children><child><config nodeName="ExampleApp" enabled="True"><runModeParams activeRunMode="Simple"><param name="Simple" fileName="example.exe" filePath="C:\\Example"/></runModeParams></config></child></children></Root>');
    const preview = prepareTestCompleteImport(root, path.join(project, 'Example.mds'));
    commitTestCompleteImport(root, preview.token);
    fs.writeFileSync(path.join(root, 'testing', 'scripts', 'standalone.test.js'), 'function Standalone() {}\n');
  },
});

test('opens a persisted project script in the editor without running it', async () => {
  const page = mcc.page;
  await page.evaluate(() => { window.location.hash = '#/tests'; });
  await page.getByRole('button', { name: 'Scripts', exact: true }).click();
  const explorer = page.getByRole('region', { name: 'TestComplete project explorer' });
  await expect(explorer).toBeVisible();
  await explorer.getByText('Example project', { exact: true }).click();
  await explorer.getByText('TestedApps (1)', { exact: true }).click();
  await expect(explorer).toContainText('ExampleApp');
  await expect(explorer).toContainText('not launched by mock runs');
  await explorer.getByText('Script (1)', { exact: true }).click();
  await explorer.getByRole('button', { name: 'Main.js' }).click();
  await expect(page.locator('.cm-content')).toContainText('ExampleRoutine');
  await expect(page.getByRole('button', { name: 'VS Code debug configuration' })).toBeDisabled();
  await expect(page.getByText('Imported TestComplete scripts are review-only', { exact: false })).toBeVisible();
  await page.getByLabel('Open script').selectOption({ label: 'standalone.test.js' });
  await expect(page.getByRole('button', { name: 'VS Code debug configuration' })).toBeEnabled();
  await explorer.getByRole('button', { name: 'Main.js' }).click();
  await expect(explorer).toContainText('No source JavaScript executes');
  await explorer.getByRole('button', { name: 'Run mock' }).click();
  const results = page.getByRole('region', { name: 'TestComplete results' });
  await expect(results).toContainText('Mock run results: blocked');
  await expect(results).toContainText('mock example');
  await expect(results).toContainText('no comparison passed');
  await expect(results).toContainText('junit.xml');
  await explorer.getByText('KeywordTests (1)', { exact: true }).click();
  await explorer.getByText('ExampleKeyword', { exact: true }).click();
  await explorer.getByLabel('Change ExampleKeyword step 1 target').selectOption({ label: 'Main.ExampleRoutine' });
  await expect(explorer).toContainText('ATF override (original Main.Missing missing)');
  await explorer.getByRole('button', { name: 'Run keyword mock' }).click();
  await expect(results).toContainText('mock example');
  await expect(results).toContainText('original Main.Missing (missing)');
  await expect(results).toContainText('blocked');
  await explorer.getByRole('button', { name: 'Use original target' }).click();
  await expect(explorer).toContainText('blocked: missing routine');
  const reopened = await mcc.ctx.relaunch();
  await reopened.evaluate(() => { window.location.hash = '#/tests'; });
  await reopened.getByRole('button', { name: 'Scripts', exact: true }).click();
  await reopened.getByRole('tab', { name: 'Results', exact: true }).click();
  const saved = reopened.getByLabel('Saved TestComplete runs');
  await expect(saved.locator('option')).toHaveCount(3);
  const id = await saved.locator('option').nth(1).getAttribute('value');
  expect(id).toBeTruthy();
  await saved.selectOption(id!);
  await expect(reopened.getByRole('region', { name: 'TestComplete results' })).toContainText('mock example');
  await expect(reopened.getByRole('region', { name: 'TestComplete results' })).toContainText('original Main.Missing (missing)');
});
