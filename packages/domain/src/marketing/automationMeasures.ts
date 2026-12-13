export type AutomationMeasures = {
  publicationsPrepared: number;
  draftVariantsGenerated: number;
  postsScheduledAutomatically: number;
  postsPublishedAutomatically: number;
  manualInteractions: number;
  failuresRequiringIntervention: number;
  baselineMinutesPerPromotion?: number;
  estimatedMinutesSaved?: number;
};

export const EMPTY_AUTOMATION_MEASURES: AutomationMeasures = {
  publicationsPrepared: 0,
  draftVariantsGenerated: 0,
  postsScheduledAutomatically: 0,
  postsPublishedAutomatically: 0,
  manualInteractions: 0,
  failuresRequiringIntervention: 0,
};

export function addAutomationMeasures(
  current: AutomationMeasures,
  delta: Partial<AutomationMeasures>,
): AutomationMeasures {
  const next: AutomationMeasures = {
    publicationsPrepared: current.publicationsPrepared + (delta.publicationsPrepared ?? 0),
    draftVariantsGenerated: current.draftVariantsGenerated + (delta.draftVariantsGenerated ?? 0),
    postsScheduledAutomatically: current.postsScheduledAutomatically + (delta.postsScheduledAutomatically ?? 0),
    postsPublishedAutomatically: current.postsPublishedAutomatically + (delta.postsPublishedAutomatically ?? 0),
    manualInteractions: current.manualInteractions + (delta.manualInteractions ?? 0),
    failuresRequiringIntervention: current.failuresRequiringIntervention + (delta.failuresRequiringIntervention ?? 0),
    baselineMinutesPerPromotion: delta.baselineMinutesPerPromotion ?? current.baselineMinutesPerPromotion,
  };
  next.estimatedMinutesSaved = estimateMinutesSaved(next);
  return next;
}

export function estimateMinutesSaved(measures: AutomationMeasures): number | undefined {
  const baseline = measures.baselineMinutesPerPromotion;
  if (!baseline || baseline <= 0) return undefined;
  const automated =
    measures.draftVariantsGenerated +
    measures.postsScheduledAutomatically +
    measures.postsPublishedAutomatically;
  const cost = measures.manualInteractions + measures.failuresRequiringIntervention;
  return Math.max(0, Math.round((automated - cost) * baseline));
}
