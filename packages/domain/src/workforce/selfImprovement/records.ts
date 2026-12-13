import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import type { ImprovementCycle } from './types.js';

export function improvementCyclesRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'improvement-cycles');
}

export function writeImprovementCycle(libraryRoot: string, cycle: ImprovementCycle): ImprovementCycle {
  const dir = improvementCyclesRoot(libraryRoot);
  fs.mkdirSync(dir, { recursive: true });
  writeAtomic(path.join(dir, `${cycle.id}.json`), Buffer.from(`${JSON.stringify(cycle, null, 2)}\n`, 'utf8'));
  return cycle;
}

export function readImprovementCycle(libraryRoot: string, id: string): ImprovementCycle | undefined {
  const file = path.join(improvementCyclesRoot(libraryRoot), `${id}.json`);
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, 'utf8')) as ImprovementCycle;
}

export function listImprovementCycles(libraryRoot: string): ImprovementCycle[] {
  const dir = improvementCyclesRoot(libraryRoot);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as ImprovementCycle)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
