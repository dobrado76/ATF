import { newCreativeId, type MeetingRecord } from './types.js';

export function createMeetingRecord(input: {
  title: string;
  sourceKind: MeetingRecord['sourceKind'];
  requestingEmployeeId?: string;
  recordingPath?: string;
  now?: string;
}): MeetingRecord {
  const now = input.now ?? new Date().toISOString();
  return {
    id: newCreativeId('MMTG'),
    title: input.title.trim() || 'Meeting notes',
    status: input.sourceKind === 'microphone' ? 'recording' : input.sourceKind === 'import' ? 'imported' : 'imported',
    sourceKind: input.sourceKind,
    recordingPath: input.recordingPath,
    decisions: [],
    actionItems: [],
    openQuestions: [],
    requestingEmployeeId: input.requestingEmployeeId,
    createdAt: now,
    updatedAt: now,
  };
}

/** Parse a lightweight analysis draft from model JSON (never auto-accepts commitments). */
export function applyMeetingAnalysisDraft(
  meeting: MeetingRecord,
  draft: {
    summary?: string;
    decisions?: Array<{ text: string; evidenceTimestamp?: string; inferred?: boolean }>;
    actionItems?: Array<{ text: string; ownerHint?: string; deadlineHint?: string; inferred?: boolean }>;
    openQuestions?: string[];
  },
  now = new Date().toISOString(),
): MeetingRecord {
  return {
    ...meeting,
    status: 'review',
    summary: draft.summary?.trim() || meeting.summary,
    decisions: (draft.decisions ?? []).map((item) => ({
      text: item.text,
      evidenceTimestamp: item.evidenceTimestamp,
      inferred: item.inferred !== false,
    })),
    actionItems: (draft.actionItems ?? []).map((item) => ({
      text: item.text,
      ownerHint: item.ownerHint,
      deadlineHint: item.deadlineHint,
      inferred: item.inferred !== false,
      accepted: false,
    })),
    openQuestions: draft.openQuestions ?? meeting.openQuestions,
    updatedAt: now,
  };
}
