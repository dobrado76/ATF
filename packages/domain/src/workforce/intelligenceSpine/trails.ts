import type { LifecycleLink, LifecycleStage, SpineStore, SpineTrail } from './types.js';
import { INTELLIGENCE_SPINE_SCHEMA, INTELLIGENCE_SPINE_SCHEMA_VERSION } from './types.js';

export function emptySpineStore(now: string): SpineStore {
  return {
    schema: INTELLIGENCE_SPINE_SCHEMA,
    schemaVersion: INTELLIGENCE_SPINE_SCHEMA_VERSION,
    trails: [],
    updatedAt: now,
  };
}

export function createTrail(input: {
  id: string;
  title: string;
  origin: SpineTrail['origin'];
  now: string;
  link?: LifecycleLink;
}): SpineTrail {
  return {
    schema: INTELLIGENCE_SPINE_SCHEMA,
    schemaVersion: INTELLIGENCE_SPINE_SCHEMA_VERSION,
    id: input.id,
    title: input.title,
    origin: input.origin,
    status: 'active',
    links: input.link ? [input.link] : [],
    createdAt: input.now,
    updatedAt: input.now,
  };
}

export function appendTrailLink(
  trail: SpineTrail,
  link: LifecycleLink,
  status?: SpineTrail['status'],
): SpineTrail {
  const deduped = trail.links.some((row) => row.kind === link.kind && row.id === link.id && row.stage === link.stage)
    ? trail.links
    : [...trail.links, link];
  return {
    ...trail,
    links: deduped,
    ...(status ? { status } : {}),
    updatedAt: link.at,
  };
}

export function upsertTrail(store: SpineStore, trail: SpineTrail, now: string): SpineStore {
  const trails = store.trails.some((item) => item.id === trail.id)
    ? store.trails.map((item) => (item.id === trail.id ? trail : item))
    : [trail, ...store.trails].slice(0, 200);
  return { ...store, trails, updatedAt: now };
}

export function stagesPresent(trail: SpineTrail): LifecycleStage[] {
  return [...new Set(trail.links.map((link) => link.stage))];
}

export function trailCovers(trail: SpineTrail, stages: readonly LifecycleStage[]): boolean {
  const present = new Set(stagesPresent(trail));
  return stages.every((stage) => present.has(stage));
}
