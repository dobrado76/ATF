import fs from 'node:fs';
import path from 'node:path';
import { hashBytes, readBytes, resolveInside, writeAtomic } from './paths.js';

export type TransactionArea = 'vault' | 'library';

export type TransactionFile = {
  area: TransactionArea;
  relativePath: string;
  baseHash: string;
  stagedHash: string;
  applied: boolean;
};

export type TransactionConflict = {
  relativePath: string;
  area: TransactionArea;
  currentHash: string;
  baseHash: string;
  stagedHash: string;
};

export type TransactionJournal = {
  id: string;
  state: 'staged' | 'applying' | 'committed' | 'conflict';
  files: TransactionFile[];
  conflicts: TransactionConflict[];
  includesPageState: boolean;
};

export type PlannedWrite = {
  area: TransactionArea;
  relativePath: string;
  next: Buffer;
  baseHash: string;
};

const PAGE_STATE = 'knowledge/page-state.json';

function journalPath(libraryRoot: string, id: string): string {
  return path.join(libraryRoot, 'knowledge', 'transactions', id, 'journal.json');
}

function copyPath(libraryRoot: string, id: string, kind: 'base' | 'staged', file: Pick<TransactionFile, 'area' | 'relativePath'>): string {
  return path.join(libraryRoot, 'knowledge', 'transactions', id, kind, file.area, file.relativePath);
}

function areaRoot(libraryRoot: string, vaultRoot: string, area: TransactionArea): string {
  return area === 'vault' ? vaultRoot : libraryRoot;
}

function currentHash(libraryRoot: string, vaultRoot: string, file: Pick<TransactionFile, 'area' | 'relativePath'>): string {
  return hashBytes(readBytes(resolveInside(areaRoot(libraryRoot, vaultRoot, file.area), file.relativePath)));
}

function writeJournal(libraryRoot: string, journal: TransactionJournal): void {
  writeAtomic(journalPath(libraryRoot, journal.id), Buffer.from(`${JSON.stringify(journal, null, 2)}\n`, 'utf8'));
}

export function readJournal(libraryRoot: string, id: string): TransactionJournal {
  const absolute = journalPath(libraryRoot, id);
  return JSON.parse(fs.readFileSync(absolute, 'utf8')) as TransactionJournal;
}

/**
 * Stage every file, including page-state, before any vault byte changes.
 * Apply writes a file only when its current hash is the base hash.
 * Rollback restores only files this transaction applied, and only while they
 * still match the staged hash. Any other bytes are left for reconciliation.
 */
export function stageTransaction(input: {
  libraryRoot: string;
  vaultRoot: string;
  id: string;
  files: PlannedWrite[];
}): { ok: true; journal: TransactionJournal } | { ok: false; message: string; conflicts: TransactionConflict[] } {
  const conflicts: TransactionConflict[] = [];
  const files: TransactionFile[] = [];
  for (const file of input.files) {
    const current = currentHash(input.libraryRoot, input.vaultRoot, file);
    const stagedHash = hashBytes(file.next);
    if (current !== file.baseHash) {
      conflicts.push({
        relativePath: file.relativePath,
        area: file.area,
        currentHash: current,
        baseHash: file.baseHash,
        stagedHash,
      });
      continue;
    }
    files.push({
      area: file.area,
      relativePath: file.relativePath,
      baseHash: file.baseHash,
      stagedHash,
      applied: false,
    });
  }
  if (conflicts.length) {
    return { ok: false, message: 'A file changed before the transaction was staged. Nothing was written.', conflicts };
  }
  const directory = path.join(input.libraryRoot, 'knowledge', 'transactions', input.id);
  fs.mkdirSync(directory, { recursive: true });
  for (const file of files) {
    const current = readBytes(resolveInside(areaRoot(input.libraryRoot, input.vaultRoot, file.area), file.relativePath));
    if (current) writeAtomic(copyPath(input.libraryRoot, input.id, 'base', file), current);
    const planned = input.files.find((item) => item.area === file.area && item.relativePath === file.relativePath);
    if (!planned) throw new Error(`Missing staged bytes for ${file.relativePath}`);
    writeAtomic(copyPath(input.libraryRoot, input.id, 'staged', file), planned.next);
  }
  const journal: TransactionJournal = {
    id: input.id,
    state: 'staged',
    files,
    conflicts: [],
    includesPageState: files.some((file) => file.area === 'library' && file.relativePath.replaceAll('\\', '/') === PAGE_STATE),
  };
  writeJournal(input.libraryRoot, journal);
  return { ok: true, journal };
}

