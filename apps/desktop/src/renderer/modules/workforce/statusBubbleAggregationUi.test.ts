import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('consecutive Status bubble aggregation UI', () => {
  const root = path.resolve('apps/desktop/src/renderer');
  const workbench = fs.readFileSync(path.join(root, 'modules/workforce/AgentWorkbench.tsx'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'styles/app.css'), 'utf8');

  it('aggregates consecutive status messages before rendering bubbles', () => {
    expect(workbench).toMatch(/aggregateConsecutiveStatusMessages\(messages\)/);
    expect(workbench).toMatch(/data-testid="workforce-status-group"/);
    expect(workbench).toMatch(/data-testid="workforce-status-list"/);
    expect(workbench).toMatch(/flattenStatusTitles/);
  });

  it('styles Status bullet lists inside .is-status bubbles', () => {
    expect(css).toMatch(/\.workforce-bubble\.is-status\s+\.workforce-status-list\s*\{/);
    expect(css).toMatch(/list-style:\s*disc/);
  });
});
