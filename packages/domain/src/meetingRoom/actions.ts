import { meetingTemplateById } from './templates.js';
import {
  defaultMeetingBudget,
  newMeetingId,
  type MeetingActionItem,
  type MeetingAgendaItem,
  type MeetingAttachmentRef,
  type MeetingDecisionProposal,
  type MeetingDocument,
  type MeetingMode,
  type MeetingParticipant,
  type MeetingTurn,
  type MeetingTurnKind,
} from './types.js';
import { budgetAllowsAiTurn } from './moderation.js';

export type CreateMeetingInput = {
  libraryId: string;
  title: string;
  purpose?: string;
  mode?: MeetingMode;
  templateId?: string;
  moderatorEmployeeId: string;
  moderatorDisplayName?: string;
  humanAttendeeIds?: string[];
  participants: Array<{
    employeeId: string;
    displayName: string;
    roleLabel?: string;
    isModerator?: boolean;
  }>;
  agendaTitles?: string[];
  attachments?: MeetingAttachmentRef[];
  relatedProjectId?: string;
  budget?: Partial<MeetingDocument['budget']>;
  now?: string;
};

export function createMeetingDocument(input: CreateMeetingInput): MeetingDocument {
  const now = input.now ?? new Date().toISOString();
  const template = input.templateId ? meetingTemplateById(input.templateId) : undefined;
  const agendaTitles = input.agendaTitles?.length
    ? input.agendaTitles
    : template?.agendaTitles ?? ['Opening', 'Discussion', 'Decisions', 'Actions'];

  const agenda: MeetingAgendaItem[] = agendaTitles.map((title, order) => ({
    id: newMeetingId('MAG'),
    title,
    order,
    status: order === 0 ? 'active' : 'pending',
  }));

  const participants: MeetingParticipant[] = input.participants.map((p) => ({
    employeeId: p.employeeId,
    displayName: p.displayName,
    roleLabel: p.roleLabel,
    isModerator: p.isModerator || p.employeeId === input.moderatorEmployeeId,
    canSpeak: true,
    invitedAt: now,
  }));

  if (!participants.some((p) => p.employeeId === input.moderatorEmployeeId)) {
    participants.unshift({
      employeeId: input.moderatorEmployeeId,
      displayName: input.moderatorDisplayName ?? 'Moderator',
      isModerator: true,
      canSpeak: true,
      invitedAt: now,
    });
  }

  return {
    id: newMeetingId('MROOM'),
    libraryId: input.libraryId,
    title: input.title.trim() || template?.title || 'Meeting',
    purpose: input.purpose?.trim() || template?.purpose,
    mode: input.mode ?? 'text',
    status: 'draft',
    templateId: input.templateId,
    moderatorEmployeeId: input.moderatorEmployeeId,
    humanAttendeeIds: input.humanAttendeeIds?.length ? input.humanAttendeeIds : ['human'],
    participants,
    agenda,
    attachments: input.attachments ?? [],
    turns: [],
    decisions: [],
    actionItems: [],
    openQuestions: [],
    deliverableIds: [],
    relatedProjectId: input.relatedProjectId,
    budget: defaultMeetingBudget(input.budget),
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
}

export function setMeetingAgenda(
  meeting: MeetingDocument,
  agenda: Array<{ title: string; notes?: string; ownerEmployeeId?: string }>,
  now = new Date().toISOString(),
): MeetingDocument {
  const nextAgenda: MeetingAgendaItem[] = agenda.map((item, order) => ({
    id: newMeetingId('MAG'),
    title: item.title,
    notes: item.notes,
    order,
    status: order === 0 ? 'active' : 'pending',
    ownerEmployeeId: item.ownerEmployeeId,
  }));
  return { ...meeting, agenda: nextAgenda, version: meeting.version + 1, updatedAt: now };
}

export type AppendTurnInput = {
  kind: MeetingTurnKind;
  speakerId: string;
  speakerName: string;
  text: string;
  agendaItemId?: string;
  addressedTo?: string[];
  costUsd?: number;
  correlationId?: string;
  now?: string;
};

export type AppendTurnResult =
  | { ok: true; meeting: MeetingDocument; turn: MeetingTurn }
  | { ok: false; message: string };

export function appendMeetingTurn(meeting: MeetingDocument, input: AppendTurnInput): AppendTurnResult {
  const now = input.now ?? new Date().toISOString();
  const text = input.text.trim();
  if (!text) return { ok: false, message: 'Turn text is required.' };

  if (input.kind === 'employee' || input.kind === 'moderator') {
    const gate = budgetAllowsAiTurn(meeting, Date.parse(now));
    if (!gate.ok) return gate;
  }

  const turn: MeetingTurn = {
    id: newMeetingId('MTRN'),
    seq: meeting.turns.length + 1,
    kind: input.kind,
    speakerId: input.speakerId,
    speakerName: input.speakerName,
    text,
    agendaItemId: input.agendaItemId,
    addressedTo: input.addressedTo,
    createdAt: now,
    costUsd: input.costUsd,
    correlationId: input.correlationId,
  };

  let budget = meeting.budget;
  let status = meeting.status;
  let startedAt = meeting.startedAt;
  if (input.kind === 'employee' || input.kind === 'moderator') {
    budget = {
      ...budget,
      aiTurnsUsed: budget.aiTurnsUsed + 1,
      costUsdUsed: budget.costUsdUsed + (input.costUsd ?? 0),
      startedAt: budget.startedAt ?? now,
    };
  }
  if (status === 'draft' || status === 'scheduled') {
    status = 'active';
    startedAt = startedAt ?? now;
    budget = { ...budget, startedAt: budget.startedAt ?? now };
  }

  return {
    ok: true,
    turn,
    meeting: {
      ...meeting,
      turns: [...meeting.turns, turn],
      budget,
      status,
      startedAt,
      version: meeting.version + 1,
      updatedAt: now,
    },
  };
}

export function proposeMeetingDecision(
  meeting: MeetingDocument,
  input: {
    question: string;
    alternatives?: string[];
    recommendation?: string;
    supportingTurnIds?: string[];
    dissentingViews?: string[];
    evidenceRefs?: string[];
    requiredAuthority?: MeetingDecisionProposal['requiredAuthority'];
  },
  now = new Date().toISOString(),
): { ok: true; meeting: MeetingDocument; decision: MeetingDecisionProposal } | { ok: false; message: string } {
  const question = input.question.trim();
  if (!question) return { ok: false, message: 'Decision question is required.' };
  const decision: MeetingDecisionProposal = {
    id: newMeetingId('MDEC'),
    question,
    alternatives: input.alternatives ?? [],
    recommendation: input.recommendation?.trim(),
    supportingTurnIds: input.supportingTurnIds ?? [],
    dissentingViews: input.dissentingViews ?? [],
    evidenceRefs: input.evidenceRefs ?? [],
    requiredAuthority: input.requiredAuthority ?? 'human_principal',
    status: 'proposed',
    createdAt: now,
    updatedAt: now,
  };
  return {
    ok: true,
    decision,
    meeting: {
      ...meeting,
      decisions: [...meeting.decisions, decision],
      version: meeting.version + 1,
      updatedAt: now,
    },
  };
}

/** Link a Decision Journal record after human approval — does not itself approve. */
export function markDecisionRecorded(
  meeting: MeetingDocument,
  decisionId: string,
  decisionRecordId: string,
  now = new Date().toISOString(),
): { ok: true; meeting: MeetingDocument } | { ok: false; message: string } {
  const decisions = meeting.decisions.map((d) =>
    d.id === decisionId
      ? { ...d, status: 'recorded' as const, decisionRecordId, updatedAt: now }
      : d,
  );
  if (!decisions.some((d) => d.id === decisionId)) return { ok: false, message: `Decision not found: ${decisionId}` };
  return { ok: true, meeting: { ...meeting, decisions, version: meeting.version + 1, updatedAt: now } };
}

export function proposeMeetingActionItem(
  meeting: MeetingDocument,
  input: {
    title: string;
    detail?: string;
    ownerEmployeeId?: string;
    dueAt?: string;
    sourceTurnIds?: string[];
  },
  now = new Date().toISOString(),
): { ok: true; meeting: MeetingDocument; actionItem: MeetingActionItem } | { ok: false; message: string } {
  const title = input.title.trim();
  if (!title) return { ok: false, message: 'Action item title is required.' };
  const actionItem: MeetingActionItem = {
    id: newMeetingId('MACT'),
    title,
    detail: input.detail,
    ownerEmployeeId: input.ownerEmployeeId,
    dueAt: input.dueAt,
    status: 'proposed',
    sourceTurnIds: input.sourceTurnIds ?? [],
    createdAt: now,
    updatedAt: now,
  };
  return {
    ok: true,
    actionItem,
    meeting: {
      ...meeting,
      actionItems: [...meeting.actionItems, actionItem],
      version: meeting.version + 1,
      updatedAt: now,
    },
  };
}

export function acceptMeetingActionItem(
  meeting: MeetingDocument,
  actionItemId: string,
  now = new Date().toISOString(),
): { ok: true; meeting: MeetingDocument } | { ok: false; message: string } {
  const actionItems = meeting.actionItems.map((item) => {
    if (item.id !== actionItemId) return item;
    if (item.status === 'converted') return item;
    return { ...item, status: 'accepted' as const, updatedAt: now };
  });
  if (!meeting.actionItems.some((i) => i.id === actionItemId)) {
    return { ok: false, message: `Action item not found: ${actionItemId}` };
  }
  return { ok: true, meeting: { ...meeting, actionItems, version: meeting.version + 1, updatedAt: now } };
}

/**
 * Mark action item converted after Work Engine submit.
 * Idempotent: if already converted with same workSpecificationId, returns unchanged ok.
 */
export function markActionItemConverted(
  meeting: MeetingDocument,
  actionItemId: string,
  workSpecificationId: string,
  now = new Date().toISOString(),
): { ok: true; meeting: MeetingDocument; alreadyConverted: boolean } | { ok: false; message: string } {
  const existing = meeting.actionItems.find((i) => i.id === actionItemId);
  if (!existing) return { ok: false, message: `Action item not found: ${actionItemId}` };
  if (existing.status === 'converted' && existing.workSpecificationId) {
    return { ok: true, alreadyConverted: true, meeting };
  }
  const actionItems = meeting.actionItems.map((item) =>
    item.id === actionItemId
      ? { ...item, status: 'converted' as const, workSpecificationId, updatedAt: now }
      : item,
  );
  return {
    ok: true,
    alreadyConverted: false,
    meeting: { ...meeting, actionItems, version: meeting.version + 1, updatedAt: now },
  };
}

export function setMeetingStatus(
  meeting: MeetingDocument,
  status: MeetingDocument['status'],
  now = new Date().toISOString(),
): MeetingDocument {
  return {
    ...meeting,
    status,
    startedAt: status === 'active' ? meeting.startedAt ?? now : meeting.startedAt,
    concludedAt: status === 'concluded' || status === 'archived' ? now : meeting.concludedAt,
    budget:
      status === 'concluded' || status === 'archived'
        ? { ...meeting.budget, endedAt: now }
        : meeting.budget,
    version: meeting.version + 1,
    updatedAt: now,
  };
}

export function applyMeetingSummary(
  meeting: MeetingDocument,
  summary: string,
  openQuestions?: string[],
  now = new Date().toISOString(),
): MeetingDocument {
  return {
    ...meeting,
    summary: summary.trim(),
    openQuestions: openQuestions ?? meeting.openQuestions,
    version: meeting.version + 1,
    updatedAt: now,
  };
}

/** Compact transcript for employee prompts — last N turns. */
export function formatMeetingContext(meeting: MeetingDocument, maxTurns = 20): string {
  const agenda = meeting.agenda.map((a) => `- [${a.status}] ${a.title}`).join('\n');
  const recent = meeting.turns.slice(-maxTurns).map((t) => `[${t.seq}] ${t.speakerName}: ${t.text}`).join('\n');
  const attachments = meeting.attachments.map((a) => `- ${a.title} (${a.kind}:${a.refId})`).join('\n');
  return [
    `Meeting: ${meeting.title}`,
    meeting.purpose ? `Purpose: ${meeting.purpose}` : '',
    'Agenda:',
    agenda || '(none)',
    attachments ? `Materials:\n${attachments}` : '',
    'Transcript:',
    recent || '(no turns yet)',
  ]
    .filter(Boolean)
    .join('\n');
}
