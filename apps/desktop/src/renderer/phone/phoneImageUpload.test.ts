import { describe, expect, it } from 'vitest';
import { isHeic, looksLikeCompressibleImage, preparePhoneUpload } from './phoneImageUpload';

describe('preparePhoneUpload', () => {
  it('refuses HEIC with a clear phone message', async () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'IMG_001.HEIC', { type: 'image/heic' });
    await expect(preparePhoneUpload(file)).rejects.toThrow(
      'HEIC photos are not supported on phone Attach yet. Convert to JPG in Gallery, or take a screenshot and tap Paste.',
    );
  });

  it('refuses HEIF by extension even with empty MIME', async () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'IMG_002.heif', { type: '' });
    await expect(preparePhoneUpload(file)).rejects.toThrow(/HEIC/i);
  });

  it('treats Android empty-MIME JPEGs as compressible images', () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'Camera_001.jpg', { type: '' });
    expect(isHeic(file)).toBe(false);
    expect(looksLikeCompressibleImage(file)).toBe(true);
  });

  it('treats octet-stream PNGs as compressible images', () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'shot.PNG', { type: 'application/octet-stream' });
    expect(looksLikeCompressibleImage(file)).toBe(true);
  });

  it('does not treat PDFs as images', () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'brief.pdf', { type: '' });
    expect(looksLikeCompressibleImage(file)).toBe(false);
  });
});
