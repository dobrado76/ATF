import { analyzeMetrics, type MetricAnalytics } from '@mmg/domain';
import { libraryService } from './libraryService.js';
import type { SaveEntityResult } from '../shared/contracts.js';

function num(v: unknown): number | undefined {
  return typeof v === 'number' ? v : undefined;
}

class MetricService {
  analytics(): MetricAnalytics[] {
    const defs = libraryService
      .query({ entityType: 'metric_definition' })
      .map((s) => {
        const detail = libraryService.get(s.id);
        const r = detail?.record ?? {};
        return {
          id: s.id,
          key: typeof r.key === 'string' ? r.key : undefined,
          title: typeof r.title === 'string' ? r.title : undefined,
          unit: typeof r.unit === 'string' ? r.unit : undefined,
          direction: r.direction as 'higher_better' | 'lower_better' | 'neutral' | undefined,
          target: num(r.target),
        };
      });

    const observations = libraryService
      .query({ entityType: 'metric_observation' })
      .map((s) => {
        const detail = libraryService.get(s.id);
        const r = detail?.record ?? {};
        return {
          id: s.id,
          metricId: typeof r.metricId === 'string' ? r.metricId : '',
          value: num(r.value) ?? 0,
          observedAt: typeof r.observedAt === 'string' ? r.observedAt : '',
        };
      })
      .filter((o) => o.metricId && o.observedAt);

    return analyzeMetrics(defs, observations);
  }

  addObservation(input: {
    metricId: string;
    value: number;
    observedAt?: string;
    note?: string;
  }): SaveEntityResult {
    return libraryService.create({
      entityType: 'metric_observation',
      record: {
        metricId: input.metricId,
        value: input.value,
        observedAt: input.observedAt ?? new Date().toISOString(),
        ...(input.note ? { note: input.note } : {}),
      },
    });
  }
}

export const metricService = new MetricService();
