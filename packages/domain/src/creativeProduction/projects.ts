import { getMediaProjectTemplate } from './templates.js';
import {
  newCreativeId,
  type CreativeBrief,
  type MediaAssetRef,
  type MediaProject,
  type MediaProjectStage,
} from './types.js';

const STAGE_ORDER: MediaProjectStage[] = [
  'brief',
  'research',
  'pre_production',
  'production',
  'post_production',
  'quality_review',
  'human_approval',
  'delivered',
];

export function createMediaProject(input: {
  title: string;
  brief: CreativeBrief;
  templateId?: string;
  workSpecId?: string;
  requestingUnitId?: string;
  researchCampaignId?: string;
  now?: string;
}): MediaProject {
  const now = input.now ?? new Date().toISOString();
  const template = input.templateId ? getMediaProjectTemplate(input.templateId) : undefined;
  const stages = template?.defaultStages ?? ['brief', 'production', 'quality_review', 'delivered'];
  const skipped = STAGE_ORDER.filter((stage) => stage !== 'abandoned' && !stages.includes(stage));
  return {
    id: newCreativeId('MPROJ'),
    title: input.title.trim() || 'Untitled media project',
    templateId: template?.id,
    stage: 'brief',
    brief: {
      ...input.brief,
      mediaType: input.brief.mediaType || template?.defaultMediaType || 'mixed',
      deliverables: input.brief.deliverables.length ? input.brief.deliverables : ['Primary deliverable'],
    },
    components: (template?.componentSlots ?? [
      { slot: 'brief', title: 'Creative brief' },
      { slot: 'export', title: 'Export' },
    ]).map((slot) => ({
      id: newCreativeId('MCOMP'),
      slot: slot.slot,
      title: slot.title,
      status: slot.slot === 'brief' ? 'ready' as const : 'empty' as const,
      assetIds: [],
      requiredCapability: slot.requiredCapability,
    })),
    assets: [],
    exportProfiles: [],
    reviews: [],
    workSpecId: input.workSpecId,
    requestingUnitId: input.requestingUnitId,
    researchCampaignId: input.researchCampaignId,
    skippedStages: skipped,
    createdAt: now,
    updatedAt: now,
  };
}

export function advanceProjectStage(
  project: MediaProject,
  next: MediaProjectStage,
  now = new Date().toISOString(),
): MediaProject {
  if (next === 'abandoned') {
    return { ...project, stage: 'abandoned', updatedAt: now };
  }
  if (project.stage === 'delivered' && next !== 'brief') {
    // Reopen for revision: return to requested stage without wiping assets.
    return { ...project, stage: next, updatedAt: now, deliveredAt: undefined };
  }
  const from = STAGE_ORDER.indexOf(project.stage === 'abandoned' ? 'brief' : project.stage);
  const to = STAGE_ORDER.indexOf(next);
  if (to < 0) return project;
  if (project.stage !== 'abandoned' && to < from && next !== 'brief') {
    return { ...project, stage: next, updatedAt: now };
  }
  return {
    ...project,
    stage: next,
    updatedAt: now,
    deliveredAt: next === 'delivered' ? now : project.deliveredAt,
  };
}

export function addAsset(
  project: MediaProject,
  asset: Omit<MediaAssetRef, 'id' | 'createdAt'> & { id?: string; createdAt?: string },
  now = new Date().toISOString(),
): MediaProject {
  const row: MediaAssetRef = {
    ...asset,
    id: asset.id ?? newCreativeId('MASSET'),
    createdAt: asset.createdAt ?? now,
    version: asset.version ?? 1,
  };
  return { ...project, assets: [...project.assets, row], updatedAt: now };
}

/** Creating a new approved export never overwrites a prior approved version. */
export function addApprovedExport(
  project: MediaProject,
  asset: Omit<MediaAssetRef, 'id' | 'createdAt' | 'approvedExport' | 'version'> & {
    supersedesAssetId?: string;
  },
  now = new Date().toISOString(),
): MediaProject {
  const priorVersions = project.assets.filter(
    (item) => item.approvedExport && item.kind === (asset.kind ?? 'export') && item.title === asset.title,
  );
  const version = Math.max(0, ...priorVersions.map((item) => item.version ?? 1)) + 1;
  return addAsset(project, {
    ...asset,
    kind: asset.kind ?? 'export',
    approvedExport: true,
    version,
    parentAssetId: asset.supersedesAssetId ?? priorVersions[0]?.id,
  }, now);
}

export function componentsNeedingRevision(
  project: MediaProject,
  change: { language?: string; aspectRatio?: string; slots?: string[] },
): string[] {
  const slots = new Set(change.slots ?? []);
  if (change.language) {
    slots.add('narration');
    slots.add('subtitles');
    slots.add('translation');
    slots.add('export');
  }
  if (change.aspectRatio) {
    slots.add('timeline');
    slots.add('export');
    slots.add('visuals');
  }
  return project.components
    .filter((component) => slots.has(component.slot) && component.status !== 'empty')
    .map((component) => component.slot);
}

export function markComponentsNeedsRevision(
  project: MediaProject,
  slots: string[],
  now = new Date().toISOString(),
): MediaProject {
  const set = new Set(slots);
  return {
    ...project,
    components: project.components.map((component) => (
      set.has(component.slot) && component.status !== 'empty'
        ? { ...component, status: 'needs_revision' as const }
        : component
    )),
    stage: project.stage === 'delivered' ? 'production' : project.stage,
    updatedAt: now,
    deliveredAt: undefined,
  };
}
