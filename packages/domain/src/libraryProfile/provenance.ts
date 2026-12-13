/**
 * Demo libraries hold two kinds of content:
 * - historical fixtures: things the fictional business did before the demonstration began,
 *   written by the generator;
 * - live results: whatever MCC and its employees produce while the library is in use.
 *
 * They must never be confused. Pre-generated output shown as if an employee just produced it
 * would misrepresent what MCC did.
 */

export const DEMO_FIXTURE_ORIGIN = 'demo_fixture';
export const DEMO_FIXTURE_TAG = 'demo-fixture';
export const DEMO_FIXTURES_FILE = 'demo/fixtures.json';

export type RecordOrigin = 'demo_fixture' | 'live';

export type DemoFixtureIndex = {
  schemaVersion: '1.0.0';
  packageId: string;
  packageVersion: string;
  /** Ids of every record the generator wrote. */
  recordIds: string[];
  /** Library-relative files the generator wrote outside entity records (stores, documents). */
  files: string[];
};

/** Origin from the record itself, for record types that carry a provenance field. */
export function recordOriginFromFields(record: unknown): RecordOrigin | undefined {
  if (!record || typeof record !== 'object') return undefined;
  const row = record as Record<string, unknown>;
  const nested = [row.fields, row.extensions, row.provenance, row.metadata]
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object');
  if (row.origin === DEMO_FIXTURE_ORIGIN || row.provenance === DEMO_FIXTURE_ORIGIN) return 'demo_fixture';
  if (nested.some((item) => item.provenance === DEMO_FIXTURE_ORIGIN || item.origin === DEMO_FIXTURE_ORIGIN)) return 'demo_fixture';
  if (Array.isArray(row.tags) && row.tags.includes(DEMO_FIXTURE_TAG)) return 'demo_fixture';
  return undefined;
}

export function recordOrigin(record: unknown, fixtureIds?: ReadonlySet<string>): RecordOrigin {
  const fromFields = recordOriginFromFields(record);
  if (fromFields) return fromFields;
  const id = record && typeof record === 'object' ? (record as { id?: unknown }).id : undefined;
  if (typeof id === 'string' && fixtureIds?.has(id)) return 'demo_fixture';
  return 'live';
}

export const RECORD_ORIGIN_LABEL: Record<RecordOrigin, string> = {
  demo_fixture: 'Historical fixture',
  live: 'Produced in MCC',
};
