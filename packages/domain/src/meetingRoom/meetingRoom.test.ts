import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  acceptMeetingActionItem,
  appendMeetingTurn,
  applyMeetingSummary,
  createMeetingDocument,
  markActionItemConverted,
  proposeMeetingActionItem,
  proposeMeetingDecision,
  setMeetingAgenda,
  setMeetingStatus,
} from './actions.js';
import { budgetAllowsAiTurn, selectNextSpeakers } from './moderation.js';
import { getMeeting, readMeetingRoomStore, upsertMeeting, writeMeetingRoomStore } from './records.js';

function sampleMeeting() {
  return createMeetingDocument({
    libraryId: 'lib-test',
    title: 'Architecture review',
    templateId: 'technical-architecture',
    moderatorEmployeeId: 'cos',
    moderatorDisplayName: 'Cosner',
    participants: [
      { employeeId: 'cos', displayName: 'Cosner', roleLabel: 'Chief of Staff', isModerator: true },
      { employeeId: 'cto', displayName: 'Carlito', roleLabel: 'CTO' },
      { employeeId: 'research', displayName: 'Research Director', roleLabel: 'Research' },
      { employeeId: 'market', displayName: 'Marketing Director', roleLabel: 'Marketing' },
    ],
    now: '2026-01-15T10:00:00.000Z',
  });
}

describe('meetingRoom', () => {
  it('creates a meeting with template agenda and persists across reload', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mroom-'));
    const meeting = sampleMeeting();
    expect(meeting.agenda.length).toBeGreaterThanOrEqual(4);
    expect(meeting.status).toBe('draft');

    let store = readMeetingRoomStore(root);
    store = upsertMeeting(store, meeting, meeting.updatedAt);
    writeMeetingRoomStore(root, store);

    const reloaded = readMeetingRoomStore(root);
    const got = getMeeting(reloaded, meeting.id);
    expect(got?.title).toBe('Architecture review');
    expect(got?.participants).toHaveLength(4);
  });

  it('selects research speakers for research prompts and not everyone', () => {
    const meeting = sampleMeeting();
    const selection = selectNextSpeakers({
      meeting,
      promptText: 'What evidence supports this research hypothesis?',
      maxSpeakers: 2,
    });
    expect(selection.employeeIds).toContain('research');
    expect(selection.employeeIds).not.toContain('market');
    expect(selection.employeeIds.length).toBeLessThanOrEqual(2);
  });

  it('honours human call-on and respects AI turn budget', () => {
    let meeting = sampleMeeting();
    meeting = {
      ...meeting,
      status: 'active',
      budget: { ...meeting.budget, maxAiTurns: 1, aiTurnsUsed: 0, startedAt: meeting.createdAt },
    };
    const called = selectNextSpeakers({
      meeting,
      promptText: 'Anything',
      callOnEmployeeIds: ['market'],
    });
    expect(called.employeeIds).toEqual(['market']);

    const first = appendMeetingTurn(meeting, {
      kind: 'employee',
      speakerId: 'market',
      speakerName: 'Marketing Director',
      text: 'Channel fit looks weak.',
      now: '2026-01-15T10:01:00.000Z',
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    meeting = first.meeting;
    expect(budgetAllowsAiTurn(meeting).ok).toBe(false);

    const blocked = appendMeetingTurn(meeting, {
      kind: 'employee',
      speakerId: 'cto',
      speakerName: 'Carlito',
      text: 'Should not land.',
      now: '2026-01-15T10:02:00.000Z',
    });
    expect(blocked.ok).toBe(false);
  });

  it('allows human interrupt turns without consuming AI budget', () => {
    let meeting = sampleMeeting();
    const human = appendMeetingTurn(meeting, {
      kind: 'human',
      speakerId: 'human',
      speakerName: 'Principal',
      text: 'Pause — Carlito, respond only.',
      addressedTo: ['cto'],
      now: '2026-01-15T10:03:00.000Z',
    });
    expect(human.ok).toBe(true);
    if (!human.ok) return;
    meeting = human.meeting;
    expect(meeting.budget.aiTurnsUsed).toBe(0);
    expect(meeting.status).toBe('active');
  });

  it('stores proposed decisions without Decision Journal linkage', () => {
    let meeting = sampleMeeting();
    const proposed = proposeMeetingDecision(meeting, {
      question: 'Adopt option B?',
      alternatives: ['A', 'B'],
      recommendation: 'B',
      dissentingViews: ['CTO prefers A for latency'],
    });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;
    meeting = proposed.meeting;
    expect(meeting.decisions[0]?.status).toBe('proposed');
    expect(meeting.decisions[0]?.decisionRecordId).toBeUndefined();
  });

  it('converts action items idempotently', () => {
    let meeting = sampleMeeting();
    const proposed = proposeMeetingActionItem(meeting, { title: 'Draft ADR' });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;
    meeting = proposed.meeting;
    const accepted = acceptMeetingActionItem(meeting, proposed.actionItem.id);
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    meeting = accepted.meeting;

    const first = markActionItemConverted(meeting, proposed.actionItem.id, 'WSPEC_1');
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.alreadyConverted).toBe(false);
    meeting = first.meeting;

    const second = markActionItemConverted(meeting, proposed.actionItem.id, 'WSPEC_1');
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.alreadyConverted).toBe(true);
    expect(second.meeting.version).toBe(meeting.version);
  });

  it('updates agenda, summary and status', () => {
    let meeting = sampleMeeting();
    meeting = setMeetingAgenda(meeting, [{ title: 'One' }, { title: 'Two' }]);
    expect(meeting.agenda).toHaveLength(2);
    meeting = applyMeetingSummary(meeting, 'We aligned on option B.', ['Need cost model']);
    expect(meeting.summary).toContain('option B');
    meeting = setMeetingStatus(meeting, 'concluded');
    expect(meeting.status).toBe('concluded');
    expect(meeting.concludedAt).toBeTruthy();
  });
});
