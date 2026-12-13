import { Link } from 'react-router-dom';
import type { CampaignOperationsSummary } from '@mmg/domain/marketing/campaignOperations';
import { formatLabel } from '../../lib/formatLabel';

export function CampaignOperationsPanel({
  summary,
  campaignId,
  projectId,
  onOpenContent,
  onOpenPerformance,
}: {
  summary: CampaignOperationsSummary;
  campaignId: string;
  projectId?: string;
  onOpenContent: () => void;
  onOpenPerformance: () => void;
}) {
  return (
    <section className="panel marketing-operations-summary">
      <div className="panel-header-row">
        <div>
          <h3>Campaign operations</h3>
          <p className="topbar-meta">Canonical readiness and follow-through at a glance.</p>
        </div>
        <code>{campaignId}</code>
      </div>
      <div className="panel-grid">
        <div>
          <strong>Strategy</strong>
          <div className="metric">{summary.strategy.completed}/{summary.strategy.total}</div>
          <span className="topbar-meta">
            {summary.strategy.missing.length
              ? `Missing: ${summary.strategy.missing.join(', ')}`
              : 'Core strategy complete'}
          </span>
        </div>
        <div>
          <strong>Tasks</strong>
          <div className="metric">{summary.tasks.open}</div>
          <span className="topbar-meta">
            {summary.tasks.blocked} blocked · {summary.tasks.completed} completed
          </span>
        </div>
        <div>
          <strong>Promotions</strong>
          <div className="metric">{summary.promotions.total}</div>
          <span className="topbar-meta">
            {summary.promotions.awaitingReview} review · {summary.promotions.published} published
          </span>
        </div>
        <div>
          <strong>Metrics</strong>
          <div className={`badge ${summary.metrics.state}`}>{formatLabel(summary.metrics.state)}</div>
          <span className="topbar-meta">
            {summary.metrics.latestObservedAt
              ? new Date(summary.metrics.latestObservedAt).toLocaleString()
              : 'No observations'}
          </span>
        </div>
      </div>
      <div className="button-row">
        {projectId ? <Link className="btn" to={`/projects/${encodeURIComponent(projectId)}`}>Open Project</Link> : null}
        <button type="button" className="btn" onClick={onOpenContent}>Review content</button>
        <button type="button" className="btn" onClick={onOpenPerformance}>View performance</button>
        {summary.transport.outOfSync > 0 ? (
          <span className="badge warning">{summary.transport.outOfSync} out of sync</span>
        ) : null}
        {summary.assets.missingIds.length > 0 ? (
          <span className="badge warning">{summary.assets.missingIds.length} missing Asset link(s)</span>
        ) : null}
      </div>
    </section>
  );
}
