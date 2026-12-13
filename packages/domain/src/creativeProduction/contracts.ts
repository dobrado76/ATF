import type { HitlActionAuthorisation } from '../hitl/types.js';
import type { MediaAssetRef, MediaProject } from './types.js';

/**
 * Cross-system contracts for Creative Production.
 * Work Engine owns execution; HITL owns outbound approval; Marketing/Research own their records.
 * Creative Production maps foreign ids and builds approval material — it never publishes.
 */

export function mediaProjectWorkRequest(project: MediaProject): string {
  const deliverables = project.brief.deliverables.join('; ');
  return [
    `Creative production: ${project.title}`,
    `Objective: ${project.brief.objective}`,
    `Audience: ${project.brief.audience}`,
    `Media type: ${project.brief.mediaType}`,
    `Deliverables: ${deliverables}`,
    project.templateId ? `Template: ${project.templateId}` : '',
  ].filter(Boolean).join('\n');
}

/** Exact payload a human approves before external distribution. */
export function mediaExportMaterial(input: {
  project: MediaProject;
  exportAsset: MediaAssetRef;
  destination: string;
  channel?: string;
}): {
  projectId: string;
  assetId: string;
  checksumSha256?: string;
  relativePath?: string;
  destination: string;
  channel?: string;
  title: string;
  version?: number;
} {
  return {
    projectId: input.project.id,
    assetId: input.exportAsset.id,
    checksumSha256: input.exportAsset.checksumSha256,
    relativePath: input.exportAsset.relativePath,
    destination: input.destination,
    channel: input.channel,
    title: input.exportAsset.title,
    version: input.exportAsset.version,
  };
}

export function mediaExportHitlActionType(
  destination: string,
): HitlActionAuthorisation['actionType'] {
  const lower = destination.toLowerCase();
  if (lower.includes('newsletter')) return 'newsletter_send';
  if (lower.includes('blog') || lower.includes('article')) return 'blog_publish';
  if (lower.includes('social') || lower.includes('post')) return 'public_post';
  if (lower.includes('promo') || lower.includes('outreach')) return 'promotional_outreach';
  return 'external_disclosure';
}

export function researchFindingMediaRequest(input: {
  findingTitle: string;
  findingSummary: string;
  desiredOutputs: string[];
}): string {
  return [
    'Produce explanatory media for a research finding.',
    `Finding: ${input.findingTitle}`,
    input.findingSummary,
    `Outputs: ${input.desiredOutputs.join(', ')}`,
  ].join('\n');
}
