import path from 'node:path';
import {
  acceptMeetingActionItem,
  appendMeetingTurn,
  applyMeetingSummary,
  createMeetingDocument,
  formatMeetingContext,
  getMeeting,
  markActionItemConverted,
  meetingTemplateById,
  MEETING_TEMPLATES,
  proposeMeetingActionItem,
  proposeMeetingDecision,
  readMeetingRoomStore,
  selectNextSpeakers,
  setMeetingAgenda,
  setMeetingStatus,
  upsertMeeting,
  writeMeetingRoomStore,
  type MeetingDocument,
} from '@mmg/domain/meetingRoom';
import { specifyWork, type WorkRosterEntry } from '@mmg/domain/workforce';
import { generateEntityId } from '@mmg/schemas';
import { libraryService } from '../libraryService.js';
import { workEngineService } from './workEngineService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function ctx(): { root: string; libraryId: string } | null {
  const root = libraryService.getRoot();
  if (!root) return null;
  return { root, libraryId: libraryService.status().libraryId ?? path.basename(root) };
}

function save(root: string, meeting: MeetingDocument, now: string): MeetingDocument {
  let store = readMeetingRoomStore(root, now);
  store = upsertMeeting(store, meeting, now);
  writeMeetingRoomStore(root, store);
  return meeting;
}

async function loadRoster(): Promise<WorkRosterEntry[]> {
  const { workforceService } = await import('./workforceService.js');
  const snap = workforceService.snapshot();
  if (!snap.ok) return [];
  const desk = snap.desk as {
    snapshot?: { employees?: Array<Record<string, unknown>> };
    presence?: Array<{ employeeId: string; title: string }>;
  };
  const employees = desk.snapshot?.employees ?? [];
  if (employees.length) {
    return employees.map((e) => ({
      id: String(e.id ?? ''),
      name: typeof e.name === 'string' ? e.name : typeof e.title === 'string' ? e.title : undefined,
      title: String(e.title ?? e.role ?? e.name ?? 'Employee'),
      templateKey: typeof e.templateKey === 'string' ? e.templateKey : undefined,
      status: String(e.status ?? 'active'),
      actorKind: String(e.actorKind ?? 'employee'),
      reportsToEmployeeId: typeof e.reportsToEmployeeId === 'string' ? e.reportsToEmployeeId : undefined,
    })).filter((e) => e.id);
  }
  return (desk.presence ?? []).map((p) => ({
    id: p.employeeId,
    name: p.title,
    title: p.title,
    status: 'active',
    actorKind: 'employee',
  })).filter((e) => e.id);
}

async function invokeEmployeeTurn(input: {
  employeeId: string;
  meeting: MeetingDocument;
  prompt: string;
}): Promise<{ ok: true; text: string; costUsd?: number } | { ok: false; message: string }> {
  const { workforceService } = await import('./workforceService.js');
  const context = formatMeetingContext(input.meeting);
  const text = [
    `You are in MCC Meeting Room “${input.meeting.title}” as a participant.`,
    'Contribute from your role and expertise. Be concise. Disagree with evidence when warranted.',
    'Do not claim decisions are approved. Do not invent documents that were not attached.',
    '',
    context,
    '',
    `Current prompt:\n${input.prompt}`,
    '',
    'Reply with your spoken contribution only (no tool JSON).',
  ].join('\n');

  const result = await workforceService.converse({
    employeeId: input.employeeId,
    text,
    conversationId: `meeting:${input.meeting.id}:${input.employeeId}`,
  });
  if (!result.ok) return { ok: false, message: result.message };
  const reply = String(result.reply ?? result.message ?? '').trim();
  if (!reply) return { ok: false, message: `No reply from ${input.employeeId}.` };
  return { ok: true, text: reply };
}

