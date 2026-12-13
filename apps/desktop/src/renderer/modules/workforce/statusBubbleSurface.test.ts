import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function ruleBlock(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Require the selector to start at a rule boundary (not a longer compound selector).
  const match = css.match(new RegExp(`(?:^|[}\\n])\\s*${escaped}\\s*\\{([^}]*)\\}`, 's'));
  expect(match, `missing rule for ${selector}`).toBeTruthy();
  return match![1];
}

function backgroundDecl(block: string): string {
  const match = block.match(/background:\s*([^;]+);/);
  expect(match, 'missing background declaration').toBeTruthy();
  return match![1].trim();
}

describe('I73 Workforce Status/Now bubble system surface', () => {
  const css = fs.readFileSync(path.resolve('apps/desktop/src/renderer/styles/app.css'), 'utf8');

  it('gives .is-status a muted system background distinct from transparent, You, and Them', () => {
    const status = ruleBlock(css, '.workforce-bubble.is-status');
    const you = ruleBlock(css, '.workforce-bubble.is-you');
    const them = ruleBlock(css, '.workforce-bubble.is-them');
    const phoneStatus = ruleBlock(css, '.phone-chat-body .workforce-bubble.is-status');

    const statusBg = backgroundDecl(status);
    const youBg = backgroundDecl(you);
    const themBg = backgroundDecl(them);
    const phoneBg = backgroundDecl(phoneStatus);

    expect(statusBg).not.toBe('transparent');
    expect(statusBg).not.toBe(youBg);
    expect(statusBg).not.toBe(themBg);
    expect(statusBg).toMatch(/color-mix\(in srgb,\s*var\(--color-info\)/);
    expect(statusBg).toMatch(/var\(--color-surface\)/);
    expect(status).toMatch(/border-color:\s*color-mix\(in srgb,\s*var\(--color-info\)/);
    expect(status).toMatch(/align-self:\s*center/);

    expect(phoneBg).toBe(statusBg);
    expect(phoneStatus).toMatch(/border-color:\s*color-mix\(in srgb,\s*var\(--color-info\)/);
    // Layout stretch is shared across system intents (status / assignment / decision / blocker / secondary).
    expect(css).toMatch(
      /\.phone-chat-body\s+\.workforce-bubble\.is-status,\s*\n\s*\.phone-chat-body\s+\.workforce-bubble\.is-assignment[\s\S]*?align-self:\s*stretch/,
    );
  });
});
