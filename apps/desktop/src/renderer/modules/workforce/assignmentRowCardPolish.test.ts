import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('I72 Assignments row card polish', () => {
  const css = fs.readFileSync(path.resolve('apps/desktop/src/renderer/styles/app.css'), 'utf8');
  const page = fs.readFileSync(path.resolve('apps/desktop/src/renderer/modules/workforce/WorkforcePage.tsx'), 'utf8');
  const phone = fs.readFileSync(path.resolve('apps/desktop/src/renderer/phone/PhoneAssignmentsSheet.tsx'), 'utf8');

  it('makes each assignment row a full bordered card with centered grip', () => {
    expect(css).toMatch(
      /\.workforce-assignment-row\s*\{[^}]*align-items:\s*center[^}]*border:\s*1px solid var\(--color-border\)[^}]*border-radius:\s*10px[^}]*background:\s*var\(--color-surface\)/s,
    );
    expect(css).toMatch(/\.workforce-assignment-list\s*\{[^}]*gap:\s*8px/s);
    expect(css).toMatch(
      /\.workforce-assignment-drag-handle\s*\{[^}]*border-color:\s*transparent[^}]*background:\s*transparent/s,
    );
    expect(css).not.toMatch(/\.workforce-assignment-row\s*\{[^}]*align-items:\s*flex-start/s);
  });

  it('clamps titles to two lines with tooltip and keeps task navigation', () => {
    expect(css).toMatch(
      /\.workforce-assignment-row-title[\s\S]*?-webkit-line-clamp:\s*2/,
    );
    expect(page).toMatch(/className="workforce-assignment-row-title"/);
    expect(page).toMatch(/title=\{task\.title\}/);
    expect(page).toMatch(/to=\{`\/tasks\/\$\{task\.id\}`\}/);
    expect(phone).toMatch(/className="workforce-assignment-row-title"/);
    expect(phone).toMatch(/title=\{task\.title\}/);
  });

  it('keeps a fixed compact two-row action column without the 42% width steal', () => {
    expect(css).toMatch(
      /\.workforce-assignment-row-actions\s*\{[^}]*flex:\s*0 0 auto/s,
    );
    expect(css).not.toMatch(/\.workforce-assignment-row-actions\s*\{[^}]*max-width:\s*42%/s);
    expect(css).toMatch(
      /\.workforce-assignment-row-actions-primary,\s*\n\.workforce-assignment-row-actions-secondary,\s*\n\.workforce-assignment-row-meta\s*\{[^}]*flex-wrap:\s*nowrap/s,
    );
    expect(page).toMatch(/workforce-assignment-row-actions-primary/);
    expect(page).toMatch(/workforce-assignment-row-actions-secondary/);
    expect(phone).toMatch(/workforce-assignment-row-actions-primary/);
  });
});
