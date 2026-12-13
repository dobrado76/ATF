import type { CausalClaim, ExperimentMethod, StatisticalReport } from './types.js';

export function mean(values: readonly number[]): number {
  if (!values.length) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function sampleVariance(values: readonly number[]): number {
  if (values.length < 2) return 0;
  const m = mean(values);
  return values.reduce((sum, v) => sum + (v - m) ** 2, 0) / (values.length - 1);
}

export function sampleStdDev(values: readonly number[]): number {
  return Math.sqrt(sampleVariance(values));
}

/** Cohen's d for two independent samples (pooled SD). */
export function cohensD(control: readonly number[], treatment: readonly number[]): number {
  if (!control.length || !treatment.length) return 0;
  const pooled = Math.sqrt(
    ((control.length - 1) * sampleVariance(control) + (treatment.length - 1) * sampleVariance(treatment))
    / Math.max(1, control.length + treatment.length - 2),
  );
  if (pooled === 0) return 0;
  return (mean(treatment) - mean(control)) / pooled;
}

/**
 * Welch-style t statistic (not presented as a calibrated p-value proof).
 * Used for effect/uncertainty reporting against reference datasets in tests.
 */
export function welchT(control: readonly number[], treatment: readonly number[]): number {
  if (control.length < 2 || treatment.length < 2) return 0;
  const v1 = sampleVariance(control) / control.length;
  const v2 = sampleVariance(treatment) / treatment.length;
  const denom = Math.sqrt(v1 + v2);
  if (denom === 0) return 0;
  return (mean(treatment) - mean(control)) / denom;
}

export function proportion(successes: number, n: number): number {
  if (n <= 0) return 0;
  return successes / n;
}

export function isObservationalMethod(method: ExperimentMethod): boolean {
  return method === 'observational_analysis' || method === 'matched_historical' || method === 'before_after';
}

export function causalClaimFor(input: {
  method: ExperimentMethod;
  sampleSize: number;
  absoluteEffect: number;
  minimumMeaningfulEffect: number;
  randomisationValid?: boolean;
  missingBaseline?: boolean;
  confoundingUnresolved?: boolean;
}): { claim: CausalClaim; conclusive: boolean; observationalOnly: boolean; uncertainty: StatisticalReport['uncertainty'] } {
  const observationalOnly = isObservationalMethod(input.method);
  if (input.missingBaseline) {
    return { claim: 'inconclusive', conclusive: false, observationalOnly, uncertainty: 'insufficient' };
  }
  if (input.sampleSize < 4) {
    return { claim: 'inconclusive', conclusive: false, observationalOnly, uncertainty: 'insufficient' };
  }
  if (observationalOnly) {
    const meets = Math.abs(input.absoluteEffect) >= input.minimumMeaningfulEffect;
    return {
      claim: meets ? 'not_causal' : 'inconclusive',
      conclusive: false,
      observationalOnly: true,
      uncertainty: input.sampleSize < 12 ? 'high' : 'medium',
    };
  }
  if (input.confoundingUnresolved) {
    return { claim: 'inconclusive', conclusive: false, observationalOnly: false, uncertainty: 'high' };
  }
  if (input.method === 'ab_test' && input.randomisationValid === false) {
    return { claim: 'inconclusive', conclusive: false, observationalOnly: false, uncertainty: 'high' };
  }
  const meets = Math.abs(input.absoluteEffect) >= input.minimumMeaningfulEffect;
  if (!meets) {
    return {
      claim: 'inconclusive',
      conclusive: false,
      observationalOnly: false,
      uncertainty: input.sampleSize < 12 ? 'high' : 'medium',
    };
  }
  if (input.sampleSize < 12) {
    return { claim: 'suggestive', conclusive: false, observationalOnly: false, uncertainty: 'high' };
  }
  return {
    claim: 'supported_under_assumptions',
    conclusive: true,
    observationalOnly: false,
    uncertainty: 'medium',
  };
}

export function buildStatisticalReport(input: {
  method: ExperimentMethod;
  control: readonly number[];
  treatment: readonly number[];
  minimumMeaningfulEffect: number;
  unit: string;
  confounders: string[];
  limitations: string[];
  randomisationValid?: boolean;
  missingBaseline?: boolean;
  confoundingUnresolved?: boolean;
}): StatisticalReport {
  const sampleSize = input.control.length + input.treatment.length;
  const absoluteEffect = mean(input.treatment) - mean(input.control);
  const variability = sampleStdDev([...input.control, ...input.treatment]);
  const d = cohensD(input.control, input.treatment);
  const t = welchT(input.control, input.treatment);
  const claim = causalClaimFor({
    method: input.method,
    sampleSize,
    absoluteEffect,
    minimumMeaningfulEffect: input.minimumMeaningfulEffect,
    randomisationValid: input.randomisationValid,
    missingBaseline: input.missingBaseline,
    confoundingUnresolved: input.confoundingUnresolved === true,
  });

  const limitations = [...input.limitations];
  if (claim.observationalOnly) {
    limitations.push('Observational / before-after / matched historical results are not proof of causation.');
  }
  if (sampleSize < 12) limitations.push('Small sample — avoid unwarranted precision.');
  if (input.randomisationValid === false) limitations.push('Randomisation invalid or not applied.');

  return {
    method: input.method,
    sampleSize,
    effectEstimate: Number(absoluteEffect.toFixed(4)),
    effectUnit: input.unit,
    variability: Number(variability.toFixed(4)),
    uncertainty: claim.uncertainty,
    confidenceNote: `Δ=${absoluteEffect.toFixed(3)} ${input.unit}; Cohen d=${d.toFixed(2)}; Welch t=${t.toFixed(2)}. Not a calibrated probability of truth.`,
    confounders: input.confounders,
    limitations,
    conclusive: claim.conclusive,
    causalClaim: claim.claim,
    observationalOnly: claim.observationalOnly,
  };
}
