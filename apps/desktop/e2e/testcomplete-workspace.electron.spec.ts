import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { useMcc } from './harness/launch.js';

const mcc = useMcc({
  prefix: 'testcomplete-workspace',
  fixture: 'empty',
  prepare(root) {
    const scripts = path.join(root, 'testing', 'scripts');
    const imports = path.join(root, 'testing', 'imports', 'testcomplete');
    fs.mkdirSync(scripts, { recursive: true });
    fs.mkdirSync(imports, { recursive: true });
    fs.writeFileSync(path.join(scripts, 'TC-12345678-Main.js'), 'throw new Error("source must not execute");\nfunction Main() {\n  return 1;\n}\n');
    fs.writeFileSync(path.join(scripts, 'TC-12345678-Utils.js'), 'function Utility() {}\n// TODO improve utility\n');
    fs.writeFileSync(path.join(imports, '12345678.project.json'), JSON.stringify({
      projectName: 'BOMCompare',
      units: [
        { original: 'Main.js', imported: 'TC-12345678-Main.js' },
        { original: 'Utils.js', imported: 'TC-12345678-Utils.js' },
      ],
      keywords: [{ name: 'Example', operations: [{ kind: 'run-script', unit: 'Main', routine: 'Main' }] }],
      mappedObjects: [{ name: 'App', path: 'Sys.App', properties: { Name: 'App' } }],
      executionPlan: [
        { name: 'Main', enabled: true, unit: 'Main', routine: 'Main' },
        { name: 'Second', enabled: true, unit: 'Main', routine: 'Main' },
      ],
    }));
    const resultId = '12345678-1234-1234-1234-123456789abc';
    const resultDirectory = path.join(imports, 'runs', resultId);
    fs.mkdirSync(resultDirectory, { recursive: true });
    fs.writeFileSync(path.join(resultDirectory, 'result.json'), JSON.stringify({
      id: resultId, projectId: '12345678', status: 'blocked', logs: ['Mock run only; no NX execution.'],
    }));
  },
});

