import type { AttentionItem, AttentionResponse, AttentionSeverity } from '../attention/types.js';
import type { HumanAttentionCategory } from './types.js';

const SEVERITY_RANK: Record<AttentionSeverity, number> = {
  info: 0,
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

export type ClassificationContext = {
  /** Constitution / Work Engine / policy says human approval is mandatory. */
  mandatoryApproval?: boolean;
  /** Item is an explicit approval request (work step, proposal awaiting approval). */
  isApprovalRequest?: boolean;
  /** Opportunity-like recommendation without hard gate. */
  isOpportunity?: boolean;
};

/**
 * Classify human-facing items from Attention Engine + policy.
 * An employee must not suppress a mandatory approval by lowering its own priority.
 */
export function classifyHumanAttention(
  item: Pick<AttentionItem, 'severity' | 'priority' | 'response' | 'urgency' | 'type' | 'title'>,
  ctx: ClassificationContext = {},
): { category: HumanAttentionCategory; mandatory: boolean; reason: string } {
  const mandatory = Boolean(ctx.mandatoryApproval || ctx.isApprovalRequest && looksMandatory(item));
  if (mandatory || ctx.mandatoryApproval) {
    return {
      category: 'approval_required',
      mandatory: true,
      reason: 'Policy-required approval — category cannot be demoted by priority.',
    };
  }

  if (ctx.isOpportunity && item.response !== 'human_escalation') {
    return {
      category: 'review_recommended',
      mandatory: false,
      reason: 'Recommended opportunity — review optional.',
    };
  }

  if (item.response === 'human_escalation' || item.urgency === 'immediate' || SEVERITY_RANK[item.severity] >= SEVERITY_RANK.critical) {
    if (/outage|security|data.?loss|legal|compliance/i.test(`${item.title} ${item.type}`)) {
      return { category: 'critical_operational_issue', mandatory: false, reason: 'Critical operational signal.' };
    }
    return { category: 'urgent_intervention', mandatory: false, reason: 'Human escalation / immediate urgency.' };
  }

  if (item.response === 'decision_review' || ctx.isApprovalRequest) {
    return { category: 'approval_required', mandatory: false, reason: 'Decision or approval review.' };
  }

  if (
    item.response === 'task_proposal'
    || item.response === 'product_proposal'
    || item.response === 'investigate_knowledge'
    || item.priority === 'high'
  ) {
    return { category: 'review_recommended', mandatory: false, reason: 'Review recommended before action.' };
  }

  if (item.response === 'inform' || item.response === 'watch' || SEVERITY_RANK[item.severity] <= SEVERITY_RANK.low) {
    return { category: 'informational', mandatory: false, reason: 'Informational / watch.' };
  }

  return { category: 'review_recommended', mandatory: false, reason: 'Default review recommended.' };
}

function looksMandatory(item: Pick<AttentionItem, 'type' | 'title' | 'response'>): boolean {
  return item.response === 'human_escalation'
    || /approval|authoris|authorize|constitution|privilege|spend|deploy|external.?send/i.test(`${item.type} ${item.title}`);
}

/** Prevent privilege escalation: lowering displayed priority must not change mandatory category. */
export function preventCategoryDemotion(
  classified: { category: HumanAttentionCategory; mandatory: boolean; reason: string },
  attemptedCategory: HumanAttentionCategory,
): { category: HumanAttentionCategory; mandatory: boolean; reason: string } {
  if (!classified.mandatory) {
    return { ...classified, category: attemptedCategory, reason: `${classified.reason} (presentation override allowed).` };
  }
  if (attemptedCategory !== 'approval_required') {
    return {
      category: 'approval_required',
      mandatory: true,
      reason: 'Blocked incorrect privilege escalation: mandatory approval cannot be lowered.',
    };
  }
  return classified;
}

export function responseImpliesApproval(response: AttentionResponse): boolean {
  return response === 'decision_review' || response === 'human_escalation';
}
