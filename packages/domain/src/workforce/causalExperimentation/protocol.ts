import { createHash } from 'node:crypto';
import type { CausalExperiment, LockedProtocol, OutcomeMeasure } from './types.js';

export function protocolFingerprint(input: {
  primaryMetricIds: string[];
  successMetrics: string[];
  minimumMeaningfulEffects: Record<string, number>;
  method: string;
  hypothesis: string;
}): string {
  return createHash('sha256')
    .update(JSON.stringify(input))
    .digest('hex')
    .slice(0, 16);
}

export function lockProtocol(experiment: CausalExperiment, now: string, actor: string): CausalExperiment | { ok: false; message: string } {
  if (experiment.status !== 'draft' && experiment.status !== 'approved') {
    return { ok: false, message: 'Lock protocol before or at approval.' };
  }
  const primary = experiment.outcomeMeasures.filter((m) => m.primary);
  if (!primary.length) return { ok: false, message: 'Define at least one primary outcome measure before locking.' };
  if (!experiment.hypothesis.trim()) return { ok: false, message: 'Hypothesis required before lock.' };

  const primaryMetricIds = primary.map((m) => m.id);
  const successMetrics = experiment.outcomeMeasures.map((m) => `${m.name} (${m.direction}, MME=${m.minimumMeaningfulEffect})`);
  const minimumMeaningfulEffects = Object.fromEntries(experiment.outcomeMeasures.map((m) => [m.id, m.minimumMeaningfulEffect]));
  const fingerprint = protocolFingerprint({
    primaryMetricIds,
    successMetrics,
    minimumMeaningfulEffects,
    method: experiment.method,
    hypothesis: experiment.hypothesis,
  });

  const protocol: LockedProtocol = {
    fingerprint,
    lockedAt: now,
    primaryMetricIds,
    successMetrics,
    minimumMeaningfulEffects,
    postLockChanges: [],
  };

  return {
    ...experiment,
    protocol,
    updatedAt: now,
    provenance: [...experiment.provenance, { at: now, actor, event: 'protocol_locked', note: fingerprint }],
  };
}

/** Changing primary acceptance after results requires an explicit recorded change. */
export function amendProtocolAfterLock(
  experiment: CausalExperiment,
  input: {
    now: string;
    actor: string;
    note: string;
    outcomeMeasures: OutcomeMeasure[];
  },
): CausalExperiment | { ok: false; message: string } {
  if (!experiment.protocol) return { ok: false, message: 'No locked protocol.' };
  if (!input.note.trim()) return { ok: false, message: 'Record why primary criteria changed after lock.' };
  if (experiment.results && !input.note.trim()) {
    return { ok: false, message: 'Cannot change criteria after results without a recorded reason.' };
  }

  const previousFingerprint = experiment.protocol.fingerprint;
  const primary = input.outcomeMeasures.filter((m) => m.primary);
  const primaryMetricIds = primary.map((m) => m.id);
  const successMetrics = input.outcomeMeasures.map((m) => `${m.name} (${m.direction}, MME=${m.minimumMeaningfulEffect})`);
  const minimumMeaningfulEffects = Object.fromEntries(input.outcomeMeasures.map((m) => [m.id, m.minimumMeaningfulEffect]));
  const fingerprint = protocolFingerprint({
    primaryMetricIds,
    successMetrics,
    minimumMeaningfulEffects,
    method: experiment.method,
    hypothesis: experiment.hypothesis,
  });

  return {
    ...experiment,
    outcomeMeasures: input.outcomeMeasures,
    protocol: {
      ...experiment.protocol,
      fingerprint,
      primaryMetricIds,
      successMetrics,
      minimumMeaningfulEffects,
      postLockChanges: [
        ...experiment.protocol.postLockChanges,
        { at: input.now, actor: input.actor, note: input.note.trim(), previousFingerprint },
      ],
    },
    updatedAt: input.now,
    provenance: [...experiment.provenance, { at: input.now, actor: input.actor, event: 'protocol_amended', note: input.note.trim() }],
  };
}

export function assertProtocolIntact(experiment: CausalExperiment): { ok: true } | { ok: false; message: string } {
  if (!experiment.protocol) return { ok: false, message: 'Protocol not locked — lock success metrics before running.' };
  const primary = experiment.outcomeMeasures.filter((m) => m.primary).map((m) => m.id);
  const expected = experiment.protocol.primaryMetricIds;
  if (primary.join(',') !== expected.join(',') && !experiment.protocol.postLockChanges.length) {
    return { ok: false, message: 'Primary metrics changed without recorded amendment (cherry-picking guard).' };
  }
  return { ok: true };
}
