/**
 * Video Studio tools — same timeline commands as the UI.
 * Preparation verbs only; render registers Media Manager assets, never publishes.
 */

export const VIDEO_STUDIO_READ_TOOLS = [
  'listVideoProjects',
  'getVideoProject',
] as const;

export const VIDEO_STUDIO_WRITE_TOOLS = [
  'prepareVideoProject',
  'updateVideoTimeline',
  'moveVideoClip',
  'submitVideoRender',
] as const;

export const VIDEO_STUDIO_TOOL_NAMES = [
  ...VIDEO_STUDIO_READ_TOOLS,
  ...VIDEO_STUDIO_WRITE_TOOLS,
] as const;

export const VIDEO_STUDIO_LOOP_SYSTEM = [
  'Video Studio tools: listVideoProjects, getVideoProject, prepareVideoProject, updateVideoTimeline, moveVideoClip, submitVideoRender.',
  'Human UI and agents edit the same MediaProductionDocument timeline. Use updateVideoTimeline with a typed command: add_clip, trim_clip, split_clip, remove_clip, add_track, set_volume, set_project_settings.',
  'moveVideoClip: {"tool":"moveVideoClip","documentId":"...","trackId":"...","clipId":"...","startMs":1200}.',
  'submitVideoRender requires FFmpeg; it registers an MP4 in Media Manager — not publication. Shorts/TikTok generation and live uploads are later milestones.',
].join(' ');

export type VideoStudioToolResult = { ok: boolean; output: unknown };

export type VideoStudioToolView = {
  listProjects: (input: { limit?: number }) => Array<Record<string, unknown>>;
  getProject: (documentId: string) => Record<string, unknown> | null;
  prepareProject: (input: Record<string, unknown>, actor: { employeeId: string }) => Record<string, unknown>;
  updateTimeline: (documentId: string, command: Record<string, unknown>) => Record<string, unknown>;
  moveClip: (input: Record<string, unknown>) => Record<string, unknown>;
  submitRender: (documentId: string) => Promise<Record<string, unknown>>;
};

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export async function executeVideoStudioTool(
  view: VideoStudioToolView,
  request: Record<string, unknown>,
  options: { actorEmployeeId: string; allowWrites?: boolean },
): Promise<VideoStudioToolResult> {
  const tool = str(request.tool);
  if ((VIDEO_STUDIO_WRITE_TOOLS as readonly string[]).includes(tool) && options.allowWrites === false) {
    return { ok: false, output: { message: 'Write tools are not available for this actor.' } };
  }
  const actor = { employeeId: options.actorEmployeeId };
  switch (tool) {
    case 'listVideoProjects':
      return { ok: true, output: { documents: view.listProjects({ limit: Number(request.limit) || 20 }) } };
    case 'getVideoProject': {
      const documentId = str(request.documentId);
      if (!documentId) return { ok: false, output: { message: 'getVideoProject needs documentId.' } };
      const doc = view.getProject(documentId);
      return doc ? { ok: true, output: { document: doc } } : { ok: false, output: { message: `Not found: ${documentId}` } };
    }
    case 'prepareVideoProject':
      return { ok: true, output: view.prepareProject(request, actor) };
    case 'updateVideoTimeline': {
      const documentId = str(request.documentId);
      if (!documentId) return { ok: false, output: { message: 'updateVideoTimeline needs documentId.' } };
      const command = (request.command && typeof request.command === 'object'
        ? request.command
        : request) as Record<string, unknown>;
      return { ok: true, output: view.updateTimeline(documentId, command) };
    }
    case 'moveVideoClip': {
      return { ok: true, output: view.moveClip(request) };
    }
    case 'submitVideoRender': {
      const documentId = str(request.documentId);
      if (!documentId) return { ok: false, output: { message: 'submitVideoRender needs documentId.' } };
      const result = await view.submitRender(documentId);
      return { ok: result.ok === true, output: result };
    }
    default:
      return { ok: false, output: { message: `Unknown Video Studio tool: ${tool}` } };
  }
}
