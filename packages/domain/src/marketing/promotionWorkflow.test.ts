import { describe, expect, it } from 'vitest';
import type { PromotionRecord } from '@mmg/schemas';
import {
  applyPromotionPublishEdit,
  isPromotionOutOfSync,
  promotionContentFingerprint,
  promotionPublishSnapshot,
  reconcilePromotionEditorialSave,
  transitionPromotionApproval,
} from './promotionWorkflow.js';

function promotion(overrides: Partial<PromotionRecord> = {}): PromotionRecord {
  return {
    $schema: 'mmg://schemas/promotion/1.0.0',
    schemaVersion: '1.0.0',
    id: 'MMG-PROMO-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
    entityType: 'promotion',
    title: 'Fixture post',
    assetId: 'MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
    channel: 'linkedin',
    status: 'planned',
    approvalState: 'draft',
    body: 'A fixture post.',
    targetUrl: 'https://example.com/paper',
    destinationKey: 'mmg-linkedin',
    scheduledAt: '2026-10-02T02:00:00.000Z',
    ...overrides,
  };
}

describe('Promotion approval workflow', () => {
  it('requires submit before an explicit approval or rejection', () => {
    const draft = promotion();
    const submitted = transitionPromotionApproval(draft, 'submit');
    expect(submitted.ok).toBe(true);
    if (!submitted.ok) return;

    const approved = transitionPromotionApproval(submitted.record, 'approve');
    expect(approved.ok).toBe(true);
    expect(approved.record.approvalState).toBe('approved');
    expect(approved.record.status).toBe('planned');
  });

  it('rejects invalid direct approval and supports reopening', () => {
    const invalid = transitionPromotionApproval(promotion(), 'approve');
    expect(invalid.ok).toBe(false);
    expect(invalid.record.approvalState).toBe('draft');

    const reopened = transitionPromotionApproval(
      promotion({ approvalState: 'rejected' }),
      'reopen',
    );
    expect(reopened.ok).toBe(true);
    expect(reopened.record.approvalState).toBe('draft');
  });
});

describe('Promotion publishing fingerprint', () => {
  it('normalizes legacy destination aliases, URL query order, and whitespace', () => {
    const legacy = promotion({
      channel: 'linkedin_mmg',
      destinationKey: undefined,
      body: 'A fixture post.  \r\n',
      targetUrl: 'https://example.com/paper?utm_source=linkedin&utm_medium=social',
    });
    const semantic = promotion({
      channel: 'linkedin',
      destinationKey: 'mmg-linkedin',
      body: 'A fixture post.',
      targetUrl: 'https://example.com/paper?utm_medium=social&utm_source=linkedin',
    });

    expect(promotionPublishSnapshot(legacy).channel).toBe('linkedin');
    expect(promotionContentFingerprint(legacy)).toBe(promotionContentFingerprint(semantic));
  });

  it('invalidates approval and marks remote content stale after a material edit', () => {
    const approved = promotion({ approvalState: 'approved' });
    const synchronisedFingerprint = promotionContentFingerprint(approved);
    approved.transport = {
      provider: 'buffer',
      remotePostId: 'buf_post_fixture',
      synchronisedFingerprint,
      outOfSync: false,
    };

    const edited = applyPromotionPublishEdit(approved, { body: 'Changed fixture post.' });

    expect(edited.approvalState).toBe('pending_review');
    expect(edited.transport?.outOfSync).toBe(true);
    expect(isPromotionOutOfSync(edited)).toBe(true);
    expect(approved.approvalState).toBe('approved');
    expect(approved.transport.outOfSync).toBe(false);
  });

  it('keeps approval when normalized publishing content is unchanged', () => {
    const approved = promotion({ approvalState: 'approved' });
    const synchronisedFingerprint = promotionContentFingerprint(approved);
    approved.transport = {
      provider: 'buffer',
      remotePostId: 'buf_post_fixture',
      synchronisedFingerprint,
      outOfSync: false,
    };

    const edited = applyPromotionPublishEdit(approved, { body: '  A fixture post. \r\n' });

    expect(edited.approvalState).toBe('approved');
    expect(isPromotionOutOfSync(edited)).toBe(false);
  });

  it('invalidates approval when a full canonical save removes publishing content', () => {
    const approved = promotion({ approvalState: 'approved' });
    approved.transport = {
      provider: 'buffer',
      remotePostId: 'buf_post_fixture',
      synchronisedFingerprint: promotionContentFingerprint(approved),
      outOfSync: false,
    };
    const candidate = { ...approved };
    delete candidate.targetUrl;

    const reconciled = reconcilePromotionEditorialSave(approved, candidate);

    expect(reconciled.approvalState).toBe('pending_review');
    expect(reconciled.transport?.outOfSync).toBe(true);
  });
});
