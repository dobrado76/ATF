import { describe, it, expect } from 'vitest';
import { validateRecord } from './validateRecord.js';

const base = { $schema: 'x', schemaVersion: '1.0.0' };
const ULID = '01KXB23FR05WSHFSP8N401AYVN';

describe('Wave F domain model', () => {
  it('validates the new first-class entities', () => {
    const samples: Array<Record<string, unknown>> = [
      { ...base, id: `MMG-ORGN-${ULID}`, entityType: 'organisation', title: 'Acme' },
      { ...base, id: `MMG-CONTACT-${ULID}`, entityType: 'contact', title: 'Jane Doe' },
      {
        ...base,
        id: `MMG-DECISION-${ULID}`,
        entityType: 'decision',
        title: 'Adopt monorepo',
        status: 'accepted',
      },
      {
        ...base,
        id: `MMG-VERSION-${ULID}`,
        entityType: 'version',
        assetId: `MMG-ASSET-${ULID}`,
        label: 'v1.2.0',
      },
      { ...base, id: `MMG-RELEASE-${ULID}`, entityType: 'release', title: '1.2 launch', status: 'released' },
      { ...base, id: `MMG-DISTRO-${ULID}`, entityType: 'distribution', title: 'Steam', channel: 'steam' },
      { ...base, id: `MMG-REPORT-${ULID}`, entityType: 'report', title: 'Q3', reportType: 'portfolio' },
      {
        ...base,
        id: `MMG-IMPORTSESS-${ULID}`,
        entityType: 'import_session',
        status: 'review',
        startedAt: '2026-07-01T00:00:00.000Z',
      },
    ];
    for (const record of samples) {
      const result = validateRecord(record);
      expect(result.ok, `${record.entityType}: ${JSON.stringify(result.findings)}`).toBe(true);
    }
  });

  it('accepts enriched relationships with endpoint types, status and externalIds', () => {
    const result = validateRecord({
      ...base,
      id: `MMG-REL-${ULID}`,
      entityType: 'relationship',
      relationshipType: 'depends_on',
      status: 'active',
      from: { entityId: `MMG-ASSET-${ULID}`, entityType: 'asset' },
      to: { entityId: `MMG-TASK-${ULID}`, entityType: 'task' },
      externalIds: [{ system: 'github', value: '123' }],
    });
    expect(result.ok, JSON.stringify(result.findings)).toBe(true);
  });

  it('preserves extension fields via the extensions object', () => {
    const result = validateRecord({
      ...base,
      id: `MMG-IP-${ULID}`,
      entityType: 'ip',
      title: 'Test IP',
      slug: 'test-ip',
      status: 'active',
      extensions: { custom: { nested: true }, legacyField: 42 },
      externalIds: [{ system: 'notion', value: 'abc', url: 'https://notion.so/abc' }],
    });
    expect(result.ok, JSON.stringify(result.findings)).toBe(true);
  });
});
