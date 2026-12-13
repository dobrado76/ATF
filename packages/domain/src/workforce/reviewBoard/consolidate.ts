import { createHash } from 'node:crypto';
import type {
  AudienceReview,
  BoardFinding,
  BoardRecommendation,
  BoardReport,
  CriterionAggregate,
  HatObservation,
  HatRun,
  ReviewHatSnapshot,
  Rubric,
  Severity,
  SourceAnchor,
  TargetAssessment,
} from './types.js';
import { SIMULATION_DISCLAIMER } from './types.js';

const round1 = (value: number) => Math.round(value * 10) / 10;

export function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function stdev(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
}

/** Range or spread large enough that "the average" would hide two different experiences. */
export function agreementOf(scores: number[]): CriterionAggregate['agreement'] {
  if (scores.length < 2) return 'consensus';
  const range = Math.max(...scores) - Math.min(...scores);
  const spread = stdev(scores);
  if (range >= 35 || spread >= 15) return 'polarised';
  if (range >= 20 || spread >= 9) return 'mixed';
  return 'consensus';
}

export function aggregateCriteria(input: {
  rubric: Rubric;
  hats: ReviewHatSnapshot[];
  runs: HatRun[];
  targetWeight: number;
  strategy: 'transparent' | 'target_weighted';
}): CriterionAggregate[] {
  const target = new Map(input.hats.map((hat) => [hat.id, hat.target]));
  return input.rubric.criteria.flatMap((criterion) => {
    const scores = input.runs.flatMap((run) => {
      const found = run.output?.scores.find((item) => item.criterion === criterion.id);
      return found && (run.state === 'completed' || run.state === 'partial') ? [{ hatId: run.hatId, score: found.score, target: target.get(run.hatId) ?? false }] : [];
    });
    if (!scores.length) return [];
    const values = scores.map((item) => item.score);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const weightFor = (isTarget: boolean) => (isTarget && (input.strategy === 'target_weighted' || criterion.audienceFit) ? input.targetWeight : 1);
    const totalWeight = scores.reduce((sum, item) => sum + weightFor(item.target), 0);
    const weighted = scores.reduce((sum, item) => sum + item.score * weightFor(item.target), 0) / totalWeight;
    const targets = scores.filter((item) => item.target).map((item) => item.score);
    return [{
      criterion: criterion.id,
      label: criterion.label,
      scores,
      mean: round1(mean),
      median: round1(median(values)),
      min: Math.min(...values),
      max: Math.max(...values),
      range: Math.max(...values) - Math.min(...values),
      stdev: round1(stdev(values)),
      weightedMean: round1(weighted),
      ...(targets.length ? { targetMean: round1(targets.reduce((a, b) => a + b, 0) / targets.length) } : {}),
      agreement: agreementOf(values),
    }];
  });
}

const id = (prefix: string, text: string) => `${prefix}-${createHash('sha256').update(text).digest('hex').slice(0, 10)}`;
const SEVERITY_WEIGHT: Record<Severity, number> = { minor: 1, moderate: 2, major: 3 };

type Located = HatObservation & { hatId: string; hatName: string; target: boolean; specialist: boolean };

/** Observations about neighbouring paragraphs are treated as the same spot. */
function clusterBySpot(items: Located[]): Located[][] {
  const groups: Located[][] = [];
  for (const item of [...items].sort((a, b) => (a.anchor?.paragraph ?? 0) - (b.anchor?.paragraph ?? 0))) {
    const paragraph = item.anchor?.paragraph;
    const group = groups.find((rows) => rows.some((row) => row.sentiment === item.sentiment && row.anchor && paragraph !== undefined && Math.abs(row.anchor.paragraph - paragraph) <= 1));
    if (group) group.push(item);
    else groups.push([item]);
  }
  return groups;
}

