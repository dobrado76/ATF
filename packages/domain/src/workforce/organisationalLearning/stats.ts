import type {
  ComplexityBand,
  LearningObservation,
  LearningTrend,
  LearningUncertainty,
  LearningDomain,
  OutcomeQualityFlag,
} from './types.js';

export function uncertaintyForSampleSize(sampleSize: number, variationNote?: string): LearningUncertainty {
  if (sampleSize < 3) {
    return {
      level: 'insufficient',
      sampleSize,
      note: variationNote ?? 'Fewer than 3 comparable observations — no confident conclusion.',
    };
  }
  if (sampleSize < 5) {
    return {
      level: 'high',
      sampleSize,
      note: variationNote ?? 'Small sample; treat as a hypothesis only.',
    };
  }
  if (sampleSize < 12) {
    return {
      level: 'medium',
      sampleSize,
      note: variationNote ?? 'Moderate sample; prefer controlled comparison before policy change.',
    };
  }
  return {
    level: 'low',
    sampleSize,
    note: variationNote ?? 'Larger sample reduces uncertainty but still does not prove causation.',
  };
}

export function hasOutcome(obs: LearningObservation, flag: OutcomeQualityFlag): boolean {
  return obs.outcomeFlags.includes(flag);
}

/** Principal learning signal is verification — never employee self-declaration alone. */
export function isVerifiedSuccess(obs: LearningObservation): boolean {
  return obs.verificationOutcome === 'verified' && hasOutcome(obs, 'task_verified');
}

export function isFailure(obs: LearningObservation): boolean {
  return obs.verificationOutcome === 'failed' || obs.verificationOutcome === 'blocked';
}

/**
 * Complexity-adjusted grouping key so harder assignments are not unfairly
 * compared against trivial ones when scoring employees/models.
 */
export function comparableBucket(obs: LearningObservation, domain: LearningDomain): string {
  const subject =
    domain === 'employee' ? (obs.employeeId ?? 'unknown')
      : domain === 'model' ? (obs.modelId ?? 'unknown')
        : domain === 'skill' ? (obs.skillIds[0] ?? 'none')
          : domain === 'context' ? (obs.contextStrategy ?? 'default')
            : domain === 'delegation' ? (obs.delegationStructure ?? 'solo')
              : domain === 'workflow' ? (obs.executionMethod ?? obs.workKind)
                : obs.workKind;
  return `${domain}|${obs.workKind}|${obs.complexity}|${subject}`;
}

export function summariseTrends(
  observations: readonly LearningObservation[],
  domains: readonly LearningDomain[] = ['employee', 'model', 'skill', 'workflow', 'context', 'delegation', 'product'],
): LearningTrend[] {
  const trends: LearningTrend[] = [];
  for (const domain of domains) {
    const byKey = new Map<string, LearningObservation[]>();
    for (const obs of observations) {
      if (!obs.domains.includes(domain) && domain !== 'workflow' && domain !== 'product') continue;
      const key = comparableBucket(obs, domain);
      const list = byKey.get(key) ?? [];
      list.push(obs);
      byKey.set(key, list);
    }
    for (const [key, rows] of byKey) {
      if (rows.length < 2) continue;
      const verified = rows.filter(isVerifiedSuccess).length;
      const meanCost = rows.reduce((sum, row) => sum + row.costUsd, 0) / rows.length;
      const label = key.split('|').slice(1).join(' · ');
      trends.push({
        domain,
        label,
        sampleSize: rows.length,
        verifiedRate: Number((verified / rows.length).toFixed(3)),
        meanCostUsd: Number(meanCost.toFixed(4)),
        uncertainty: uncertaintyForSampleSize(rows.length),
      });
    }
  }
  return trends
    .sort((a, b) => b.sampleSize - a.sampleSize || a.uncertainty.level.localeCompare(b.uncertainty.level))
    .slice(0, 24);
}

export function mean(values: readonly number[]): number {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function complexityWeight(band: ComplexityBand): number {
  switch (band) {
    case 'trivial': return 0.6;
    case 'routine': return 1;
    case 'moderate': return 1.4;
    case 'complex': return 1.9;
    case 'critical': return 2.4;
    default: return 1;
  }
}
