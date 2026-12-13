import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  MarketingBufferStatusDto,
  MarketingCampaignPerformanceSummaryDto,
  MarketingMetricsSchedulerStatusDto,
  MarketingMetricsSyncResultDto,
  WebAnalyticsObservationImportInputDto,
} from '../../../shared/contracts';
import { ModalBackdrop } from '../../components/ModalBackdrop';
import { flashStatus } from '../../state/statusBar';

function formatDate(value: string | null | undefined): string {
  if (!value) return 'Unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function formatValue(value: number | null, unit: string | null): string {
  if (value === null) return 'Unavailable';
  const formatted = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
  }).format(value);
  return unit && unit !== 'count' ? `${formatted} ${unit}` : formatted;
}

function trackingKey(parameters: Record<string, string | undefined>): string {
  return Object.entries(parameters)
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([key, value]) => `utm_${key}=${encodeURIComponent(value)}`)
    .join('&');
}

function formatTrend(value: {
  direction: 'up' | 'down' | 'flat' | 'unavailable';
  change: number | null;
  changePercent: number | null;
}): string {
  if (value.direction === 'unavailable' || value.change === null) return 'No prior observation';
  const arrow = value.direction === 'up' ? '↑' : value.direction === 'down' ? '↓' : '→';
  const percent =
    value.changePercent === null
      ? ''
      : ` (${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(Math.abs(value.changePercent))}%)`;
  return `${arrow} ${value.change > 0 ? '+' : ''}${value.change}${percent}`;
}

function parseWebObservations(
  value: string,
): WebAnalyticsObservationImportInputDto['observations'] {
  const parsed = JSON.parse(value) as unknown;
  if (!Array.isArray(parsed)) throw new Error('Paste a JSON array of observations.');
  return parsed.map((candidate, index) => {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
      throw new Error(`Observation ${index + 1} must be an object.`);
    }
    const row = candidate as Record<string, unknown>;
    const utm =
      row.utm && typeof row.utm === 'object' && !Array.isArray(row.utm)
        ? (row.utm as Record<string, unknown>)
        : {};
    const requiredString = (field: string, input: unknown): string => {
      if (typeof input !== 'string' || !input.trim()) {
        throw new Error(`Observation ${index + 1} requires ${field}.`);
      }
      return input.trim();
    };
    const outcomeKind =
      row.outcomeKind === 'visit' ||
      row.outcomeKind === 'conversion' ||
      row.outcomeKind === 'other'
        ? row.outcomeKind
        : 'other';
    const numberValue = Number(row.value);
    if (!Number.isFinite(numberValue)) {
      throw new Error(`Observation ${index + 1} requires a numeric value.`);
    }
    return {
      recordId: requiredString('recordId', row.recordId),
      metricKey: requiredString('metricKey', row.metricKey),
      metricTitle: requiredString('metricTitle', row.metricTitle),
      unit: requiredString('unit', row.unit),
      outcomeKind,
      value: numberValue,
      effectiveAt: requiredString('effectiveAt', row.effectiveAt),
      utm: {
        source: requiredString('utm.source', utm.source),
        medium: requiredString('utm.medium', utm.medium),
        campaign: requiredString('utm.campaign', utm.campaign),
        ...(typeof utm.content === 'string' ? { content: utm.content } : {}),
        ...(typeof utm.term === 'string' ? { term: utm.term } : {}),
      },
    };
  });
}

