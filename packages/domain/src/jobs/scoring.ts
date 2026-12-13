export interface EvaluationCriterion {
  key: string;
  label?: string;
  weight: number;
  mandatory?: boolean;
}

export interface ProposalLike {
  id: string;
  title?: string;
  providerId: string;
  amount?: number;
  timelineDays?: number;
  mandatoryGatesPassed?: boolean;
  /** Raw per-criterion scores in 0..5 (or any consistent scale). */
  scores?: Record<string, number>;
  status?: string;
}

export interface ProposalScore {
  proposalId: string;
  providerId: string;
  title?: string;
  amount?: number;
  timelineDays?: number;
  /** Weighted total on a 0..100 scale. */
  weightedScore: number;
  /** Per-criterion contribution for the comparison matrix. */
  breakdown: Array<{ key: string; label?: string; raw: number; weight: number; contribution: number }>;
  /** True when the proposal fails a mandatory gate and is disqualified. */
  disqualified: boolean;
  disqualifiedReasons: string[];
  rank: number;
}

const DEFAULT_SCALE = 5;

/**
 * Weighted-scorecard comparison with mandatory gates. Criteria weights are normalised so the
 * weighted score is comparable across job requests (0..100). Missing per-criterion scores count
 * as zero. Mandatory criteria with a zero/absent score disqualify the proposal (spec: mandatory gates).
 */
export function scoreProposals(
  criteria: EvaluationCriterion[],
  proposals: ProposalLike[],
  opts: { scale?: number } = {},
): ProposalScore[] {
  const scale = opts.scale ?? DEFAULT_SCALE;
  const totalWeight = criteria.reduce((sum, c) => sum + (c.weight > 0 ? c.weight : 0), 0) || 1;

  const scored: ProposalScore[] = proposals.map((p) => {
    const disqualifiedReasons: string[] = [];
    if (p.mandatoryGatesPassed === false) {
      disqualifiedReasons.push('mandatoryGatesPassed=false');
    }
    const breakdown = criteria.map((c) => {
      const raw = p.scores?.[c.key] ?? 0;
      if (c.mandatory && raw <= 0) {
        disqualifiedReasons.push(`mandatory criterion '${c.label ?? c.key}' not met`);
      }
      const normalizedWeight = c.weight / totalWeight;
      const contribution = (raw / scale) * normalizedWeight * 100;
      return { key: c.key, label: c.label, raw, weight: c.weight, contribution };
    });
    const weightedScore = Number(
      breakdown.reduce((sum, b) => sum + b.contribution, 0).toFixed(2),
    );
    return {
      proposalId: p.id,
      providerId: p.providerId,
      title: p.title,
      amount: p.amount,
      timelineDays: p.timelineDays,
      weightedScore,
      breakdown,
      disqualified: disqualifiedReasons.length > 0,
      disqualifiedReasons,
      rank: 0,
    };
  });

  scored.sort((a, b) => {
    if (a.disqualified !== b.disqualified) return a.disqualified ? 1 : -1;
    return b.weightedScore - a.weightedScore;
  });
  scored.forEach((s, i) => {
    s.rank = i + 1;
  });
  return scored;
}
