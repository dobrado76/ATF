import { describe, expect, it } from 'vitest';
import { applyChannelGuideline, guidelineForChannel } from './channelGuidelines.js';

describe('channel guidelines', () => {
  it('keeps the permalink on a LinkedIn variant', () => {
    expect(guidelineForChannel('linkedin')?.audience).toMatch(/Professional/);
    expect(applyChannelGuideline('linkedin', 'A contribution.', 'https://example.com/p')).toContain('https://example.com/p');
  });
});
