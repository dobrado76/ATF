import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initLibrary } from './initLibrary.js';
import { backupLibrary, migrateLibrarySchema, restoreLibrary } from './backupRestore.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function temp(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-bak-'));
  tempDirs.push(dir);
  return dir;
}

describe('backupRestore', () => {
  it('backs up and restores a library without destroying the source', () => {
    const lib = path.join(temp(), 'lib');
    initLibrary({ root: lib, name: 'Backup Demo' });
    fs.writeFileSync(path.join(lib, 'note.txt'), 'keep-me', 'utf8');

    const backupParent = temp();
    const backup = backupLibrary({ libraryRoot: lib, backupParent, label: 'demo-bak' });
    expect(fs.existsSync(path.join(backup.backupRoot, 'mmg.json'))).toBe(true);
    expect(fs.existsSync(path.join(lib, 'note.txt'))).toBe(true);

    const target = path.join(temp(), 'restored');
    const restored = restoreLibrary({ backupRoot: backup.backupRoot, targetRoot: target });
    expect(restored.fileCount).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(target, 'mmg.json'))).toBe(true);
    expect(fs.existsSync(path.join(target, 'note.txt'))).toBe(true);
  });

  it('refuses restore onto an existing library without force', () => {
    const lib = path.join(temp(), 'lib');
    initLibrary({ root: lib, name: 'A' });
    const backup = backupLibrary({
      libraryRoot: lib,
      backupParent: temp(),
      label: 'a-bak',
    });
    const other = path.join(temp(), 'other');
    initLibrary({ root: other, name: 'B' });
    expect(() =>
      restoreLibrary({ backupRoot: backup.backupRoot, targetRoot: other }),
    ).toThrow(/already contains/);
  });

  it('round-trips Marketing Studio fields without copying user-data secrets', () => {
    const lib = path.join(temp(), 'lib');
    initLibrary({ root: lib, name: 'Marketing Backup' });
    const campaignPath = path.join(
      lib,
      'ip',
      'marketing-ip',
      'campaigns',
      'launch',
      'campaign.json',
    );
    const promotionPath = path.join(
      lib,
      'ip',
      'marketing-ip',
      'assets',
      'source',
      'promotions',
      'MMG-PROMO-01J2Z6M5Y7E6K4H0F8N9XQ3R2T.json',
    );
    const campaign = {
      entityType: 'campaign',
      objective: 'Introduce the launch',
      audience: 'Sample readers',
      projectId: 'MMG-PROJECT-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
    };
    const promotion = {
      entityType: 'promotion',
      approvalState: 'approved',
      destinationKey: 'linkedin-mmg',
      tracking: {
        source: 'linkedin',
        medium: 'social',
        campaign: 'launch',
      },
      transport: {
        provider: 'buffer',
        remotePostId: 'opaque-remote-post',
        remoteStatus: 'sent',
      },
    };
    fs.mkdirSync(path.dirname(campaignPath), { recursive: true });
    fs.mkdirSync(path.dirname(promotionPath), { recursive: true });
    fs.writeFileSync(campaignPath, JSON.stringify(campaign), 'utf8');
    fs.writeFileSync(promotionPath, JSON.stringify(promotion), 'utf8');

    const userData = path.join(path.dirname(lib), 'electron-user-data');
    fs.mkdirSync(userData, { recursive: true });
    fs.writeFileSync(
      path.join(userData, 'buffer-marketing.v1.json'),
      JSON.stringify({ apiKeyEnc: 'encrypted-secret-material' }),
      'utf8',
    );

    const backup = backupLibrary({
      libraryRoot: lib,
      backupParent: temp(),
      label: 'marketing-bak',
    });
    const restoredRoot = path.join(temp(), 'restored-marketing');
    restoreLibrary({ backupRoot: backup.backupRoot, targetRoot: restoredRoot });

    expect(
      JSON.parse(
        fs.readFileSync(path.join(restoredRoot, path.relative(lib, campaignPath)), 'utf8'),
      ),
    ).toEqual(campaign);
    expect(
      JSON.parse(
        fs.readFileSync(path.join(restoredRoot, path.relative(lib, promotionPath)), 'utf8'),
      ),
    ).toEqual(promotion);
    expect(
      fs.existsSync(path.join(backup.backupRoot, 'buffer-marketing.v1.json')),
    ).toBe(false);
    expect(
      JSON.stringify(
        fs
          .readdirSync(backup.backupRoot, { recursive: true })
          .map((entry) => String(entry)),
      ),
    ).not.toContain('encrypted-secret-material');
  });

  it('migrateLibrarySchema rebuilds index and reports', () => {
    const lib = path.join(temp(), 'lib');
    initLibrary({ root: lib, name: 'Mig' });
    const report = migrateLibrarySchema(lib);
    expect(report.toVersion).toBeTruthy();
    expect(report.notes.length).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(lib, '.generated', 'index.json'))).toBe(true);
  });
});
