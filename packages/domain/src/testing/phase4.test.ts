import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  compareRgbaBuffers,
  deleteVisualBaseline,
  listVisualBaselines,
  saveVisualBaselineMeta,
} from './visualDiff.js';
import { executeTestingTool, TESTING_TOOL_NAMES } from '../agentSurfaces/testingTools.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-p4-'));
  tempDirs.push(dir);
  return dir;
}

describe('Phase 4 — Visual diff & Test Desk agent tools', () => {
  it('compares RGBA buffers with tolerance and ignore masks', () => {
    const w = 4;
    const h = 4;
    const base = new Uint8Array(w * h * 4).fill(100);
    const actual = new Uint8Array(base);

    // Exact match
    const eq = compareRgbaBuffers(base, actual, w, h, { thresholdPct: 0 });
    expect(eq.passed).toBe(true);
    expect(eq.mismatchedPixels).toBe(0);

    // Change pixel (1,1) dramatically
    const idx = (1 * w + 1) * 4;
    actual[idx] = 250;
    const diff = compareRgbaBuffers(base, actual, w, h, { thresholdPct: 1 });
    expect(diff.passed).toBe(false);
    expect(diff.mismatchedPixels).toBe(1);

    // Mask out pixel (1,1)
    const masked = compareRgbaBuffers(base, actual, w, h, {
      thresholdPct: 0,
      masks: [{ x: 1, y: 1, width: 1, height: 1 }],
    });
    expect(masked.passed).toBe(true);
    expect(masked.mismatchedPixels).toBe(0);
  });

  it('persists visual baseline metadata and exposes safe Test Desk agent tools', () => {
    const root = tempRoot();
    expect(TESTING_TOOL_NAMES.some((n) => /delete|publish|approve/i.test(n))).toBe(false);

    saveVisualBaselineMeta(root, {
      id: 'home-screen',
      name: 'Home Screen',
      screen: 'Home',
      imageRelativePath: 'testing/baselines/home-screen.png',
      width: 1280,
      height: 720,
      masks: [],
      approvedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    expect(listVisualBaselines(root)).toHaveLength(1);
    expect(deleteVisualBaseline(root, 'home-screen')).toBe(true);

    const createdCase = executeTestingTool({
      tool: 'prepareTestCase',
      libraryRoot: root,
      args: {
        title: 'Agent-authored API check',
        folder: 'Regression',
        kind: 'http_api',
        httpRequest: { method: 'GET', path: 'http://127.0.0.1:3000/health', expectedStatus: 200 },
      },
    });
    expect(createdCase.ok).toBe(true);

    const createdObj = executeTestingTool({
      tool: 'prepareUiObject',
      libraryRoot: root,
      args: {
        name: 'Submit',
        screen: 'Login',
        locators: [{ strategy: 'css', value: '#submit' }],
      },
    });
    expect(createdObj.ok).toBe(true);
    const objId = (createdObj.output?.object as { id: string }).id;

    const heal = executeTestingTool({
      tool: 'prepareLocatorHeal',
      libraryRoot: root,
      args: {
        objectId: objId,
        proposedStrategy: 'role',
        proposedValue: 'button[name="Sign in"]',
        reason: 'Button id changed',
      },
    });
    expect(heal.ok).toBe(true);

    const listed = executeTestingTool({ tool: 'listTestCases', libraryRoot: root });
    expect(listed.ok).toBe(true);
    expect((listed.output?.cases as unknown[]).length).toBe(1);
  });
});
