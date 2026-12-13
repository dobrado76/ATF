/**
 * Multi-Agent Meeting Room — collaborative sessions (I34).
 * Distinct from Creative Production MeetingRecord (import/notes stubs).
 */

export const MEETING_ROOM_SCHEMA = 'mcc.meeting-room' as const;
export const MEETING_ROOM_SCHEMA_VERSION = 1 as const;

export type MeetingStatus = 'draft' | 'scheduled' | 'active' | 'paused' | 'concluded' | 'archived';
export type MeetingMode = 'text' | 'voice' | 'hybrid' | 'autonomous_committee';
export type MeetingTurnKind = 'human' | 'employee' | 'moderator' | 'system';
export type MeetingDecisionStatus = 'proposed' | 'rejected' | 'recorded' | 'superseded';
export type MeetingActionStatus = 'proposed' | 'accepted' | 'converted' | 'dismissed';

export type MeetingParticipant = {
  employeeId: string;
  displayName: string;
  roleLabel?: string;
  /** Cosner / designated facilitator. */
  isModerator?: boolean;
  canSpeak?: boolean;
  invitedAt: string;
};

export type MeetingAgendaItem = {
  id: string;
  title: string;
  notes?: string;
  order: number;
  status: 'pending' | 'active' | 'done' | 'skipped';
  ownerEmployeeId?: string;
};

export type MeetingAttachmentRef = {
  id: string;
  kind: 'document' | 'media' | 'wiki' | 'deliverable' | 'other';
  refId: string;
  title: string;
  excerpt?: string;
};

export type MeetingTurn = {
  id: string;
  seq: number;
  kind: MeetingTurnKind;
  speakerId: string;
  speakerName: string;
  text: string;
  agendaItemId?: string;
  addressedTo?: string[];
  createdAt: string;
  /** Model / invocation cost estimate when known. */
  costUsd?: number;
  correlationId?: string;
};

export type MeetingDecisionProposal = {
  id: string;
  question: string;
  alternatives: string[];
  recommendation?: string;
  supportingTurnIds: string[];
  dissentingViews: string[];
  evidenceRefs: string[];
  requiredAuthority: 'human_principal' | 'delegated' | 'unknown';
  status: MeetingDecisionStatus;
  /** Populated only after human records via Decision Journal. */
  decisionRecordId?: string;
  createdAt: string;
  updatedAt: string;
};

export type MeetingActionItem = {
  id: string;
  title: string;
  detail?: string;
  ownerEmployeeId?: string;
  dueAt?: string;
  status: MeetingActionStatus;
  sourceTurnIds: string[];
  /** Work Engine specification id once converted. */
  workSpecificationId?: string;
  createdAt: string;
  updatedAt: string;
};

export type MeetingBudget = {
  maxAiTurns: number;
  maxDurationMs: number;
  costCeilingUsd: number;
  aiTurnsUsed: number;
  costUsdUsed: number;
  startedAt?: string;
  endedAt?: string;
};

export type MeetingTemplateId =
  | 'executive-strategy'
  | 'technical-architecture'
  | 'research-committee'
  | 'creative-editorial'
  | 'marketing-planning'
  | 'incident-investigation'
  | 'project-kickoff'
  | 'retrospective'
  | 'investment-scenario'
  | 'manuscript-development'
  | 'scientific-peer-review';

export type MeetingDocument = {
  id: string;
  libraryId: string;
  title: string;
  purpose?: string;
  mode: MeetingMode;
  status: MeetingStatus;
  templateId?: MeetingTemplateId | string;
  moderatorEmployeeId: string;
  humanAttendeeIds: string[];
  participants: MeetingParticipant[];
  agenda: MeetingAgendaItem[];
  attachments: MeetingAttachmentRef[];
  turns: MeetingTurn[];
  decisions: MeetingDecisionProposal[];
  actionItems: MeetingActionItem[];
  openQuestions: string[];
  summary?: string;
  minutesDocumentId?: string;
  deliverableIds: string[];
  relatedProjectId?: string;
  budget: MeetingBudget;
  scheduledAt?: string;
  startedAt?: string;
  concludedAt?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type MeetingRoomStore = {
  schema: typeof MEETING_ROOM_SCHEMA;
  schemaVersion: number;
  meetings: MeetingDocument[];
  updatedAt: string;
};

export function newMeetingId(prefix: 'MROOM' | 'MAG' | 'MTRN' | 'MDEC' | 'MACT' | 'MATT' = 'MROOM'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function defaultMeetingBudget(overrides?: Partial<MeetingBudget>): MeetingBudget {
  return {
    maxAiTurns: 24,
    maxDurationMs: 60 * 60 * 1000,
    costCeilingUsd: 5,
    aiTurnsUsed: 0,
    costUsdUsed: 0,
    ...overrides,
  };
}
