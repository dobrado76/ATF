import type { MetricDefinitionRecord } from '@mmg/schemas';
import type { BufferPostMetric } from './bufferTransport.js';

export const BUFFER_METRIC_KEYS = [
  'impressions',
  'reactions',
  'comments',
  'clicks',
] as const;

export type BufferMetricKey = (typeof BUFFER_METRIC_KEYS)[number];

export type BufferMetricDefinition = Readonly<
  Pick<
    MetricDefinitionRecord,
    | 'title'
    | 'key'
    | 'description'
    | 'unit'
    | 'category'
    | 'direction'
    | 'aggregation'
    | 'status'
  >
>;

export const BUFFER_METRIC_DEFINITION_ALLOWLIST: Readonly<
  Record<BufferMetricKey, BufferMetricDefinition>
> = {
  impressions: {
    title: 'Buffer impressions',
    key: 'buffer.impressions',
    description:
      'Provider-reported cumulative post impressions. Missing is unavailable, not zero.',
    unit: 'count',
    category: 'marketing',
    direction: 'higher_better',
    aggregation: 'latest_per_promotion_sum',
    status: 'active',
  },
  reactions: {
    title: 'Buffer reactions',
    key: 'buffer.reactions',
    description:
      'Provider-reported cumulative post reactions. Network definitions can differ.',
    unit: 'count',
    category: 'marketing',
    direction: 'higher_better',
    aggregation: 'latest_per_promotion_sum',
    status: 'active',
  },
  comments: {
    title: 'Buffer comments',
    key: 'buffer.comments',
    description:
      'Provider-reported cumulative post comments. Network definitions can differ.',
    unit: 'count',
    category: 'marketing',
    direction: 'higher_better',
    aggregation: 'latest_per_promotion_sum',
    status: 'active',
  },
  clicks: {
    title: 'Buffer clicks',
    key: 'buffer.clicks',
    description:
      'Provider-reported cumulative post clicks; this does not establish website visits or conversions.',
    unit: 'count',
    category: 'marketing',
    direction: 'higher_better',
    aggregation: 'latest_per_promotion_sum',
    status: 'active',
  },
};

export type MappedBufferMetric = {
  metric: BufferPostMetric;
  definition: BufferMetricDefinition;
};

export type BufferMetricMappingReport = {
  mapped: MappedBufferMetric[];
  unknown: BufferPostMetric[];
  unknownKeys: string[];
};

export function bufferMetricDefinition(
  metricKey: string,
): BufferMetricDefinition | null {
  if (!BUFFER_METRIC_KEYS.includes(metricKey as BufferMetricKey)) return null;
  return BUFFER_METRIC_DEFINITION_ALLOWLIST[metricKey as BufferMetricKey];
}

export function mapBufferMetrics(
  metrics: readonly BufferPostMetric[],
): BufferMetricMappingReport {
  const mapped: MappedBufferMetric[] = [];
  const unknown: BufferPostMetric[] = [];

  for (const metric of metrics) {
    const definition = bufferMetricDefinition(metric.type);
    if (definition) mapped.push({ metric, definition });
    else unknown.push(metric);
  }

  return {
    mapped,
    unknown,
    unknownKeys: [...new Set(unknown.map((metric) => metric.type))].sort(),
  };
}
