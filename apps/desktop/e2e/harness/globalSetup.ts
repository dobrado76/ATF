import fs from 'node:fs';
import path from 'node:path';
import { runsRoot } from './env.js';
import { runsToPrune } from './retention.js';

export default function globalSetup(): void {
  const runId = new Date().toISOString().replaceAll(':', '').replace(/\..+$/, '');
  process.env.MMG_E2E_RUN_ID = runId;
  fs.mkdirSync(path.join(runsRoot, runId), { recursive: true });

  const keep = Number(process.env.MMG_E2E_KEEP_RUNS ?? 10);
  const maxAgeDays = Number(process.env.MMG_E2E_KEEP_DAYS ?? 14);
  const runs = fs.readdirSync(runsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({ name: entry.name, mtimeMs: fs.statSync(path.join(runsRoot, entry.name)).mtimeMs }));
  for (const name of runsToPrune(runs, { keep, maxAgeDays, now: Date.now(), current: runId })) {
    fs.rmSync(path.join(runsRoot, name), { recursive: true, force: true });
  }
}
