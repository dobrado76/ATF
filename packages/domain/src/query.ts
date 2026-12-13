import type { GeneratedIndex } from './indexBuilder.js';
import type { CoverageFinding } from './coverage.js';
import type { ValidationFinding } from './findings.js';

export class LibraryQuery {
  constructor(private readonly index: GeneratedIndex) {}

  getById(id: string) {
    return this.index.entities.find((e) => e.id === id);
  }

  listByType(entityType: string) {
    return this.index.entities
      .filter((e) => e.entityType === entityType)
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  listIps() {
    return this.listByType('ip');
  }

  listAssets(ipId?: string) {
    const assets = this.listByType('asset');
    return ipId ? assets.filter((a) => a.ipId === ipId) : assets;
  }

  listPublications(assetId?: string) {
    const pubs = this.listByType('publication');
    return assetId ? pubs.filter((p) => p.assetId === assetId) : pubs;
  }

  listPromotions(assetId?: string) {
    const promos = this.listByType('promotion');
    return assetId ? promos.filter((p) => p.assetId === assetId) : promos;
  }

  listProjects() {
    return this.listByType('project');
  }

  listTasks() {
    return this.listByType('task');
  }

  coverage(assetId?: string): CoverageFinding[] {
    return assetId
      ? this.index.coverage.filter((c) => c.assetId === assetId)
      : this.index.coverage;
  }

  missingCoverage(): CoverageFinding[] {
    return this.index.coverage.filter((c) => c.state === 'missing');
  }

  findings(): ValidationFinding[] {
    return this.index.findings;
  }

  relatedIds(entityId: string): string[] {
    return this.index.reverseRelationships[entityId] ?? [];
  }
}
