import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import {
  CAPABILITY_GRAPH_SCHEMA,
  CAPABILITY_GRAPH_SCHEMA_VERSION,
  type CapabilityDefinition,
  type CapabilityGraphOverlay,
} from './types.js';

export function capabilityGraphRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'capability-graph');
}

function overlayPath(libraryRoot: string): string {
  return path.join(capabilityGraphRoot(libraryRoot), 'overlay.json');
}

export function emptyCapabilityOverlay(now: string): CapabilityGraphOverlay {
  return {
    schema: CAPABILITY_GRAPH_SCHEMA,
    schemaVersion: CAPABILITY_GRAPH_SCHEMA_VERSION,
    updatedAt: now,
    customCapabilities: [],
  };
}

function isOverlay(value: unknown): value is CapabilityGraphOverlay {
  if (!value || typeof value !== 'object') return false;
  const row = value as CapabilityGraphOverlay;
  return row.schema === CAPABILITY_GRAPH_SCHEMA && Array.isArray(row.customCapabilities);
}

export function readCapabilityOverlay(libraryRoot: string, now = new Date().toISOString()): CapabilityGraphOverlay {
  const file = overlayPath(libraryRoot);
  if (!fs.existsSync(file)) return emptyCapabilityOverlay(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isOverlay(parsed)) return emptyCapabilityOverlay(now);
    return parsed;
  } catch {
    return emptyCapabilityOverlay(now);
  }
}

export function writeCapabilityOverlay(libraryRoot: string, overlay: CapabilityGraphOverlay): void {
  fs.mkdirSync(capabilityGraphRoot(libraryRoot), { recursive: true });
  writeAtomic(overlayPath(libraryRoot), Buffer.from(`${JSON.stringify(overlay, null, 2)}\n`, 'utf8'));
}

export function upsertCustomCapability(libraryRoot: string, definition: CapabilityDefinition, now = new Date().toISOString()): CapabilityGraphOverlay {
  const current = readCapabilityOverlay(libraryRoot, now);
  const others = current.customCapabilities.filter((item) => item.id !== definition.id);
  const next: CapabilityGraphOverlay = {
    ...current,
    updatedAt: now,
    customCapabilities: [...others, definition],
  };
  writeCapabilityOverlay(libraryRoot, next);
  return next;
}
