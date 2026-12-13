import fs from 'node:fs';
import path from 'node:path';
import type { TestFlow } from './flowTypes.js';
import { validateTestFlow } from './flowGraph.js';
import { makeTestingId } from './validate.js';

function flowsDir(libraryRoot: string): string {
  return path.join(libraryRoot, 'testing', 'flows');
}

function safeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '');
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, filePath);
}

export function listTestFlows(libraryRoot: string): TestFlow[] {
  const dir = flowsDir(libraryRoot);
  if (!fs.existsSync(dir)) return [];
  const out: TestFlow[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    try {
      out.push(JSON.parse(fs.readFileSync(path.join(dir, entry.name), 'utf8')) as TestFlow);
    } catch {
      // Skip corrupt flow files.
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export function getTestFlow(libraryRoot: string, id: string): TestFlow | undefined {
  const file = path.join(flowsDir(libraryRoot), `${safeId(id)}.json`);
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, 'utf8')) as TestFlow;
}

export function saveTestFlow(
  libraryRoot: string,
  input: Omit<TestFlow, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
): { ok: true; flow: TestFlow } | { ok: false; errors: string[] } {
  const check = validateTestFlow(input);
  if (!check.ok) return check;
  const now = new Date().toISOString();
  const id = input.id ? safeId(input.id) : makeTestingId('FLW');
  const existing = input.id ? getTestFlow(libraryRoot, id) : undefined;
  const flow: TestFlow = {
    ...input,
    id,
    name: input.name.trim(),
    variables: input.variables ?? {},
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  writeJsonAtomic(path.join(flowsDir(libraryRoot), `${id}.json`), flow);
  return { ok: true, flow };
}

export function deleteTestFlow(libraryRoot: string, id: string): boolean {
  const file = path.join(flowsDir(libraryRoot), `${safeId(id)}.json`);
  if (!fs.existsSync(file)) return false;
  fs.unlinkSync(file);
  return true;
}
