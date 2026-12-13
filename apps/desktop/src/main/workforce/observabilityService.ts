import path from 'node:path';
import {
  buildOrganisationHealth,
  diagnoseExecutionTrace,
  listTraceSummaries,
  projectExecutionTrace,
  type ExecutionTrace,
  type OrganisationHealthSnapshot,
  type TraceDiagnostics,
} from '@mmg/domain';
import { listWorkSpecifications } from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { deliverablesService } from './deliverablesService.js';

function libraryId(): string {
  return libraryService.status().libraryId ?? path.basename(libraryService.assertOpen());
}

function projectAll(): ExecutionTrace[] {
  const root = libraryService.assertOpen();
  const libId = libraryId();
  let deliverables: Array<{ id: string; workSpecId?: string }> = [];
  try {
    deliverables = deliverablesService.list().map((d) => ({ id: d.id, workSpecId: d.workSpecId }));
  } catch {
    deliverables = [];
  }
  const bySpec = new Map<string, string[]>();
  for (const d of deliverables) {
    if (!d.workSpecId) continue;
    const list = bySpec.get(d.workSpecId) ?? [];
    list.push(d.id);
    bySpec.set(d.workSpecId, list);
  }
  return listWorkSpecifications(root).map((spec) =>
    projectExecutionTrace({
      libraryId: libId,
      spec,
      deliverableIds: bySpec.get(spec.id) ?? [],
    }),
  );
}

export const observabilityService = {
  listTraces(): ReturnType<typeof listTraceSummaries> {
    return listTraceSummaries(projectAll());
  },

  getTrace(traceIdOrSpecId: string): ExecutionTrace | null {
    const id = traceIdOrSpecId.startsWith('workspec:')
      ? traceIdOrSpecId
      : `workspec:${traceIdOrSpecId}`;
    return projectAll().find((t) => t.traceId === id || t.workSpecId === traceIdOrSpecId) ?? null;
  },

  analyse(traceIdOrSpecId: string): TraceDiagnostics | null {
    const trace = this.getTrace(traceIdOrSpecId);
    if (!trace) return null;
    return diagnoseExecutionTrace(trace);
  },

  health(): OrganisationHealthSnapshot {
    return buildOrganisationHealth({ libraryId: libraryId(), traces: projectAll() });
  },

  listBottlenecks(limit = 20): Array<{
    traceId: string;
    title: string;
    findingId: string;
    observation: string;
    severity: string;
  }> {
    const out: Array<{
      traceId: string;
      title: string;
      findingId: string;
      observation: string;
      severity: string;
    }> = [];
    for (const trace of projectAll()) {
      const diag = diagnoseExecutionTrace(trace);
      for (const f of diag.findings) {
        if (f.severity === 'info' && f.category !== 'bottleneck' && f.category !== 'cost') continue;
        out.push({
          traceId: trace.traceId,
          title: trace.title,
          findingId: f.id,
          observation: f.observation,
          severity: f.severity,
        });
      }
    }
    return out
      .sort((a, b) => a.severity.localeCompare(b.severity))
      .slice(0, limit);
  },
};
