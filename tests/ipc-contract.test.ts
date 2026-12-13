import { describe, it, expect } from 'vitest';
import { IPC } from '../apps/desktop/src/shared/contracts';

/**
 * IPC contract guard (part of the test pyramid): the renderer/preload and main
 * process agree on channel identifiers only if this single source of truth stays
 * consistent. These invariants catch accidental duplicate or malformed channels.
 */
describe('IPC channel contract', () => {
  const entries = Object.entries(IPC);

  it('exposes a non-trivial channel surface', () => {
    expect(entries.length).toBeGreaterThan(30);
  });

  it('namespaces every channel under mmg:', () => {
    for (const [key, value] of entries) {
      expect(typeof value, key).toBe('string');
      expect(value.startsWith('mmg:'), `${key} -> ${value}`).toBe(true);
    }
  });

  it('has no duplicate channel identifiers', () => {
    const values = entries.map(([, v]) => v);
    expect(new Set(values).size).toBe(values.length);
  });

  it('registers System and Git channels', () => {
    expect(IPC.systemDiagnostics).toBe('mmg:system:diagnostics');
    expect(IPC.gitStatus).toBe('mmg:git:status');
  });

  it('registers the explicit Promotion review command', () => {
    expect(IPC.marketingReviewPromotion).toBe('mmg:marketing:reviewPromotion');
  });

  it('registers narrow Buffer connection and destination commands', () => {
    expect(IPC.marketingBufferStatus).toBe('mmg:marketing:bufferStatus');
    expect(IPC.marketingBufferConnect).toBe('mmg:marketing:bufferConnect');
    expect(IPC.marketingBufferRefreshDestinations).toBe(
      'mmg:marketing:bufferRefreshDestinations',
    );
    expect(IPC.marketingBufferMapDestination).toBe(
      'mmg:marketing:bufferMapDestination',
    );
    expect(IPC.marketingTransportExecute).toBe('mmg:marketing:transportExecute');
    expect(IPC.marketingTransportReconcile).toBe('mmg:marketing:transportReconcile');
    expect(IPC.marketingTransportHistory).toBe('mmg:marketing:transportHistory');
  });

  it('registers narrow marketing metrics sync and summary commands', () => {
    expect(IPC.marketingMetricsSyncPromotion).toBe(
      'mmg:marketing:metricsSyncPromotion',
    );
    expect(IPC.marketingMetricsSyncCampaign).toBe(
      'mmg:marketing:metricsSyncCampaign',
    );
    expect(IPC.marketingMetricsCampaignSummary).toBe(
      'mmg:marketing:metricsCampaignSummary',
    );
    expect(IPC.marketingInsightsCampaignSummary).toBe(
      'mmg:marketing:insightsCampaignSummary',
    );
    expect(IPC.marketingMetricsSchedulerConfigure).toBe(
      'mmg:marketing:metricsSchedulerConfigure',
    );
    expect(IPC.marketingImportWebObservations).toBe(
      'mmg:marketing:importWebObservations',
    );
  });

  it('registers bounded marketing generation and variant review commands', () => {
    expect(IPC.aiRunMarketingGeneration).toBe('mmg:ai:runMarketingGeneration');
    expect(IPC.aiUpdateMarketingVariant).toBe('mmg:ai:updateMarketingVariant');
    expect(IPC.aiApplyMarketingVariant).toBe('mmg:ai:applyMarketingVariant');
    expect(IPC.aiApplyMarketingStrategy).toBe('mmg:ai:applyMarketingStrategy');
    expect(IPC.aiRunMarketingAnalysis).toBe('mmg:ai:runMarketingAnalysis');
    expect(IPC.aiAcceptMarketingAnalysis).toBe('mmg:ai:acceptMarketingAnalysis');
  });
});
