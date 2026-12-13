import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AssignmentAttachmentChips } from './AssignmentAttachmentChips';

describe('AssignmentAttachmentChips', () => {
  it('renders a clickable control for a catt_ image attachment (not an inert span)', () => {
    const html = renderToStaticMarkup(
      createElement(AssignmentAttachmentChips, {
        taskId: 'task_demo_1',
        attachments: [
          { id: 'catt_demo_shot_01', name: 'phone-shot.png', kind: 'image' },
          { id: 'catt_demo_notes_01', name: 'notes.pdf', kind: 'pdf' },
        ],
        onOpen: () => {},
      }),
    );

    expect(html).toContain('data-testid="workforce-assignment-attachments-task_demo_1"');
    expect(html).toContain('data-testid="workforce-assignment-attachment-catt_demo_shot_01"');
    expect(html).toContain('data-testid="workforce-assignment-attachment-catt_demo_notes_01"');
    expect(html).toContain('phone-shot.png');
    expect(html).toContain('notes.pdf');
    expect(html).toContain('<button');
    expect(html).toContain('type="button"');
    expect(html).toContain('Preview phone-shot.png');
    expect(html).toContain('Open notes.pdf');
    // Old Assignments UI was an inert truncated filename chip with no button.
    expect(html).not.toMatch(/workforce-assignment-attachments[^>]*>\s*<svg[^>]*>[\s\S]*<\/svg>\s*<span>/);
  });
});
