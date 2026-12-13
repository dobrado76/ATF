import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AiDisclosureDto,
  AiProposalDto,
  EntityDetail,
  MarketingInsightsSummaryDto,
} from '../../../shared/contracts';
import { ModalBackdrop } from '../../components/ModalBackdrop';
import { formatLabel } from '../../lib/formatLabel';

type AnalysisRecommendation = {
  title: string;
  rationale: string;
  action: string;
  confidence: string;
  evidence: Array<{ metricId: string; promotionIds: string[] }>;
};

function analysisPayload(proposal: AiProposalDto | null): {
  summary: string;
  recommendations: AnalysisRecommendation[];
  limitations: string[];
} | null {
  if (!proposal || proposal.task !== 'analyze_marketing_effectiveness') return null;
  const payload = proposal.payload;
  if (
    typeof payload.summary !== 'string' ||
    !Array.isArray(payload.recommendations) ||
    !Array.isArray(payload.limitations)
  ) {
    return null;
  }
  return {
    summary: payload.summary,
    recommendations: payload.recommendations.filter(
      (item): item is AnalysisRecommendation =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof (item as AnalysisRecommendation).title === 'string' &&
            typeof (item as AnalysisRecommendation).rationale === 'string' &&
            typeof (item as AnalysisRecommendation).action === 'string' &&
            Array.isArray((item as AnalysisRecommendation).evidence),
        ),
    ),
    limitations: payload.limitations.filter(
      (item): item is string => typeof item === 'string',
    ),
  };
}

function formatValue(value: number, unit?: string): string {
  const formatted = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: 2,
  }).format(value);
  if (!unit || unit === 'count') return formatted;
  if (unit === 'percent') return `${formatted}%`;
  return `${formatted} ${unit}`;
}

