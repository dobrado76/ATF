import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = path.dirname(fileURLToPath(import.meta.url));

function readCss(): string {
  return readFileSync(path.resolve(root, '../styles/app.css'), 'utf8').replace(/\r\n/g, '\n');
}

function readDetailEditor(): string {
  return readFileSync(path.resolve(root, 'PhoneTaskDetailEditor.tsx'), 'utf8');
}

/**
 * Regression: task detail fills the pane with a scrollable tab body and sticky Save bar,
 * and never clips Home when a kept-alive detail stays mounted.
 */
describe('phone task detail layout and Home non-clipping', () => {
  it('1. markup: detail editor uses multi-tab subnav, scrollable tab body, notes field, and sticky Save bar', () => {
    const editor = readDetailEditor();
    expect(editor).toMatch(/data-testid="phone-task-detail"/);
    expect(editor).toMatch(/className="kf-subnav phone-task-subnav"/);
    expect(editor).toMatch(/className="phone-card phone-task-detail-form"/);
    expect(editor).toMatch(/className="phone-task-tab-body"/);
    expect(editor).toMatch(/className="form-field phone-task-notes-field"/);
    expect(editor).toMatch(/className="phone-task-save-bar"/);
    expect(editor).toMatch(/Save changes/);
    expect(editor).toMatch(/phone-full-btn/);
  });

  it('2. phone-main only clips when the *active* Tasks keep shows detail', () => {
    const css = readCss();
    // The selector may share a rule with other selectors (`a, b, c { ... }`).
    expect(css).toMatch(
      /\.phone-main:has\(\.phone-keep\.is-active \[data-testid="phone-task-detail"\]\)\s*(?:,[^{};]*)?\{[^}]*overflow:\s*hidden/s,
    );
    // Buggy selector: any mounted detail (even in a hidden keep) would clip Home.
    expect(css).not.toMatch(/\.phone-main:has\(\[data-testid="phone-task-detail"\]\)\s*\{/);
  });

  it('3. active keep + detail screen + form flex so tab body scrolls and Save bar stays pinned', () => {
    const css = readCss();
    expect(css).toMatch(
      /\.phone-keep\.is-active:has\(\[data-testid="phone-task-detail"\]\)\s*\{[^}]*overflow:\s*hidden/s,
    );
    expect(css).toMatch(
      /\.phone-screen\[data-testid="phone-task-detail"\]\s*\{[^}]*overflow:\s*hidden[^}]*padding-bottom:\s*12px/s,
    );
    expect(css).toMatch(
      /\.phone-task-detail-form\s*\{[^}]*flex:\s*1 1 auto[^}]*gap:\s*12px/s,
    );
    expect(css).toMatch(
      /\.phone-task-tab-body\s*\{[^}]*flex:\s*1 1 auto[^}]*min-height:\s*0[^}]*overflow-y:\s*auto/s,
    );
    expect(css).toMatch(
      /\.phone-task-save-bar\s*\{[^}]*flex-shrink:\s*0[^}]*border-top:/s,
    );
  });
});
