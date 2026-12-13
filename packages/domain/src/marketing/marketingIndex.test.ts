import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { rebuildIndex } from '../indexBuilder.js';
import { initLibrary } from '../initLibrary.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function writeJson(filePath: string, record: Record<string, unknown>): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
}

describe('Marketing Studio index summaries', () => {
  it('indexes list and calendar metadata without canonical copy bodies', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-marketing-index-'));
    tempDirs.push(root);
    initLibrary({ root, name: 'Marketing index test' });

    const campaignId = 'MMG-CAMP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
    const promotionId = 'MMG-PROMO-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
    const assetId = 'MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
    const projectId = 'MMG-PROJECT-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
    const privateCopy = 'This full post copy must never enter the generated index.';

    writeJson(path.join(root, 'ip', 'fixture', 'campaigns', 'launch', 'campaign.json'), {
      $schema: 'mmg://schemas/campaign/1.0.0',
      schemaVersion: '1.0.0',
      id: campaignId,
      entityType: 'campaign',
      title: 'Launch',
      status: 'active',
      projectId,
      approvalState: 'approved',
      startsAt: '2026-10-01T00:00:00.000Z',
      endsAt: '2026-10-31T23:59:59.000Z',
    });
    writeJson(
      path.join(root, 'ip', 'fixture', 'assets', 'paper', 'promotions', `${promotionId}.json`),
      {
        $schema: 'mmg://schemas/promotion/1.0.0',
        schemaVersion: '1.0.0',
        id: promotionId,
        entityType: 'promotion',
        title: 'LinkedIn launch',
        assetId,
        campaignId,
        channel: 'linkedin',
        destinationKey: 'mmg-linkedin',
        status: 'scheduled',
        approvalState: 'approved',
        scheduledAt: '2026-10-02T02:00:00.000Z',
        body: privateCopy,
        transport: {
          provider: 'buffer',
          remoteStatus: 'scheduled',
          outOfSync: false,
        },
      },
    );

    const index = rebuildIndex(root, { fresh: true });
    const campaign = index.entities.find((entity) => entity.id === campaignId);
    const promotion = index.entities.find((entity) => entity.id === promotionId);

    expect(campaign).toMatchObject({
      projectId,
      approvalState: 'approved',
      startsAt: '2026-10-01T00:00:00.000Z',
      endsAt: '2026-10-31T23:59:59.000Z',
    });
    expect(promotion).toMatchObject({
      campaignId,
      channel: 'linkedin',
      destinationKey: 'mmg-linkedin',
      approvalState: 'approved',
      scheduledAt: '2026-10-02T02:00:00.000Z',
      transportStatus: 'scheduled',
      transportOutOfSync: false,
    });
    expect(promotion).not.toHaveProperty('body');
    expect(JSON.stringify(index)).not.toContain(privateCopy);
  });
});