export function consolidateReview(review: AudienceReview, rubric: Rubric, now: string): BoardReport {
  const hats = new Map(review.hats.map((hat) => [hat.id, hat]));
  const usable = review.runs.filter((run) => (run.state === 'completed' || run.state === 'partial') && run.output);
  const panel = usable.length;
  const majority = Math.max(2, Math.ceil(panel * 0.6));
  const criteria = aggregateCriteria({ rubric, hats: review.hats, runs: usable, targetWeight: review.config.targetWeight, strategy: review.config.consolidation });

  const located: Located[] = usable.flatMap((run) => (run.output?.observations ?? [])
    .filter((item) => item.anchor && item.anchorVerified !== false)
    .map((item) => ({
      ...item,
      hatId: run.hatId,
      hatName: hats.get(run.hatId)?.name ?? run.hatId,
      target: hats.get(run.hatId)?.target ?? false,
      specialist: hats.get(run.hatId)?.kind === 'specialist',
    })));

  const findings: BoardFinding[] = [];
  const nameList = (ids: string[]) => ids.map((hatId) => hats.get(hatId)?.name ?? hatId).join(', ');
  for (const aggregate of criteria) {
    const low = aggregate.scores.filter((item) => item.score < 50);
    const high = aggregate.scores.filter((item) => item.score >= 75);
    if (aggregate.agreement === 'polarised' && low.length && high.length) {
      findings.push({
        id: id('F', `pol:${aggregate.criterion}`),
        kind: 'polarising',
        criterion: aggregate.criterion,
        hatIds: aggregate.scores.map((item) => item.hatId),
        anchors: [],
        targetAudienceInvolved: aggregate.scores.some((item) => item.target),
        text: `${aggregate.label} splits the panel: ${nameList(high.map((item) => item.hatId))} rated it highly; ${nameList(low.map((item) => item.hatId))} did not.${aggregate.targetMean !== undefined ? ` Intended readers averaged ${aggregate.targetMean}.` : ''}`,
      });
    } else if (low.length >= majority) {
      findings.push({ id: id('F', `cw:${aggregate.criterion}`), kind: 'consensus_weakness', criterion: aggregate.criterion, hatIds: low.map((item) => item.hatId), anchors: [], targetAudienceInvolved: low.some((item) => item.target), text: `${low.length} of ${panel} reviewers scored ${aggregate.label.toLowerCase()} below 50.` });
    } else if (high.length >= majority) {
      findings.push({ id: id('F', `cs:${aggregate.criterion}`), kind: 'consensus_strength', criterion: aggregate.criterion, hatIds: high.map((item) => item.hatId), anchors: [], targetAudienceInvolved: high.some((item) => item.target), text: `${high.length} of ${panel} reviewers scored ${aggregate.label.toLowerCase()} 75 or above.` });
    }
  }

  const recommendations: BoardRecommendation[] = [];
  const preserve: string[] = [];
  for (const group of clusterBySpot(located)) {
    const hatIds = [...new Set(group.map((item) => item.hatId))];
    const anchors: SourceAnchor[] = group.flatMap((item) => (item.anchor ? [item.anchor] : [])).slice(0, 3);
    const lead = group.find((item) => item.kind === 'suggestion') ?? group.sort((a, b) => SEVERITY_WEIGHT[b.severity] - SEVERITY_WEIGHT[a.severity])[0]!;
    const target = group.some((item) => item.target);
    const where = anchors[0] ? `¶${anchors[0].paragraph}` : 'the text';
    if (lead.sentiment === 'positive') {
      if (hatIds.length >= majority || (target && hatIds.length >= 1 && panel <= 3)) {
        findings.push({ id: id('F', `cp:${where}:${hatIds.join()}`), kind: 'consensus_strength', hatIds, anchors, targetAudienceInvolved: target, text: `${hatIds.length} of ${panel} reviewers responded well to ${where}: “${lead.text}”` });
      }
      if (hatIds.length >= 2 || target) preserve.push(`${where}: ${lead.text} (${nameList(hatIds)})`);
      continue;
    }
    if (lead.sentiment !== 'negative' && lead.kind !== 'suggestion') continue;
    const severity = group.reduce<Severity>((max, item) => (SEVERITY_WEIGHT[item.severity] > SEVERITY_WEIGHT[max] ? item.severity : max), 'minor');
    if (hatIds.length >= majority) {
      findings.push({ id: id('F', `cn:${where}:${hatIds.join()}`), kind: 'consensus_weakness', hatIds, anchors, targetAudienceInvolved: target, criterion: lead.criterion, text: `${hatIds.length} of ${panel} reviewers had trouble at ${where}: “${lead.text}”` });
    } else if (hatIds.length === 1 && severity !== 'minor') {
      findings.push({ id: id('F', `mn:${where}:${hatIds[0]}`), kind: 'minority', hatIds, anchors, targetAudienceInvolved: target, criterion: lead.criterion, text: `Only ${nameList(hatIds)} raised this at ${where}: “${lead.text}”${target ? ' This reviewer is part of the intended audience.' : ''}` });
    }
    const evidence = anchors.length ? 1 : 0.6;
    const priority = round1(SEVERITY_WEIGHT[severity] * (1 + Math.log2(hatIds.length)) * (target ? 1.5 : 1) * evidence);
    recommendations.push({
      id: id('R', `${where}:${lead.text}`),
      text: lead.kind === 'suggestion' ? lead.text : `Look again at ${where}: ${lead.text}`,
      priority,
      severity,
      hatIds,
      targetAudienceInvolved: target,
      anchors,
      ...(lead.criterion ? { criterion: lead.criterion } : {}),
      basis: group.every((item) => item.specialist) ? 'specialist_critique' : 'reader_reaction',
      status: 'open',
    });
  }

  const specialists = usable.filter((run) => hats.get(run.hatId)?.kind === 'specialist');
  const newcomers = usable.filter((run) => hats.get(run.hatId)?.familiarity === 'newcomer');
  for (const aggregate of criteria) {
    const expert = aggregate.scores.filter((item) => specialists.some((run) => run.hatId === item.hatId));
    const fresh = aggregate.scores.filter((item) => newcomers.some((run) => run.hatId === item.hatId));
    if (!expert.length || !fresh.length) continue;
    const gap = expert.reduce((s, i) => s + i.score, 0) / expert.length - fresh.reduce((s, i) => s + i.score, 0) / fresh.length;
    if (Math.abs(gap) >= 25) {
      findings.push({
        id: id('F', `ad:${aggregate.criterion}`),
        kind: 'audience_difference',
        criterion: aggregate.criterion,
        hatIds: [...expert, ...fresh].map((item) => item.hatId),
        anchors: [],
        targetAudienceInvolved: [...expert, ...fresh].some((item) => item.target),
        text: gap > 0
          ? `${aggregate.label}: the specialist view approved (${nameList(expert.map((i) => i.hatId))}) but newcomers could not follow (${nameList(fresh.map((i) => i.hatId))}).`
          : `${aggregate.label}: newcomers enjoyed it (${nameList(fresh.map((i) => i.hatId))}) while specialists had concerns (${nameList(expert.map((i) => i.hatId))}).`,
      });
    }
  }
  const continues = usable.map((run) => run.output!.wouldContinue);
  if (continues.includes('yes') && continues.includes('no')) {
    const yes = usable.filter((run) => run.output!.wouldContinue === 'yes').map((run) => run.hatId);
    const no = usable.filter((run) => run.output!.wouldContinue === 'no').map((run) => run.hatId);
    findings.push({ id: id('F', `ct:${yes.join()}:${no.join()}`), kind: 'contradiction', hatIds: [...yes, ...no], anchors: [], targetAudienceInvolved: [...yes, ...no].some((hatId) => hats.get(hatId)?.target), text: `${nameList(yes)} would keep reading; ${nameList(no)} would stop.` });
  }

  const target = targetAssessment(review, usable, criteria);
  recommendations.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  const failed = review.runs.filter((run) => run.state === 'failed' || run.state === 'canceled').map((run) => run.hatId);
  const partial = review.runs.filter((run) => run.state === 'partial').map((run) => run.hatId);
  const notesOnly = usable.filter((run) => run.coverage.fromNotes).map((run) => run.hatId);
  const strengths = findings.filter((item) => item.kind === 'consensus_strength').length;
  const weaknesses = findings.filter((item) => item.kind === 'consensus_weakness').length;
  const polarising = findings.filter((item) => item.kind === 'polarising').length;
  const byModel = new Map<string, string[]>();
  for (const run of usable) {
    const model = run.engine === 'mock' ? 'offline mock reviewer' : run.model ?? 'unrecorded model';
    byModel.set(model, [...(byModel.get(model) ?? []), run.hatId]);
  }
  const models = [...byModel.entries()].map(([model, hatIds]) => ({ model, hatIds }));
  const shared = models.filter((item) => item.hatIds.length > 1);
  const correlationNote = shared.length
    ? `${shared.map((item) => `${item.hatIds.length} of ${panel} hats ran on ${item.model}`).join('; ')}. Their agreement is not independent evidence: it can reflect that model's shared assumptions rather than separate readers.`
    : undefined;
  const summary = [
    `${panel} of ${review.runs.length} simulated reviewers completed.`,
    target.summary,
    `Panel agreement on ${strengths} strength(s) and ${weaknesses} weakness(es); ${polarising} polarising point(s).`,
    correlationNote ?? '',
    recommendations[0] ? `Top recommendation: ${recommendations[0].text}` : 'No recommendation reached the evidence bar.',
    notesOnly.length ? `${notesOnly.length} reviewer(s) judged the whole from their own reading notes rather than one full read.` : '',
    usable.some((run) => run.engine === 'mock') ? 'Some or all reviews came from the offline mock reviewer, which uses text heuristics, not a model.' : '',
    review.fixture ? 'This review is a historical demo fixture. MCC did not run it.' : '',
  ].filter(Boolean).join(' ');

  return {
    generatedAt: now,
    executiveSummary: summary,
    target,
    criteria,
    findings,
    recommendations: recommendations.slice(0, 20),
    preserve: [...new Set(preserve)].slice(0, 10),
    integrity: {
      hatsCompleted: review.runs.filter((run) => run.state === 'completed').length,
      hatsTotal: review.runs.length,
      partial,
      failed,
      anchorsVerified: review.runs.reduce((sum, run) => sum + run.integrity.validAnchors, 0),
      anchorsDropped: review.runs.reduce((sum, run) => sum + run.integrity.droppedAnchors, 0),
      notesOnlyHats: notesOnly,
      models,
      ...(correlationNote ? { correlationNote } : {}),
    },
    costUsd: Math.round(review.runs.reduce((sum, run) => sum + run.costUsd, 0) * 10000) / 10000,
    modelCalls: review.runs.reduce((sum, run) => sum + run.modelCalls, 0),
    disclaimer: SIMULATION_DISCLAIMER,
  };
}

