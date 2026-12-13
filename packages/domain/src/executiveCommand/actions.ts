import path from 'node:path';
import { generateExecutiveBriefing, focusSearch } from './briefing.js';
import { buildExecutiveHome } from './project.js';
import {
  readExecutiveCommandStore,
  updatePrefs,
  upsertAck,
  upsertBriefing,
  writeExecutiveCommandStore,
} from './records.js';
import type {
  BriefingItemAck,
  ExecutiveCommandPrefs,
  ExecutiveBriefing,
} from './types.js';

function libraryIdFromRoot(libraryRoot: string, explicit?: string): string {
  return explicit?.trim() || path.basename(libraryRoot);
}

export function getExecutiveCommandHome(libraryRoot: string, libraryId?: string) {
  const store = readExecutiveCommandStore(libraryRoot);
  const home = buildExecutiveHome({
    libraryRoot,
    libraryId: libraryIdFromRoot(libraryRoot, libraryId),
    acks: store.acks,
  });
  return { ok: true as const, home, prefs: store.prefs };
}

export function prepareExecutiveBriefing(
  libraryRoot: string,
  input: { libraryId?: string; depth?: ExecutiveCommandPrefs['depth']; format?: ExecutiveCommandPrefs['format'] } = {},
) {
  const now = new Date().toISOString();
  const store = readExecutiveCommandStore(libraryRoot, now);
  const prefs: ExecutiveCommandPrefs = {
    ...store.prefs,
    ...(input.depth ? { depth: input.depth } : {}),
    ...(input.format ? { format: input.format } : {}),
  };
  const previous = store.briefings[0];
  const briefing = generateExecutiveBriefing({
    libraryRoot,
    libraryId: libraryIdFromRoot(libraryRoot, input.libraryId),
    prefs,
    acks: store.acks,
    previous,
    now,
  });
  writeExecutiveCommandStore(libraryRoot, upsertBriefing(store, briefing, now));
  return { ok: true as const, briefing };
}

export function listExecutiveBriefings(libraryRoot: string) {
  const store = readExecutiveCommandStore(libraryRoot);
  return {
    ok: true as const,
    briefings: store.briefings.map((b) => ({
      id: b.id,
      generatedAt: b.generatedAt,
      headline: b.headline,
      emptyActivity: b.emptyActivity,
      itemCount: b.items.length,
    })),
    prefs: store.prefs,
  };
}

export function getExecutiveBriefing(libraryRoot: string, briefingId: string) {
  const store = readExecutiveCommandStore(libraryRoot);
  const briefing = store.briefings.find((b) => b.id === briefingId);
  if (!briefing) return { ok: false as const, message: `Briefing not found: ${briefingId}` };
  return { ok: true as const, briefing };
}

export function prepareExecutiveItemAck(
  libraryRoot: string,
  input: {
    fingerprint: string;
    state: BriefingItemAck['state'];
    note?: string;
    deferUntil?: string;
  },
) {
  const fingerprint = input.fingerprint?.trim();
  if (!fingerprint) return { ok: false as const, message: 'fingerprint required' };
  if (!['acknowledged', 'deferred', 'resolved'].includes(input.state)) {
    return { ok: false as const, message: 'state must be acknowledged, deferred, or resolved' };
  }
  const now = new Date().toISOString();
  const store = readExecutiveCommandStore(libraryRoot, now);
  const ack: BriefingItemAck = {
    fingerprint,
    state: input.state,
    at: now,
    note: input.note?.trim() || undefined,
    deferUntil: input.deferUntil,
  };
  writeExecutiveCommandStore(libraryRoot, upsertAck(store, ack, now));
  return { ok: true as const, ack };
}

export function prepareExecutivePrefs(
  libraryRoot: string,
  patch: Partial<ExecutiveCommandPrefs>,
) {
  const now = new Date().toISOString();
  const store = readExecutiveCommandStore(libraryRoot, now);
  const next = updatePrefs(store, patch, now);
  writeExecutiveCommandStore(libraryRoot, next);
  return { ok: true as const, prefs: next.prefs };
}

export function searchExecutiveFocus(libraryRoot: string, query: string, libraryId?: string) {
  const store = readExecutiveCommandStore(libraryRoot);
  const home = buildExecutiveHome({
    libraryRoot,
    libraryId: libraryIdFromRoot(libraryRoot, libraryId),
    acks: store.acks,
  });
  const result = focusSearch(home, query);
  return { ok: true as const, ...result, metrics: home.metrics };
}

export type { ExecutiveBriefing };
