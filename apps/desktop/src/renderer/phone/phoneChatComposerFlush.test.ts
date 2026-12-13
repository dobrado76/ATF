import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const cssPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../styles/app.css');

describe('phone chat composer flush to pane edges', () => {
  it('keeps composer background full-bleed like presence/header (inner pad only)', () => {
    const css = readFileSync(cssPath, 'utf8');

    expect(css).toMatch(
      /\.phone-chat-body\s+\.workforce-composer\s*\{[^}]*margin:\s*0;[^}]*width:\s*100%;[^}]*padding:\s*8px\s+10px\s+10px;/s,
    );
    // Horizontal inset matches the Cosner / chat head bar so left controls are not clipped.
    expect(css).toMatch(/\.phone-chat-bar\s*\{[^}]*padding:\s*8px\s+10px;/s);
    // No decorative bottom gutter on the composer — safe-area stays on the tab bar.
    expect(css).toMatch(
      /\.phone-bottom-nav\s*\{[^}]*env\(safe-area-inset-bottom/s,
    );
  });
});
