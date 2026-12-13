export interface MetricDefinitionLike {
  id: string;
  key?: string;
  title?: string;
  unit?: string;
  direction?: 'higher_better' | 'lower_better' | 'neutral';
  target?: number;
}

export interface MetricObservationLike {
  id: string;
  metricId: string;
  value: number;
  observedAt: string;
}

export interface MetricSeriesPoint {
  observedAt: string;
  value: number;
}

export interface MetricAnalytics {
  metricId: string;
  key?: string;
  title?: string;
  unit?: string;
  count: number;
  latest: number | null;
  latestAt: string | null;
  previous: number | null;
  /** latest - previous (absolute). */
  delta: number | null;
  /** Percentage change vs previous; null when previous is 0 or absent. */
  deltaPct: number | null;
  min: number | null;
  max: number | null;
  average: number | null;
  target: number | null;
  /** Whether the latest value meets the objective given the metric's direction. */
  meetsTarget: boolean | null;
  series: MetricSeriesPoint[];
}

export function analyzeMetric(
  def: MetricDefinitionLike,
  observations: MetricObservationLike[],
): MetricAnalytics {
  const series = observations
    .filter((o) => o.metricId === def.id)
    .slice()
    .sort((a, b) => a.observedAt.localeCompare(b.observedAt))
    .map((o) => ({ observedAt: o.observedAt, value: o.value }));

  const count = series.length;
  const latest = count > 0 ? series[count - 1]!.value : null;
  const latestAt = count > 0 ? series[count - 1]!.observedAt : null;
  const previous = count > 1 ? series[count - 2]!.value : null;
  const delta = latest !== null && previous !== null ? Number((latest - previous).toFixed(4)) : null;
  const deltaPct =
    latest !== null && previous !== null && previous !== 0
      ? Number((((latest - previous) / Math.abs(previous)) * 100).toFixed(2))
      : null;

  const values = series.map((p) => p.value);
  const min = count > 0 ? Math.min(...values) : null;
  const max = count > 0 ? Math.max(...values) : null;
  const average = count > 0 ? Number((values.reduce((s, v) => s + v, 0) / count).toFixed(4)) : null;

  const target = def.target ?? null;
  let meetsTarget: boolean | null = null;
  if (latest !== null && target !== null) {
    if (def.direction === 'lower_better') meetsTarget = latest <= target;
    else if (def.direction === 'higher_better') meetsTarget = latest >= target;
    else meetsTarget = latest === target;
  }

  return {
    metricId: def.id,
    key: def.key,
    title: def.title,
    unit: def.unit,
    count,
    latest,
    latestAt,
    previous,
    delta,
    deltaPct,
    min,
    max,
    average,
    target,
    meetsTarget,
    series,
  };
}

export function analyzeMetrics(
  defs: MetricDefinitionLike[],
  observations: MetricObservationLike[],
): MetricAnalytics[] {
  return defs.map((d) => analyzeMetric(d, observations));
}
