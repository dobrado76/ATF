import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adsSupportedOnPlatform,
  deleteStream,
  listStreams,
  readStreamText,
  streamExists,
  volumeSupportsAds,
  withPreservedHostTimes,
  writeStreamText,
} from './adsWin32.js';
import { buildStreamPath, parseBackupStreamName, validateStreamName } from './paths.js';

const runNtfs = process.platform === 'win32';

describe('ADS path helpers', () => {
  it('validates and builds stream paths', () => {
    expect(() => validateStreamName('mcc_document')).not.toThrow();
    expect(() => validateStreamName('bad:name')).toThrow();
    expect(buildStreamPath('C:\\tmp\\a.txt', 'mcc_document')).toContain(':mcc_document:$DATA');
    expect(parseBackupStreamName(':mcc_document:$DATA')).toBe('mcc_document');
    expect(parseBackupStreamName('::$DATA')).toBeNull();
  });
});

describe.runIf(runNtfs)('NTFS ADS integration', () => {
  let dir: string;
  let file: string;

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-ads-'));
    file = path.join(dir, 'sample.txt');
    fs.writeFileSync(file, 'body-bytes-unchanged\n', 'utf8');
  });

  afterAll(() => {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  });

  it('writes mcc_document without changing file body', async () => {
    expect(adsSupportedOnPlatform()).toBe(true);
    expect(await volumeSupportsAds(file)).toBe(true);

    const before = fs.readFileSync(file);
    const beforeStat = fs.statSync(file);

    await writeStreamText(
      file,
      'mcc_document',
      JSON.stringify({ format: 'MCC.DocumentMetadata', version: 1, title: 'Sample' }, null, 2),
    );

    const after = fs.readFileSync(file);
    expect(after.equals(before)).toBe(true);
    expect(streamExists(file, 'mcc_document')).toBe(true);
    const text = await readStreamText(file, 'mcc_document');
    expect(text).toContain('MCC.DocumentMetadata');
    expect(listStreams(file).some((s) => s.name === 'mcc_document')).toBe(true);

    // mtime should be restored (ChangeTime may also be restored via FileBasicInfo)
    const afterStat = fs.statSync(file);
    expect(Math.abs(afterStat.mtimeMs - beforeStat.mtimeMs)).toBeLessThan(2000);
  });

  it('preserves unrelated mfe_meta keys across rewrite', async () => {
    await writeStreamText(
      file,
      'mfe_meta',
      JSON.stringify({
        format: 'MyFileExplorer.UserMetadata',
        version: 1,
        updatedAt: '2020-01-01T00:00:00.000Z',
        values: { review_state: 'awaiting_review', mcc_title: 'Old' },
      }),
    );
    const existing = await readStreamText(file, 'mfe_meta');
    const parsed = JSON.parse(existing) as {
      values: Record<string, unknown>;
      updatedAt: string;
    };
    parsed.values.mcc_title = 'New';
    parsed.updatedAt = new Date().toISOString();
    await writeStreamText(file, 'mfe_meta', JSON.stringify(parsed, null, 2));
    const next = JSON.parse(await readStreamText(file, 'mfe_meta')) as {
      values: Record<string, unknown>;
    };
    expect(next.values.review_state).toBe('awaiting_review');
    expect(next.values.mcc_title).toBe('New');
  });

  it('withPreservedHostTimes restores basic times around mutations', async () => {
    const before = fs.statSync(file);
    await withPreservedHostTimes(file, async () => {
      await writeStreamText(file, 'mcc_probe_tmp', 'x', false, { preserveHostTimes: false });
    });
    deleteStream(file, 'mcc_probe_tmp');
    const after = fs.statSync(file);
    expect(Math.abs(after.mtimeMs - before.mtimeMs)).toBeLessThan(2000);
  });
});
