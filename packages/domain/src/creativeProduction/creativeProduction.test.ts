import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  addApprovedExport,
  advanceProjectStage,
  componentsNeedingRevision,
  createMediaProject,
  markComponentsNeedsRevision,
} from './projects.js';
import { getProject, readCreativeStore, upsertProject, writeCreativeStore } from './records.js';
import { resolveMediaCapabilityReadiness, unavailableMediaCapabilities } from './capabilities.js';
import { mediaExportHitlActionType, mediaExportMaterial, mediaProjectWorkRequest } from './contracts.js';
import { projectAssetRelativePath, resolveMediaPath } from './pathSafety.js';
import { getMediaProjectTemplate } from './templates.js';

describe('creative production media projects', () => {
  it('creates a promotional video project with template slots', () => {
    const project = createMediaProject({
      title: 'Functional Agency explainer',
      templateId: 'promotional-video',
      brief: {
        objective: 'Introduce Functional Agency',
        audience: 'partners',
        mediaType: 'video',
        deliverables: ['90s horizontal', '30s vertical'],
      },
      now: '2026-01-01T00:00:00.000Z',
    });
    expect(project.templateId).toBe('promotional-video');
    expect(project.stage).toBe('brief');
    expect(project.components.some((item) => item.slot === 'narration')).toBe(true);
    expect(project.skippedStages).not.toContain('production');
    expect(getMediaProjectTemplate('promotional-video')?.title).toMatch(/Promotional/);
  });

  it('persists projects in the creative-production registry', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-creative-'));
    const project = createMediaProject({
      title: 'Cover',
      templateId: 'book-cover',
      brief: { objective: 'Cover', audience: 'readers', mediaType: 'image', deliverables: ['cover'] },
    });
    let store = readCreativeStore(root);
    store = upsertProject(store, project, project.updatedAt);
    writeCreativeStore(root, store);
    const loaded = readCreativeStore(root);
    expect(getProject(loaded, project.id)?.title).toBe('Cover');
    expect(fs.existsSync(path.join(root, 'workforce', 'creative-production', 'registry.json'))).toBe(true);
  });

  it('protects approved exports when superseding', () => {
    let project = createMediaProject({
      title: 'Promo',
      templateId: 'social-media-graphic',
      brief: { objective: 'Post', audience: 'community', mediaType: 'image', deliverables: ['png'] },
    });
    project = addApprovedExport(project, {
      title: 'Final PNG',
      kind: 'export',
      relativePath: 'media/projects/x/final.png',
      checksumSha256: 'aaa',
    });
    const firstId = project.assets[0]!.id;
    project = addApprovedExport(project, {
      title: 'Final PNG',
      kind: 'export',
      relativePath: 'media/projects/x/final-v2.png',
      checksumSha256: 'bbb',
      supersedesAssetId: firstId,
    });
    expect(project.assets).toHaveLength(2);
    expect(project.assets[0]!.approvedExport).toBe(true);
    expect(project.assets[1]!.version).toBe(2);
    expect(project.assets[1]!.parentAssetId).toBe(firstId);
  });

  it('marks only affected components for language revision', () => {
    let project = createMediaProject({
      title: 'Explainer',
      templateId: 'explainer-video',
      brief: { objective: 'Explain', audience: 'public', mediaType: 'video', deliverables: ['mp4'] },
    });
    project = {
      ...project,
      components: project.components.map((component) => (
        ['script', 'narration', 'subtitles', 'visuals', 'export'].includes(component.slot)
          ? { ...component, status: 'ready' as const }
          : component
      )),
      stage: 'delivered',
      deliveredAt: '2026-01-02T00:00:00.000Z',
    };
    const slots = componentsNeedingRevision(project, { language: 'fr' });
    expect(slots).toEqual(expect.arrayContaining(['narration', 'subtitles', 'export']));
    expect(slots).not.toContain('script');
    project = markComponentsNeedsRevision(project, slots);
    expect(project.stage).toBe('production');
    expect(project.components.find((item) => item.slot === 'narration')?.status).toBe('needs_revision');
    expect(project.components.find((item) => item.slot === 'visuals')?.status).toBe('ready');
  });

  it('never invents media capability readiness', () => {
    expect(unavailableMediaCapabilities().every((item) => item.ready === false)).toBe(true);
    const readiness = resolveMediaCapabilityReadiness([
      {
        adapterId: 'ffmpeg',
        readyCapabilities: ['ffmpeg_processing', 'video_compositing'],
        unavailable: [{ capabilityId: 'text_to_video', reason: 'Not a generative adapter' }],
        localPreferred: true,
      },
    ]);
    expect(readiness.find((item) => item.capabilityId === 'ffmpeg_processing')?.ready).toBe(true);
    expect(readiness.find((item) => item.capabilityId === 'text_to_image')?.ready).toBe(false);
  });

  it('rejects path traversal and builds project asset paths', () => {
    const root = 'F:\\libs\\demo';
    expect(resolveMediaPath(root, '../secrets.txt').ok).toBe(false);
    expect(resolveMediaPath(root, 'media/projects/a/out.mp4').ok).toBe(true);
    expect(projectAssetRelativePath('MPROJ_1', 'out.mp4')).toBe('media/projects/MPROJ_1/out.mp4');
  });

  it('builds work request and HITL material without publishing', () => {
    const project = createMediaProject({
      title: 'Trailer',
      templateId: 'promotional-video',
      brief: { objective: 'Launch', audience: 'players', mediaType: 'video', deliverables: ['trailer'] },
    });
    expect(mediaProjectWorkRequest(project)).toContain('Creative production');
    const withExport = addApprovedExport(advanceProjectStage(project, 'delivered'), {
      title: 'Trailer MP4',
      kind: 'export',
      checksumSha256: 'abc',
      relativePath: 'media/projects/t/trailer.mp4',
    });
    const material = mediaExportMaterial({
      project: withExport,
      exportAsset: withExport.assets[0]!,
      destination: 'social youtube',
    });
    expect(material.checksumSha256).toBe('abc');
    expect(mediaExportHitlActionType(material.destination)).toBe('public_post');
  });
});
