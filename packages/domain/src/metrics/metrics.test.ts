import { describe, it, expect } from 'vitest';
import { analyzeMetric } from './metrics.js';

describe('metric analytics', () => {
  const def = { id: 'm1', key: 'downloads', title: 'Downloads', direction: 'higher_better' as const, target: 100 };

  it('computes latest, delta and target attainment', () => {
    const a = analyzeMetric(def, [
      { id: 'o1', metricId: 'm1', value: 50, observedAt: '2026-07-01T00:00:00.000Z' },
      { id: 'o2', metricId: 'm1', value: 120, observedAt: '2026-07-05T00:00:00.000Z' },
    ]);
    expect(a.count).toBe(2);
    expect(a.latest).toBe(120);
    expect(a.previous).toBe(50);
    expect(a.delta).toBe(70);
    expect(a.deltaPct).toBe(140);
    expect(a.meetsTarget).toBe(true);
  });

  it('respects lower_better direction for target attainment', () => {
    const a = analyzeMetric(
      { id: 'm2', key: 'churn', direction: 'lower_better', target: 5 },
      [{ id: 'o1', metricId: 'm2', value: 8, observedAt: '2026-07-01T00:00:00.000Z' }],
    );
    expect(a.meetsTarget).toBe(false);
  });

  it('handles empty series safely', () => {
    const a = analyzeMetric(def, []);
    expect(a.count).toBe(0);
    expect(a.latest).toBeNull();
    expect(a.meetsTarget).toBeNull();
  });
});