export const meetingRoomService = {
  capabilities(): Result<{
    textReady: true;
    voiceReady: false;
    committeeReady: false;
    honesty: string;
    templates: Array<{ id: string; title: string; purpose: string }>;
  }> {
    return {
      ok: true,
      textReady: true,
      voiceReady: false,
      committeeReady: false,
      honesty:
        'Meeting Room M1: text meetings with moderated multi-agent turns are ready. Voice/STT/TTS and autonomous committee modes are not ready — use text.',
      templates: MEETING_TEMPLATES.map((t) => ({ id: t.id, title: t.title, purpose: t.purpose })),
    };
  },

  listMeetings(limit = 40): Result<{ meetings: MeetingDocument[] }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return { ok: true, meetings: readMeetingRoomStore(opened.root).meetings.slice(0, limit) };
  },

  getMeeting(meetingId: string): Result<{ meeting: MeetingDocument }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const meeting = getMeeting(readMeetingRoomStore(opened.root), meetingId);
    if (!meeting) return { ok: false, message: `Meeting not found: ${meetingId}` };
    return { ok: true, meeting };
  },

  async listParticipantCandidates(): Promise<Result<{ employees: Array<{ id: string; name: string; title: string }> }>> {
    const roster = await loadRoster();
    return {
      ok: true,
      employees: roster.map((e) => ({ id: e.id, name: e.name ?? e.title, title: e.title })),
    };
  },

  async createMeeting(input: {
    title?: string;
    purpose?: string;
    templateId?: string;
    moderatorEmployeeId?: string;
    participantEmployeeIds?: string[];
    agendaTitles?: string[];
    maxAiTurns?: number;
    costCeilingUsd?: number;
  }): Promise<Result<{ meeting: MeetingDocument }>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const roster = await loadRoster();
    const template = input.templateId ? meetingTemplateById(input.templateId) : undefined;
    const cos = roster.find((e) => /chief of staff|cosner/i.test(`${e.name} ${e.title} ${e.templateKey ?? ''}`))
      ?? roster.find((e) => e.templateKey === 'chief_of_staff' || e.id.includes('cos'));
    const moderatorId = input.moderatorEmployeeId?.trim() || cos?.id || roster[0]?.id;
    if (!moderatorId) return { ok: false, message: 'Hire at least one employee before starting a meeting.' };

    const selectedIds = new Set<string>([
      moderatorId,
      ...(input.participantEmployeeIds ?? []).filter(Boolean),
    ]);
    if (selectedIds.size < 2 && roster.length >= 2) {
      for (const e of roster) {
        if (selectedIds.size >= 3) break;
        selectedIds.add(e.id);
      }
    }

    const participants = [...selectedIds].map((id) => {
      const e = roster.find((row) => row.id === id);
      return {
        employeeId: id,
        displayName: e?.name ?? e?.title ?? id,
        roleLabel: e?.title,
        isModerator: id === moderatorId,
      };
    });

    const meeting = createMeetingDocument({
      libraryId: opened.libraryId,
      title: input.title?.trim() || template?.title || 'Meeting',
      purpose: input.purpose?.trim() || template?.purpose,
      templateId: input.templateId,
      moderatorEmployeeId: moderatorId,
      moderatorDisplayName: participants.find((p) => p.employeeId === moderatorId)?.displayName,
      participants,
      agendaTitles: input.agendaTitles,
      budget: {
        maxAiTurns: input.maxAiTurns,
        costCeilingUsd: input.costCeilingUsd,
      },
      now,
    });
    save(opened.root, meeting, now);
    return { ok: true, meeting };
  },

  updateAgenda(meetingId: string, agenda: Array<{ title: string; notes?: string }>): Result<{ meeting: MeetingDocument }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const existing = getMeeting(readMeetingRoomStore(opened.root, now), meetingId);
    if (!existing) return { ok: false, message: `Meeting not found: ${meetingId}` };
    if (!Array.isArray(agenda) || agenda.length === 0) return { ok: false, message: 'Agenda items required.' };
    const meeting = setMeetingAgenda(existing, agenda, now);
    save(opened.root, meeting, now);
    return { ok: true, meeting };
  },

  writeMessage(input: {
    meetingId: string;
    text: string;
    kind?: 'human' | 'moderator' | 'system';
    speakerId?: string;
    speakerName?: string;
    callOnEmployeeIds?: string[];
    advance?: boolean;
  }): Promise<Result<{ meeting: MeetingDocument; advanced?: boolean; message?: string }>> {
    return (async () => {
      const opened = ctx();
      if (!opened) return { ok: false, message: 'Open a library first.' };
      const now = new Date().toISOString();
      const existing = getMeeting(readMeetingRoomStore(opened.root, now), input.meetingId);
      if (!existing) return { ok: false, message: `Meeting not found: ${input.meetingId}` };
      const kind = input.kind ?? 'human';
      const appended = appendMeetingTurn(existing, {
        kind,
        speakerId: input.speakerId ?? (kind === 'human' ? 'human' : existing.moderatorEmployeeId),
        speakerName: input.speakerName ?? (kind === 'human' ? 'Principal' : 'Moderator'),
        text: input.text,
        addressedTo: input.callOnEmployeeIds,
        now,
      });
      if (!appended.ok) return appended;
      let meeting = save(opened.root, appended.meeting, now);
      if (input.advance === false) return { ok: true, meeting, advanced: false };
      const advanced = await this.advance({
        meetingId: meeting.id,
        promptText: input.text,
        callOnEmployeeIds: input.callOnEmployeeIds,
      });
      if (!advanced.ok) return { ok: true, meeting, advanced: false, message: advanced.message };
      return { ok: true, meeting: advanced.meeting, advanced: true };
    })();
  },

  async advance(input: {
    meetingId: string;
    promptText?: string;
    callOnEmployeeIds?: string[];
    maxSpeakers?: number;
  }): Promise<Result<{ meeting: MeetingDocument; speakerIds: string[]; message: string }>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    let now = new Date().toISOString();
    let meeting = getMeeting(readMeetingRoomStore(opened.root, now), input.meetingId);
    if (!meeting) return { ok: false, message: `Meeting not found: ${input.meetingId}` };
    if (meeting.status === 'draft' || meeting.status === 'scheduled') {
      meeting = save(opened.root, setMeetingStatus(meeting, 'active', now), now);
    }

    const promptText = (input.promptText?.trim()
      || meeting.turns.filter((t) => t.kind === 'human').at(-1)?.text
      || meeting.purpose
      || meeting.title).trim();

    const selection = selectNextSpeakers({
      meeting,
      promptText,
      callOnEmployeeIds: input.callOnEmployeeIds,
      maxSpeakers: input.maxSpeakers ?? 2,
    });
    if (!selection.employeeIds.length) {
      return { ok: false, message: selection.reason };
    }

    const spoken: string[] = [];
    for (const employeeId of selection.employeeIds) {
      now = new Date().toISOString();
      const current = getMeeting(readMeetingRoomStore(opened.root, now), meeting.id) ?? meeting;
      const participant = current.participants.find((p) => p.employeeId === employeeId);
      const invoked = await invokeEmployeeTurn({
        employeeId,
        meeting: current,
        prompt: promptText,
      });
      if (!invoked.ok) {
        const sys = appendMeetingTurn(current, {
          kind: 'system',
          speakerId: 'system',
          speakerName: 'Meeting Room',
          text: `Could not invoke ${participant?.displayName ?? employeeId}: ${invoked.message}`,
          now,
        });
        if (sys.ok) {
          meeting = save(opened.root, sys.meeting, now);
        }
        continue;
      }
      const kind = employeeId === current.moderatorEmployeeId ? 'moderator' as const : 'employee' as const;
      const turn = appendMeetingTurn(current, {
        kind,
        speakerId: employeeId,
        speakerName: participant?.displayName ?? employeeId,
        text: invoked.text,
        costUsd: invoked.costUsd,
        now,
      });
      if (!turn.ok) {
        return { ok: false, message: turn.message };
      }
      meeting = save(opened.root, turn.meeting, now);
      spoken.push(employeeId);
    }

    return {
      ok: true,
      meeting,
      speakerIds: spoken,
      message: spoken.length
        ? `${spoken.length} participant(s) contributed. ${selection.reason}`
        : `No AI turns completed. ${selection.reason}`,
    };
  },

  proposeDecision(input: {
    meetingId: string;
    question: string;
    alternatives?: string[];
    recommendation?: string;
    dissentingViews?: string[];
  }): Result<{ meeting: MeetingDocument }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const existing = getMeeting(readMeetingRoomStore(opened.root, now), input.meetingId);
    if (!existing) return { ok: false, message: `Meeting not found: ${input.meetingId}` };
    const proposed = proposeMeetingDecision(existing, input, now);
    if (!proposed.ok) return proposed;
    save(opened.root, proposed.meeting, now);
    return { ok: true, meeting: proposed.meeting };
  },

  proposeActionItem(input: {
    meetingId: string;
    title: string;
    detail?: string;
    ownerEmployeeId?: string;
    accept?: boolean;
  }): Result<{ meeting: MeetingDocument }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let existing = getMeeting(readMeetingRoomStore(opened.root, now), input.meetingId);
    if (!existing) return { ok: false, message: `Meeting not found: ${input.meetingId}` };
    const proposed = proposeMeetingActionItem(existing, input, now);
    if (!proposed.ok) return proposed;
    existing = proposed.meeting;
    if (input.accept !== false) {
      const accepted = acceptMeetingActionItem(existing, proposed.actionItem.id, now);
      if (accepted.ok) existing = accepted.meeting;
    }
    save(opened.root, existing, now);
    return { ok: true, meeting: existing };
  },

  async convertActionItems(input: {
    meetingId: string;
    actionItemIds?: string[];
  }): Promise<Result<{ meeting: MeetingDocument; converted: string[]; skipped: string[]; message: string }>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let meeting = getMeeting(readMeetingRoomStore(opened.root, now), input.meetingId);
    if (!meeting) return { ok: false, message: `Meeting not found: ${input.meetingId}` };

    const roster = await loadRoster();
    const orgId = libraryService.query({ entityType: 'company' })[0]?.id ?? opened.libraryId;
    const targets = meeting.actionItems.filter((item) => {
      if (input.actionItemIds?.length) return input.actionItemIds.includes(item.id);
      return item.status === 'accepted' || item.status === 'proposed';
    });

    const converted: string[] = [];
    const skipped: string[] = [];
    let current: MeetingDocument = meeting;

    for (const item of targets) {
      if (item.status === 'converted' && item.workSpecificationId) {
        skipped.push(item.id);
        continue;
      }
      if (item.status === 'proposed') {
        const accepted = acceptMeetingActionItem(current, item.id, now);
        if (!accepted.ok) {
          skipped.push(item.id);
          continue;
        }
        current = accepted.meeting;
      }

      const request = [
        `Meeting follow-up from ${current.title} (${current.id}).`,
        `Action: ${item.title}`,
        item.detail ? `Detail: ${item.detail}` : '',
        `Origin action item: ${item.id}`,
      ].filter(Boolean).join('\n');

      const specId = generateEntityId('WSPEC');
      const spec = specifyWork({
        id: specId,
        organizationId: orgId,
        request,
        policy: 'supervised',
        requesterId: 'library-owner',
        roster,
        now,
        mode: 'lightweight',
        coordinatorEmployeeId: current.moderatorEmployeeId,
        context: {
          summary: `Originating meeting ${current.id}; action ${item.id}`,
          refs: [{ kind: 'record', ref: current.id, title: current.title }],
          snapshotHash: item.id,
          retrievedAt: now,
        },
        newId: (prefix) => generateEntityId(prefix as Parameters<typeof generateEntityId>[0]),
      });

      const submitted = await workEngineService.submitSpecified(spec, { start: false });
      if (!submitted.ok) {
        // Idempotent path if work already exists from a prior convert.
        if (/already exists/i.test(submitted.message) && item.workSpecificationId) {
          skipped.push(item.id);
          continue;
        }
        skipped.push(item.id);
        continue;
      }

      const marked = markActionItemConverted(current, item.id, specId, now);
      if (!marked.ok) {
        skipped.push(item.id);
        continue;
      }
      if (!marked.alreadyConverted) converted.push(item.id);
      else skipped.push(item.id);
      current = marked.meeting;
      save(opened.root, current, now);
    }

    const refreshed = getMeeting(readMeetingRoomStore(opened.root), current.id) ?? current;
    return {
      ok: true,
      meeting: refreshed,
      converted,
      skipped,
      message: `Converted ${converted.length}; skipped ${skipped.length}. Consensus still requires human Decision Journal approval separately.`,
    };
  },

  submitSummary(input: {
    meetingId: string;
    summary: string;
    openQuestions?: string[];
    conclude?: boolean;
  }): Result<{ meeting: MeetingDocument }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let meeting = getMeeting(readMeetingRoomStore(opened.root, now), input.meetingId);
    if (!meeting) return { ok: false, message: `Meeting not found: ${input.meetingId}` };
    meeting = applyMeetingSummary(meeting, input.summary, input.openQuestions, now);
    if (input.conclude !== false) meeting = setMeetingStatus(meeting, 'concluded', now);
    save(opened.root, meeting, now);
    return { ok: true, meeting };
  },

  setStatus(meetingId: string, status: MeetingDocument['status']): Result<{ meeting: MeetingDocument }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const existing = getMeeting(readMeetingRoomStore(opened.root, now), meetingId);
    if (!existing) return { ok: false, message: `Meeting not found: ${meetingId}` };
    const meeting = setMeetingStatus(existing, status, now);
    save(opened.root, meeting, now);
    return { ok: true, meeting };
  },
};
