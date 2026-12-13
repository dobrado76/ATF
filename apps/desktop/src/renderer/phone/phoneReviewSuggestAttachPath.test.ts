import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

describe('phone Verify Suggest attach path', () => {
  it('stages via review draft key and enables Suggest with attachments alone', () => {
    const review = fs.readFileSync(path.join(here, 'PhoneEngineeringReview.tsx'), 'utf8');
    const attachmentsUi = fs.readFileSync(
      path.join(here, '../modules/workforce/ReviewSuggestAttachments.tsx'),
      'utf8',
    );
    expect(review).toMatch(/ReviewSuggestAttachments/);
    expect(review).toMatch(/reviewDraftConversationId\(task\.id\)/);
    expect(review).toMatch(/canSuggest/);
    expect(review).toMatch(/attachmentIds/);
    expect(review).toMatch(/Suggestion sent with/);
    expect(review).toMatch(/data-testid="phone-review-suggest"/);
    expect(attachmentsUi).toMatch(/reviewDraftConversationId/);
    expect(attachmentsUi).toMatch(/chatAttachmentsStageClipboard/);
    expect(attachmentsUi).toMatch(/preparePhoneUpload/);
    expect(attachmentsUi).toMatch(/data-testid="review-suggest-attach"/);
    expect(attachmentsUi).toMatch(/data-testid="review-suggest-paste"/);
    expect(attachmentsUi).toMatch(/phoneMode/);
  });

  it('desktop ReviewDialog reuses the same review draft staging', () => {
    const dialog = fs.readFileSync(
      path.join(here, '../modules/workforce/ReviewDialog.tsx'),
      'utf8',
    );
    expect(dialog).toMatch(/ReviewSuggestAttachments/);
    expect(dialog).toMatch(/reviewDraftConversationId/);
    expect(dialog).toMatch(/canRequestChanges/);
    expect(dialog).toMatch(/attachmentIds/);
  });
});
