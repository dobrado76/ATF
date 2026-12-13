import type { DeliveryChannel, DeliveryMode, InterruptionPolicy } from './types.js';

export function defaultInterruptionPolicy(): InterruptionPolicy {
  return {
    quietPeriods: [],
    digestMode: 'session',
    groupLowRiskApprovals: true,
    suppressDuplicateAlerts: true,
    escalationThresholdMinutes: 240,
    maxImmediatePerHour: 8,
    attentionBudgetPerSession: 12,
    preferredDetail: 'compact',
    channels: ['in_app', 'desktop'],
    allowSimilarAutoApprove: false,
    silenceIsNotApproval: true,
    mandatoryApprovalsImmutable: true,
  };
}

export function normaliseInterruptionPolicy(raw: Partial<InterruptionPolicy> | undefined): InterruptionPolicy {
  const base = defaultInterruptionPolicy();
  if (!raw || typeof raw !== 'object') return base;
  const channels = Array.isArray(raw.channels)
    ? raw.channels.filter((item): item is DeliveryChannel => ['in_app', 'desktop', 'workforce_message', 'digest_only'].includes(String(item)))
    : base.channels;
  return {
    quietPeriods: Array.isArray(raw.quietPeriods)
      ? raw.quietPeriods
        .filter((item) => item && typeof item.startHhMm === 'string' && typeof item.endHhMm === 'string')
        .map((item) => ({
          startHhMm: item.startHhMm,
          endHhMm: item.endHhMm,
          ...(item.label ? { label: String(item.label) } : {}),
        }))
      : base.quietPeriods,
    digestMode: raw.digestMode === 'off' || raw.digestMode === 'daily' || raw.digestMode === 'session' ? raw.digestMode : base.digestMode,
    groupLowRiskApprovals: typeof raw.groupLowRiskApprovals === 'boolean' ? raw.groupLowRiskApprovals : base.groupLowRiskApprovals,
    suppressDuplicateAlerts: typeof raw.suppressDuplicateAlerts === 'boolean' ? raw.suppressDuplicateAlerts : base.suppressDuplicateAlerts,
    escalationThresholdMinutes: clamp(raw.escalationThresholdMinutes, base.escalationThresholdMinutes, 15, 60 * 24 * 7),
    maxImmediatePerHour: clamp(raw.maxImmediatePerHour, base.maxImmediatePerHour, 1, 50),
    attentionBudgetPerSession: raw.attentionBudgetPerSession == null
      ? base.attentionBudgetPerSession
      : clamp(raw.attentionBudgetPerSession, base.attentionBudgetPerSession ?? 12, 1, 100),
    preferredDetail: raw.preferredDetail === 'standard' || raw.preferredDetail === 'detailed' || raw.preferredDetail === 'compact'
      ? raw.preferredDetail
      : base.preferredDetail,
    channels: channels.length ? channels : base.channels,
    allowSimilarAutoApprove: raw.allowSimilarAutoApprove === true,
    silenceIsNotApproval: true,
    mandatoryApprovalsImmutable: true,
  };
}

function clamp(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** Parse HH:MM against a local-like ISO timestamp (uses UTC clock of the ISO string for determinism in tests). */
export function isInQuietPeriod(nowIso: string, policy: InterruptionPolicy): boolean {
  if (!policy.quietPeriods.length) return false;
  const date = new Date(nowIso);
  const minutes = date.getUTCHours() * 60 + date.getUTCMinutes();
  for (const period of policy.quietPeriods) {
    const start = parseHhMm(period.startHhMm);
    const end = parseHhMm(period.endHhMm);
    if (start == null || end == null) continue;
    if (start <= end) {
      if (minutes >= start && minutes < end) return true;
    } else if (minutes >= start || minutes < end) {
      return true;
    }
  }
  return false;
}

function parseHhMm(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) return null;
  return h * 60 + m;
}

/**
 * Decide delivery mode. Critical / mandatory approval never stays quiet-only.
 */
export function resolveDeliveryMode(input: {
  nowIso: string;
  policy: InterruptionPolicy;
  category: import('./types.js').HumanAttentionCategory;
  mandatory: boolean;
  immediateCountThisHour: number;
}): DeliveryMode {
  const critical = input.category === 'critical_operational_issue' || input.category === 'urgent_intervention' || input.mandatory;
  if (critical) return 'immediate';
  if (isInQuietPeriod(input.nowIso, input.policy)) {
    return input.policy.digestMode === 'off' ? 'deferred' : 'quiet_hold';
  }
  if (input.immediateCountThisHour >= input.policy.maxImmediatePerHour) {
    return input.policy.digestMode === 'off' ? 'deferred' : 'digest';
  }
  if (input.category === 'informational' && input.policy.digestMode !== 'off') return 'digest';
  if (input.category === 'review_recommended' && input.policy.digestMode === 'daily') return 'deferred';
  return 'immediate';
}
