import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { serializeCanonicalJson } from '@mmg/schemas';
import { buildIndex } from '../indexBuilder.js';
import { loadLibrary } from '../loadLibrary.js';
import { validateRecord } from '../validateRecord.js';
import { walkCanonicalJsonFiles } from '../validateLibrary.js';
import { findProductRoot, privateLibrary } from '../libraryLocation.js';

describe('Marketing Studio fixture compatibility', () => {
  const root = process.env.MMG_LIBRARY_ROOT?.trim()
    ? path.resolve(process.env.MMG_LIBRARY_ROOT)
    : privateLibrary('sample-library', findProductRoot(path.dirname(fileURLToPath(import.meta.url))));

  it.skipIf(!fs.existsSync(path.join(root, 'mmg.json')))('validates and indexes every existing Campaign and Promotion without rewriting it', () => {
    const records = walkCanonicalJsonFiles(root)
      .map((filePath) => ({
        filePath,
        raw: fs.readFileSync(filePath, 'utf8'),
      }))
      .map((file) => ({
        ...file,
        record: JSON.parse(file.raw) as Record<string, unknown>,
      }))
      .filter(
        (file) =>
          file.record.entityType === 'campaign' || file.record.entityType === 'promotion',
      );

    expect(records.some((file) => file.record.entityType === 'campaign')).toBe(true);

    for (const file of records) {
      expect(validateRecord(file.record, file.filePath).ok).toBe(true);
      expect(JSON.parse(serializeCanonicalJson(file.record))).toEqual(file.record);
    }

    const snapshot = loadLibrary(root);
    const index = buildIndex(snapshot);
    for (const file of records) {
      expect(index.entities.some((entity) => entity.id === file.record.id)).toBe(true);
      expect(fs.readFileSync(file.filePath, 'utf8')).toBe(file.raw);
    }
  });
});
