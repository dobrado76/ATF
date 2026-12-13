import { learningFingerprint } from './fingerprint.js';
import { comparableBucket, isFailure, isVerifiedSuccess, uncertaintyForSampleSize } from './stats.js';
import type {
  LearningDomain,
  LearningLesson,
  LearningObservation,
  LearningProposalDraft,
  LearningStore,
  LessonStatus,
} from './types.js';

const DOMAINS: LearningDomain[] = ['employee', 'model', 'skill', 'context', 'delegation', 'workflow', 'product'];

export function deriveLessons(
  store: LearningStore,
  input: { id: (index: number) => string; now: string },
): { store: LearningStore; created: LearningLesson[] } {
  const created: LearningLesson[] = [];
  let lessons = [...store.lessons];
  let index = 0;

  for (const domain of DOMAINS) {
    const buckets = new Map<string, LearningObservation[]>();
    for (const obs of store.observations) {
      if (domain !== 'workflow' && domain !== 'product' && !obs.domains.includes(domain)) continue;
      // Never let employee self-declaration drive lessons.
      if (obs.employeeSelfDeclaredSuccess && !isVerifiedSuccess(obs) && !isFailure(obs)) continue;
      const key = comparableBucket(obs, domain);
      const list = buckets.get(key) ?? [];
      list.push(obs);
      buckets.set(key, list);
    }

    for (const [key, rows] of buckets) {
      if (rows.length < 3) continue;
      const verified = rows.filter(isVerifiedSuccess);
      const failed = rows.filter(isFailure);
      const rate = verified.length / rows.length;
      const meanCost = rows.reduce((sum, row) => sum + row.costUsd, 0) / rows.length;
      const subject = key.split('|').slice(3).join('|') || key;
      const statement = rate >= 0.7
        ? `${domain} pattern “${subject}” succeeds on verified outcomes in ${verified.length}/${rows.length} comparable ${rows[0]!.complexity} ${rows[0]!.workKind} tasks (mean cost $${meanCost.toFixed(3)}).`
        : rate <= 0.35
          ? `${domain} pattern “${subject}” fails or blocks frequently (${failed.length}/${rows.length}) on comparable ${rows[0]!.complexity} ${rows[0]!.workKind} tasks.`
          : `${domain} pattern “${subject}” shows mixed verified outcomes (${verified.length}/${rows.length}); investigate before changing policy.`;
      const fingerprint = learningFingerprint(['lesson', domain, key, statement.slice(0, 80)]);
      if (lessons.some((item) => item.fingerprint === fingerprint && !['rejected', 'superseded'].includes(item.status))) {
        continue;
      }
      // Do not quietly revive rejected lessons from old evidence.
      if (lessons.some((item) => item.fingerprint === fingerprint && item.status === 'rejected')) continue;

      const uncertainty = uncertaintyForSampleSize(rows.length);
      const status: LessonStatus = uncertainty.level === 'insufficient'
        ? 'hypothesis'
        : rate >= 0.7 && rows.length >= store.policy.minSamplesForSupport
          ? 'supported'
          : rate <= 0.35 && rows.length >= store.policy.minSamplesForSupport
            ? 'supported'
            : 'weak';

      const lesson: LearningLesson = {
        id: input.id(index++),
        fingerprint,
        domain,
        statement,
        hypothesis: rate <= 0.35
          ? `Changing this ${domain} configuration may reduce verified failures for ${rows[0]!.workKind}.`
          : `Preferring this ${domain} configuration may improve verified success for ${rows[0]!.workKind}.`,
        baseline: `${verified.length} verified / ${failed.length} failed of ${rows.length} (complexity ${rows[0]!.complexity}).`,
        expectedEffect: rate <= 0.35
          ? 'Fewer blocked/failed verified outcomes at similar cost.'
          : 'Higher verified success rate or lower mean cost on comparable work.',
        status,
        sampleSize: rows.length,
        complexityBands: [...new Set(rows.map((row) => row.complexity))],
        configuration: {
          domain,
          workKind: rows[0]!.workKind,
          complexity: rows[0]!.complexity,
          subject,
        },
        uncertainty,
        evidence: rows.slice(0, 8).map((row) => ({
          kind: 'work_spec',
          ref: row.workSpecId,
          note: `${row.verificationOutcome}; cost $${row.costUsd}; retries ${row.retries}`,
          at: row.recordedAt,
        })),
        observationIds: rows.map((row) => row.id),
        correlationNote: 'Derived from observational co-occurrence within a complexity-matched bucket. Correlation is not causation.',
        causationClaim: 'none',
        history: [{ at: input.now, actor: 'learning-engine', event: 'derived', note: 'Hypothesis from aggregate verified outcomes.' }],
        createdAt: input.now,
        updatedAt: input.now,
      };
      lessons = [...lessons, lesson];
      created.push(lesson);
    }
  }

  return { store: { ...store, updatedAt: input.now, lessons }, created };
}

