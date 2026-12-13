import { describe, expect, it } from 'vitest';
import {
  allowImplicitPromotionEditorDismiss,
  buildPromotionTrackingPreview,
  promotionEditorConflictMessage,
} from '../apps/desktop/src/renderer/modules/campaigns/promotionEditorModel.js';

describe('Promotion editor model', () => {
  it('builds a deterministic tracking URL preview', () => {
    const result = buildPromotionTrackingPreview('https://example.com/read?existing=1', {
      source: 'linkedin',
      medium: 'social',
      campaign: 'research launch',
      content: 'angle-a',
      term: '',
    });

    expect(result).toEqual({
      ok: true,
      url: 'https://example.com/read?existing=1&utm_source=linkedin&utm_medium=social&utm_campaign=research+launch&utm_content=angle-a',
    });
  });

  it('blocks implicit dismissal while edits are dirty', () => {
    expect(allowImplicitPromotionEditorDismiss(false)).toBe(true);
    expect(allowImplicitPromotionEditorDismiss(true)).toBe(false);
  });

  it('keeps a stale-revision conflict visible for explicit resolution', () => {
    expect(
      promotionEditorConflictMessage({
        ok: false,
        code: 'stale_revision',
        message: 'The canonical file changed.',
      }),
    ).toBe('The canonical file changed.');
    expect(promotionEditorConflictMessage({ ok: true })).toBeNull();
  });
});
