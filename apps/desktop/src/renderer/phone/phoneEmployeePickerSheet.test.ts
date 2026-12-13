import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  groupPhoneEmployeesByDepartment,
  type PhoneEmployeePickerDesk,
} from './PhoneEmployeePickerSheet';

const sampleDesk: PhoneEmployeePickerDesk = {
  snapshot: {
    units: [
      { id: 'u-eng', title: 'Engineering', sortOrder: 2, status: 'active' },
      { id: 'u-exec', title: 'Executive', sortOrder: 1, status: 'active' },
      { id: 'u-old', title: 'Archived', sortOrder: 0, status: 'inactive' },
    ],
    positions: [
      { id: 'pos-cos', title: 'Chief of Staff', unitId: 'u-exec', status: 'active' },
      { id: 'pos-eng', title: 'Software Engineer', unitId: 'u-eng', status: 'active' },
      { id: 'pos-qa', title: 'QA Engineer', unitId: 'u-eng', status: 'active' },
      { id: 'pos-old', title: 'Legacy Role', unitId: 'u-old', status: 'active' },
    ],
    employees: [
      { id: 'emp-cos', name: 'Cosner', positionId: 'pos-cos', status: 'active' },
      { id: 'emp-eng', title: 'Software Engineer', positionId: 'pos-eng', status: 'active' },
      { id: 'emp-qa', name: 'Quinn', positionId: 'pos-qa', status: 'paused' },
      { id: 'emp-disabled', name: 'Former', positionId: 'pos-eng', status: 'disabled' },
      { id: 'emp-float', name: 'Floater', status: 'active' },
    ],
  },
  presence: [
    { employeeId: 'emp-eng', presence: 'working' },
    { employeeId: 'emp-cos', presence: 'idle' },
  ],
  workload: [
    {
      employeeId: 'emp-eng',
      openAssignments: [
        { id: 't-1', title: 'Task 1' },
        { id: 't-2', title: 'Task 2' },
      ],
    },
  ],
};

describe('PhoneEmployeePickerSheet', () => {
  it('groups active employees by department ordered by sortOrder, excludes disabled, and places unassigned in Other', () => {
    const groups = groupPhoneEmployeesByDepartment(sampleDesk);
    expect(groups.map((g) => g.title)).toEqual(['Executive', 'Engineering', 'Other']);

    expect(groups[0]?.items.map((i) => i.id)).toEqual(['emp-cos']);
    expect(groups[1]?.items.map((i) => i.id)).toEqual(['emp-eng', 'emp-qa']);
    expect(groups[2]?.items.map((i) => i.id)).toEqual(['emp-float']);

    const eng = groups[1]?.items[0];
    expect(eng?.presenceKey).toBe('working');
    expect(eng?.openCount).toBe(2);
    expect(eng?.paused).toBe(false);

    const qa = groups[1]?.items[1];
    expect(qa?.paused).toBe(true);
    expect(qa?.openCount).toBe(0);
  });

  it('replaces the native <select> in PhoneConversation with a trigger button and ModalBackdrop bottom sheet', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const convo = readFileSync(path.join(dir, 'PhoneConversation.tsx'), 'utf8');
    const sheet = readFileSync(path.join(dir, 'PhoneEmployeePickerSheet.tsx'), 'utf8');
    const css = readFileSync(path.join(dir, '..', 'styles', 'app.css'), 'utf8');

    // Native <select> is removed from PhoneConversation
    expect(convo).not.toMatch(/<select[\s>]/);
    // Compact trigger button opens the picker
    expect(convo).toMatch(/data-testid="phone-employee-picker-trigger"/);
    expect(convo).toMatch(/onClick=\{\(\) => setEmployeePickerOpen\(true\)\}/);
    // Selecting updates activeEmployeeId and ?employee=<id>
    expect(convo).toMatch(/<PhoneEmployeePickerSheet/);
    expect(convo).toMatch(/setSearchParams\(\{\s*employee:\s*id\s*\},\s*\{\s*replace:\s*true\s*\}\)/);

    // Sheet uses ModalBackdrop (press+release backdrop dismiss), Escape-to-close, close button, and closes on select
    expect(sheet).toMatch(/<ModalBackdrop\s+onClose=\{onClose\}/);
    expect(sheet).toMatch(/e\.key === 'Escape'/);
    expect(sheet).toMatch(/aria-label="Close"/);
    expect(sheet).toMatch(/onSelect\(item\.id\);\s*onClose\(\);/);

    // Sheet height bounded to 70vh
    expect(css).toMatch(/\.phone-emp-picker-sheet\s*\{\s*max-height:\s*70vh;/);
  });
});
