import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

describe('AgentWorkbench send-while-attaching race mitigation', () => {
  it('wires the composer submit/Enter path through the shared send guard', () => {
    const root = path.dirname(fileURLToPath(import.meta.url));
    const workbench = readFileSync(path.resolve(root, 'AgentWorkbench.tsx'), 'utf8');
    expect(workbench).toMatch(/sendWorkforceComposerMessageAfterPendingStaging/);
    expect(workbench).toMatch(/pendingStagingPromisesRef/);
    expect(workbench).toMatch(/attachmentsRef/);
  });
});

