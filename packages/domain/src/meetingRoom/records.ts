import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../wiki/paths.js';
import {
  MEETING_ROOM_SCHEMA,
  MEETING_ROOM_SCHEMA_VERSION,
  type MeetingDocument,
  type MeetingRoomStore,
} from './types.js';

export function meetingRoomRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'meeting-room');
}

function storePath(libraryRoot: string): string {
  return path.join(meetingRoomRoot(libraryRoot), 'registry.json');
}

export function emptyMeetingRoomStore(now = new Date().toISOString()): MeetingRoomStore {
  return {
    schema: MEETING_ROOM_SCHEMA,
    schemaVersion: MEETING_ROOM_SCHEMA_VERSION,
    meetings: [],
    updatedAt: now,
  };
}

function isStore(value: unknown): value is MeetingRoomStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as MeetingRoomStore;
  return row.schema === MEETING_ROOM_SCHEMA && Array.isArray(row.meetings);
}

export function readMeetingRoomStore(libraryRoot: string, now = new Date().toISOString()): MeetingRoomStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyMeetingRoomStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyMeetingRoomStore(now);
    return {
      ...parsed,
      schemaVersion: MEETING_ROOM_SCHEMA_VERSION,
      meetings: parsed.meetings.filter((m) => m && typeof m.id === 'string'),
    };
  } catch {
    return emptyMeetingRoomStore(now);
  }
}

export function writeMeetingRoomStore(libraryRoot: string, store: MeetingRoomStore): void {
  fs.mkdirSync(meetingRoomRoot(libraryRoot), { recursive: true });
  const next: MeetingRoomStore = {
    ...store,
    schema: MEETING_ROOM_SCHEMA,
    schemaVersion: MEETING_ROOM_SCHEMA_VERSION,
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function upsertMeeting(store: MeetingRoomStore, meeting: MeetingDocument, now: string): MeetingRoomStore {
  return {
    ...store,
    meetings: [meeting, ...store.meetings.filter((item) => item.id !== meeting.id)],
    updatedAt: now,
  };
}

export function getMeeting(store: MeetingRoomStore, id: string): MeetingDocument | undefined {
  return store.meetings.find((item) => item.id === id);
}
