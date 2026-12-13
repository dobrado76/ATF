import { createClip, createTrack, emptyTimeline } from './timeline.js';
import {
  newMediaProductionId,
  type MediaProductionDocument,
  type MediaTimelineClip,
  type MediaTimelineDocument,
  type MediaTimelineTrack,
  type MediaTimelineTrackKind,
} from './types.js';

export type VideoEditCommand =
  | { type: 'add_track'; kind: MediaTimelineTrackKind; name: string; trackId?: string }
  | { type: 'remove_track'; trackId: string }
  | { type: 'add_clip'; trackId: string; assetId: string; startMs: number; durationMs: number; sourceInMs?: number; label?: string; clipId?: string }
  | { type: 'remove_clip'; trackId: string; clipId: string }
  | { type: 'move_clip'; trackId: string; clipId: string; startMs: number; targetTrackId?: string }
  | { type: 'trim_clip'; trackId: string; clipId: string; startMs?: number; durationMs?: number; sourceInMs?: number }
  | { type: 'split_clip'; trackId: string; clipId: string; atTimelineMs: number }
  | { type: 'set_volume'; trackId: string; clipId: string; volume: number }
  | { type: 'set_label'; trackId: string; clipId: string; label: string }
  | { type: 'set_project_settings'; width?: number; height?: number; frameRate?: number; aspectRatio?: string };

export type VideoCommandResult =
  | { ok: true; document: MediaProductionDocument; inverse: VideoEditCommand[] }
  | { ok: false; message: string };

function recomputeDuration(timeline: MediaTimelineDocument): MediaTimelineDocument {
  let max = 0;
  for (const track of timeline.tracks) {
    for (const clip of track.clips) {
      max = Math.max(max, clip.startMs + clip.durationMs);
    }
  }
  return { ...timeline, durationMs: max };
}

function findTrack(timeline: MediaTimelineDocument, trackId: string): MediaTimelineTrack | undefined {
  return timeline.tracks.find((t) => t.id === trackId);
}

function findClip(track: MediaTimelineTrack, clipId: string): MediaTimelineClip | undefined {
  return track.clips.find((c) => c.id === clipId);
}

function withTimeline(doc: MediaProductionDocument, timeline: MediaTimelineDocument, now: string): MediaProductionDocument {
  return {
    ...doc,
    timeline: recomputeDuration(timeline),
    version: doc.version + 1,
    updatedAt: now,
  };
}

