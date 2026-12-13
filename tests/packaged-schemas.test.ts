import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { STARTUP_SCHEMA_FILES } from '../packages/domain/src/validateRecord.js';

const repoRoot = path.resolve(import.meta.dirname, '..');

function covered(relativePath: string, filters: string[]): boolean {
  return filters.some((pattern) => {
    if (pattern.endsWith('/**/*')) {
      const dir = pattern.slice(0, -'/**/*'.length);
      return relativePath === dir || relativePath.startsWith(`${dir}/`);
    }
    return relativePath === pattern;
  });
}

describe('packaged schema resources', () => {
  it('ships every schema the installed app reads before the window opens', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'apps/desktop/package.json'), 'utf8')) as {
      build: { extraResources: Array<{ to?: string; filter?: string[] }> };
    };
    const schemas = pkg.build.extraResources.find((item) => item.to === 'schemas');
    const filters = schemas?.filter ?? [];
    const missing = STARTUP_SCHEMA_FILES.filter((relativePath) => !covered(relativePath, filters));
    expect(missing).toEqual([]);
    for (const relativePath of STARTUP_SCHEMA_FILES) {
      expect(fs.existsSync(path.join(repoRoot, 'packages/schemas', relativePath))).toBe(true);
    }
  });
});