export function MarketingPerformancePanel({
  campaignId,
  onOpenPromotion,
}: {
  campaignId?: string;
  onOpenPromotion: (promotionId: string) => void;
}) {
  const [summary, setSummary] =
    useState<MarketingCampaignPerformanceSummaryDto | null>(null);
  const [connection, setConnection] =
    useState<MarketingBufferStatusDto | null>(null);
  const [syncResult, setSyncResult] =
    useState<MarketingMetricsSyncResultDto | null>(null);
  const [scheduler, setScheduler] =
    useState<MarketingMetricsSchedulerStatusDto | null>(null);
  const [showWebImport, setShowWebImport] = useState(false);
  const [webProvider, setWebProvider] = useState('');
  const [webDatasetId, setWebDatasetId] = useState('');
  const [webJson, setWebJson] = useState('');
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!campaignId) {
      setSummary(null);
      setConnection(null);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [performance, buffer, schedulerStatus] = await Promise.all([
        window.mmg.marketing.getCampaignPerformanceSummary(campaignId),
        window.mmg.marketing.bufferStatus(),
        window.mmg.marketing.metricsSchedulerStatus(),
      ]);
      setConnection(buffer);
      setScheduler(schedulerStatus);
      if (performance.ok) {
        setSummary(performance.summary);
      } else {
        setSummary(null);
        setError(performance.message);
      }
    } catch {
      setSummary(null);
      setError('Performance data could not be loaded. Local planning remains available.');
    } finally {
      setLoading(false);
    }
  }, [campaignId]);

  useEffect(() => {
    void load();
  }, [load]);

  const pausedUntil = connection?.rateLimit?.pausedUntil;
  const rateLimited =
    Boolean(pausedUntil) && Date.parse(pausedUntil ?? '') > Date.now();
  const staleCount = useMemo(
    () => summary?.metrics.filter((metric) => metric.stale).length ?? 0,
    [summary],
  );

  const synchronize = async () => {
    if (!campaignId) return;
    setSyncing(true);
    setError(null);
    try {
      const result = await window.mmg.marketing.syncCampaignMetrics(campaignId);
      setSyncResult(result);
      flashStatus(
        result.ok
          ? `Metrics refreshed for ${result.counts.promotionsSucceeded} Promotion(s).`
          : result.error?.message ?? 'Metrics refresh completed with issues.',
        result.ok ? 'success' : 'warning',
      );
      await load();
    } catch {
      setError('Metrics could not be refreshed. Existing canonical results were unchanged.');
    } finally {
      setSyncing(false);
    }
  };

  const runAutomaticQueue = async () => {
    setSyncing(true);
    try {
      const next = await window.mmg.marketing.runMetricsSchedulerNow();
      setScheduler(next);
      flashStatus(
        next.lastError || 'Automatic metrics queue completed.',
        next.lastError ? 'warning' : 'success',
      );
      await load();
    } finally {
      setSyncing(false);
    }
  };

  const importWebObservations = async () => {
    if (!campaignId) return;
    setSyncing(true);
    setError(null);
    try {
      const result = await window.mmg.marketing.importWebObservations({
        campaignId,
        provider: webProvider,
        datasetId: webDatasetId,
        observations: parseWebObservations(webJson),
      });
      const message = result.ok
        ? `Imported ${result.created} new and ${result.corrected} corrected web observation(s).`
        : result.failures.join(' | ') || 'Web observations were not imported.';
      flashStatus(message, result.ok ? 'success' : 'warning');
      if (result.ok) {
        setShowWebImport(false);
        setWebProvider('');
        setWebDatasetId('');
        setWebJson('');
        await load();
      } else {
        setError(message);
      }
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : String(importError));
    } finally {
      setSyncing(false);
    }
  };

  if (!campaignId) {
    return (
      <section className="panel empty">
        Open a Campaign to inspect its Promotion performance and refresh Buffer metrics.
      </section>
    );
  }

  return (
    <div className="marketing-performance-stack">
      <section className="panel">
        <div className="panel-header-row">
          <div>
            <h3>Campaign performance</h3>
            <p className="topbar-meta">
              Values come from canonical Metric Observations. Cumulative snapshots use
              only the latest value for each Promotion.
            </p>
          </div>
          <button
            type="button"
            className="btn primary"
            disabled={
              loading ||
              syncing ||
              !connection?.connected ||
              rateLimited
            }
            onClick={() => void synchronize()}
          >
            {syncing ? 'Refreshing…' : 'Refresh Buffer metrics'}
          </button>
        </div>

        <div className="marketing-performance-status" role="status" aria-live="polite">
          {loading ? <span className="badge info">Loading</span> : null}
          {connection && !connection.connected ? (
            <span className="badge warning">
              Buffer disconnected · retained results remain available
            </span>
          ) : null}
          {rateLimited ? (
            <span className="badge warning">
              Rate limited until {formatDate(pausedUntil)}
            </span>
          ) : null}
          {staleCount > 0 ? (
            <span className="badge warning">
              {staleCount} stale metric{staleCount === 1 ? '' : 's'}
            </span>
          ) : null}
          {syncResult?.state === 'partial' ? (
            <span className="badge warning">Partial refresh</span>
          ) : null}
          {syncResult?.state === 'failed' ? (
            <span className="badge danger">Refresh failed safely</span>
          ) : null}
          {scheduler ? (
            <span className={`badge ${scheduler.enabled ? 'success' : 'info'}`}>
              Automatic refresh: {scheduler.state}
              {scheduler.nextRunAt ? ` · next ${formatDate(scheduler.nextRunAt)}` : ''}
            </span>
          ) : null}
          <button
            type="button"
            className="btn"
            disabled={syncing || !scheduler?.enabled || !connection?.connected}
            onClick={() => void runAutomaticQueue()}
          >
            Run automatic queue now
          </button>
        </div>

        {error ? <div className="notice inline-error">{error}</div> : null}
        {syncResult?.unknownKeys.length ? (
          <div className="notice">
            Unmapped Buffer metrics were retained in the sync report and not guessed:{' '}
            {syncResult.unknownKeys.join(', ')}.
          </div>
        ) : null}
        {syncResult?.warnings.length ? (
          <ul className="inline-error">
            {syncResult.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        ) : null}

        {!loading && summary?.metrics.length === 0 ? (
          <div className="empty">
            No recognized Promotion metrics are available for this Campaign yet.
          </div>
        ) : null}

        {summary?.metrics.length ? (
          <div className="marketing-performance-table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Metric</th>
                  <th>Value</th>
                  <th>Freshness</th>
                  <th>Source</th>
                  <th>Coverage</th>
                  <th>Effective / ingested</th>
                </tr>
              </thead>
              <tbody>
                {summary.metrics.map((metric) => (
                  <tr key={metric.metricId}>
                    <td>
                      <strong>{metric.title}</strong>
                      <div className="topbar-meta">{metric.formula}</div>
                    </td>
                    <td>
                      <span
                        className={`metric ${
                          metric.availability === 'unavailable' ? 'warning' : ''
                        }`}
                      >
                        {formatValue(metric.value, metric.unit)}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          metric.freshness.state === 'fresh'
                            ? 'success'
                            : metric.freshness.state === 'stale'
                              ? 'warning'
                              : 'info'
                        }`}
                      >
                        {metric.freshness.state}
                      </span>
                    </td>
                    <td>{metric.sourceProviders.join(', ') || 'Unavailable'}</td>
                    <td>
                      {metric.counts.includedPromotions} included ·{' '}
                      {metric.counts.excludedPromotions} excluded
                    </td>
                    <td>
                      <div>{formatDate(metric.effectiveAt)}</div>
                      <div className="topbar-meta">
                        Ingested {formatDate(metric.ingestedAt)}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      {summary?.metrics.some((metric) => metric.promotionValues.length > 0) ? (
        <section className="panel">
          <h3>Promotion results</h3>
          <table className="table">
            <thead>
              <tr>
                <th>Promotion</th>
                <th>Metric</th>
                <th>Latest value</th>
                <th>Trend</th>
                <th>Effective</th>
              </tr>
            </thead>
            <tbody>
              {summary.metrics.flatMap((metric) =>
                metric.promotionValues.map((value) => (
                  <tr key={`${metric.metricId}:${value.promotionId}`}>
                    <td>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => onOpenPromotion(value.promotionId)}
                      >
                        {value.promotionTitle}
                      </button>
                      <div className="topbar-meta">{value.promotionId}</div>
                    </td>
                    <td>{metric.title}</td>
                    <td>{formatValue(value.value, metric.unit)}</td>
                    <td>
                      <span className={`badge ${value.trend.direction === 'unavailable' ? 'info' : ''}`}>
                        {formatTrend(value.trend)}
                      </span>
                    </td>
                    <td>{formatDate(value.effectiveAt)}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </section>
      ) : null}

      <section className="panel">
        <div className="panel-header-row">
          <div>
            <h3>Attribution preparation</h3>
            <p className="topbar-meta">
              Provider-neutral imports use exact structured UTM joins only.
            </p>
          </div>
          <button
            type="button"
            className="btn"
            onClick={() => setShowWebImport(true)}
          >
            Import web observations
          </button>
        </div>
        <div className="marketing-performance-status">
          <span className={`badge ${summary?.attributionPreparation.state === 'prepared' ? 'success' : 'warning'}`}>
            Tracking {summary?.attributionPreparation.state === 'prepared' ? 'prepared' : 'not prepared'}
          </span>
          <span className={`badge ${summary?.attributionPreparation.analyticsSourceConfigured ? 'success' : 'info'}`}>
            Web observations {summary?.attributionPreparation.analyticsSourceConfigured ? 'imported' : 'not imported'}
          </span>
          <span className="badge info">
            Visits {summary?.attributionPreparation.observedVisits ? 'observed' : 'not observed'}
          </span>
          <span className="badge info">
            Conversions {summary?.attributionPreparation.observedConversions ? 'observed' : 'not observed'}
          </span>
        </div>
        <p>
          {summary?.attributionPreparation.notice ??
            'Tracking parameters prepare future attribution; they are not observed outcomes.'}
        </p>
        {summary?.attributionPreparation.promotions.length ? (
          <div className="marketing-performance-table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Promotion</th>
                  <th>Source</th>
                  <th>Medium</th>
                  <th>Campaign</th>
                  <th>Content</th>
                  <th>Tracking query</th>
                </tr>
              </thead>
              <tbody>
                {summary.attributionPreparation.promotions.map((promotion) => (
                  <tr key={promotion.promotionId}>
                    <td>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => onOpenPromotion(promotion.promotionId)}
                      >
                        {promotion.promotionTitle}
                      </button>
                    </td>
                    <td>{promotion.parameters.source || '—'}</td>
                    <td>{promotion.parameters.medium || '—'}</td>
                    <td>{promotion.parameters.campaign || '—'}</td>
                    <td>{promotion.parameters.content || '—'}</td>
                    <td><code>{trackingKey(promotion.parameters)}</code></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            No structured tracking parameters are configured for this Campaign.
          </div>
        )}
        <div className="notice">
          Buffer clicks are social-provider metrics. They are not verified website
          visits or conversions, and MMG makes no causal attribution claim.
        </div>
        {summary?.attributionPreparation.webObservations.length ? (
          <>
            <h4>Imported web observations</h4>
            <div className="marketing-performance-table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Metric</th>
                    <th>Value</th>
                    <th>Provider</th>
                    <th>Outcome</th>
                    <th>UTM match</th>
                    <th>Effective</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.attributionPreparation.webObservations.map((observation) => (
                    <tr key={observation.observationId}>
                      <td>{observation.metricTitle}</td>
                      <td>{formatValue(observation.value, null)}</td>
                      <td>{observation.provider}</td>
                      <td>{observation.outcomeKind}</td>
                      <td>
                        {observation.promotionId ? (
                          <button
                            type="button"
                            className="btn"
                            onClick={() => onOpenPromotion(observation.promotionId!)}
                          >
                            {observation.promotionTitle}
                          </button>
                        ) : (
                          <span className={`badge ${observation.matchState === 'ambiguous' ? 'warning' : 'info'}`}>
                            {observation.matchState}
                            {observation.candidatePromotionIds.length > 0
                              ? ` · ${observation.candidatePromotionIds.length} candidates`
                              : ''}
                          </span>
                        )}
                      </td>
                      <td>{formatDate(observation.effectiveAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </section>

      {showWebImport ? (
        <ModalBackdrop
          onClose={() => setShowWebImport(false)}
          allowBackdropDismiss={!webProvider && !webDatasetId && !webJson}
          onBlockedDismiss={() =>
            flashStatus('Use Cancel or import the observations before closing.', 'warning')
          }
        >
          <div
            className="modal-dialog marketing-knowledge-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="web-attribution-import-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h2 id="web-attribution-import-title">Import web observations</h2>
                <p className="muted">
                  No analytics provider is assumed. Rows remain canonical and unmatched
                  UTM values are retained without guessing.
                </p>
              </div>
            </div>
            <div className="form-grid">
              <label className="form-field">
                <span>Provider label</span>
                <input
                  value={webProvider}
                  placeholder="e.g. website-analytics-export"
                  onChange={(event) => setWebProvider(event.target.value)}
                />
              </label>
              <label className="form-field">
                <span>Dataset ID</span>
                <input
                  value={webDatasetId}
                  placeholder="e.g. export-2026-09"
                  onChange={(event) => setWebDatasetId(event.target.value)}
                />
              </label>
              <label className="form-field promotion-editor-wide">
                <span>Observation JSON</span>
                <textarea
                  rows={14}
                  value={webJson}
                  onChange={(event) => setWebJson(event.target.value)}
                  placeholder={'[{"recordId":"row-1","metricKey":"visits","metricTitle":"Website visits","unit":"count","outcomeKind":"visit","value":12,"effectiveAt":"2026-09-17T00:00:00Z","utm":{"source":"linkedin","medium":"social","campaign":"launch","content":"angle-a"}}]'}
                />
              </label>
            </div>
            <div className="button-row">
              <button
                type="button"
                className="btn"
                disabled={syncing}
                onClick={() => {
                  setShowWebImport(false);
                  setWebProvider('');
                  setWebDatasetId('');
                  setWebJson('');
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={
                  syncing ||
                  !webProvider.trim() ||
                  !webDatasetId.trim() ||
                  !webJson.trim()
                }
                onClick={() => void importWebObservations()}
              >
                Import observations
              </button>
            </div>
          </div>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}