function restoreOwned(
  libraryRoot: string,
  vaultRoot: string,
  journal: TransactionJournal,
): TransactionConflict[] {
  const conflicts: TransactionConflict[] = [];
  for (const file of journal.files) {
    if (!file.applied) continue;
    const current = currentHash(libraryRoot, vaultRoot, file);
    if (current === file.baseHash) continue;
    if (current !== file.stagedHash) {
      conflicts.push({
        relativePath: file.relativePath,
        area: file.area,
        currentHash: current,
        baseHash: file.baseHash,
        stagedHash: file.stagedHash,
      });
      continue;
    }
    const target = resolveInside(areaRoot(libraryRoot, vaultRoot, file.area), file.relativePath);
    if (file.baseHash === 'missing') {
      if (fs.existsSync(target)) fs.rmSync(target);
    } else {
      const base = readBytes(copyPath(libraryRoot, journal.id, 'base', file));
      if (!base) throw new Error(`Missing base snapshot for ${file.relativePath}`);
      writeAtomic(target, base);
    }
    file.applied = false;
  }
  return conflicts;
}

export function applyTransaction(libraryRoot: string, vaultRoot: string, id: string): TransactionJournal {
  const journal = readJournal(libraryRoot, id);
  if (journal.state === 'committed' || journal.state === 'conflict') return journal;
  journal.state = 'applying';
  writeJournal(libraryRoot, journal);
  const conflicts: TransactionConflict[] = [];
  for (const file of journal.files) {
    const current = currentHash(libraryRoot, vaultRoot, file);
    if (current === file.stagedHash) {
      file.applied = true;
      continue;
    }
    if (current === file.baseHash) {
      const staged = readBytes(copyPath(libraryRoot, id, 'staged', file));
      if (!staged) throw new Error(`Missing staged snapshot for ${file.relativePath}`);
      writeAtomic(resolveInside(areaRoot(libraryRoot, vaultRoot, file.area), file.relativePath), staged);
      file.applied = true;
      continue;
    }
    conflicts.push({
      relativePath: file.relativePath,
      area: file.area,
      currentHash: current,
      baseHash: file.baseHash,
      stagedHash: file.stagedHash,
    });
  }
  if (conflicts.length) {
    const preserved = restoreOwned(libraryRoot, vaultRoot, journal);
    journal.state = 'conflict';
    journal.conflicts = [...conflicts, ...preserved];
  } else {
    journal.state = 'committed';
    journal.conflicts = [];
  }
  writeJournal(libraryRoot, journal);
  return journal;
}

export function recoverTransactions(libraryRoot: string, vaultRoot: string): TransactionJournal[] {
  const root = path.join(libraryRoot, 'knowledge', 'transactions');
  if (!fs.existsSync(root)) return [];
  const results: TransactionJournal[] = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const journalFile = path.join(root, entry.name, 'journal.json');
    if (!fs.existsSync(journalFile)) continue;
    const journal = JSON.parse(fs.readFileSync(journalFile, 'utf8')) as TransactionJournal;
    if (journal.state === 'staged' || journal.state === 'applying') {
      results.push(applyTransaction(libraryRoot, vaultRoot, journal.id));
    }
  }
  return results;
}

export function pageStatePath(): string {
  return PAGE_STATE;
}
