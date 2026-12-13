import { tokenize } from '../search/semantic.js';
import type { SeedChronologyEvent, SeedEntity, SeedEvidenceRecord, SeedIndex, SeedPassage, SeedRelationship } from './types.js';

export type GraphLookupResult = {
  matchedEntities: SeedEntity[];
  relationships: SeedRelationship[];
  neighbourhoodEntities: SeedEntity[];
  chronology: SeedChronologyEvent[];
  linkedPassageScores: Map<string, number>;
  discoveredDomains: string[];
};

/**
 * Optional graph retrieval over structured entities, aliases, relationships, and chronology.
 * Gracefully returns empty results for generic seeds without relationship data.
 */
export function querySeedGraph(input: {
  indices: readonly SeedIndex[];
  query: string;
  entityId?: string;
  allowedDomains?: ReadonlySet<string>;
  prohibitedDomains?: ReadonlySet<string>;
  hops?: number;
}): GraphLookupResult {
  const allEntities = input.indices.flatMap((idx) => idx.entities);
  const allRelationships = input.indices.flatMap((idx) => idx.relationships);
  const allChronology = input.indices.flatMap((idx) => idx.chronology);
  const allPassages = input.indices.flatMap((idx) => idx.passages);

  if (!allEntities.length && !allRelationships.length && !allChronology.length) {
    return {
      matchedEntities: [],
      relationships: [],
      neighbourhoodEntities: [],
      chronology: [],
      linkedPassageScores: new Map(),
      discoveredDomains: [],
    };
  }

  const qLower = input.query.trim().toLowerCase();
  const qTokens = new Set(tokenize(input.query));
  const entityById = new Map(allEntities.map((entity) => [entity.id, entity]));

  const domainPermitted = (domain: string | undefined): boolean => {
    if (!domain) return true;
    const dLower = domain.toLowerCase();
    if (input.prohibitedDomains) {
      for (const blocked of input.prohibitedDomains) {
        if (dLower === blocked.toLowerCase() || dLower.startsWith(`${blocked.toLowerCase()}/`)) return false;
      }
    }
    return true;
  };

  const matchedEntities: SeedEntity[] = [];
  for (const entity of allEntities) {
    if (!domainPermitted(entity.domain)) continue;
    if (input.entityId && entity.id.toLowerCase() === input.entityId.toLowerCase()) {
      matchedEntities.push(entity);
      continue;
    }
    const idLower = entity.id.toLowerCase();
    const labelLower = entity.label.toLowerCase();
    const aliasHit = entity.aliases.some((alias) => qLower.includes(alias.toLowerCase()));
    const idHit = qLower.includes(idLower);
    const labelHit = labelLower.length >= 3 && (qLower.includes(labelLower) || labelLower.includes(qLower));
    const tokenOverlap = tokenize(`${entity.label} ${entity.aliases.join(' ')}`).filter((t) => qTokens.has(t)).length;
    if (idHit || labelHit || aliasHit || tokenOverlap >= 2) {
      matchedEntities.push(entity);
    }
  }

  const frontier = new Set(matchedEntities.map((item) => item.id));
  const collectedRels: SeedRelationship[] = [];
  const seenRels = new Set<string>();
  const hops = Math.max(1, Math.min(2, input.hops ?? 1));

  for (let hop = 0; hop < hops; hop += 1) {
    const nextFrontier = new Set<string>();
    for (const rel of allRelationships) {
      if (!frontier.has(rel.fromId) && !frontier.has(rel.toId)) continue;
      const fromEnt = entityById.get(rel.fromId);
      const toEnt = entityById.get(rel.toId);
      if ((fromEnt && !domainPermitted(fromEnt.domain)) || (toEnt && !domainPermitted(toEnt.domain))) {
        continue;
      }
      if (!seenRels.has(rel.id)) {
        seenRels.add(rel.id);
        collectedRels.push(rel);
      }
      nextFrontier.add(rel.fromId);
      nextFrontier.add(rel.toId);
    }
    for (const id of nextFrontier) frontier.add(id);
  }

  const neighbourhoodEntities: SeedEntity[] = [];
  const seenEnt = new Set(matchedEntities.map((item) => item.id));
  for (const id of frontier) {
    if (seenEnt.has(id)) continue;
    const entity = entityById.get(id);
    if (entity && domainPermitted(entity.domain)) {
      seenEnt.add(id);
      neighbourhoodEntities.push(entity);
    }
  }

  const chronology = allChronology.filter((event) => {
    if (!domainPermitted(event.domain)) return false;
    if (event.entityIds.some((id) => frontier.has(id))) return true;
    const text = `${event.dateLabel} ${event.title} ${event.summary}`.toLowerCase();
    return qTokens.size > 0 && [...qTokens].some((token) => text.includes(token));
  });

  const linkedPassageScores = new Map<string, number>();
  const evidenceIds = new Set<string>([
    ...matchedEntities.flatMap((e) => e.evidenceIds),
    ...collectedRels.flatMap((r) => r.evidenceIds),
  ]);
  const profilePaths = new Set<string>(
    [...matchedEntities, ...neighbourhoodEntities]
      .map((e) => e.profilePath)
      .filter((p): p is string => Boolean(p)),
  );

  for (const passage of allPassages) {
    if (!domainPermitted(passage.domain)) continue;
    let score = 0;
    if (profilePaths.has(passage.relativePath)) score += 3;
    for (const eid of passage.entityIds) {
      if (matchedEntities.some((e) => e.id === eid)) score += 4;
      else if (frontier.has(eid)) score += 2;
    }
    for (const evid of passage.evidenceIds) {
      if (evidenceIds.has(evid)) score += 2.5;
    }
    if (score > 0) linkedPassageScores.set(passage.id, score);
  }

  const discoveredDomains = [
    ...new Set([
      ...matchedEntities.map((e) => e.domain),
      ...neighbourhoodEntities.map((e) => e.domain),
    ].filter(Boolean)),
  ];

  return {
    matchedEntities,
    relationships: collectedRels,
    neighbourhoodEntities,
    chronology,
    linkedPassageScores,
    discoveredDomains,
  };
}

export function resolveEvidenceForIds(
  indices: readonly SeedIndex[],
  evidenceIds: readonly string[],
): SeedEvidenceRecord[] {
  const wanted = new Set(evidenceIds);
  if (!wanted.size) return [];
  const out: SeedEvidenceRecord[] = [];
  for (const idx of indices) {
    for (const item of idx.evidenceRecords) {
      if (wanted.has(item.id)) out.push(item);
    }
  }
  return out;
}

export function entitySummaryMatches(passage: SeedPassage, entities: readonly SeedEntity[]): boolean {
  const ids = new Set(passage.entityIds);
  return entities.some((e) => ids.has(e.id));
}
