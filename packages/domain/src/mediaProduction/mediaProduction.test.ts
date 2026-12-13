import { describe, expect, it } from 'vitest';
import { productionDocumentFromNotebookLm } from './fromNotebookLm.js';
import {
  approvalStillValid,
  assertExplicitVisibility,
  assertPrivateBeforePublic,
  hitlActionForVisibility,
} from './governance.js';
import { assertLifecycleLayer, describeMultimediaLifecycle } from './lifecycle.js';
import { capabilityForPlatform, MEDIA_PLATFORM_CAPABILITIES } from './platformCapabilities.js';
import {
  attachRecordsToPackage,
  createPublicationPackage,
  createPublicationRecordsForPackage,
  validatePublicationPackage,
} from './publicationPackage.js';
import { validateTimeline } from './timeline.js';

describe('lifecycle layers', () => {
  it('refuses treating an asset as a publication record', () => {
    expect(assertLifecycleLayer({ id: 'MMA_1', layer: 'asset' }, 'publication_record').ok).toBe(false);
    expect(assertLifecycleLayer({ id: 'PUBREC_1', layer: 'publication_record' }, 'publication_record').ok).toBe(true);
    expect(describeMultimediaLifecycle()).toMatch(/Publication record/);
  });
});

describe('platform honesty', () => {
  it('documents YouTube API and Spotify video assisted paths', () => {
    expect(MEDIA_PLATFORM_CAPABILITIES.some((row) => row.platform === 'youtube')).toBe(true);
    expect(capabilityForPlatform('youtube', {}).connectorMode).toBe('manual_assisted');
    expect(capabilityForPlatform('youtube', { youtubeConfigured: true }).connectorMode).toBe('api');
    expect(capabilityForPlatform('spotify_video', { spotifyPartnerConfigured: true }).connectorMode).toBe('manual_assisted');
    expect(capabilityForPlatform('spotify_video', {}).notes.toLowerCase()).toMatch(/assisted|partner|creators/);
  });
});

describe('governance', () => {
  it('requires explicit visibility and separates private upload from public publish', () => {
    expect(assertExplicitVisibility(undefined).ok).toBe(false);
    expect(assertExplicitVisibility('private').ok).toBe(true);
    expect(hitlActionForVisibility('private')).toBe('external_disclosure');
    expect(hitlActionForVisibility('public')).toBe('public_post');
    expect(assertPrivateBeforePublic('private', 'public').ok).toBe(false);
    expect(assertPrivateBeforePublic('private', 'unlisted').ok).toBe(true);

    const approved = {
      packageId: 'PUBPKG_1',
      platform: 'youtube',
      mediaAssetId: 'MMA_1',
      mediaContentHash: 'abc',
      visibility: 'private' as const,
      title: 'Episode',
    };
    expect(approvalStillValid(approved, { ...approved, visibility: 'public' }).ok).toBe(false);
    expect(approvalStillValid(approved, approved).ok).toBe(true);
  });
});

describe('publication packages and timeline bridge', () => {
  it('builds multi-platform package with explicit privacy and records', () => {
    const { package: pkg, warnings } = createPublicationPackage({
      libraryId: 'lib',
      title: 'Quality report outreach',
      mediaAssetId: 'MMA_video',
      mediaContentHash: 'hash1',
      shared: { title: 'October quality explainer', language: 'en' },
      platforms: ['youtube', 'spotify_video', 'podcast_rss'],
      defaultVisibility: 'private',
    });
    expect(warnings.join(' ')).not.toMatch(/Refusing upload without/);
    const records = createPublicationRecordsForPackage(pkg, { youtubeConfigured: true });
    expect(records).toHaveLength(3);
    expect(records.find((r) => r.platform === 'youtube')?.connectorMode).toBe('api');
    expect(records.find((r) => r.platform === 'spotify_video')?.status).toBe('awaiting_user_action');
    const next = attachRecordsToPackage(pkg, records);
    const validated = validatePublicationPackage(next, { youtubeConfigured: true });
    expect(validated.ok).toBe(true);
    expect(validated.requiredHitlActions.some((a) => a.actionType === 'external_disclosure')).toBe(true);
  });

  it('seeds a NotebookLM podcast into a production timeline without inventing renders', () => {
    const doc = productionDocumentFromNotebookLm({
      libraryId: 'lib',
      mediaProjectId: 'MPROJ_1',
      notebookLmPackageId: 'NLPKG_1',
      title: 'Podcast video assembly',
      audioAssetId: 'MMA_audio',
      audioDurationMs: 600_000,
      imageAssetIds: ['MMA_still_1'],
    });
    expect(doc.renderAssetIds).toEqual([]);
    expect(validateTimeline(doc.timeline)).toEqual([]);
    expect(doc.timeline.tracks.some((t) => t.kind === 'audio')).toBe(true);
    expect(doc.notebookLmPackageId).toBe('NLPKG_1');
  });
});
