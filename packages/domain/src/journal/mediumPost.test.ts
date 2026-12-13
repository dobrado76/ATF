import { describe, expect, it } from 'vitest';
import { buildMediumDraft, mediumStoryFromUrl } from './mediumPost.js';

describe('Medium draft body', () => {
  it('keeps the title in the markdown and limits tags', () => {
    const body = buildMediumDraft({
      title: 'Agency',
      markdown: 'The body.',
      canonicalUrl: 'https://example.com/blog/f/agency',
      tags: ['Notes', 'Guides', 'Updates from the sample library', 'Notes', ''],
    });
    expect(body.publishStatus).toBe('draft');
    expect(body.content.startsWith('# Agency\n\nThe body.')).toBe(true);
    expect(body.canonicalUrl).toBe('https://example.com/blog/f/agency');
    expect(body.tags).toEqual(['Notes', 'Guides', 'Updates from the sample l']);
  });

  it('accepts a Medium story URL and rejects the import page', () => {
    expect(mediumStoryFromUrl('https://medium.com/@example/agency-abc123?source=user')).toEqual({
      postId: 'agency-abc123',
      url: 'https://medium.com/@example/agency-abc123',
    });
    expect(mediumStoryFromUrl('https://medium.com/p/import')).toBeNull();
    expect(mediumStoryFromUrl('https://example.com/post')).toBeNull();
  });

  it('does not repeat a heading that is already the title', () => {
    const body = buildMediumDraft({ title: 'Agency', markdown: '# Agency\n\nAlready titled.' });
    expect(body.content).toBe('# Agency\n\nAlready titled.');
  });
});
