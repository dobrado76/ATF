import {
  advanceProjectStage,
  componentsNeedingRevision,
  createMediaProject,
  getProject,
  markComponentsNeedsRevision,
  MEDIA_PROJECT_TEMPLATES,
  mediaProjectWorkRequest,
  readCreativeStore,
  resolveMediaCapabilityReadiness,
  unavailableMediaCapabilities,
  upsertProject,
  writeCreativeStore,
  type CreativeBrief,
  type MediaProject,
  type MediaProjectStage,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { workEngineService } from './workEngineService.js';
import { probeFfmpeg } from './mediaAdapters/ffmpegProbe.js';
import { probeOpenAiImages } from './mediaAdapters/openaiImagesProbe.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function save(root: string, project: MediaProject, now: string): MediaProject {
  writeCreativeStore(root, upsertProject(readCreativeStore(root, now), project, now));
  return getProject(readCreativeStore(root, now), project.id)!;
}

export const creativeProductionService = {
  list(): Result<{ projects: MediaProject[] }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    return { ok: true, projects: readCreativeStore(root).projects };
  },

  get(projectId: string): Result<{ project: MediaProject }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const project = getProject(readCreativeStore(root), projectId);
    if (!project) return { ok: false, message: 'Media Project not found.' };
    return { ok: true, project };
  },

  templates(): Result<{ templates: typeof MEDIA_PROJECT_TEMPLATES }> {
    return { ok: true, templates: MEDIA_PROJECT_TEMPLATES };
  },

  capabilities(): Result<{ readiness: ReturnType<typeof resolveMediaCapabilityReadiness> }> {
    try {
      const probes = [probeFfmpeg(), probeOpenAiImages()];
      return { ok: true, readiness: resolveMediaCapabilityReadiness(probes) };
    } catch {
      return { ok: true, readiness: unavailableMediaCapabilities('Capability probe failed') };
    }
  },

  async create(input: {
    title: string;
    brief: CreativeBrief;
    templateId?: string;
    submitWork?: boolean;
  }): Promise<Result<{ project: MediaProject; workSpecId?: string }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let project = createMediaProject({
      title: input.title,
      brief: input.brief,
      templateId: input.templateId,
      now,
    });
    let workSpecId: string | undefined;
    if (input.submitWork) {
      const submitted = await workEngineService.submit({
        request: mediaProjectWorkRequest(project),
        policy: 'supervised',
        start: false,
      });
      if (submitted.ok) {
        workSpecId = submitted.spec.id;
        project = { ...project, workSpecId };
      }
    }
    project = save(root, project, now);
    return { ok: true, project, workSpecId };
  },

  advance(input: { projectId: string; stage: MediaProjectStage }): Result<{ project: MediaProject }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const existing = getProject(readCreativeStore(root), input.projectId);
    if (!existing) return { ok: false, message: 'Media Project not found.' };
    const now = new Date().toISOString();
    return { ok: true, project: save(root, advanceProjectStage(existing, input.stage, now), now) };
  },

  revise(input: {
    projectId: string;
    language?: string;
    aspectRatio?: string;
    slots?: string[];
  }): Result<{ project: MediaProject; slots: string[] }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const existing = getProject(readCreativeStore(root), input.projectId);
    if (!existing) return { ok: false, message: 'Media Project not found.' };
    const slots = componentsNeedingRevision(existing, {
      language: input.language,
      aspectRatio: input.aspectRatio,
      slots: input.slots,
    });
    const now = new Date().toISOString();
    const project = save(root, markComponentsNeedsRevision(existing, slots, now), now);
    return { ok: true, project, slots };
  },
};
