import {
  MARKETING_ANALYSIS_TASK_VERSION,
  type MarketingInsightsSummary,
} from '../marketing/marketingInsights.js';

export const MAX_MARKETING_ANALYSIS_CONTEXT_CHARS = 32_000;

export type MarketingAnalysisContext = {
  taskVersion: typeof MARKETING_ANALYSIS_TASK_VERSION;
  campaignId: string;
  campaignTitle: string;
  insights: MarketingInsightsSummary;
};

export type MarketingAnalysisRecommendation = {
  title: string;
  rationale: string;
  action: string;
  confidence: 'low' | 'medium' | 'high';
  evidence: Array<{
    metricId: string;
    promotionIds: string[];
  }>;
};

export type MarketingAnalysisPayload = {
  taskVersion: typeof MARKETING_ANALYSIS_TASK_VERSION;
  campaignId: string;
  summary: string;
  recommendations: MarketingAnalysisRecommendation[];
  limitations: string[];
  sourceInsights: MarketingInsightsSummary;
};

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export function marketingAnalysisContextSize(
  context: MarketingAnalysisContext,
): number {
  return JSON.stringify(context).length;
}

export function validateMarketingAnalysisPayload(
  value: Record<string, unknown>,
  context: MarketingAnalysisContext,
):
  | { ok: true; payload: MarketingAnalysisPayload; notes: string[] }
  | { ok: false; message: string } {
  const summary = text(value.summary, 4_000);
  if (!summary) return { ok: false, message: 'Marketing analysis requires a summary.' };
  if (!Array.isArray(value.recommendations)) {
    return { ok: false, message: 'Marketing analysis requires recommendations.' };
  }
  const metricIds = new Set(
    context.insights.metrics.map((metric) => metric.metricId),
  );
  const promotionIds = new Set(
    context.insights.metrics.flatMap((metric) => [
      ...metric.top.map((row) => row.promotionId),
      ...metric.bottom.map((row) => row.promotionId),
    ]),
  );
  const recommendations = value.recommendations
    .slice(0, 12)
    .flatMap((candidate): MarketingAnalysisRecommendation[] => {
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return [];
      const recommendation = candidate as Record<string, unknown>;
      const title = text(recommendation.title, 240);
      const rationale = text(recommendation.rationale, 2_000);
      const action = text(recommendation.action, 1_000);
      const confidenceValue = text(recommendation.confidence, 20);
      const confidence: MarketingAnalysisRecommendation['confidence'] =
        confidenceValue === 'high' || confidenceValue === 'medium'
          ? confidenceValue
          : 'low';
      if (!title || !rationale || !action) return [];
      const evidence = Array.isArray(recommendation.evidence)
        ? recommendation.evidence.slice(0, 12).flatMap((item) => {
            if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
            const evidenceItem = item as Record<string, unknown>;
            const metricId = text(evidenceItem.metricId, 200);
            if (!metricIds.has(metricId)) return [];
            const referencedPromotions = Array.isArray(evidenceItem.promotionIds)
              ? evidenceItem.promotionIds
                  .filter(
                    (id): id is string =>
                      typeof id === 'string' && promotionIds.has(id),
                  )
                  .slice(0, 20)
              : [];
            return [{ metricId, promotionIds: referencedPromotions }];
          })
        : [];
      return [{ title, rationale, action, confidence, evidence }];
    });
  if (recommendations.length === 0) {
    return { ok: false, message: 'Marketing analysis contains no usable recommendations.' };
  }
  const limitations = Array.isArray(value.limitations)
    ? value.limitations
        .map((limitation) => text(limitation, 1_000))
        .filter(Boolean)
        .slice(0, 20)
    : [];
  const requiredWarning =
    'No causal website attribution is available from Buffer engagement metrics.';
  if (!limitations.includes(requiredWarning)) limitations.push(requiredWarning);
  return {
    ok: true,
    payload: {
      taskVersion: MARKETING_ANALYSIS_TASK_VERSION,
      campaignId: context.campaignId,
      summary,
      recommendations,
      limitations,
      sourceInsights: context.insights,
    },
    notes: [
      `${recommendations.length} evidence-bounded marketing recommendation(s) validated`,
    ],
  };
}

export function isMarketingAnalysisPayload(
  value: unknown,
): value is MarketingAnalysisPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const payload = value as Partial<MarketingAnalysisPayload>;
  return (
    payload.taskVersion === MARKETING_ANALYSIS_TASK_VERSION &&
    typeof payload.campaignId === 'string' &&
    typeof payload.summary === 'string' &&
    Array.isArray(payload.recommendations) &&
    Array.isArray(payload.limitations) &&
    Boolean(payload.sourceInsights) &&
    payload.sourceInsights?.taskVersion === MARKETING_ANALYSIS_TASK_VERSION
  );
}
