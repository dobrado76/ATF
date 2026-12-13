import {
  scoreProposals,
  providerAnalytics,
  type EvaluationCriterion,
  type ProposalScore,
  type ProviderPerformance,
} from '@mmg/domain';
import { libraryService } from './libraryService.js';

export interface JobRecordDto {
  id: string;
  path: string;
  revision: string;
  record: Record<string, unknown>;
}

function listOf(entityType: string): JobRecordDto[] {
  const summaries = libraryService.query({ entityType });
  const rows: JobRecordDto[] = [];
  for (const summary of summaries) {
    const detail = libraryService.get(summary.id);
    if (detail) {
      rows.push({
        id: detail.summary.id,
        path: detail.summary.path,
        revision: detail.revision,
        record: detail.record,
      });
    }
  }
  return rows;
}

class JobService {
  list(entityType: string): JobRecordDto[] {
    return listOf(entityType);
  }

  /** Weighted comparison matrix for one job request's proposals. */
  scoreRequest(jobRequestId: string): { ok: boolean; message?: string; scores?: ProposalScore[]; criteria?: EvaluationCriterion[] } {
    const detail = libraryService.get(jobRequestId);
    if (!detail || detail.summary.entityType !== 'job_request') {
      return { ok: false, message: `Job request not found: ${jobRequestId}` };
    }
    const criteria = (detail.record.evaluationCriteria as EvaluationCriterion[] | undefined) ?? [];
    const proposals = listOf('job_proposal')
      .map((p) => p.record)
      .filter((r) => r.jobRequestId === jobRequestId)
      .map((r) => ({
        id: String(r.id),
        title: typeof r.title === 'string' ? r.title : undefined,
        providerId: String(r.providerId ?? ''),
        amount: typeof r.amount === 'number' ? r.amount : undefined,
        timelineDays: typeof r.timelineDays === 'number' ? r.timelineDays : undefined,
        mandatoryGatesPassed: typeof r.mandatoryGatesPassed === 'boolean' ? r.mandatoryGatesPassed : undefined,
        scores: (r.scores as Record<string, number> | undefined) ?? {},
        status: typeof r.status === 'string' ? r.status : undefined,
      }));
    return { ok: true, criteria, scores: scoreProposals(criteria, proposals) };
  }

  /** Provider performance analytics rolled up across engagements/submissions/payments. */
  providerPerformance(providerId: string): ProviderPerformance {
    const engagements = listOf('engagement').map((e) => ({
      id: e.id,
      providerId: typeof e.record.providerId === 'string' ? e.record.providerId : undefined,
      status: typeof e.record.status === 'string' ? e.record.status : undefined,
      contractAmount: typeof e.record.contractAmount === 'number' ? e.record.contractAmount : undefined,
      startDate: typeof e.record.startDate === 'string' ? e.record.startDate : undefined,
      endDate: typeof e.record.endDate === 'string' ? e.record.endDate : undefined,
    }));
    const submissions = listOf('submission').map((s) => ({
      id: s.id,
      engagementId: typeof s.record.engagementId === 'string' ? s.record.engagementId : undefined,
      status: typeof s.record.status === 'string' ? s.record.status : undefined,
    }));
    const payments = listOf('payment').map((p) => ({
      id: p.id,
      engagementId: typeof p.record.engagementId === 'string' ? p.record.engagementId : undefined,
      status: typeof p.record.status === 'string' ? p.record.status : undefined,
      amount: typeof p.record.amount === 'number' ? p.record.amount : undefined,
    }));
    return providerAnalytics(providerId, engagements, submissions, payments);
  }
}

export const jobService = new JobService();
