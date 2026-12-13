import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initLibrary, promotionContentFingerprint } from '@mmg/domain';
import { serializeCanonicalJson, type PromotionRecord } from '@mmg/schemas';
import { LibraryService } from '../apps/desktop/src/main/libraryService.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function createLibraryWithPromotion(): { service: LibraryService; promotionId: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-marketing-service-'));
  tempDirs.push(root);
  initLibrary({ root, name: 'Marketing service test' });
  const promotionId = 'MMG-PROMO-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
  const record: PromotionRecord = {
    $schema: 'mmg://schemas/promotion/1.0.0',
    schemaVersion: '1.0.0',
    id: promotionId,
    entityType: 'promotion',
    title: 'Fixture Promotion',
    assetId: 'MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
    campaignId: 'MMG-CAMP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
    channel: 'linkedin',
    destinationKey: 'mmg-linkedin',
    scheduledAt: '2026-09-20T09:30:00.000Z',
    status: 'planned',
    approvalState: 'draft',
    body: 'Original approved copy.',
    targetUrl: 'https://example.com/read',
  };
  record.transport = {
    provider: 'buffer',
    remotePostId: 'buf_post_fixture',
    remoteStatus: 'scheduled',
    synchronisedFingerprint: promotionContentFingerprint(record),
    outOfSync: false,
  };
  const filePath = path.join(root, 'promotions', `${promotionId}.json`);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, serializeCanonicalJson(record), 'utf8');

  const service = new LibraryService();
  expect(service.open(root).ok).toBe(true);
  return { service, promotionId };
}

describe('LibraryService Promotion review', () => {
  it('returns Marketing Studio index fields through entity summary queries', () => {
    const { service, promotionId } = createLibraryWithPromotion();
    const summary = service
      .query({ entityType: 'promotion' })
      .find((candidate) => candidate.id === promotionId);

    expect(summary).toMatchObject({
      campaignId: 'MMG-CAMP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
      scheduledAt: '2026-09-20T09:30:00.000Z',
      approvalState: 'draft',
      channel: 'linkedin',
      destinationKey: 'mmg-linkedin',
      transportStatus: 'scheduled',
      transportOutOfSync: false,
    });
  });

  it('never creates a Promotion that is already reviewed or approved', () => {
    const { service, promotionId } = createLibraryWithPromotion();
    const source = service.get(promotionId)!.record;
    const created = service.create({
      entityType: 'promotion',
      assetDir: 'fixture-asset',
      record: {
        ...source,
        id: 'MMG-PROMO-01J2Z6M5Y7E6K4H0F8N9XQ3R2V',
        approvalState: 'approved',
        transport: undefined,
      },
    } as Parameters<LibraryService['create']>[0]);
    expect(created.ok).toBe(true);
    if (created.ok) expect(created.detail.record.approvalState).toBe('draft');
  });

  it('enforces review transitions and expected revisions in the main process', () => {
    const { service, promotionId } = createLibraryWithPromotion();
    const draft = service.get(promotionId)!;

    const directApproval = service.reviewPromotion({
      promotionId,
      action: 'approve',
      expectedRevision: draft.revision,
    });
    expect(directApproval.ok).toBe(false);

    const submitted = service.reviewPromotion({
      promotionId,
      action: 'submit',
      expectedRevision: draft.revision,
    });
    expect(submitted.ok).toBe(true);
    if (!submitted.ok) return;
    expect(submitted.detail.record.approvalState).toBe('pending_review');

    const staleApproval = service.reviewPromotion({
      promotionId,
      action: 'approve',
      expectedRevision: draft.revision,
    });
    expect(staleApproval.ok).toBe(false);
    if (!staleApproval.ok) expect(staleApproval.code).toBe('stale_revision');

    const approved = service.reviewPromotion({
      promotionId,
      action: 'approve',
      expectedRevision: submitted.detail.revision,
    });
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;
    expect(approved.detail.record.approvalState).toBe('approved');
  });

  it('invalidates approval and remote synchronization on an editorial save', () => {
    const { service, promotionId } = createLibraryWithPromotion();
    const draft = service.get(promotionId)!;
    const submitted = service.reviewPromotion({
      promotionId,
      action: 'submit',
      expectedRevision: draft.revision,
    });
    expect(submitted.ok).toBe(true);
    if (!submitted.ok) return;
    const approved = service.reviewPromotion({
      promotionId,
      action: 'approve',
      expectedRevision: submitted.detail.revision,
    });
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;

    const edited = service.save({
      id: promotionId,
      expectedRevision: approved.detail.revision,
      record: {
        body: 'Materially changed copy.',
        approvalState: 'approved',
      },
    });

    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.detail.record.approvalState).toBe('pending_review');
    expect(edited.detail.record.transport).toMatchObject({ outOfSync: true });
  });

  it('saves a calendar reschedule as canonical intent without changing delivery state', () => {
    const { service, promotionId } = createLibraryWithPromotion();
    const before = service.get(promotionId)!;

    const rescheduled = service.save({
      id: promotionId,
      expectedRevision: before.revision,
      record: {
        scheduledAt: '2026-09-22T09:30:00.000Z',
      },
    });

    expect(rescheduled.ok).toBe(true);
    if (!rescheduled.ok) return;
    expect(rescheduled.detail.record).toMatchObject({
      scheduledAt: '2026-09-22T09:30:00.000Z',
      status: 'planned',
      transport: {
        provider: 'buffer',
        remotePostId: 'buf_post_fixture',
        outOfSync: true,
      },
    });
    expect(rescheduled.detail.record.publishedAt).toBeUndefined();
  });
});
