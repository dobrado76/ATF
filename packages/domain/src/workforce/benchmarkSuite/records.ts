import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import {
  BENCHMARK_SUITE_SCHEMA,
  BENCHMARK_SUITE_SCHEMA_VERSION,
  type BenchmarkComparison,
  type BenchmarkRun,
  type BenchmarkSuiteStore,
} from './types.js';

export function benchmarkSuiteRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'benchmark-suite');
}

function storePath(libraryRoot: string): string {
  return path.join(benchmarkSuiteRoot(libraryRoot), 'registry.json');
}

export function emptyBenchmarkSuiteStore(now: string): BenchmarkSuiteStore {
  return {
    schema: BENCHMARK_SUITE_SCHEMA,
    schemaVersion: BENCHMARK_SUITE_SCHEMA_VERSION,
    runs: [],
    comparisons: [],
    updatedAt: now,
  };
}

function isStore(value: unknown): value is BenchmarkSuiteStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as BenchmarkSuiteStore;
  return row.schema === BENCHMARK_SUITE_SCHEMA && Array.isArray(row.runs);
}

export function readBenchmarkSuiteStore(
  libraryRoot: string,
  now = new Date().toISOString(),
): BenchmarkSuiteStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyBenchmarkSuiteStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyBenchmarkSuiteStore(now);
    return {
      ...parsed,
      schemaVersion: BENCHMARK_SUITE_SCHEMA_VERSION,
      runs: parsed.runs ?? [],
      comparisons: parsed.comparisons ?? [],
    };
  } catch {
    return emptyBenchmarkSuiteStore(now);
  }
}

export function writeBenchmarkSuiteStore(libraryRoot: string, store: BenchmarkSuiteStore): void {
  fs.mkdirSync(benchmarkSuiteRoot(libraryRoot), { recursive: true });
  const next: BenchmarkSuiteStore = {
    ...store,
    schema: BENCHMARK_SUITE_SCHEMA,
    schemaVersion: BENCHMARK_SUITE_SCHEMA_VERSION,
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function upsertBenchmarkRun(
  store: BenchmarkSuiteStore,
  run: BenchmarkRun,
  now: string,
): BenchmarkSuiteStore {
  const runs = [...store.runs];
  const idx = runs.findIndex((item) => item.id === run.id);
  if (idx >= 0) runs[idx] = run;
  else runs.unshift(run);
  return { ...store, runs: runs.slice(0, 200), updatedAt: now };
}

export function upsertBenchmarkComparison(
  store: BenchmarkSuiteStore,
  comparison: BenchmarkComparison,
  now: string,
): BenchmarkSuiteStore {
  const comparisons = [...store.comparisons];
  const idx = comparisons.findIndex((item) => item.id === comparison.id);
  if (idx >= 0) comparisons[idx] = comparison;
  else comparisons.unshift(comparison);
  return { ...store, comparisons: comparisons.slice(0, 100), updatedAt: now };
}