export function MarketingInsightsPanel({
  campaignId,
  campaignTitle,
  onOpenPromotion,
  onReportSaved,
}: {
  campaignId: string;
  campaignTitle: string;
  onOpenPromotion: (promotionId: string) => void;
  onReportSaved?: () => void;
}) {
  const [summary, setSummary] = useState<MarketingInsightsSummaryDto | null>(null);
  const [proposal, setProposal] = useState<AiProposalDto | null>(null);
  const [reports, setReports] = useState<EntityDetail[]>([]);
  const [disclosure, setDisclosure] = useState<AiDisclosureDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const load = useCallback(async () => {
    const [insightsResult, proposals, reportRows] = await Promise.all([
      window.mmg.marketing.getCampaignInsightsSummary(campaignId),
      window.mmg.ai.listProposals(),
      window.mmg.entities.query({ entityType: 'report' }),
    ]);
    if (insightsResult.ok) setSummary(insightsResult.summary);
    else setStatus(insightsResult.message);
    const latest = proposals.find(
      (candidate) =>
        candidate.task === 'analyze_marketing_effectiveness' &&
        candidate.entityId === campaignId &&
        candidate.status !== 'rejected',
    );
    setProposal(latest ?? null);
    const reportDetails = await Promise.all(
      reportRows.map((row) => window.mmg.entities.get(row.id)),
    );
    setReports(
      reportDetails.filter(
        (detail): detail is EntityDetail =>
          Boolean(
            detail &&
              detail.record.reportType === 'marketing_effectiveness' &&
              detail.record.extensions &&
              typeof detail.record.extensions === 'object' &&
              !Array.isArray(detail.record.extensions) &&
              (detail.record.extensions as Record<string, unknown>).campaignId ===
                campaignId,
          ),
      ),
    );
  }, [campaignId]);

  useEffect(() => {
    void load();
  }, [load]);

  const payload = useMemo(() => analysisPayload(proposal), [proposal]);

  const previewAnalysis = async () => {
    setBusy(true);
    setStatus('');
    try {
      setDisclosure(
        await window.mmg.ai.describeMarketingAnalysisDisclosure(campaignId),
      );
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const runAnalysis = async () => {
    setBusy(true);
    setStatus('');
    try {
      const result = await window.mmg.ai.runMarketingAnalysis({
        campaignId,
        disclosureAccepted: true,
      });
      if (!result.ok) {
        setStatus(result.message);
        return;
      }
      setProposal(result.proposal);
      setDisclosure(null);
      setStatus('AI analysis proposal is ready for review.');
    } finally {
      setBusy(false);
    }
  };

  const rejectAnalysis = async () => {
    if (!proposal) return;
    setBusy(true);
    try {
      const next = await window.mmg.ai.setProposalStatus(proposal.id, 'rejected');
      setProposal(next);
      setStatus('Analysis proposal rejected. No canonical report was created.');
    } finally {
      setBusy(false);
    }
  };

  const acceptAnalysis = async () => {
    if (!proposal) return;
    setBusy(true);
    try {
      const result = await window.mmg.ai.acceptMarketingAnalysis(proposal.id);
      setStatus(result.message);
      if (result.ok) {
        setProposal(result.proposal);
        setReports((current) => [
          result.report,
          ...current.filter(
            (candidate) => candidate.summary.id !== result.report.summary.id,
          ),
        ]);
        onReportSaved?.();
      }
    } finally {
      setBusy(false);
    }
  };

  if (!summary) {
    return (
      <section className="panel">
        <h2>Insights</h2>
        <p className="muted">{status || 'Building deterministic insights…'}</p>
      </section>
    );
  }

  return (
    <div className="marketing-insights-stack">
      <section className="panel">
        <div className="panel-header-row">
          <div>
            <h2>Deterministic insights</h2>
            <p className="muted">
              Offline comparisons from compatible canonical observations for {campaignTitle}.
            </p>
          </div>
          <div className="button-row">
            <button type="button" className="btn" onClick={() => void load()}>
              Refresh insights
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={() => void previewAnalysis()}
            >
              Analyze with AI
            </button>
          </div>
        </div>
        <div className="kpi-grid">
          <div className="kpi-card">
            <span>Review backlog</span>
            <strong>{summary.reviewBacklog.length}</strong>
          </div>
          <div className="kpi-card">
            <span>Fresh metrics</span>
            <strong>{summary.freshness.fresh}</strong>
          </div>
          <div className="kpi-card">
            <span>Stale metrics</span>
            <strong>{summary.freshness.stale}</strong>
          </div>
          <div className="kpi-card">
            <span>Unavailable</span>
            <strong>{summary.freshness.unavailable}</strong>
          </div>
        </div>
        {summary.reviewBacklog.length > 0 ? (
          <div className="marketing-insight-backlog">
            <strong>Awaiting review</strong>
            <div className="button-row">
              {summary.reviewBacklog.map((item) => (
                <button
                  type="button"
                  className="btn"
                  key={item.promotionId}
                  onClick={() => onOpenPromotion(item.promotionId)}
                >
                  {item.title}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {summary.metrics.length === 0 ? (
        <section className="panel empty">
          <h3>No compatible observations yet</h3>
          <p>Refresh Performance metrics or import provider-neutral web observations.</p>
        </section>
      ) : (
        summary.metrics.map((metric) => (
          <section className="panel marketing-insight-metric" key={metric.metricId}>
            <div className="panel-header-row">
              <div>
                <h3>{metric.title}</h3>
                <p className="muted">
                  {formatLabel(metric.direction)} · latest compatible observation per Promotion
                </p>
              </div>
              {metric.exclusions.length > 0 ? (
                <span className="badge warning">
                  {metric.exclusions.length} excluded
                </span>
              ) : null}
            </div>
            <div className="marketing-insight-rankings">
              <div>
                <strong>Top</strong>
                {metric.top.map((row) => (
                  <button
                    type="button"
                    className="marketing-insight-rank"
                    key={row.promotionId}
                    onClick={() => onOpenPromotion(row.promotionId)}
                  >
                    <span>{row.title}</span>
                    <b>{formatValue(row.value, metric.unit)}</b>
                  </button>
                ))}
              </div>
              <div>
                <strong>Bottom</strong>
                {metric.bottom.map((row) => (
                  <button
                    type="button"
                    className="marketing-insight-rank"
                    key={row.promotionId}
                    onClick={() => onOpenPromotion(row.promotionId)}
                  >
                    <span>{row.title}</span>
                    <b>{formatValue(row.value, metric.unit)}</b>
                  </button>
                ))}
              </div>
            </div>
            <div className="marketing-insight-comparisons">
              {[
                ['Channel', metric.byChannel],
                ['Tag', metric.byTag],
                ['Angle', metric.byAngle],
              ].map(([label, rows]) => (
                <div key={String(label)}>
                  <strong>{String(label)} comparison</strong>
                  {(rows as typeof metric.byChannel).length === 0 ? (
                    <p className="muted">No comparable values.</p>
                  ) : (
                    (rows as typeof metric.byChannel).map((row) => (
                      <div className="fact-row" key={row.key}>
                        <span>{formatLabel(row.key)}</span>
                        <b>
                          {formatValue(row.average, metric.unit)} · {row.promotionCount}
                        </b>
                      </div>
                    ))
                  )}
                </div>
              ))}
            </div>
          </section>
        ))
      )}

      <section className="panel warning-panel">
        <h3>Interpretation limits</h3>
        <ul>
          {summary.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      </section>

      {payload && proposal ? (
        <section className="panel">
          <div className="panel-header-row">
            <div>
              <h2>AI analysis proposal</h2>
              <p className="muted">
                {formatLabel(proposal.status)} · {proposal.provider}/{proposal.model}
              </p>
            </div>
          </div>
          <p>{payload.summary}</p>
          <div className="marketing-analysis-recommendations">
            {payload.recommendations.map((recommendation, index) => (
              <article key={`${recommendation.title}-${index}`}>
                <div className="panel-header-row">
                  <strong>{recommendation.title}</strong>
                  <span className="badge">{formatLabel(recommendation.confidence)}</span>
                </div>
                <p>{recommendation.rationale}</p>
                <p><b>Proposed action:</b> {recommendation.action}</p>
                <p className="muted">
                  Evidence: {recommendation.evidence.length > 0
                    ? recommendation.evidence
                        .map((item) =>
                          `${item.metricId}${item.promotionIds.length > 0 ? ` (${item.promotionIds.join(', ')})` : ''}`,
                        )
                        .join('; ')
                    : 'No row-level evidence reference'}
                </p>
              </article>
            ))}
          </div>
          <details>
            <summary>Limitations</summary>
            <ul>
              {payload.limitations.map((limitation) => (
                <li key={limitation}>{limitation}</li>
              ))}
            </ul>
          </details>
          {proposal.status !== 'applied' && proposal.status !== 'rejected' ? (
            <div className="button-row">
              <button
                type="button"
                className="btn primary"
                disabled={busy}
                onClick={() => void acceptAnalysis()}
              >
                Accept & save report
              </button>
              <button
                type="button"
                className="btn danger"
                disabled={busy}
                onClick={() => void rejectAnalysis()}
              >
                Reject
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      {reports.length > 0 ? (
        <section className="panel">
          <h2>Accepted analysis reports</h2>
          <p className="muted">
            Canonical final Reports retained in the open library.
          </p>
          {reports.map((report) => (
            <details key={report.summary.id}>
              <summary>{report.summary.title ?? report.summary.id}</summary>
              <p>{String(report.record.summary ?? 'No summary')}</p>
              <p className="topbar-meta">
                {report.summary.id} · {String(report.record.generatedAt ?? '')}
              </p>
            </details>
          ))}
        </section>
      ) : null}

      {status ? <p className="notice">{status}</p> : null}

      {disclosure ? (
        <ModalBackdrop onClose={() => setDisclosure(null)}>
          <div
            className="modal-dialog marketing-knowledge-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="marketing-analysis-disclosure-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h2 id="marketing-analysis-disclosure-title">Review AI disclosure</h2>
                <p className="muted">{disclosure.warning}</p>
              </div>
              <button
                type="button"
                className="btn"
                aria-label="Close"
                onClick={() => setDisclosure(null)}
              >
                ×
              </button>
            </div>
            <p>
              A bounded deterministic snapshot derived from {disclosure.entityCount} canonical
              records will be analyzed. Publishing state cannot be changed by this task.
            </p>
            <details>
              <summary>Disclosed record paths ({disclosure.paths.length})</summary>
              <ul className="compact-list">
                {disclosure.paths.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </details>
            <div className="button-row">
              <button type="button" className="btn" onClick={() => setDisclosure(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={busy}
                onClick={() => void runAnalysis()}
              >
                Continue with analysis
              </button>
            </div>
          </div>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}
