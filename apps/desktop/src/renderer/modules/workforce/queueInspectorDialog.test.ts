import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { extractQueueCounts, type QueueInspectorDesk } from './QueueInspectorDialog';

const sampleDesk: QueueInspectorDesk = {
  snapshot: {
    employees: [
      { id: 'emp-eng', name: 'Riley', positionId: 'pos-eng' },
    ],
    positions: [{ id: 'pos-eng', title: 'Software Engineer' }],
    tasks: [],
    intents: [
      {
        id: 'int-1',
        employeeId: 'emp-eng',
        kind: 'follow_up',
        state: 'queued',
        sortOrder: 1,
        text: 'Ping when build lands',
      },
    ],
  },
  engineering: {
    queued: ['t1', 't2', 't3'],
    queuedJobs: [
      { taskId: 't1', title: 'Job A', employeeId: 'emp-eng', criteria: 'Long criteria one' },
      { taskId: 't2', title: 'Job B', employeeId: 'emp-eng', criteria: 'Long criteria two' },
      { taskId: 't3', title: 'Job C', employeeId: 'emp-eng', criteria: 'Long criteria three' },
    ],
  },
};

describe('QueueInspectorDialog', () => {
  it('counts engineering jobs and queued intents', () => {
    expect(extractQueueCounts(sampleDesk)).toEqual({
      engineeringCount: 3,
      intentsCount: 1,
      total: 4,
    });
  });

  it('keeps QueueInspectorDialog phoneSheet styles while Phone Chat uses the unified PhoneAssignmentsSheet', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const dialog = readFileSync(path.join(dir, 'QueueInspectorDialog.tsx'), 'utf8');
    const convo = readFileSync(path.join(dir, '../../phone/PhoneConversation.tsx'), 'utf8');
    const sheet = readFileSync(path.join(dir, '../../phone/PhoneAssignmentsSheet.tsx'), 'utf8');
    const css = readFileSync(path.join(dir, '../../styles/app.css'), 'utf8');

    expect(dialog).toMatch(/phoneSheet\s*=\s*false/);
    expect(dialog).toMatch(/is-phone-sheet/);
    expect(dialog).toMatch(/queue-inspector-phone-backdrop/);
    expect(dialog).toMatch(/allowBackdropDismiss=\{!hasUnsavedEdit\}/);
    expect(dialog).toMatch(/queue-inspector-details-toggle/);
    expect(dialog).toMatch(/queue-inspector-item-head/);
    expect(dialog).toMatch(/queue-inspector-item-body/);
    expect(dialog).toMatch(/queue-inspector-item-title/);
    expect(dialog).toMatch(/queue-inspector-item-title is-expanded/);
    expect(dialog).toMatch(/hasDetails && detailsOpen/);
    expect(dialog).toMatch(/action:\s*'reorderQueue'/);
    expect(dialog).toMatch(/action:\s*'editQueuedJob'/);
    expect(dialog).toMatch(/action:\s*'removeQueuedJob'/);
    // Must not reuse the 420px .phone-sheet shell for Queue (is-phone-sheet is fine).
    expect(dialog).not.toMatch(/['"`]phone-sheet(?:\s|['"`])/);

    // Phone Chat unifies Assignments & Queue into one ClipboardList button + PhoneAssignmentsSheet.
    expect(convo).not.toMatch(/<QueueInspectorDialog/);
    expect(convo).not.toMatch(/ListOrdered/);
    expect(convo).toMatch(/<PhoneAssignmentsSheet/);
    expect(sheet).toMatch(/GripVertical/);
    expect(sheet).not.toMatch(/ArrowUp|ArrowDown/);

    expect(css).toMatch(/\.queue-inspector-dialog\.is-phone-sheet/);
    expect(css).toMatch(/width:\s*100%/);
    expect(css).toMatch(/max-height:\s*90dvh/);
    expect(css).toMatch(/\.modal-backdrop\.queue-inspector-phone-backdrop/);
    expect(css).toMatch(/\.queue-inspector-item\s*\{[^}]*flex-direction:\s*column/);
    expect(css).toMatch(/\.queue-inspector-item-body\s*\{[^}]*width:\s*100%/);
    expect(css).toMatch(/\.queue-inspector-item-title\s*\{[^}]*-webkit-line-clamp:\s*2/);
    expect(css).toMatch(/\.queue-inspector-item-title\.is-expanded/);
    // Rejected prior caps must not return for the phone Queue sheet.
    expect(css).not.toMatch(/\.queue-inspector-dialog\.is-phone-sheet\s*\{[^}]*min\(100vw,\s*520px\)/);
    expect(css).not.toMatch(/\.phone-sheet\.queue-inspector-dialog/);
  });

  it('never traps the dialog on Close or backdrop dismiss during async busy actions', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const dialog = readFileSync(path.join(dir, 'QueueInspectorDialog.tsx'), 'utf8');

    // allowBackdropDismiss only blocks on unsaved edit forms, never on busyKey.
    expect(dialog).toMatch(/const hasUnsavedEdit = editingJobId !== null \|\| editingIntentId !== null;/);
    expect(dialog).toMatch(/allowBackdropDismiss=\{!hasUnsavedEdit\}/);
    expect(dialog).not.toMatch(/editingIntentId !== null \|\| busyKey !== null/);

    // Close (×) button is never disabled by busyKey.
    const closeBtn = dialog.match(/<button[^>]*aria-label="Close"[^>]*>/);
    expect(closeBtn).not.toBeNull();
    expect(closeBtn?.[0]).not.toMatch(/disabled=/);
  });
});
