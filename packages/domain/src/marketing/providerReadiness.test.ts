import { describe, expect, it } from 'vitest';
import { providerReadiness } from './providerReadiness.js';

describe('provider readiness', () => {
  it('keeps fixture Buffer below operational until a live publish exists', () => {
    expect(providerReadiness({
      providerId: 'buffer',
      destinationConfigured: true,
      secretPresent: true,
    }).state).toBe('mock_tested');
    expect(providerReadiness({
      providerId: 'buffer',
      destinationConfigured: true,
      secretPresent: true,
      lastLiveAuth: true,
      lastLivePublish: true,
    }).state).toBe('operational');
  });

  it('marks X unsupported when billing is blocked', () => {
    const readiness = providerReadiness({ providerId: 'x', billingBlocked: true });
    expect(readiness.state).toBe('unsupported');
  });

  it('asks for credentials before claiming a destination is ready', () => {
    expect(providerReadiness({
      providerId: 'bluesky',
      destinationConfigured: true,
      secretPresent: false,
    }).state).toBe('awaiting_credentials');
  });
});
