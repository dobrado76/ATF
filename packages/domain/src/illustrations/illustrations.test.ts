import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initLibrary } from '../initLibrary.js';
import {
  CAPABILITY_ILLUSTRATIONS,
  getIllustration,
  ILLUSTRATION_SURFACES,
  listIllustrationSummaries,
} from './index.js';

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('self-illustrating capability catalogue', () => {
  it('covers the universal surfaces without empty entries', () => {
    for (const surface of ILLUSTRATION_SURFACES) {
      const rows = listIllustrationSummaries(surface);
      expect(rows.length, surface).toBeGreaterThanOrEqual(1);
      for (const row of rows) {
        expect(row.title.length).toBeGreaterThan(3);
        expect(row.teaches.length).toBeGreaterThan(0);
        const full = getIllustration(row.id);
        expect(full?.fictional).toBe(true);
        expect(full?.origin).toBe('application_resource');
        expect(full?.narrative.length).toBeGreaterThan(40);
        expect(full?.disclaimer).toMatch(/not part of this organisation/i);
      }
    }
    expect(CAPABILITY_ILLUSTRATIONS.length).toBeGreaterThanOrEqual(ILLUSTRATION_SURFACES.length);
  });

  it('does not write illustration records into a new library', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-illust-'));
    temps.push(root);
    initLibrary({ root, name: 'Illustration empty library', timeZone: 'UTC' });
    expect(listIllustrationSummaries().length).toBe(CAPABILITY_ILLUSTRATIONS.length);
    expect(fs.existsSync(path.join(root, 'workforce', 'work-specifications'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'workforce', 'hitl'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'workforce', 'skills'))).toBe(false);
    const names = fs.readdirSync(root);
    expect(names).not.toContain('illustrations');
  });
});
