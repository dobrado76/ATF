import { describe, expect, it } from 'vitest';
import { executeMediaTool, MEDIA_TOOL_NAMES, type MediaToolView } from './mediaTools.js';

function view(overrides: Partial<MediaToolView> = {}): MediaToolView {
  return {
    listJobs: () => [{ id: 'MJOB_1', status: 'completed' }],
    getJob: (id) => (id === 'MJOB_1' ? { id, status: 'completed' } : null),
    listAssets: () => [{ id: 'MASSET_1', kind: 'image' }],
    getAsset: (id) => (id === 'MASSET_1' ? { id, kind: 'image' } : null),
    submitImage: async () => ({ ok: true, job: { id: 'MJOB_2' }, assets: [{ id: 'MASSET_2' }] }),
    prepareMeetingNotes: () => ({ ok: true, meeting: { id: 'MMTG_1', status: 'recording' } }),
    submitMeetingImport: () => ({ ok: true, meeting: { id: 'MMTG_2', status: 'imported' } }),
    getMeeting: (id) => (id === 'MMTG_1' ? { id, status: 'recording' } : null),
    listMeetings: () => [{ id: 'MMTG_1' }],
    submitSpeech: async () => ({ ok: false, message: 'TTS not ready' }),
    submitTranscript: async () => ({ ok: false, message: 'STT not ready' }),
    extractWebPageImages: async ({ url }) => ({
      ok: true,
      url,
      finalUrl: url,
      images: [{ url: 'https://cdn.example.com/hero.png', alt: 'Hero' }],
    }),
    importWebImage: async (input) => ({
      ok: true,
      assetId: 'MMA_WEB_1',
      relativePath: 'media/imports/MMA_WEB_1.png',
      title: input.title ?? 'Hero',
      mimeType: 'image/png',
      sizeBytes: 1024,
      sourceUrl: input.imageUrl,
    }),
    ...overrides,
  };
}

describe('media tools', () => {
  it('exposes only preparation verbs', () => {
    for (const name of MEDIA_TOOL_NAMES) {
      expect(/^(list|get|submit|prepare|search|extract|import)/.test(name)).toBe(true);
      expect(/publish|send|approve|delete|deploy/i.test(name)).toBe(false);
    }
  });

  it('submits an image for any authorised employee', async () => {
    const result = await executeMediaTool(view(), { tool: 'submitMediaImage', prompt: 'Blog illustration' }, { actorEmployeeId: 'emp_1' });
    expect(result.ok).toBe(true);
  });

  it('blocks write tools for advisors', async () => {
    const result = await executeMediaTool(view(), { tool: 'submitMediaImage', prompt: 'x' }, { actorEmployeeId: 'adv', allowWrites: false });
    expect(result.ok).toBe(false);
  });

  it('allows extractWebPageImages for read-only advisors and gates importWebImage behind allowWrites', async () => {
    const readRes = await executeMediaTool(
      view(),
      { tool: 'extractWebPageImages', url: 'https://example.com/gallery', maxImages: 5 },
      { actorEmployeeId: 'adv', allowWrites: false },
    );
    expect(readRes.ok).toBe(true);
    expect((readRes.output as { images?: unknown[] }).images).toHaveLength(1);

    const blockedImport = await executeMediaTool(
      view(),
      { tool: 'importWebImage', imageUrl: 'https://cdn.example.com/hero.png' },
      { actorEmployeeId: 'adv', allowWrites: false },
    );
    expect(blockedImport.ok).toBe(false);

    const allowedImport = await executeMediaTool(
      view(),
      {
        tool: 'importWebImage',
        imageUrl: 'https://cdn.example.com/hero.png',
        pageUrl: 'https://example.com/gallery',
        title: 'Gallery Hero',
        tags: ['hero'],
      },
      { actorEmployeeId: 'emp_1', allowWrites: true },
    );
    expect(allowedImport.ok).toBe(true);
    expect((allowedImport.output as { assetId?: string }).assetId).toBe('MMA_WEB_1');
  });

  it('prepares meeting notes without opening a microphone', async () => {
    const result = await executeMediaTool(view(), { tool: 'prepareMeetingNotes', title: 'Standup' }, { actorEmployeeId: 'cos' });
    expect(result.ok).toBe(true);
  });
});
