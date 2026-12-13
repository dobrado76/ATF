import fs from 'node:fs';
import path from 'node:path';

export type InventoryKind = 'ipc' | 'route' | 'schema' | 'service-operation' | 'agent-tool' | 'command';

export type InventoryItem = {
  id: string;
  kind: InventoryKind;
  name: string;
  source: string;
  discovery: 'static';
  /** Static scans do not see every dynamic registration. */
  discoveryComplete: false;
};

export type InterfaceInventory = {
  items: InventoryItem[];
  /** Always false while any scanner is a partial static scan. */
  discoveryComplete: false;
  /** Git revision of the tree that was scanned, or unrecorded when git was not consulted. */
  revision: string;
  notes: string[];
};

export type CoverageReport = {
  discoveryComplete: false;
  interface: { discovered: number; documented: number; undocumented: string[] };
  behavioral: { documented: number; verified: number; unverified: string[] };
  awaitingVerification: number;
  unknown: number;
  contradictory: number;
  stale: number;
  byKind: Record<string, { discovered: number; documented: number; verified: number }>;
};

const IPC_VALUE = /:\s*'mmg:[^']+'/g;
const ROUTE = /path=["']([^"']+)["']/g;
const ACTION = /action === '([^']+)'/g;
const TOOL = /^\s{2}([a-z][a-z0-9_]*): '/gm;
const EXPORT_FN = /export (?:async )?function ([A-Za-z0-9_]+)/g;

function push(items: InventoryItem[], kind: InventoryKind, name: string, source: string) {
  const id = `mcc.${kind}.${name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase()}`;
  if (!items.some((item) => item.id === id)) {
    items.push({ id, kind, name, source, discovery: 'static', discoveryComplete: false });
  }
}

export function inventoryFromSources(input: {
  ipcSource?: string;
  routesSource?: string;
  schemaNames?: readonly string[];
  commandSource?: string;
  toolSource?: string;
  serviceSources?: Readonly<Record<string, string>>;
}): InterfaceInventory {
  const items: InventoryItem[] = [];
  const notes = [
    'This inventory is a static scan. It is not a complete list of MCC functionality.',
    'Interface coverage counts documented inventory items. Behavioral coverage counts items with verification evidence.',
  ];
  for (const match of input.ipcSource?.matchAll(IPC_VALUE) ?? []) {
    const channel = /'(mmg:[^']+)'/.exec(match[0])?.[1];
    if (channel) push(items, 'ipc', channel, 'apps/desktop/src/shared/contracts.ts');
  }
  for (const match of input.routesSource?.matchAll(ROUTE) ?? []) {
    if (match[1]) push(items, 'route', match[1], 'apps/desktop/src/renderer/App.tsx');
  }
  for (const name of input.schemaNames ?? []) push(items, 'schema', name, 'packages/schemas');
  for (const match of input.commandSource?.matchAll(ACTION) ?? []) {
    if (match[1]) push(items, 'command', match[1], 'apps/desktop/src/main/workforce/workforceService.ts');
  }
  for (const match of input.toolSource?.matchAll(TOOL) ?? []) {
    if (match[1] && match[1] !== 'type') push(items, 'agent-tool', match[1], 'packages/domain/src/agents/gateway.ts');
  }
  for (const [source, text] of Object.entries(input.serviceSources ?? {})) {
    for (const match of text.matchAll(EXPORT_FN)) {
      if (match[1]) push(items, 'service-operation', match[1], source);
    }
  }
  return { items, discoveryComplete: false, revision: 'unrecorded', notes };
}

function readIfPresent(root: string, relativePath: string): string {
  const absolute = path.join(root, relativePath);
  return fs.existsSync(absolute) ? fs.readFileSync(absolute, 'utf8') : '';
}

