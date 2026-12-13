import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ReviewDialog, type ReviewTask } from './ReviewDialog';

const sampleTask: ReviewTask = {
  id: 'task-review-1',
  title: 'Harden modal dismissal',
  lifecycle: 'awaiting_review',
  engineer: 'Software Engineer',
  branch: 'wf/fix-modal-close',
  evidence: [
    { kind: 'test', ref: 'unit tests', note: 'Passed (12 tests)' },
  ],
};

describe('ReviewDialog', () => {
  it('renders an enabled Close button inside ModalBackdrop', () => {
    const html = renderToStaticMarkup(
      createElement(ReviewDialog, {
        task: sampleTask,
        onClose: vi.fn(),
      }),
    );

    expect(html).toContain('class="modal-backdrop"');
    expect(html).toContain('role="dialog"');
    expect(html).toMatch(/<button[^>]*>Close<\/button>/);
    const closeTag = html.match(/<button[^>]*>Close<\/button>/)?.[0] ?? '';
    expect(closeTag).not.toContain('disabled');
  });

  it('never disables the Close button while async actions are busy', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(path.join(dir, 'ReviewDialog.tsx'), 'utf8');

    const closeBtn = src.match(/<button[^>]*onClick=\{onClose\}[^>]*>Close<\/button>/);
    expect(closeBtn).not.toBeNull();
    expect(closeBtn?.[0]).not.toMatch(/disabled/);
  });
});
