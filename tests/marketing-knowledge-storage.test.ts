import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  backupLibrary,
  initLibrary,
  promotionContentFingerprint,
  restoreLibrary,
  validateRecord,
} from '@mmg/domain';
import {
  generateEntityId,
  isValidEntityId,
  type MarketingIdeaRecord,
  type MarketingProfileRecord,
  type PromotionRecord,
} from '@mmg/schemas';
import { LibraryService } from '../apps/desktop/src/main/libraryService.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempRoot(prefix: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(root);
  return root;
}

function profile(): MarketingProfileRecord {
  return {
    $schema: 'mmg://schemas/marketing_profile/1.0.0',
    schemaVersion: '1.0.0',
    id: generateEntityId('MKTPROFILE'),
    entityType: 'marketing_profile',
    title: 'Grounded voice',
    status: 'active',
    voiceRules: ['Use precise language.'],
    exclusions: ['Do not invent claims.'],
    defaultChannels: ['linkedin'],
    documentRefs: [{ categoryId: 'brand', entryId: 'voice' }],
  };
}

function idea(profileId: string): MarketingIdeaRecord {
  return {
    $schema: 'mmg://schemas/marketing_idea/1.0.0',
    schemaVersion: '1.0.0',
    id: generateEntityId('IDEA'),
    entityType: 'marketing_idea',
    title: 'Explain the practical implication',
    status: 'backlog',
    content: 'Turn a grounded source passage into one concise post.',
    tags: ['evergreen', 'grounded'],
    channels: ['linkedin'],
    marketingProfileId: profileId,
    claims: [
      {
        text: 'A claim requiring review.',
        grounding: 'needs_human_verification',
        sourceRefs: ['sources/passage'],
      },
    ],
  };
}

describe('canonical marketing knowledge', () => {
  it('validates new knowledge records and keeps lineage outside publish fingerprints', () => {
    const brand = profile();
    const marketingIdea = idea(brand.id);
    expect(validateRecord(brand).ok).toBe(true);
    expect(validateRecord(marketingIdea).ok).toBe(true);
    expect(isValidEntityId(brand.id, 'MKTPROFILE')).toBe(true);
    expect(isValidEntityId(marketingIdea.id, 'IDEA')).toBe(true);

    const promotion: PromotionRecord = {
      $schema: 'mmg://schemas/promotion/1.0.0',
      schemaVersion: '1.0.0',
      id: generateEntityId('PROMO'),
      entityType: 'promotion',
      title: 'Grounded post',
      assetId: generateEntityId('ASSET'),
      channel: 'linkedin',
      status: 'planned',
      body: 'Canonical copy.',
    };
    const before = promotionContentFingerprint(promotion);
    const enriched: PromotionRecord = {
      ...promotion,
      tags: ['grounded'],
      sourceIdeaId: marketingIdea.id,
      selectedAngle: {
        id: 'angle-1',
        title: 'Practical implication',
        rationale: 'Connect the source to a concrete reader concern.',
      },
      claimLineage: marketingIdea.claims,
    };
    expect(validateRecord(enriched).ok).toBe(true);
    expect(promotionContentFingerprint(enriched)).toBe(before);
  });

  it('creates, indexes, backs up, and restores canonical ideas and profiles', () => {
    const libraryRoot = tempRoot('mmg-marketing-knowledge-');
    initLibrary({ root: libraryRoot, name: 'Marketing knowledge test' });
    const service = new LibraryService();
    expect(service.open(libraryRoot).ok).toBe(true);

    const brand = profile();
    const createdProfile = service.create({
      entityType: 'marketing_profile',
      record: brand as unknown as Record<string, unknown>,
    });
    expect(createdProfile.ok).toBe(true);

    const marketingIdea = idea(brand.id);
    const createdIdea = service.create({
      entityType: 'marketing_idea',
      record: marketingIdea as unknown as Record<string, unknown>,
    });
    expect(createdIdea.ok).toBe(true);
    expect(createdIdea.ok && createdIdea.detail.summary.path).toBe(
      `marketing/ideas/${marketingIdea.id}.json`,
    );
    expect(service.query({ entityType: 'marketing_idea' })[0]).toMatchObject({
      id: marketingIdea.id,
      tags: ['evergreen', 'grounded'],
      channels: ['linkedin'],
      marketingProfileId: brand.id,
    });

    const backupParent = tempRoot('mmg-marketing-backups-');
    const backup = backupLibrary({
      libraryRoot,
      backupParent,
      label: 'knowledge',
    });
    const restoredRoot = path.join(tempRoot('mmg-marketing-restore-parent-'), 'restored');
    restoreLibrary({ backupRoot: backup.backupRoot, targetRoot: restoredRoot });
    expect(
      fs.existsSync(
        path.join(
          restoredRoot,
          'marketing',
          'profiles',
          `${brand.id}.json`,
        ),
      ),
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(
          restoredRoot,
          'marketing',
          'ideas',
          `${marketingIdea.id}.json`,
        ),
      ),
    ).toBe(true);
  });
});
