import fs from 'node:fs';
import path from 'node:path';
import { fixturesRootDir } from './fixtures.js';
import type { TestCase } from './types.js';

function safeRelativePath(value: string): boolean {
  return /^[a-zA-Z0-9_ .\\/-]+$/.test(value)
    && !value.startsWith('/') && !value.startsWith('\\')
    && value.split(/[\\/]/).every((part) => Boolean(part) && part !== '.' && part !== '..');
}

function isImportedBomCase(tc: TestCase): boolean {
  return tc.nxSpec?.importedScript !== undefined
    && tc.nxSpec.actions.some((action) => action.op === 'run_command' && action.command?.trim().toUpperCase() === 'EXPORTBOM');
}

function findBomCheckpoint(tc: TestCase, bomFile: string) {
  return tc.assertionPack?.goldenCheckpoints?.find((item) =>
    item.actualOutputFile === bomFile
    && Boolean(item.goldenRelativePath && safeRelativePath(item.goldenRelativePath))
    && (item.format === 'csv' || item.format === 'json')
    && bomFile.toLowerCase().endsWith(`.${item.format}`));
}

/** A completion manifest is execution evidence, not an assertion. */
export function nxVerificationPlanError(tc: TestCase): string | undefined {
  const pack = tc.assertionPack;
  if (!pack || !((pack.domainRules?.length ?? 0) || (pack.goldenCheckpoints?.length ?? 0))) {
    return 'NX execution is not verified: configure at least one assertion or golden checkpoint.';
  }
  if (!isImportedBomCase(tc)) return undefined;
  const bomFile = tc.nxSpec?.bomOutputFile;
  if (!bomFile || !safeRelativePath(bomFile) || !/\.(csv|json)$/i.test(bomFile)) {
    return 'Imported EXPORTBOM requires a safe workspace-relative CSV or JSON bomOutputFile and a golden comparison; XML BOM comparison is not supported.';
  }
  const checkpoint = findBomCheckpoint(tc, bomFile);
  if (!checkpoint) {
    return 'Imported EXPORTBOM requires a golden checkpoint comparing the configured bomOutputFile.';
  }
  return undefined;
}

export function nxBomGoldenError(tc: TestCase, libraryRoot: string): string | undefined {
  if (!isImportedBomCase(tc)) return undefined;
  const bomFile = tc.nxSpec?.bomOutputFile;
  if (!bomFile) return 'Imported EXPORTBOM has no configured BOM output file.';
  const checkpoint = findBomCheckpoint(tc, bomFile);
  const golden = checkpoint?.goldenRelativePath;
  if (!golden || !safeRelativePath(golden) || !fs.existsSync(path.join(fixturesRootDir(libraryRoot), golden))
    || !fs.statSync(path.join(fixturesRootDir(libraryRoot), golden)).isFile()) {
    return 'Imported EXPORTBOM requires an existing golden BOM fixture.';
  }
  return undefined;
}

/** An absent BOM is incomplete execution, not a product comparison failure. */
export function nxBomEvidenceError(tc: TestCase, workDir: string): string | undefined {
  if (!isImportedBomCase(tc)) return undefined;
  const bomFile = tc.nxSpec?.bomOutputFile;
  if (!bomFile) return 'Imported EXPORTBOM has no configured BOM output file.';
  const fullPath = path.join(workDir, bomFile);
  if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
    return `Imported EXPORTBOM did not produce the configured BOM output: ${bomFile}.`;
  }
  return undefined;
}
