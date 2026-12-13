import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  deleteUiObject,
  listUiObjects,
  mergeUiMapMarkdown,
  proposeLocatorHeal,
  rankLocators,
  resolveLocatorHeal,
  saveUiObject,
} from './index.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-obj-'));
  tempDirs.push(dir);
  return dir;
}

describe('UI object repository & self-healing proposals', () => {
  it('ranks locators by accessibility priority, manages heal proposals, and syncs UI map', () => {
    const root = tempRoot();
    const ranked = rankLocators([
      { strategy: 'css', value: '#save-btn' },
      { strategy: 'role', value: 'button[name="Save"]' },
      { strategy: 'testId', value: 'save-button' },
    ]);
    expect(ranked.map((l) => l.strategy)).toEqual(['role', 'testId', 'css']);

    const saved = saveUiObject(root, {
      name: 'Save button',
      screen: 'Editor',
      locators: [{ strategy: 'css', value: '.btn-save' }],
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;

    const proposed = proposeLocatorHeal(root, saved.object.id, {
      proposedStrategy: 'role',
      proposedValue: 'button[name="Save changes"]',
      reason: 'CSS class renamed in build 42',
    });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;

    const accepted = resolveLocatorHeal(root, saved.object.id, proposed.proposal.id, 'accepted');
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    expect(accepted.object.locators[0]?.strategy).toBe('role');

    const md = mergeUiMapMarkdown('# UI map\n\nExisting notes.\n', listUiObjects(root));
    expect(md).toContain('## Object Repository (synced from ATF)');
    expect(md).toContain('Save button');
    expect(md).toContain('role: button[name="Save changes"]');

    expect(deleteUiObject(root, saved.object.id)).toBe(true);
    expect(listUiObjects(root)).toHaveLength(0);
  });
});