export function setLessonStatus(
  store: LearningStore,
  input: { lessonId: string; status: LessonStatus; actor: string; now: string; note?: string },
): { ok: true; store: LearningStore; lesson: LearningLesson } | { ok: false; message: string } {
  const current = store.lessons.find((item) => item.id === input.lessonId);
  if (!current) return { ok: false, message: 'Lesson not found.' };
  const lesson: LearningLesson = {
    ...current,
    status: input.status,
    updatedAt: input.now,
    history: [...current.history, { at: input.now, actor: input.actor, event: input.status, note: input.note }],
  };
  return {
    ok: true,
    lesson,
    store: {
      ...store,
      updatedAt: input.now,
      lessons: store.lessons.map((item) => (item.id === lesson.id ? lesson : item)),
    },
  };
}

export function proposalsFromLessons(
  store: LearningStore,
  input: { id: (index: number) => string; now: string },
): { store: LearningStore; created: LearningProposalDraft[] } {
  if (store.policy.mode === 'observe_only') {
    return { store, created: [] };
  }
  const created: LearningProposalDraft[] = [];
  let proposals = [...store.proposals];
  let index = 0;
  for (const lesson of store.lessons.filter((item) => item.status === 'supported' || item.status === 'weak')) {
    if (lesson.uncertainty.level === 'insufficient') continue;
    if (lesson.sampleSize < Math.min(3, store.policy.minSamplesForSupport)) continue;
    const fingerprint = learningFingerprint(['proposal', lesson.fingerprint]);
    if (proposals.some((item) => item.fingerprint === fingerprint && item.status !== 'rejected')) continue;
    if (proposals.some((item) => item.fingerprint === fingerprint && item.status === 'rejected')) continue;

    const promoteTarget = lesson.domain === 'product'
      ? 'product_evolution'
      : lesson.domain === 'model' || lesson.domain === 'workflow'
        ? 'routing_hint'
        : 'self_improvement';

    const draft: LearningProposalDraft = {
      id: input.id(index++),
      fingerprint,
      title: `Improve ${lesson.domain}: ${lesson.configuration.subject ?? lesson.domain}`,
      domain: lesson.domain,
      evidence: lesson.evidence,
      baseline: lesson.baseline,
      hypothesis: lesson.hypothesis,
      expectedEffect: lesson.expectedEffect,
      estimatedCost: `Experiment capped at $${store.policy.maxExperimentCostUsd.toFixed(2)}; observe before broad rollout.`,
      risks: [
        'Observational bias if harder tasks were unequally assigned.',
        'Provider/model behaviour may have changed since samples were collected.',
        'Optimising easy metrics must not weaken verification definitions.',
      ],
      evaluationPlan: 'Run a capped comparison on equivalent complexity tasks; compare verified success rate, mean cost (including retries), and reviewer findings. Do not weaken acceptance criteria.',
      rollbackStrategy: 'Revert routing/skill/workflow hint; retain immutable observations and evaluation hashes.',
      status: 'proposed',
      promoteTarget,
      lessonId: lesson.id,
      createdAt: input.now,
      updatedAt: input.now,
    };
    proposals = [...proposals, draft];
    created.push(draft);
  }
  return { store: { ...store, updatedAt: input.now, proposals }, created };
}