test('docked workspace opens Main, switches units, saves edits and resizes', async () => {
  const page = mcc.page;
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => { window.location.hash = '#/tests'; });
  await expect(page.getByRole('heading', { name: 'Test Suite' })).toBeVisible();
  await page.getByRole('button', { name: 'Scripts', exact: true }).click();
  const tree = page.getByRole('navigation', { name: 'Project Explorer' });
  await expect(tree.getByText('BOMCompare')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Main.js', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.cm-content')).toContainText('function Main');
  const treeBounds = await tree.boundingBox();
  const editorBounds = await page.locator('.tc-code-editor').boundingBox();
  expect(treeBounds).not.toBeNull();
  expect(editorBounds).not.toBeNull();
  expect(editorBounds!.x).toBeGreaterThan(treeBounds!.x + treeBounds!.width);
  expect(editorBounds!.width).toBeGreaterThan(treeBounds!.width);
  expect((await page.locator('.cm-editor').boundingBox())!.height).toBeGreaterThan(200);
  const dockBounds = await page.getByRole('region', { name: 'Workspace results' }).boundingBox();
  expect(dockBounds!.y).toBeGreaterThanOrEqual(editorBounds!.y + editorBounds!.height);
  await expect(page.getByRole('button', { name: 'Object Browser (unavailable)' })).toBeDisabled();
  await expect(page.getByRole('tab', { name: 'Search / Replace Results' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Bookmarks' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'To Do' })).toBeVisible();
  await page.getByText('Debug', { exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'TestComplete debugger unavailable' })).toBeDisabled();
  await page.getByText('Debug', { exact: true }).first().click();
  await page.getByText('Help', { exact: true }).click();
  await expect(page.getByText('Run checks the plan without executing')).toBeVisible();
  await page.getByText('Help', { exact: true }).click();
  await page.getByText('Tools', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Inspect name mappings' })).toBeVisible();
  await page.getByText('Tools', { exact: true }).click();
  await page.screenshot({ path: test.info().outputPath('workspace-wide.png') });

  await tree.getByRole('button', { name: 'Utils.js' }).click();
  await expect(page.getByRole('tab', { name: 'Utils.js', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.cm-content')).toContainText('function Utility');
  await expect(page.getByLabel('Outline').getByRole('button', { name: 'Utility : 1' })).toBeVisible();
  await page.getByRole('tab', { name: 'To Do' }).click();
  await expect(page.getByRole('region', { name: 'Workspace results' })).toContainText('Line 2: // TODO improve utility');
  await page.getByRole('tab', { name: 'Search / Replace Results' }).click();
  await page.getByLabel('Search current script').fill('Utility');
  await expect(page.getByRole('region', { name: 'Workspace results' })).toContainText('2 matching lines');
  await page.getByRole('region', { name: 'Workspace results' }).getByRole('button', { name: /Line 2:/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Ln 2' })).toBeVisible();
  await page.getByRole('button', { name: 'Bookmark line' }).click();
  await expect(page.getByRole('region', { name: 'Workspace results' })).toContainText('Utils.js:2');
  await page.getByRole('button', { name: 'Find / replace' }).click();
  await expect(page.locator('.cm-search')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.insertText('// discarded');
  await page.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(page.locator('.cm-content')).not.toContainText('// discarded');
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.insertText('// edited');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => fs.readFileSync(path.join(mcc.ctx.paths.libraryRoot, 'testing', 'scripts', 'TC-12345678-Utils.js'), 'utf8')).toContain('// edited');

  const separator = page.getByRole('separator', { name: 'Resize Project Explorer' });
  const before = Number(await separator.getAttribute('aria-valuenow'));
  await separator.focus();
  await page.keyboard.press('ArrowRight');
  await expect(separator).toHaveAttribute('aria-valuenow', String(before + 10));
  await page.setViewportSize({ width: 900, height: 700 });
  await expect(tree).toBeVisible();
  await expect(page.locator('.cm-content')).toBeVisible();
  expect((await page.locator('.tc-code-editor').boundingBox())!.width).toBeGreaterThan(250);
  await page.screenshot({ path: test.info().outputPath('workspace-narrow.png') });
  await tree.getByRole('button', { name: 'Example' }).click();
  await expect(page.getByRole('region', { name: 'Keyword Test' })).toContainText('Main');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  const check = page.getByRole('region', { name: 'Safety check' });
  await expect(check).toContainText('no TestComplete or NX execution');
  await expect(check).toContainText('was not executed: TestComplete runtime is unsupported');
  await expect(check).toContainText('TC-12345678-Main.js:2');
  await expect(check).toContainText('[blocked]');
  await expect(check).toContainText('2 / 2');
  await expect(page.getByText('MOCK — blocked', { exact: false })).toBeVisible();
  await check.getByRole('button', { name: 'Rerun safety check' }).click();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(check).toContainText('cancelled');

  await tree.getByRole('button', { name: 'Utils.js' }).click();
  await tree.getByText('Name Mapping (1)').click();
  await tree.getByRole('button', { name: 'Sys.App' }).click();
  await expect(page.getByRole('region', { name: 'Name Mapping' })).toContainText('Sys.App');
  await tree.getByText('Scripts (2)').click();
  await expect(tree.getByRole('button', { name: 'Utils.js' })).toBeHidden();
  await page.reload();
  await page.getByRole('button', { name: 'Scripts', exact: true }).click();
  await expect(page.getByRole('separator', { name: 'Resize Project Explorer' })).toHaveAttribute('aria-valuenow', String(before + 10));
  await expect(tree.getByRole('button', { name: 'Sys.App' })).toHaveAttribute('aria-pressed', 'true');
  await expect(tree.getByRole('button', { name: 'Utils.js' })).toBeHidden();
  await expect(page.getByRole('region', { name: 'Name Mapping' })).toContainText('Sys.App');
  await page.getByRole('tab', { name: 'Bookmarks' }).click();
  await page.getByRole('region', { name: 'Workspace results' }).getByRole('button', { name: 'Utils.js:2', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Ln 2' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Utils.js', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('region', { name: 'Workspace results' }).getByRole('button', { name: /Remove bookmark/ }).click();
  await expect(page.getByRole('region', { name: 'Workspace results' })).toContainText('No bookmarks');
});