function targetAssessment(review: AudienceReview, usable: HatRun[], criteria: CriterionAggregate[]): TargetAssessment {
  const targets = usable.filter((run) => review.hats.find((hat) => hat.id === run.hatId)?.target);
  if (!targets.length) {
    return { verdict: 'no_target_hats', hatIds: [], summary: 'No reviewer on this panel represents the stated intended audience, so the panel cannot say whether it works for them.' };
  }
  const fit = criteria.filter((item) => item.targetMean !== undefined);
  const mean = fit.reduce((sum, item) => sum + (item.targetMean ?? 0), 0) / Math.max(1, fit.length);
  const stop = targets.filter((run) => run.output?.wouldContinue === 'no').length;
  const verdict: TargetAssessment['verdict'] = mean >= 68 && !stop ? 'works' : mean < 50 || stop > targets.length / 2 ? 'does_not_work' : 'mixed';
  const others = usable.filter((run) => !targets.includes(run));
  const othersMean = others.length
    ? others.flatMap((run) => run.output?.scores.map((item) => item.score) ?? []).reduce((a, b, _, all) => a + b / all.length, 0)
    : undefined;
  const label = verdict === 'works' ? 'appears to work' : verdict === 'mixed' ? 'works in part' : 'does not appear to work';
  const contrast = othersMean !== undefined && Math.abs(othersMean - mean) >= 12
    ? ` Other reviewers ${othersMean > mean ? 'liked it more' : 'liked it less'} (${Math.round(othersMean)} vs ${Math.round(mean)}); weigh that against who it is for.`
    : '';
  return { verdict, hatIds: targets.map((run) => run.hatId), summary: `For the intended audience it ${label} (simulated target-reader average ${Math.round(mean)}).${contrast}` };
}
