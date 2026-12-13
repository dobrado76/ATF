import fs from 'node:fs';
import path from 'node:path';
import { makeTestingId, type ValidationOutcome } from './validate.js';

export type LocatorStrategy = 'role' | 'label' | 'testId' | 'uia' | 'text' | 'css';

export type UiLocator = {
  strategy: LocatorStrategy;
  value: string;
  confidence?: number;
  lastVerifiedAt?: string;
};

export type LocatorHealProposal = {
  id: string;
  proposedStrategy: LocatorStrategy;
  proposedValue: string;
  reason: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: string;
};

export type UiObject = {
  id: string;
  name: string;
  screen: string;
  targetId?: string;
  description?: string;
  locators: UiLocator[];
  healProposals?: LocatorHealProposal[];
  createdAt: string;
  updatedAt: string;
};

const STRATEGY_RANK: Record<LocatorStrategy, number> = {
  role: 0,
  label: 1,
  testId: 2,
  uia: 3,
  text: 4,
  css: 5,
};

export function rankLocators(locators: readonly UiLocator[]): UiLocator[] {
  return [...locators].sort(
    (a, b) => (STRATEGY_RANK[a.strategy] ?? 99) - (STRATEGY_RANK[b.strategy] ?? 99),
  );
}

export function validateUiObject(obj: Partial<UiObject>): ValidationOutcome {
  const errors: string[] = [];
  if (!obj.name || !obj.name.trim()) errors.push('Object name is required.');
  if (!obj.screen || !obj.screen.trim()) errors.push('Screen name is required.');
  if (!Array.isArray(obj.locators) || obj.locators.length === 0) {
    errors.push('At least one locator is required.');
  } else {
    for (const loc of obj.locators) {
      if (!loc.value || !loc.value.trim()) errors.push('Every locator must have a non-empty value.');
    }
  }
  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}

function objectsDir(libraryRoot: string): string {
  return path.join(libraryRoot, 'testing', 'objects');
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

export function listUiObjects(libraryRoot: string): UiObject[] {
  const dir = objectsDir(libraryRoot);
  if (!fs.existsSync(dir)) return [];
  const out: UiObject[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    try {
      out.push(JSON.parse(fs.readFileSync(path.join(dir, entry.name), 'utf8')) as UiObject);
    } catch {
      // Skip malformed object files.
    }
  }
  return out.sort((a, b) => a.screen.localeCompare(b.screen) || a.name.localeCompare(b.name));
}

export function getUiObject(libraryRoot: string, id: string): UiObject | undefined {
  const file = path.join(objectsDir(libraryRoot), `${safeId(id)}.json`);
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, 'utf8')) as UiObject;
}

