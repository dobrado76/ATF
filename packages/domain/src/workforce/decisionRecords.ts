import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../wiki/paths.js';

export type DecisionRecord = {
  id: string;
  createdAt: string;
  updatedAt: string;
  employeeId?: string;
  positionId?: string;
  problem: string;
  options: string[];
  criteria: string[];
  recommendation: string;
  evidence: string[];
  uncertainties: string[];
  jevUsed: boolean;
  jevSummary?: string;
  jevStateHash?: string;
  outcome?: string;
  policyProfile?: string;
};

export function decisionRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'decisions');
}

export function writeDecisionRecord(libraryRoot: string, record: DecisionRecord): DecisionRecord {
  const dir = decisionRoot(libraryRoot);
  fs.mkdirSync(dir, { recursive: true });
  const next = { ...record, updatedAt: new Date().toISOString() };
  writeAtomic(path.join(dir, `${record.id}.json`), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
  return next;
}

export function readDecisionRecord(libraryRoot: string, id: string): DecisionRecord | undefined {
  const file = path.join(decisionRoot(libraryRoot), `${id}.json`);
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, 'utf8')) as DecisionRecord;
}

export function listDecisionRecords(libraryRoot: string): DecisionRecord[] {
  const dir = decisionRoot(libraryRoot);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as DecisionRecord)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function createDecisionRecord(input: {
  libraryRoot: string;
  id: string;
  problem: string;
  options?: string[];
  criteria?: string[];
  recommendation: string;
  evidence?: string[];
  uncertainties?: string[];
  jevUsed: boolean;
  jevSummary?: string;
  jevStateHash?: string;
  employeeId?: string;
  positionId?: string;
  outcome?: string;
  policyProfile?: string;
}): DecisionRecord {
  const now = new Date().toISOString();
  return writeDecisionRecord(input.libraryRoot, {
    id: input.id,
    createdAt: now,
    updatedAt: now,
    problem: input.problem,
    options: input.options ?? [],
    criteria: input.criteria ?? [],
    recommendation: input.recommendation,
    evidence: input.evidence ?? [],
    uncertainties: input.uncertainties ?? [],
    jevUsed: input.jevUsed,
    ...(input.jevSummary ? { jevSummary: input.jevSummary } : {}),
    ...(input.jevStateHash ? { jevStateHash: input.jevStateHash } : {}),
    ...(input.employeeId ? { employeeId: input.employeeId } : {}),
    ...(input.positionId ? { positionId: input.positionId } : {}),
    ...(input.outcome ? { outcome: input.outcome } : {}),
    ...(input.policyProfile ? { policyProfile: input.policyProfile } : {}),
  });
}
