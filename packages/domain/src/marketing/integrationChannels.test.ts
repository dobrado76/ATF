import { describe, expect, it } from 'vitest';
import { channelTransport } from '../journal/remixTransport.js';
import { buildIntegrationChannels } from './integrationChannels.js';

describe('integration channels', () => {
  it('keeps remix ids and attaches the Buffer account that row already uses', () => {
    const channels = buildIntegrationChannels({
      remixTargets: [
        { id: 'facebook', label: 'Facebook' },
        { id: 'linkedin_mmg', label: 'LinkedIn (legacy)' },
        { id: 'linkedin_personal', label: 'LinkedIn (Personal)' },
        { id: 'medium', label: 'Medium' },
        { id: 'newsletter', label: 'Newsletter' },
      ],
      mappings: [
        { destinationKey: 'facebook-example-page', channel: 'facebook', label: 'Example Page' },
        { destinationKey: 'linkedin-example-page', channel: 'linkedin', label: 'Example page' },
      ],
    });
    const facebook = channels.find((channel) => channel.id === 'facebook');
    expect(facebook).toMatchObject({
      providerId: 'buffer',
      destinationKey: 'facebook-example-page',
    });
    expect(channels.filter((channel) => channel.platform === 'linkedin').map((channel) => channel.id)).toEqual([
      'linkedin_mmg',
      'linkedin_personal',
      'linkedin-example-page',
    ]);
    expect(channels.find((channel) => channel.id === 'medium')).toMatchObject({ providerId: 'manual', platform: 'medium' });
    expect(channels.find((channel) => channel.id === 'newsletter')).toMatchObject({ providerId: 'none' });
  });

  it('makes the default LinkedIn row a Buffer LinkedIn channel', () => {
    const [linkedin] = buildIntegrationChannels({ remixTargets: [{ id: 'linkedin', label: 'LinkedIn' }] });
    expect(linkedin).toMatchObject({ id: 'linkedin', platform: 'linkedin', providerId: 'buffer', destinationKey: 'linkedin' });
  });

  it('appends a direct route that is not already a remix row', () => {
    const channels = buildIntegrationChannels({
      remixTargets: [{ id: 'newsletter', label: 'Newsletter' }],
      routes: [{ destinationKey: 'mmg-bluesky', channel: 'bluesky', providerId: 'bluesky', label: 'MMG Bluesky' }],
    });
    expect(channels.map((channel) => channel.id)).toEqual(['newsletter', 'mmg-bluesky']);
  });

  it('reads provider and destination from the channel instead of the remix id', () => {
    expect(channelTransport({
      id: 'facebook',
      platform: 'facebook',
      providerId: 'buffer',
      destinationKey: 'facebook-example-page',
    })).toMatchObject({ mode: 'buffer', destinationKey: 'facebook-example-page' });
    expect(channelTransport({ id: 'medium', platform: 'medium', providerId: 'manual' })).toEqual({
      mode: 'direct',
      provider: 'medium',
    });
    expect(channelTransport({ id: 'newsletter', platform: 'newsletter', providerId: 'none' })).toEqual({
      mode: 'unavailable',
    });
    expect(channelTransport({ id: 'mmg-bluesky', platform: 'bluesky', providerId: 'bluesky', destinationKey: 'mmg-bluesky' })).toEqual({
      mode: 'account',
      providerId: 'bluesky',
    });
  });
});
