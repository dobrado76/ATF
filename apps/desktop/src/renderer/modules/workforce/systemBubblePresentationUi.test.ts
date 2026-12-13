import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function ruleBlock(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`(?:^|[}\\n])\\s*${escaped}\\s*\\{([^}]*)\\}`, 's'));
  expect(match, `missing rule for ${selector}`).toBeTruthy();
  return match![1];
}

function backgroundDecl(block: string): string {
  const match = block.match(/background:\s*([^;]+);/);
  expect(match, 'missing background declaration').toBeTruthy();
  return match![1].trim();
}

function mixPercent(decl: string, token: string): number {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = decl.match(new RegExp(`var\\(${escaped}\\)\\s+(\\d+)%`));
  expect(match, `missing mix % for ${token} in ${decl}`).toBeTruthy();
  return Number(match![1]);
}

function borderMixPercent(block: string, token: string): number {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = block.match(
    new RegExp(`border-color:\\s*color-mix\\(in srgb,\\s*var\\(${escaped}\\)\\s+(\\d+)%`),
  );
  expect(match, `missing border mix % for ${token}`).toBeTruthy();
  return Number(match![1]);
}

describe('Workforce system bubble labels + intent colours', () => {
  const root = path.resolve('apps/desktop/src/renderer');
  const workbench = fs.readFileSync(path.join(root, 'modules/workforce/AgentWorkbench.tsx'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'styles/app.css'), 'utf8');

  it('uses shared presentation helpers so Assignment/Decision/Blocker are not forced to Status', () => {
    expect(workbench).toMatch(/workforceBubbleHeader/);
    expect(workbench).toMatch(/workforceBubbleClassName/);
    expect(workbench).toMatch(/@mmg\/domain\/workforce\/systemBubblePresentation/);
    // Hard-coded “everything else is Status” path must be gone.
    expect(workbench).not.toMatch(
      /event\.category === 'instruction' \? 'You' : event\.category === 'reply' \|\| event\.category === 'assistant_message' \? employeeTitle : 'Status'/,
    );
    expect(workbench).not.toMatch(
      /is-\$\{event\.category === 'instruction' \? 'you' : event\.category === 'reply' \|\| event\.category === 'assistant_message' \? 'them' : 'status'\}/,
    );
    // Aggregated consecutive statuses still label as Status.
    expect(workbench).toMatch(/data-testid="workforce-status-group"[\s\S]*?<span>Status<\/span>/);
  });

  it('styles the four intent washes with distinct BCC token mixes', () => {
    const statusBlock = ruleBlock(css, '.workforce-bubble.is-status');
    const assignmentBlock = ruleBlock(css, '.workforce-bubble.is-assignment');
    const decisionBlock = ruleBlock(css, '.workforce-bubble.is-decision');
    const blockerBlock = ruleBlock(css, '.workforce-bubble.is-blocker');
    const secondaryBlock = ruleBlock(css, '.workforce-bubble.is-system-secondary');

    const status = backgroundDecl(statusBlock);
    const assignment = backgroundDecl(assignmentBlock);
    const decision = backgroundDecl(decisionBlock);
    const blocker = backgroundDecl(blockerBlock);
    const secondary = backgroundDecl(secondaryBlock);

    expect(status).toMatch(/var\(--color-info\)/);
    expect(assignment).toMatch(/var\(--color-accent\)/);
    expect(decision).toMatch(/var\(--color-success\)/);
    expect(blocker).toMatch(/var\(--color-warning\)/);
    expect(secondary).toMatch(/var\(--color-text-muted\)/);

    const washes = [status, assignment, decision, blocker, secondary];
    expect(new Set(washes).size).toBe(5);

    // Decision must not reuse Status’s soft 10%/22% mix strength (mint≈teal at a glance).
    expect(mixPercent(decision, '--color-success')).toBeGreaterThan(mixPercent(status, '--color-info'));
    expect(borderMixPercent(decisionBlock, '--color-success')).toBeGreaterThan(
      borderMixPercent(statusBlock, '--color-info'),
    );

    expect(ruleBlock(css, '.workforce-bubble.is-decision > span')).toMatch(/var\(--color-success\)/);
    expect(blockerBlock).toMatch(/var\(--color-danger\)/);

    const phoneDecision = ruleBlock(css, '.phone-chat-body .workforce-bubble.is-decision');
    expect(ruleBlock(css, '.phone-chat-body .workforce-bubble.is-assignment')).toMatch(/var\(--color-accent\)/);
    expect(phoneDecision).toMatch(/var\(--color-success\)/);
    expect(backgroundDecl(phoneDecision)).toBe(decision);
    expect(mixPercent(phoneDecision, '--color-success')).toBe(mixPercent(decision, '--color-success'));
    expect(borderMixPercent(phoneDecision, '--color-success')).toBe(
      borderMixPercent(decisionBlock, '--color-success'),
    );
    expect(ruleBlock(css, '.phone-chat-body .workforce-bubble.is-blocker')).toMatch(/var\(--color-warning\)/);
  });
});
