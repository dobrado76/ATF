import { describe, expect, it } from 'vitest';
import { markdownIncludesImage, resolvePreviewImageUrl } from './previewCover';

const cover = 'https://meaningfulness.com.au/meaningfulness/journal/media/abc123.jpg';

describe('featured image in the article preview', () => {
  it('treats a markdown image and an html image as already shown', () => {
    expect(markdownIncludesImage(`Hello\n\n![Cover](${cover})\n`, cover)).toBe(true);
    expect(markdownIncludesImage(`<p><img alt="Cover" src="${cover}"></p>`, cover)).toBe(true);
    expect(markdownIncludesImage(`![](<${cover}>)\n`, cover)).toBe(true);
  });

  it('still leads with the featured image when the body only links to it or shows a different picture', () => {
    expect(markdownIncludesImage(`[see the picture](${cover})`, cover)).toBe(false);
    expect(markdownIncludesImage('![Other](https://example.com/other.jpg)', cover)).toBe(false);
    expect(markdownIncludesImage('The article starts with words.', cover)).toBe(false);
    expect(markdownIncludesImage('![Same file](https://cdn.example/media/abc123.jpg)', cover)).toBe(true);
  });

  it('resolves a site path against the blog public address and leaves absolute URLs alone', () => {
    const path = '/stratum-echo/blog/media/da4704a76c94f91ae42cc5080e85d18b7101048609448f8cfc39f399956e5d64.webp';
    expect(resolvePreviewImageUrl(path, 'https://caldwelllegacy.com/')).toBe(`https://caldwelllegacy.com${path}`);
    expect(resolvePreviewImageUrl('stratum-echo/blog/media/cover.webp', 'https://caldwelllegacy.com')).toBe('https://caldwelllegacy.com/stratum-echo/blog/media/cover.webp');
    expect(resolvePreviewImageUrl(cover, 'https://caldwelllegacy.com')).toBe(cover);
    expect(resolvePreviewImageUrl(path, '')).toBe(path);
    expect(markdownIncludesImage(`![Cover](${path})`, `https://caldwelllegacy.com${path}`)).toBe(true);
  });
});