export function applyVideoCommand(
  doc: MediaProductionDocument,
  command: VideoEditCommand,
  now = new Date().toISOString(),
): VideoCommandResult {
  const timeline = doc.timeline ?? emptyTimeline();

  switch (command.type) {
    case 'add_track': {
      const track = createTrack(command.kind, command.name);
      if (command.trackId) track.id = command.trackId;
      return {
        ok: true,
        document: withTimeline(doc, { ...timeline, tracks: [...timeline.tracks, track] }, now),
        inverse: [{ type: 'remove_track', trackId: track.id }],
      };
    }
    case 'remove_track': {
      const track = findTrack(timeline, command.trackId);
      if (!track) return { ok: false, message: `Track not found: ${command.trackId}` };
      if (track.locked) return { ok: false, message: 'Track is locked.' };
      return {
        ok: true,
        document: withTimeline(doc, { ...timeline, tracks: timeline.tracks.filter((t) => t.id !== command.trackId) }, now),
        inverse: track.clips.length
          ? [
            { type: 'add_track', kind: track.kind, name: track.name, trackId: track.id },
            ...track.clips.map((clip) => ({
              type: 'add_clip' as const,
              trackId: track.id,
              assetId: clip.assetId,
              startMs: clip.startMs,
              durationMs: clip.durationMs,
              sourceInMs: clip.sourceInMs,
              label: clip.label,
              clipId: clip.id,
            })),
          ]
          : [{ type: 'add_track', kind: track.kind, name: track.name, trackId: track.id }],
      };
    }
    case 'add_clip': {
      const track = findTrack(timeline, command.trackId);
      if (!track) return { ok: false, message: `Track not found: ${command.trackId}` };
      if (track.locked) return { ok: false, message: 'Track is locked.' };
      if (command.durationMs <= 0) return { ok: false, message: 'Clip duration must be positive.' };
      if (command.startMs < 0) return { ok: false, message: 'Clip start cannot be negative.' };
      const clip = createClip({
        assetId: command.assetId,
        startMs: command.startMs,
        durationMs: command.durationMs,
        sourceInMs: command.sourceInMs,
        label: command.label,
      });
      if (command.clipId) clip.id = command.clipId;
      const tracks = timeline.tracks.map((t) =>
        t.id === track.id ? { ...t, clips: [...t.clips, clip] } : t);
      return {
        ok: true,
        document: withTimeline(doc, { ...timeline, tracks }, now),
        inverse: [{ type: 'remove_clip', trackId: track.id, clipId: clip.id }],
      };
    }
    case 'remove_clip': {
      const track = findTrack(timeline, command.trackId);
      if (!track) return { ok: false, message: `Track not found: ${command.trackId}` };
      const clip = findClip(track, command.clipId);
      if (!clip) return { ok: false, message: `Clip not found: ${command.clipId}` };
      const tracks = timeline.tracks.map((t) =>
        t.id === track.id ? { ...t, clips: t.clips.filter((c) => c.id !== command.clipId) } : t);
      return {
        ok: true,
        document: withTimeline(doc, { ...timeline, tracks }, now),
        inverse: [{
          type: 'add_clip',
          trackId: track.id,
          assetId: clip.assetId,
          startMs: clip.startMs,
          durationMs: clip.durationMs,
          sourceInMs: clip.sourceInMs,
          label: clip.label,
          clipId: clip.id,
        }],
      };
    }
    case 'move_clip': {
      const track = findTrack(timeline, command.trackId);
      if (!track) return { ok: false, message: `Track not found: ${command.trackId}` };
      const clip = findClip(track, command.clipId);
      if (!clip) return { ok: false, message: `Clip not found: ${command.clipId}` };
      if (command.startMs < 0) return { ok: false, message: 'Clip start cannot be negative.' };
      const targetId = command.targetTrackId ?? track.id;
      const target = findTrack(timeline, targetId);
      if (!target) return { ok: false, message: `Target track not found: ${targetId}` };
      if (track.locked || target.locked) return { ok: false, message: 'Track is locked.' };
      const moved: MediaTimelineClip = { ...clip, startMs: command.startMs };
      const tracks = timeline.tracks.map((t) => {
        if (t.id === track.id && t.id === target.id) {
          return { ...t, clips: t.clips.map((c) => (c.id === clip.id ? moved : c)) };
        }
        if (t.id === track.id) return { ...t, clips: t.clips.filter((c) => c.id !== clip.id) };
        if (t.id === target.id) return { ...t, clips: [...t.clips, moved] };
        return t;
      });
      return {
        ok: true,
        document: withTimeline(doc, { ...timeline, tracks }, now),
        inverse: [{
          type: 'move_clip',
          trackId: targetId,
          clipId: clip.id,
          startMs: clip.startMs,
          targetTrackId: track.id,
        }],
      };
    }
    case 'trim_clip': {
      const track = findTrack(timeline, command.trackId);
      if (!track) return { ok: false, message: `Track not found: ${command.trackId}` };
      const clip = findClip(track, command.clipId);
      if (!clip) return { ok: false, message: `Clip not found: ${command.clipId}` };
      const nextDuration = command.durationMs ?? clip.durationMs;
      const nextStart = command.startMs ?? clip.startMs;
      if (nextDuration <= 0) return { ok: false, message: 'Clip duration must be positive.' };
      if (nextStart < 0) return { ok: false, message: 'Clip start cannot be negative.' };
      const trimmed: MediaTimelineClip = {
        ...clip,
        startMs: nextStart,
        durationMs: nextDuration,
        sourceInMs: command.sourceInMs ?? clip.sourceInMs,
      };
      const tracks = timeline.tracks.map((t) =>
        t.id === track.id ? { ...t, clips: t.clips.map((c) => (c.id === clip.id ? trimmed : c)) } : t);
      return {
        ok: true,
        document: withTimeline(doc, { ...timeline, tracks }, now),
        inverse: [{
          type: 'trim_clip',
          trackId: track.id,
          clipId: clip.id,
          startMs: clip.startMs,
          durationMs: clip.durationMs,
          sourceInMs: clip.sourceInMs,
        }],
      };
    }
    case 'split_clip': {
      const track = findTrack(timeline, command.trackId);
      if (!track) return { ok: false, message: `Track not found: ${command.trackId}` };
      const clip = findClip(track, command.clipId);
      if (!clip) return { ok: false, message: `Clip not found: ${command.clipId}` };
      const offset = command.atTimelineMs - clip.startMs;
      if (offset <= 0 || offset >= clip.durationMs) {
        return { ok: false, message: 'Split point must be inside the clip.' };
      }
      const left: MediaTimelineClip = { ...clip, durationMs: offset };
      const rightId = newMediaProductionId('MCLIP');
      const right: MediaTimelineClip = {
        ...clip,
        id: rightId,
        startMs: clip.startMs + offset,
        durationMs: clip.durationMs - offset,
        sourceInMs: (clip.sourceInMs ?? 0) + offset,
        label: clip.label ? `${clip.label} (2)` : undefined,
      };
      const tracks = timeline.tracks.map((t) =>
        t.id === track.id
          ? { ...t, clips: t.clips.flatMap((c) => (c.id === clip.id ? [left, right] : [c])) }
          : t);
      return {
        ok: true,
        document: withTimeline(doc, { ...timeline, tracks }, now),
        inverse: [
          { type: 'remove_clip', trackId: track.id, clipId: rightId },
          {
            type: 'trim_clip',
            trackId: track.id,
            clipId: clip.id,
            startMs: clip.startMs,
            durationMs: clip.durationMs,
            sourceInMs: clip.sourceInMs,
          },
        ],
      };
    }
    case 'set_volume': {
      const track = findTrack(timeline, command.trackId);
      if (!track) return { ok: false, message: `Track not found: ${command.trackId}` };
      const clip = findClip(track, command.clipId);
      if (!clip) return { ok: false, message: `Clip not found: ${command.clipId}` };
      const volume = Math.max(0, Math.min(2, command.volume));
      const tracks = timeline.tracks.map((t) =>
        t.id === track.id
          ? { ...t, clips: t.clips.map((c) => (c.id === clip.id ? { ...c, volume } : c)) }
          : t);
      return {
        ok: true,
        document: withTimeline(doc, { ...timeline, tracks }, now),
        inverse: [{ type: 'set_volume', trackId: track.id, clipId: clip.id, volume: clip.volume ?? 1 }],
      };
    }
    case 'set_label': {
      const track = findTrack(timeline, command.trackId);
      if (!track) return { ok: false, message: `Track not found: ${command.trackId}` };
      const clip = findClip(track, command.clipId);
      if (!clip) return { ok: false, message: `Clip not found: ${command.clipId}` };
      const tracks = timeline.tracks.map((t) =>
        t.id === track.id
          ? { ...t, clips: t.clips.map((c) => (c.id === clip.id ? { ...c, label: command.label } : c)) }
          : t);
      return {
        ok: true,
        document: withTimeline(doc, { ...timeline, tracks }, now),
        inverse: [{ type: 'set_label', trackId: track.id, clipId: clip.id, label: clip.label ?? '' }],
      };
    }
    case 'set_project_settings': {
      const prev = {
        width: timeline.width,
        height: timeline.height,
        frameRate: timeline.frameRate,
        aspectRatio: timeline.aspectRatio,
      };
      return {
        ok: true,
        document: withTimeline(doc, {
          ...timeline,
          width: command.width ?? timeline.width,
          height: command.height ?? timeline.height,
          frameRate: command.frameRate ?? timeline.frameRate,
          aspectRatio: command.aspectRatio ?? timeline.aspectRatio,
        }, now),
        inverse: [{ type: 'set_project_settings', ...prev }],
      };
    }
    default:
      return { ok: false, message: 'Unknown video edit command.' };
  }
}

export type VideoUndoState = {
  undo: VideoEditCommand[][];
  redo: VideoEditCommand[][];
};

export function emptyUndoState(): VideoUndoState {
  return { undo: [], redo: [] };
}

export function pushUndo(state: VideoUndoState, inverse: VideoEditCommand[]): VideoUndoState {
  return { undo: [...state.undo, inverse], redo: [] };
}

export function applyCommandBatch(
  doc: MediaProductionDocument,
  commands: VideoEditCommand[],
  now = new Date().toISOString(),
): VideoCommandResult {
  let current = doc;
  const inverses: VideoEditCommand[] = [];
  for (const command of commands) {
    const result = applyVideoCommand(current, command, now);
    if (!result.ok) return result;
    current = result.document;
    inverses.push(...result.inverse.reverse());
  }
  return { ok: true, document: current, inverse: inverses.reverse() };
}