export function saveUiObject(
  libraryRoot: string,
  input: Omit<UiObject, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
): { ok: true; object: UiObject } | { ok: false; errors: string[] } {
  const check = validateUiObject(input);
  if (!check.ok) return check;
  const now = new Date().toISOString();
  const id = input.id ? safeId(input.id) : makeTestingId('OBJ');
  const existing = input.id ? getUiObject(libraryRoot, id) : undefined;
  const object: UiObject = {
    ...input,
    id,
    name: input.name.trim(),
    screen: input.screen.trim(),
    locators: rankLocators(input.locators),
    healProposals: input.healProposals ?? existing?.healProposals ?? [],
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  writeJsonAtomic(path.join(objectsDir(libraryRoot), `${id}.json`), object);
  return { ok: true, object };
}

export function deleteUiObject(libraryRoot: string, id: string): boolean {
  const file = path.join(objectsDir(libraryRoot), `${safeId(id)}.json`);
  if (!fs.existsSync(file)) return false;
  fs.unlinkSync(file);
  return true;
}

export function proposeLocatorHeal(
  libraryRoot: string,
  objectId: string,
  input: { proposedStrategy: LocatorStrategy; proposedValue: string; reason: string },
): { ok: true; object: UiObject; proposal: LocatorHealProposal } | { ok: false; message: string } {
  const obj = getUiObject(libraryRoot, objectId);
  if (!obj) return { ok: false, message: `Unknown UI object ${objectId}.` };
  const proposal: LocatorHealProposal = {
    id: `HEAL-${Date.now().toString(36).toUpperCase()}`,
    proposedStrategy: input.proposedStrategy,
    proposedValue: input.proposedValue.trim(),
    reason: input.reason.trim(),
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  const updated: UiObject = {
    ...obj,
    healProposals: [...(obj.healProposals ?? []), proposal],
    updatedAt: new Date().toISOString(),
  };
  writeJsonAtomic(path.join(objectsDir(libraryRoot), `${obj.id}.json`), updated);
  return { ok: true, object: updated, proposal };
}

export function resolveLocatorHeal(
  libraryRoot: string,
  objectId: string,
  proposalId: string,
  decision: 'accepted' | 'rejected',
): { ok: true; object: UiObject } | { ok: false; message: string } {
  const obj = getUiObject(libraryRoot, objectId);
  if (!obj) return { ok: false, message: `Unknown UI object ${objectId}.` };
  const proposals = [...(obj.healProposals ?? [])];
  const idx = proposals.findIndex((p) => p.id === proposalId);
  if (idx < 0) return { ok: false, message: `Unknown heal proposal ${proposalId}.` };
  const target = proposals[idx]!;
  proposals[idx] = { ...target, status: decision };

  let nextLocators = [...obj.locators];
  if (decision === 'accepted') {
    const exists = nextLocators.some(
      (l) => l.strategy === target.proposedStrategy && l.value === target.proposedValue,
    );
    if (!exists) {
      nextLocators.unshift({
        strategy: target.proposedStrategy,
        value: target.proposedValue,
        lastVerifiedAt: new Date().toISOString(),
      });
    }
    nextLocators = rankLocators(nextLocators);
  }

  const updated: UiObject = {
    ...obj,
    locators: nextLocators,
    healProposals: proposals,
    updatedAt: new Date().toISOString(),
  };
  writeJsonAtomic(path.join(objectsDir(libraryRoot), `${obj.id}.json`), updated);
  return { ok: true, object: updated };
}

export const UI_MAP_BEGIN_MARKER = '<!-- BEGIN ATF-OBJECT-REPOSITORY -->';
export const UI_MAP_END_MARKER = '<!-- END ATF-OBJECT-REPOSITORY -->';

/** Render a clean Markdown table of UI Objects suitable for software/ui-map.md. */
export function renderUiMapSection(objects: readonly UiObject[]): string {
  const lines: string[] = [
    UI_MAP_BEGIN_MARKER,
    '## Object Repository (synced from ATF)',
    '',
    '| Screen | Control | Primary Locator | Fallbacks |',
    '|--------|---------|-----------------|-----------|',
  ];
  for (const obj of objects) {
    const ranked = rankLocators(obj.locators);
    const primary = ranked[0] ? `\`${ranked[0].strategy}: ${ranked[0].value}\`` : '—';
    const fallbacks = ranked
      .slice(1)
      .map((l) => `\`${l.strategy}: ${l.value}\``)
      .join(', ');
    lines.push(
      `| ${obj.screen.replace(/\|/g, '\\|')} | ${obj.name.replace(/\|/g, '\\|')} | ${primary.replace(/\|/g, '\\|')} | ${fallbacks.replace(/\|/g, '\\|') || '—'} |`,
    );
  }
  lines.push(UI_MAP_END_MARKER);
  return lines.join('\n');
}

/** Merge the rendered Object Repository section into an existing software/ui-map.md document. */
export function mergeUiMapMarkdown(existingMarkdown: string, objects: readonly UiObject[]): string {
  const block = renderUiMapSection(objects);
  const start = existingMarkdown.indexOf(UI_MAP_BEGIN_MARKER);
  const end = existingMarkdown.indexOf(UI_MAP_END_MARKER);
  if (start >= 0 && end > start) {
    return `${existingMarkdown.slice(0, start).trimEnd()}\n\n${block}\n${existingMarkdown.slice(end + UI_MAP_END_MARKER.length).trimStart()}`;
  }
  return `${existingMarkdown.trimEnd()}\n\n${block}\n`;
}
