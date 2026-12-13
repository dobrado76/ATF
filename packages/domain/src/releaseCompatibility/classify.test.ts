import { describe, expect, it } from 'vitest';
import { classifyReleaseUpdate } from './classify.js';

const base = {
  clientVersion: '0.1.11',
  serverVersion: '0.1.11',
  apiProtocolVersion: '1.0.0',
  librarySchemaVersion: '1.0.0',
};

describe('release compatibility classification', () => {
  it('does not force required merely because a newer client exists', () => {
    const result = classifyReleaseUpdate({
      installed: base,
      available: { clientVersion: '0.1.12' },
      additiveOnlyServerChange: true,
      supportedApiProtocols: { min: '1.0.0', max: '1.9.0' },
      clientSupportsLibrarySchema: { min: '1.0.0', max: '1.0.0' },
    });
    expect(result.classification).toBe('optional');
    expect(result.outcome).toBe('compatible');
  });

  it('marks security updates required without schema change', () => {
    const result = classifyReleaseUpdate({
      installed: base,
      available: { clientVersion: '0.1.12' },
      criticalSecurityUpdate: true,
      securityReason: 'Fixes a verified privilege escalation in the local updater.',
    });
    expect(result.classification).toBe('required');
    expect(result.reasons[0]).toMatch(/privilege/i);
  });

  it('marks unsupported when library schema is outside client range', () => {
    const result = classifyReleaseUpdate({
      installed: { ...base, librarySchemaVersion: '2.0.0' },
      clientSupportsLibrarySchema: { min: '1.0.0', max: '1.5.0' },
      supportedApiProtocols: { min: '1.0.0' },
    });
    expect(result.classification).toBe('unsupported');
    expect(result.outcome).toBe('fully_incompatible');
  });
});
