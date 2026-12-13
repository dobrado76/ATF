/**
 * Performance spot-check on the representative LSM Studio fixture.
 * Budgets are soft gates for Phase 10 (local-first private use).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findProductRoot, loadLibrary, privateLibrary, rebuildIndex, validateLibrary } from '@mmg/domain';

const fixture = privateLibrary(
  'lsm-studio-complete',
  findProductRoot(path.dirname(fileURLToPath(import.meta.url))),
);

const budgetsMs = {
  load: 2_000,
  validate: 3_000,
  rebuildIndex: 3_000,
};

function timed<T>(label: string, fn: () => T): { label: string; ms: number; result: T } {
  const start = performance.now();
  const result = fn();
  return { label, ms: Math.round(performance.now() - start), result };
}

const load = timed('loadLibrary', () => loadLibrary(fixture));
const validate = timed('validateLibrary', () => validateLibrary(fixture));
const rebuild = timed('rebuildIndex', () => rebuildIndex(fixture));

const report = {
  fixture,
  entityCount: rebuild.result.entities.length,
  timingsMs: {
    load: load.ms,
    validate: validate.ms,
    rebuildIndex: rebuild.ms,
  },
  budgetsMs,
  ok:
    load.ms <= budgetsMs.load &&
    validate.ms <= budgetsMs.validate &&
    rebuild.ms <= budgetsMs.rebuildIndex &&
    validate.result.ok,
};

console.log(JSON.stringify(report, null, 2));
if (!report.ok) {
  console.error('Performance or validation budget failed.');
  process.exit(1);
}
