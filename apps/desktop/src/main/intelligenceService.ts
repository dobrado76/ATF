import {
  computeRecommendations,
  summarizeRecommendations,
  type Recommendation,
  type RecommendationSummary,
} from '@mmg/domain';
import { libraryService } from './libraryService.js';
import type { SaveEntityResult } from '../shared/contracts.js';

export interface TaskDraftInput {
  title: string;
  priority?: string;
  status?: string;
  assetId?: string;
  ipId?: string;
}

class IntelligenceService {
  recommendations(): { items: Recommendation[]; summary: RecommendationSummary } {
    const index = libraryService.getIndex();
    const items = computeRecommendations({
      entities: index.entities.map((e) => ({
        id: e.id,
        entityType: e.entityType,
        title: e.title,
        status: e.status,
        priority: e.priority,
        health: e.health,
        dueAt: e.dueAt,
        ipId: e.ipId,
        assetId: e.assetId,
      })),
      coverage: index.coverage,
      findings: index.findings,
    });
    return { items, summary: summarizeRecommendations(items) };
  }

  /**
   * Create a task from a recommendation draft. Tasks are stored under an IP, so we resolve the
   * parent IP slug from the draft's ipId (or the asset's ipId) via the index entity path.
   */
  createTask(draft: TaskDraftInput): SaveEntityResult {
    const index = libraryService.getIndex();
    let ipId = draft.ipId;
    if (!ipId && draft.assetId) {
      ipId = index.entities.find((e) => e.id === draft.assetId)?.ipId;
    }
    if (!ipId) {
      return { ok: false, code: 'not_found', message: 'Could not resolve parent IP for the task.' };
    }
    const ipEntity = index.entities.find((e) => e.id === ipId && e.entityType === 'ip');
    if (!ipEntity) {
      return { ok: false, code: 'not_found', message: `IP not found: ${ipId}` };
    }
    // path is like ip/<slug>/ip.json
    const segments = ipEntity.path.split('/');
    const ipSlug = segments.length >= 2 ? segments[1] : undefined;
    if (!ipSlug) {
      return { ok: false, code: 'not_found', message: 'Could not derive IP slug.' };
    }
    return libraryService.create({
      entityType: 'task',
      ipSlug,
      record: {
        title: draft.title,
        status: draft.status ?? 'backlog',
        ...(draft.priority ? { priority: draft.priority } : {}),
        ...(draft.assetId ? { assetId: draft.assetId } : {}),
        ...(ipId ? { ipId } : {}),
      },
    });
  }
}

export const intelligenceService = new IntelligenceService();
