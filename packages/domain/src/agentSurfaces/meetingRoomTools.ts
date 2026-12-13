/**
 * Meeting Room tools — same MeetingDocument schema as the UI.
 * Preparation verbs only; consensus ≠ Decision Journal approval.
 */

export const MEETING_ROOM_READ_TOOLS = [
  'listMeetingSessions',
  'getMeetingSession',
] as const;

export const MEETING_ROOM_WRITE_TOOLS = [
  'prepareMeetingSession',
  'updateMeetingAgenda',
  'writeMeetingMessage',
  'prepareMeetingTurn',
  'submitMeetingSummary',
  'prepareMeetingActionItems',
] as const;

export const MEETING_ROOM_TOOL_NAMES = [
  ...MEETING_ROOM_READ_TOOLS,
  ...MEETING_ROOM_WRITE_TOOLS,
] as const;

export const MEETING_ROOM_LOOP_SYSTEM = [
  'Meeting Room tools: listMeetingSessions, getMeetingSession, prepareMeetingSession, updateMeetingAgenda, writeMeetingMessage, prepareMeetingTurn, submitMeetingSummary, prepareMeetingActionItems.',
  'prepareMeetingSession creates a multi-party text meeting with agenda and employee participants — not Creative Studio meeting-notes.',
  'writeMeetingMessage appends a human or moderator message; prepareMeetingTurn advances moderated AI turns for relevant speakers only.',
  'Meeting consensus produces proposed decisions only. Never claim Decision Journal approval or public publication from a meeting.',
  'prepareMeetingActionItems converts accepted action items into Work Engine work with meeting provenance (idempotent).',
  'Voice and autonomous committee modes are not ready in Milestone 1 — stay in text mode.',
].join(' ');

export type MeetingRoomToolResult = { ok: boolean; output: unknown };

export type MeetingRoomToolView = {
  listSessions: (input: { limit?: number }) => Array<Record<string, unknown>>;
  getSession: (meetingId: string) => Record<string, unknown> | null;
  prepareSession: (input: Record<string, unknown>, actor: { employeeId: string }) => Record<string, unknown> | Promise<Record<string, unknown>>;
  updateAgenda: (meetingId: string, agenda: unknown) => Record<string, unknown>;
  writeMessage: (input: Record<string, unknown>) => Record<string, unknown> | Promise<Record<string, unknown>>;
  prepareTurn: (input: Record<string, unknown>) => Promise<Record<string, unknown>>;
  submitSummary: (input: Record<string, unknown>) => Record<string, unknown>;
  prepareActionItems: (input: Record<string, unknown>) => Promise<Record<string, unknown>>;
};

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export async function executeMeetingRoomTool(
  view: MeetingRoomToolView,
  request: Record<string, unknown>,
  options: { actorEmployeeId: string; allowWrites?: boolean },
): Promise<MeetingRoomToolResult> {
  const tool = str(request.tool);
  if ((MEETING_ROOM_WRITE_TOOLS as readonly string[]).includes(tool) && options.allowWrites === false) {
    return { ok: false, output: { message: 'Write tools are not available for this actor.' } };
  }
  const actor = { employeeId: options.actorEmployeeId };

  switch (tool) {
    case 'listMeetingSessions':
      return { ok: true, output: { meetings: view.listSessions({ limit: Number(request.limit) || 20 }) } };
    case 'getMeetingSession': {
      const meetingId = str(request.meetingId);
      if (!meetingId) return { ok: false, output: { message: 'getMeetingSession needs meetingId.' } };
      const meeting = view.getSession(meetingId);
      return meeting
        ? { ok: true, output: { meeting } }
        : { ok: false, output: { message: `Not found: ${meetingId}` } };
    }
    case 'prepareMeetingSession': {
      const output = await Promise.resolve(view.prepareSession(request, actor));
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'updateMeetingAgenda': {
      const meetingId = str(request.meetingId);
      if (!meetingId) return { ok: false, output: { message: 'updateMeetingAgenda needs meetingId.' } };
      return { ok: true, output: view.updateAgenda(meetingId, request.agenda ?? request.items) };
    }
    case 'writeMeetingMessage': {
      const output = await Promise.resolve(view.writeMessage(request));
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'prepareMeetingTurn': {
      const result = await view.prepareTurn(request);
      return { ok: result.ok !== false, output: result };
    }
    case 'submitMeetingSummary':
      return { ok: true, output: view.submitSummary(request) };
    case 'prepareMeetingActionItems': {
      const result = await view.prepareActionItems(request);
      return { ok: result.ok !== false, output: result };
    }
    default:
      return { ok: false, output: { message: `Unknown Meeting Room tool: ${tool}` } };
  }
}
