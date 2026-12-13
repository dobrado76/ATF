import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const cssPath = path.resolve('apps/desktop/src/renderer/styles/app.css');

describe('workforce chat thread scrollbar inset and bubble breathing room', () => {
  it('keeps .agent-thread scrollbar flush on the right edge and insets the log without negative composer margins', () => {
    const css = fs.readFileSync(cssPath, 'utf8');

    expect(css).toMatch(
      /\.workforce-thread\s*>\s*\.agent-workbench\s*\{[^}]*padding:\s*0;/s,
    );
    expect(css).toMatch(
      /\.workforce-thread\s*>\s*\.agent-workbench\s+\.agent-workbench-main\s*\{[^}]*padding-top:\s*8px;/s,
    );
    expect(css).toMatch(
      /\.workforce-thread\s*>\s*\.agent-workbench\s+\.agent-thread\s*\{[^}]*padding-left:\s*14px;[^}]*padding-right:\s*14px;/s,
    );
    expect(css).toMatch(
      /\.workforce-thread\s*>\s*\.agent-workbench\s+\.agent-peers\s*\{[^}]*margin-left:\s*14px;[^}]*margin-right:\s*14px;/s,
    );
    expect(css).toMatch(
      /\.workforce-thread\s*>\s*\.agent-workbench\s+\.workforce-composer\s*\{[^}]*margin:\s*0;[^}]*padding:\s*8px\s+10px\s+10px;/s,
    );
    // Negative pull-out margins clip under overflow:hidden — must not return.
    expect(css).not.toMatch(
      /\.workforce-thread\s*>\s*\.agent-workbench\s+\.workforce-composer\s*\{[^}]*margin-left:\s*-/s,
    );
    expect(css).not.toMatch(
      /\.workforce-thread\s*>\s*\.agent-workbench\s+\.workforce-composer\s*\{[^}]*margin-bottom:\s*-/s,
    );
  });

  it('preserves phone chat workbench and log styles without regression', () => {
    const css = fs.readFileSync(cssPath, 'utf8');

    expect(css).toMatch(/\.phone-chat-body\s+\.agent-workbench\s*\{[^}]*display:\s*flex/s);
    expect(css).toMatch(/\.phone-chat-body\s+\.agent-workbench\s*\{[^}]*padding:\s*0;/s);
    expect(css).toMatch(/\.phone-chat-body\s+\.workforce-log\s*\{[^}]*padding:\s*10px\s+12px;/s);
    expect(css).toMatch(
      /\.phone-chat-body\s+\.workforce-composer\s*\{[^}]*margin:\s*0;[^}]*width:\s*100%;[^}]*padding:\s*8px\s+10px\s+10px;/s,
    );
  });
});
