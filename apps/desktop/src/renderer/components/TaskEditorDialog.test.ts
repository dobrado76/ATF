import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EntityDetail } from '../../shared/contracts';
import { clearChatAttachmentPreviewCache } from '../modules/workforce/ChatAttachmentLightbox';
import { TaskEditView } from './TaskEditorDialog';

function makeTaskDetail(overrides: Record<string, unknown> = {}): EntityDetail {
  return {
    summary: {
      id: 'task-wf-1',
      entityType: 'task',
      title: 'Redesign TaskEditorDialog to show original prompt and attachment previews',
      status: 'in_progress',
      path: 'tasks/task-wf-1.json',
    },
    revision: 'rev-1',
    absolutePath: '/library/tasks/task-wf-1.json',
    record: {
      id: 'task-wf-1',
      entityType: 'task',
      title: 'Redesign TaskEditorDialog to show original prompt and attachment previews',
      status: 'in_progress',
      priority: 'high',
      ...overrides,
    },
  };
}

describe('TaskEditorDialog', () => {
  afterEach(() => {
    clearChatAttachmentPreviewCache();
    delete (globalThis as { window?: unknown }).window;
  });

  it('renders editable description + acceptance criteria, and keeps original prompt read-only', () => {
    const detail = makeTaskDetail({
      description: 'Working brief for the dialog redesign.',
      originatingPrompt: {
        text: 'Please redesign the task dialog so I can read the original prompt and click screenshots.',
        sentAt: '2026-12-04T08:30:00.000Z',
      },
      assignment: {
        lifecycle: 'delegated',
        workKind: 'software',
        routedReason: 'Matched software engineering desk',
        acceptanceCriteria: 'Must display full title, original prompt, clickable thumbnails, and pinned footer.',
      },
    });

    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(TaskEditView, {
          taskId: 'task-wf-1',
          detail,
          campaigns: [],
          lightboxItem: null,
          onOpenLightbox: vi.fn(),
          onCloseLightbox: vi.fn(),
          onOpenExternalAttachment: vi.fn(),
          onDirtyChange: vi.fn(),
          onCancel: vi.fn(),
          onSaved: vi.fn(),
          onRemoved: vi.fn(),
          onOpenWorkLog: vi.fn(),
        }),
      ),
    );

    expect(html).toContain('data-testid="task-description-field"');
    expect(html).toContain('data-testid="task-description-input"');
    expect(html).toContain('Working brief for the dialog redesign.');
    expect(html).toContain('data-testid="task-original-prompt"');
    expect(html).toContain('data-testid="task-original-prompt-readonly-note"');
    expect(html).toContain('Please redesign the task dialog so I can read the original prompt and click screenshots.');
    expect(html).toContain('data-testid="task-assignment-brief"');
    expect(html).toContain('data-testid="task-acceptance-criteria-input"');
    expect(html).toContain('Must display full title, original prompt, clickable thumbnails, and pinned footer.');
    expect(html).toContain('Matched software engineering desk');
    expect(html).toContain('data-testid="task-brief-editable-note"');
    expect(html).toContain('data-testid="task-open-worklog"');
    // Original prompt is prose — no editable control for originatingPrompt itself
    expect(html).toContain('data-testid="task-original-prompt-text"');
    expect(html).not.toContain('data-testid="task-originating-prompt-input"');

    // Header has X close icon button, task-editor-header class, and no Raw JSON or Open in editor buttons
    expect(html).not.toContain('Raw JSON');
    expect(html).not.toContain('Open in editor');
    expect(html).toContain('class="task-editor-header"');
    expect(html).toContain('data-testid="task-editor-header"');
    expect(html).toContain('data-testid="task-editor-close"');
    expect(html).toContain('class="kf-icon-btn"');
    expect(html).toContain('aria-label="Close"');
    expect(html).toContain('class="task-editor-prose"');

    // Two-column layout: main column (title, description, prompt, brief) + meta column (Details & Schedule rows)
    expect(html).toContain('data-testid="task-editor-columns"');
    expect(html).toContain('data-testid="task-editor-col-main"');
    expect(html).toContain('data-testid="task-editor-col-meta"');
    expect(html).toContain('class="task-editor-meta-rows"');

    const mainIdx = html.indexOf('data-testid="task-editor-col-main"');
    const descIdx = html.indexOf('data-testid="task-description-field"');
    const promptIdx = html.indexOf('data-testid="task-original-prompt"');
    const metaIdx = html.indexOf('data-testid="task-editor-col-meta"');
    const detailsIdx = html.indexOf('data-testid="task-editor-details"');
    expect(mainIdx).toBeGreaterThan(-1);
    expect(descIdx).toBeGreaterThan(mainIdx);
    expect(promptIdx).toBeGreaterThan(descIdx);
    expect(metaIdx).toBeGreaterThan(promptIdx);
    expect(detailsIdx).toBeGreaterThan(metaIdx);
  });

  it('locks description and criteria while lifecycle is executing', () => {
    const detail = makeTaskDetail({
      description: 'Do not rewrite mid-run.',
      assignment: {
        lifecycle: 'executing',
        workKind: 'software',
        acceptanceCriteria: 'Locked criteria',
      },
    });

    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(TaskEditView, {
          taskId: 'task-wf-1',
          detail,
          campaigns: [],
          lightboxItem: null,
          onOpenLightbox: vi.fn(),
          onCloseLightbox: vi.fn(),
          onOpenExternalAttachment: vi.fn(),
          onDirtyChange: vi.fn(),
          onCancel: vi.fn(),
          onSaved: vi.fn(),
          onRemoved: vi.fn(),
          onOpenWorkLog: vi.fn(),
        }),
      ),
    );

    expect(html).toContain('data-testid="task-brief-locked-note"');
    expect(html).toMatch(/<textarea[^>]*disabled[^>]*data-testid="task-description-input"/);
    expect(html).toMatch(/<textarea[^>]*disabled[^>]*data-testid="task-acceptance-criteria-input"/);
    expect(html).toMatch(/Stop and amend|executing/i);
  });

  it('renders linked catt_... attachments as clickable preview buttons inside the dialog body, above the footer, and opens the lightbox', () => {
    const detail = makeTaskDetail({
      originatingPrompt: {
        text: 'Fix the layout shown in this screenshot.',
        sentAt: '2026-12-04T08:45:00.000Z',
        attachments: [
          { id: 'catt_shot_1', name: 'task-dialog-bug.png', kind: 'image', mimeType: 'image/png', byteSize: 4096 },
        ],
      },
      assignment: {
        lifecycle: 'queued',
        workKind: 'software',
        inputRefs: ['catt_shot_1', 'catt_raw_2'],
        acceptanceCriteria: 'Attachments open in shared lightbox.',
      },
    });

    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(TaskEditView, {
          taskId: 'task-wf-1',
          detail,
          campaigns: [],
          lightboxItem: { id: 'catt_shot_1', name: 'task-dialog-bug.png', kind: 'image', byteSize: 4096 },
          onOpenLightbox: vi.fn(),
          onCloseLightbox: vi.fn(),
          onOpenExternalAttachment: vi.fn(),
          onDirtyChange: vi.fn(),
          onCancel: vi.fn(),
          onSaved: vi.fn(),
          onRemoved: vi.fn(),
          onOpenWorkLog: vi.fn(),
        }),
      ),
    );

    // Clickable preview buttons for both catt_shot_1 and catt_raw_2
    expect(html).toContain('data-testid="task-attachment-catt_shot_1"');
    expect(html).toContain('data-testid="task-attachment-catt_raw_2"');
    expect(html).toContain('task-dialog-bug.png');
    // Never render bare catt_... string as visible attachment label text
    expect(html).not.toContain('>catt_raw_2<');
    expect(html).not.toContain('>catt_shot_1<');

    // Attachments section must be inside task-editor-body, strictly before task-editor-footer
    const bodyIdx = html.indexOf('data-testid="task-editor-body"');
    const attIdx = html.indexOf('data-testid="task-detail-attachments"');
    const footerIdx = html.indexOf('data-testid="task-editor-footer"');
    expect(bodyIdx).toBeGreaterThan(-1);
    expect(attIdx).toBeGreaterThan(bodyIdx);
    expect(footerIdx).toBeGreaterThan(attIdx);

    // Lightbox renders when lightboxItem is set
    expect(html).toContain('data-testid="chat-attachment-lightbox"');
  });

  it('preserves ModalBackdrop dirty-dismiss protection in TaskEditorDialog', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(path.join(dir, 'TaskEditorDialog.tsx'), 'utf8');

    expect(src).toContain('<ModalBackdrop');
    expect(src).toContain('allowBackdropDismiss={!dirty}');
    expect(src).toContain('onBlockedDismiss={() => flashStatus(blockedDismissMessage(), \'warning\')}');
    expect(src).not.toMatch(/style=\{\{\s*margin:\s*16\s*\}\}/);
  });

  it('applies header padding and lets task-editor-prose grow without a 320px height cap', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const css = readFileSync(path.join(dir, '../styles/app.css'), 'utf8');

    const headerRule = css.match(/\.task-editor-header[^{]*\{[^}]*\}/)?.[0] ?? '';
    expect(headerRule).toContain('padding: 14px 20px');
    expect(headerRule).toContain('border-bottom: 1px solid var(--color-border)');

    const proseRule = css.match(/\.task-editor-prose\s*\{[^}]*\}/)?.[0] ?? '';
    expect(proseRule).toBeTruthy();
    expect(proseRule).not.toContain('max-height');
    expect(proseRule).not.toContain('overflow-y');
  });

  it('separates left and right task editor columns with a vertical divider, surface contrast, responsive border-top, and left-aligned checkboxes', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const css = readFileSync(path.join(dir, '../styles/app.css'), 'utf8');

    const mainRule = css.match(/\.task-editor-col-main\s*\{[^}]*\}/)?.[0] ?? '';
    expect(mainRule).toContain('background: var(--color-surface)');

    const metaRules = [...css.matchAll(/(?:^|\n)\.task-editor-col-meta\s*\{[^}]*\}/g)].map((m) => m[0]);
    const metaSurfaceRule = metaRules.find((rule) => rule.includes('border-left')) ?? '';
    expect(metaSurfaceRule).toContain('background: var(--color-surface-raised)');
    expect(metaSurfaceRule).toContain('border-left: 1px solid var(--color-border)');

    const responsiveBlock = css.match(/@media\s*\(max-width:\s*900px\)\s*\{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(responsiveBlock).toContain('.task-editor-col-meta');
    expect(responsiveBlock).toContain('border-left: 0');
    expect(responsiveBlock).toContain('border-top: 1px solid var(--color-border)');

    const checkboxRule = css.match(/\.task-editor-meta-rows\s*>\s*\.form-field\s+input\[type='checkbox'\]\s*\{[^}]*\}/)?.[0] ?? '';
    expect(checkboxRule).toContain('justify-self: start');
  });
});
