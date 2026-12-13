import type { MeetingDocument, MeetingParticipant } from './types.js';

export type SpeakerSelectionInput = {
  meeting: MeetingDocument;
  /** Latest human or moderator prompt that needs responses. */
  promptText: string;
  /** Explicit call-out: human named these speakers. */
  callOnEmployeeIds?: string[];
  maxSpeakers?: number;
};

export type SpeakerSelection = {
  employeeIds: string[];
  reason: string;
};

const RESEARCH = /\b(research|evidence|study|paper|hypothesis|data|science|experiment)\b/i;
const MARKET = /\b(market|campaign|audience|brand|channel|launch|promotion|tiktok|youtube)\b/i;
const TECH = /\b(architect|api|system|code|infra|security|performance|engineering|technical)\b/i;
const FINANCE = /\b(budget|cost|cash|invest|financ|pricing|roi)\b/i;
const CREATIVE = /\b(narrative|story|editorial|creative|design|manuscript|tone)\b/i;

function roleBlob(p: MeetingParticipant): string {
  return `${p.displayName} ${p.roleLabel ?? ''} ${p.employeeId}`.toLowerCase();
}

function scoreParticipant(p: MeetingParticipant, prompt: string): number {
  const blob = roleBlob(p);
  let score = 1;
  if (RESEARCH.test(prompt) && /research|analyst|science|scholar/.test(blob)) score += 4;
  if (MARKET.test(prompt) && /market|growth|brand|copy|campaign/.test(blob)) score += 4;
  if (TECH.test(prompt) && /cto|architect|engineer|tech|developer/.test(blob)) score += 4;
  if (FINANCE.test(prompt) && /financ|cfo|budget|ops/.test(blob)) score += 3;
  if (CREATIVE.test(prompt) && /creative|editor|writer|narrative|design/.test(blob)) score += 4;
  if (p.isModerator) score += 0.5;
  return score;
}

function recentSpeakerIds(meeting: MeetingDocument, lookback = 6): Set<string> {
  const ids = new Set<string>();
  for (const turn of meeting.turns.slice(-lookback)) {
    if (turn.kind === 'employee' || turn.kind === 'moderator') ids.add(turn.speakerId);
  }
  return ids;
}

/**
 * Select who should speak next. Pure policy — desktop invokes the returned employees.
 * Prefer expertise match; avoid everyone responding; reduce echo by de-prioritising recent speakers.
 */
export function selectNextSpeakers(input: SpeakerSelectionInput): SpeakerSelection {
  const { meeting, promptText } = input;
  const max = Math.max(1, Math.min(input.maxSpeakers ?? 2, 3));
  const eligible = meeting.participants.filter((p) => p.canSpeak !== false);

  if (input.callOnEmployeeIds?.length) {
    const called = input.callOnEmployeeIds
      .map((id) => eligible.find((p) => p.employeeId === id)?.employeeId)
      .filter((id): id is string => Boolean(id));
    if (called.length) {
      return { employeeIds: called.slice(0, max), reason: 'Human called on specific participants.' };
    }
  }

  if (eligible.length === 0) {
    return { employeeIds: [], reason: 'No eligible speaking participants.' };
  }

  const recent = recentSpeakerIds(meeting);
  const ranked = [...eligible]
    .map((p) => ({
      id: p.employeeId,
      score: scoreParticipant(p, promptText) - (recent.has(p.employeeId) ? 1.5 : 0),
    }))
    .sort((a, b) => b.score - a.score);

  const topScore = ranked[0]?.score ?? 0;
  const chosen: string[] = [];
  for (const row of ranked) {
    if (chosen.length >= max) break;
    // Skip weak matches when a strong specialist exists, unless we still need a second voice.
    if (chosen.length > 0 && row.score < topScore - 2.5) continue;
    chosen.push(row.id);
  }

  // Always allow moderator closing note if nobody else scored and moderator is present.
  if (chosen.length === 0) {
    const mod = eligible.find((p) => p.employeeId === meeting.moderatorEmployeeId) ?? eligible[0];
    if (mod) chosen.push(mod.employeeId);
  }

  return {
    employeeIds: chosen,
    reason: `Selected ${chosen.length} participant(s) by relevance and recent-turn diversity.`,
  };
}

export function budgetAllowsAiTurn(meeting: MeetingDocument, nowMs = Date.now()): { ok: true } | { ok: false; message: string } {
  const { budget, status } = meeting;
  if (status === 'paused') return { ok: false, message: 'Meeting is paused.' };
  if (status === 'concluded' || status === 'archived') return { ok: false, message: 'Meeting is closed.' };
  if (budget.aiTurnsUsed >= budget.maxAiTurns) {
    return { ok: false, message: `AI turn budget exhausted (${budget.maxAiTurns}).` };
  }
  if (budget.costUsdUsed >= budget.costCeilingUsd) {
    return { ok: false, message: `Meeting cost ceiling reached ($${budget.costCeilingUsd}).` };
  }
  if (budget.startedAt) {
    const elapsed = nowMs - Date.parse(budget.startedAt);
    if (Number.isFinite(elapsed) && elapsed > budget.maxDurationMs) {
      return { ok: false, message: 'Meeting duration budget exceeded.' };
    }
  }
  return { ok: true };
}
