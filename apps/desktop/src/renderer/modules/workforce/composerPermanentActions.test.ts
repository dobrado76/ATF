import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const cssPath = path.resolve('apps/desktop/src/renderer/styles/app.css');
const workbenchPath = path.resolve('apps/desktop/src/renderer/modules/workforce/AgentWorkbench.tsx');

describe('workforce composer permanent centered actions', () => {
  it('keeps Desktop intent actions on the message toolbar without a Desktop More toggle', () => {
    const source = fs.readFileSync(workbenchPath, 'utf8');

    // Desktop branch still renders the five icons inline (Phone uses phoneLeanComposer overflow).
    expect(source).toMatch(/phoneLeanComposer \? \(/);
    expect(source).toMatch(/\) : \(\s*<div className="workforce-action-row workforce-composer-actions"/);
    expect(source).toMatch(/aria-label="Intervene now"/);
    expect(source).toMatch(/aria-label="Queue follow-up"/);
    expect(source).toMatch(/aria-label="New assignment"/);
    expect(source).toMatch(/aria-label="Amend assignment"/);
    expect(source).toMatch(/aria-label="Report limitation"/);
    // Desktop permanent icons stay icon-only kf-icon-btn rows (Phone sheet uses labelled more-items).
    expect(source).toMatch(/<button className="kf-icon-btn is-accent" type="button" disabled=\{sending \|\| !draft\.trim\(\)\} aria-label="Intervene now"/);
  });

  it('gives the composer a distinct surface and centers actions in the head grid', () => {
    const css = fs.readFileSync(cssPath, 'utf8');

    expect(css).toMatch(/\.workforce-composer\s*\{[^}]*background:\s*var\(--color-surface\);/s);
    expect(css).toMatch(
      /\.workforce-composer-head\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto\s+minmax\(0,\s*1fr\);/s,
    );
    expect(css).toMatch(/\.workforce-composer-actions,\s*\.workforce-composer-actions-spacer\s*\{[^}]*justify-self:\s*center;/s);
    expect(css).not.toMatch(/\.phone-chat-body\s+\.workforce-composer-actions\s*\{[^}]*order:\s*-1;/s);
  });
});
