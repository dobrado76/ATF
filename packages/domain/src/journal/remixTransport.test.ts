import { describe, expect, it } from 'vitest';
import { remixBufferMapping, remixTargetTransport } from './remixTransport.js';

describe('remix channel transport', () => {
  it('sends Substack and Facebook through Buffer', () => {
    expect(remixTargetTransport('substack').mode).toBe('buffer');
    expect(remixTargetTransport('facebook')).toMatchObject({ mode: 'buffer', channel: 'facebook' });
  });

  it('keeps Medium on its own API', () => {
    expect(remixTargetTransport('medium')).toEqual({ mode: 'direct', provider: 'medium' });
  });

  it('leaves the newsletter without a publisher', () => {
    expect(remixTargetTransport('newsletter')).toEqual({ mode: 'unavailable' });
  });

  it('uses a Facebook mapping whatever destination key Buffer saved', () => {
    const targets = ['facebook', 'linkedin_mmg', 'linkedin_personal'];
    const mapping = {
      destinationKey: 'facebook-example-page',
      channel: 'facebook',
      label: 'Example Page',
    };
    expect(remixBufferMapping('facebook', targets, [mapping])).toEqual(mapping);
    expect(remixBufferMapping('linkedin_mmg', targets, [mapping])).toBeUndefined();
  });

  it('keeps two LinkedIn rows on their own destination keys', () => {
    const targets = ['linkedin_mmg', 'linkedin_personal'];
    const loose = { destinationKey: 'linkedin-example', channel: 'linkedin' };
    const mmg = { destinationKey: 'mmg-linkedin', channel: 'linkedin' };
    expect(remixBufferMapping('linkedin_mmg', targets, [loose])).toBeUndefined();
    expect(remixBufferMapping('linkedin_mmg', targets, [loose, mmg])).toEqual(mmg);
    expect(remixBufferMapping('linkedin_personal', targets, [loose, mmg])).toBeUndefined();
  });
});