/** Static scan of the MCC checkout. A missing file is a gap in discovery, not proof the product lacks that surface. */
export function scanRepository(root: string, revision = 'unrecorded'): InterfaceInventory {
  const schemaDir = path.join(root, 'packages', 'schemas', 'entities');
  const schemaNames = fs.existsSync(schemaDir) ? fs.readdirSync(schemaDir).filter((name) => name.endsWith('.json')) : [];
  const serviceSources: Record<string, string> = {};
  for (const relative of [
    'packages/domain/src/wiki/vault.ts',
    'packages/domain/src/workforce/engine.ts',
    'packages/domain/src/contextSeeds/router.ts',
    'packages/domain/src/contextSeeds/ingest.ts',
    'apps/desktop/src/main/libraryService.ts',
    'apps/desktop/src/main/contextSeedService.ts',
    'apps/desktop/src/main/workforce/planningService.ts',
    'apps/desktop/src/main/workforce/improvementReviewService.ts',
    'apps/desktop/src/main/workforce/dashboardService.ts',
    'apps/desktop/src/main/workforce/productEvolutionService.ts',
  ]) {
    const text = readIfPresent(root, relative);
    if (text) serviceSources[relative] = text;
  }
  const inventory = inventoryFromSources({
    ipcSource: readIfPresent(root, 'apps/desktop/src/shared/contracts.ts'),
    routesSource: readIfPresent(root, 'apps/desktop/src/renderer/App.tsx'),
    schemaNames,
    commandSource: readIfPresent(root, 'apps/desktop/src/main/workforce/workforceService.ts'),
    toolSource: readIfPresent(root, 'packages/domain/src/agents/gateway.ts'),
    serviceSources,
  });
  return {
    ...inventory,
    revision,
    notes: [
      ...inventory.notes,
      'Dynamic registrations and branches that build an action name at runtime are not in this scan.',
    ],
  };
}

/** Failure to find an implementation is unknown, not a claim that MCC refuses the operation. */
/** A changed path flags only the inventory items whose source is that path. */
export function itemsTouchedBy(items: readonly InventoryItem[], changedPaths: readonly string[]): InventoryItem[] {
  const changed = changedPaths.map((item) => item.replaceAll('\\', '/'));
  return items.filter((item) => {
    const source = item.source.replaceAll('\\', '/');
    return changed.some((path) => path === source || path.endsWith(`/${source}`) || source.endsWith(`/${path}`));
  });
}

export function absenceStatus(found: boolean): 'supported' | 'unknown' {
  return found ? 'supported' : 'unknown';
}

export function unsupportedClaims(
  claims: readonly { inventoryId: string; status: 'supported' | 'unsupported' | 'unknown' }[],
  inventory: InterfaceInventory,
): string[] {
  const known = new Set(inventory.items.map((item) => item.id));
  return claims.flatMap((claim) => {
    if (claim.status === 'supported' && !known.has(claim.inventoryId)) {
      return [`${claim.inventoryId} is claimed as supported, but the inventory has no matching implementation.`];
    }
    return [];
  });
}

function documentedIds(page: { inventoryId?: string; inventoryIds?: readonly string[]; verification?: string }): string[] {
  return [...new Set([
    ...(page.inventoryId ? [page.inventoryId] : []),
    ...(page.inventoryIds ?? []),
  ])];
}

export function coverageReport(
  inventory: InterfaceInventory,
  pages: readonly { inventoryId?: string; inventoryIds?: readonly string[]; verification?: string; markdown?: string; revision?: string; status?: string }[],
): CoverageReport {
  const documented = new Set(pages.flatMap((page) => documentedIds(page)));
  const verified = new Set(pages.flatMap((page) => page.verification === 'tested' ? documentedIds(page) : []));
  const undocumented = inventory.items.filter((item) => !documented.has(item.id)).map((item) => item.id);
  const documentedItems = inventory.items.filter((item) => documented.has(item.id));
  const byKind: CoverageReport['byKind'] = {};
  for (const item of inventory.items) {
    const bucket = byKind[item.kind] ?? { discovered: 0, documented: 0, verified: 0 };
    bucket.discovered += 1;
    if (documented.has(item.id)) bucket.documented += 1;
    if (verified.has(item.id)) bucket.verified += 1;
    byKind[item.kind] = bucket;
  }
  const verifiedCount = documentedItems.filter((item) => verified.has(item.id)).length;
  return {
    discoveryComplete: false,
    interface: {
      discovered: inventory.items.length,
      documented: documentedItems.length,
      undocumented,
    },
    behavioral: {
      documented: documentedItems.length,
      verified: verifiedCount,
      unverified: documentedItems.filter((item) => !verified.has(item.id)).map((item) => item.id),
    },
    awaitingVerification: documentedItems.length - verifiedCount,
    unknown: pages.filter((page) => page.status === 'unknown').length,
    contradictory: pages.filter((page) => page.status === 'contradictory' || (page.markdown ?? '').includes('> [!warning] Contradiction')).length,
    stale: pages.filter((page) => Boolean(page.revision) && inventory.revision !== 'unrecorded' && page.revision !== inventory.revision).length,
    byKind,
  };
}
