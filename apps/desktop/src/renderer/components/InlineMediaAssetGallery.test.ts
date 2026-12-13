import { describe, expect, it } from 'vitest';
import { extractMediaAssetRefs } from './InlineMediaAssetGallery';

describe('extractMediaAssetRefs', () => {
  it('extracts MMA_*, MASSET_*, media-asset:*, and media/.../*.png refs', () => {
    const refs = extractMediaAssetRefs({
      outputRefs: [
        'MMA_01abc123',
        'media-asset:MASSET_ragdoll01',
        'media/jobs/MJOB_cat_1.png',
        'media/projects/jobs/hero_banner.webp',
      ],
    });
    expect(refs.map((r) => r.lookupKey)).toEqual([
      'MMA_01abc123',
      'MASSET_ragdoll01',
      'media/jobs/MJOB_cat_1.png',
      'media/projects/jobs/hero_banner.webp',
    ]);
  });

  it('extracts media refs from assistant message text and evidence notes', () => {
    const refs = extractMediaAssetRefs({
      text: 'Generated Glyph’s ragdoll cat portrait at media/jobs/ragdoll_cat.png (MMA_cat99).',
      evidence: [
        { kind: 'artifact', ref: 'media/projects/jobs/cat_thumb.jpg', note: 'Asset MASSET_thumb1' },
      ],
    });
    expect(refs.map((r) => r.lookupKey)).toContain('MMA_cat99');
    expect(refs.map((r) => r.lookupKey)).toContain('MASSET_thumb1');
    expect(refs.map((r) => r.lookupKey)).toContain('media/jobs/ragdoll_cat.png');
    expect(refs.map((r) => r.lookupKey)).toContain('media/projects/jobs/cat_thumb.jpg');
  });

  it('deduplicates structured detail.mediaAssets against overlapping text/outputRefs', () => {
    const detail = JSON.stringify({
      kind: 'answer',
      mediaAssets: [
        {
          assetId: 'MASSET_deadbeef',
          mediaManagerAssetId: 'MMA_MASSET_deadbeef',
          relativePath: 'media/projects/jobs/MJOB_1.png',
          title: 'Ragdoll Cat',
          model: 'gpt-image-1',
        },
      ],
    });
    const refs = extractMediaAssetRefs({
      detail,
      text: 'Saved media/projects/jobs/MJOB_1.png (media-asset:MASSET_deadbeef, MMA_MASSET_deadbeef)',
      outputRefs: ['media/projects/jobs/MJOB_1.png', 'media-asset:MASSET_deadbeef', 'MMA_MASSET_deadbeef'],
    });
    expect(refs).toHaveLength(1);
    expect(refs[0]).toMatchObject({
      lookupKey: 'MMA_MASSET_deadbeef',
      title: 'Ragdoll Cat',
      model: 'gpt-image-1',
      relativePath: 'media/projects/jobs/MJOB_1.png',
    });
  });

  it('deduplicates MMA_MASSET_* with MASSET_* and media-asset:MASSET_*', () => {
    const refs = extractMediaAssetRefs({
      outputRefs: ['MMA_MASSET_abc123', 'media-asset:MASSET_abc123', 'MASSET_abc123'],
    });
    expect(refs).toHaveLength(1);
    expect(refs[0]?.lookupKey).toBe('MMA_MASSET_abc123');
  });

  it('supports video and audio media paths and ignores non-media refs', () => {
    const refs = extractMediaAssetRefs({
      outputRefs: [
        'assignment-result:TASK-1',
        'wiki-proposal:wprop_123',
        'media/projects/clip.mp4',
        'media/projects/voiceover.mp3',
      ],
    });
    expect(refs.map((r) => r.lookupKey)).toEqual([
      'media/projects/clip.mp4',
      'media/projects/voiceover.mp3',
    ]);
  });
});
