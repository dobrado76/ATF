import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initLibrary } from '../initLibrary.js';
import { rebuildIndex } from '../indexBuilder.js';
import {
  commitImportSession,
  discoverGitReference,
  discoverLocalFolder,
  findDuplicates,
} from './index.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-import-'));
  tempDirs.push(dir);
  return dir;
}

/** Self-contained HDPO-style source folder: IP metadata, a root README and one nested asset. */
function writeHdpoSample(): string {
  const source = path.join(tempDir(), 'hdpo-sample');
  fs.mkdirSync(path.join(source, 'paper'), { recursive: true });
  fs.writeFileSync(path.join(source, 'ip.meta.json'), `${JSON.stringify({ title: 'HDPO', slug: 'hdpo-sample' }, null, 2)}\n`, 'utf8');
  fs.writeFileSync(path.join(source, 'README.md'), '# HDPO\n\nSample research programme.\n', 'utf8');
  fs.writeFileSync(path.join(source, 'paper', 'README.md'), '# HDPO paper\n\nDraft manuscript.\n', 'utf8');
  return source;
}

describe('import duplicates', () => {
  it('flags exact URL matches as high-confidence duplicates', () => {
    const matches = findDuplicates({
      url: 'https://Example.com/paper/',
      existing: [
        {
          id: 'MMG-PUB-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
          entityType: 'publication',
          title: 'Paper',
          path: 'ip/x/assets/a/publications/p.json',
          url: 'https://example.com/paper',
        },
      ],
    });
    expect(matches.some((m) => m.signal === 'url' && m.confidence === 'high')).toBe(true);
  });
});

describe('local folder import', () => {
  it('discovers HDPO sample and commits into an empty library', () => {
    const libraryRoot = path.join(tempDir(), 'lib');
    initLibrary({ root: libraryRoot, name: 'Import Test Library' });
    const index = rebuildIndex(libraryRoot);
    const source = writeHdpoSample();
    expect(fs.existsSync(source)).toBe(true);

    const session = discoverLocalFolder({
      folderPath: source,
      libraryRoot,
      index,
    });
    expect(session.status).toBe('awaiting_review');
    expect(session.proposals.some((p) => p.action === 'create_ip')).toBe(true);
    expect(session.proposals.some((p) => p.action === 'create_asset')).toBe(true);

    for (const p of session.proposals) {
      if (p.reviewState === 'pending') p.reviewState = 'approved';
    }

    const result = commitImportSession({ libraryRoot, session });
    expect(result.ok).toBe(true);
    expect(result.session.report?.created).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(libraryRoot, 'ip/hdpo-sample/ip.json'))).toBe(true);
  });

  it('blocks silent duplicate identity when re-importing against existing library', () => {
    // Self-contained library with an IP titled HDPO — do not depend on private BCC-Libraries.
    const libraryRoot = path.join(tempDir(), 'lib');
    initLibrary({ root: libraryRoot, name: 'Duplicate Import Library' });
    const existingIpId = 'MMG-IP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
    fs.mkdirSync(path.join(libraryRoot, 'ip', 'hdpo'), { recursive: true });
    fs.writeFileSync(
      path.join(libraryRoot, 'ip', 'hdpo', 'ip.json'),
      `${JSON.stringify({
        $schema: 'mmg://schemas/ip/1.0.0',
        schemaVersion: '1.0.0',
        id: existingIpId,
        entityType: 'ip',
        title: 'HDPO',
        slug: 'hdpo',
        status: 'active',
      }, null, 2)}\n`,
      'utf8',
    );
    const index = rebuildIndex(libraryRoot);
    const source = writeHdpoSample();
    const session = discoverLocalFolder({
      folderPath: source,
      libraryRoot,
      index,
      targetIpSlug: 'hdpo',
    });
    // Title "HDPO" from ip.meta.json should collide with the seeded IP title
    const ipProposal = session.proposals.find((p) => p.action === 'create_ip');
    expect(ipProposal).toBeTruthy();
    expect(ipProposal?.duplicates.length).toBeGreaterThan(0);
    expect(ipProposal?.reviewState).toBe('duplicate_blocked');
  });
});

describe('git reference import', () => {
  it('proposes external_reference source without copying repo files', () => {
    const libraryRoot = path.join(tempDir(), 'lib');
    initLibrary({ root: libraryRoot, name: 'Git Import Lib' });
    const index = rebuildIndex(libraryRoot);

    const repo = path.join(tempDir(), 'fake-repo');
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
    fs.writeFileSync(
      path.join(repo, '.git', 'config'),
      '[remote "origin"]\n\turl = https://example.invalid/mmg/hdpo.git\n',
      'utf8',
    );
    fs.writeFileSync(path.join(repo, 'secret.txt'), 'do-not-copy', 'utf8');

    // Need an IP first for asset attachment
    const ipId = 'MMG-IP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
    fs.mkdirSync(path.join(libraryRoot, 'ip', 'demo'), { recursive: true });
    fs.writeFileSync(
      path.join(libraryRoot, 'ip', 'demo', 'ip.json'),
      JSON.stringify({
        $schema: 'mmg://schemas/ip/1.0.0',
        schemaVersion: '1.0.0',
        id: ipId,
        entityType: 'ip',
        title: 'Demo',
        slug: 'demo',
        status: 'active',
      }),
      'utf8',
    );
    const index2 = rebuildIndex(libraryRoot);

    const session = discoverGitReference({
      repoPath: repo,
      libraryRoot,
      index: index2,
      ipId,
      ipSlug: 'demo',
    });

    const sourceProposal = session.proposals.find((p) => p.action === 'create_source');
    expect(sourceProposal?.proposedRecord.managementMode).toBe('external_reference');
    expect(session.findings.some((f) => f.includes('not') || f.includes('external'))).toBe(true);

    for (const p of session.proposals) {
      if (p.reviewState === 'pending') p.reviewState = 'approved';
    }
    const result = commitImportSession({ libraryRoot, session });
    expect(result.ok).toBe(true);
    // Repo file must remain only in source tree
    expect(fs.existsSync(path.join(libraryRoot, 'secret.txt'))).toBe(false);
    expect(fs.existsSync(path.join(repo, 'secret.txt'))).toBe(true);
  });
});
