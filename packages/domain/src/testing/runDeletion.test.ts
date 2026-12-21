import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { deleteTestRun } from './store.js';

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function fixture(): { root: string; runs: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-run-delete-'));
  roots.push(root);
  const runs = path.join(root, 'testing', 'runs');
  for (const id of ['RUN-A', 'RUN-B']) {
    const dir = path.join(runs, id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'run.json'), JSON.stringify({ id }));
    fs.writeFileSync(path.join(dir, 'evidence.txt'), `evidence ${id}`);
  }
  return { root, runs };
}

describe('test run deletion safety', () => {
  it.each(['', ' ', '!!!', '../', 'RUN-/A', 'RUN-A ', 'RUN-UNKNOWN', 'run-a'])('preserves all runs for invalid, unknown, or non-exact ID %j', (id) => {
    const { root, runs } = fixture();
    expect(deleteTestRun(root, id)).toBe(false);
    for (const name of ['RUN-A', 'RUN-B']) {
      expect(fs.readFileSync(path.join(runs, name, 'run.json'), 'utf8')).toBe(JSON.stringify({ id: name }));
      expect(fs.readFileSync(path.join(runs, name, 'evidence.txt'), 'utf8')).toBe(`evidence ${name}`);
    }
  });

  it('deletes only the exactly identified run and its artifacts', () => {
    const { root, runs } = fixture();
    expect(deleteTestRun(root, 'RUN-A')).toBe(true);
    expect(fs.existsSync(path.join(runs, 'RUN-A'))).toBe(false);
    expect(fs.readFileSync(path.join(runs, 'RUN-B', 'evidence.txt'), 'utf8')).toBe('evidence RUN-B');
    expect(deleteTestRun(root, 'RUN-A')).toBe(false);
  });

  it('accepts existing safe legacy IDs and handles an absent runs directory', () => {
    const { root, runs } = fixture();
    const legacy = path.join(runs, 'legacy_123');
    fs.mkdirSync(legacy);
    fs.writeFileSync(path.join(legacy, 'run.json'), '{}');
    expect(deleteTestRun(root, 'legacy_123')).toBe(true);
    expect(fs.existsSync(path.join(runs, 'RUN-A', 'run.json'))).toBe(true);
    fs.rmSync(runs, { recursive: true });
    expect(deleteTestRun(root, 'RUN-A')).toBe(false);
  });
});
