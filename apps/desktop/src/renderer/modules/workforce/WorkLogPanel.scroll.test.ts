import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resetDossierScrollTop } from './WorkLogPanel';

const cssPath = path.resolve('apps/desktop/src/renderer/styles/app.css');
const panelPath = path.resolve('apps/desktop/src/renderer/modules/workforce/WorkLogPanel.tsx');

describe('WorkLogPanel independent split-pane scroll and dossier scroll reset', () => {
  it('resets dossier scrollTop to 0 when called with a scrolled container and safely handles null', () => {
    const dossierEl = { scrollTop: 420 };
    resetDossierScrollTop(dossierEl);
    expect(dossierEl.scrollTop).toBe(0);

    expect(() => resetDossierScrollTop(null)).not.toThrow();
  });

  it('wires dossierRef to [data-testid="worklog-dossier"] and resets scrollTop when activeSelectedId changes', () => {
    const source = fs.readFileSync(panelPath, 'utf8');

    expect(source).toMatch(/const\s+dossierRef\s*=\s*useRef<HTMLDivElement\s*\|\s*null>\(null\)/);
    expect(source).toMatch(
      /useEffect\(\(\)\s*=>\s*\{\s*resetDossierScrollTop\(dossierRef\.current\);\s*\},\s*\[activeSelectedId\]\)/s,
    );
    expect(source).toMatch(
      /<div\s+ref=\{dossierRef\}\s+className="kf-entry-viewer"\s+data-testid="worklog-dossier">/,
    );
  });

  it('constrains .worklog-panel and its ancestor chain so left list and right dossier scroll independently', () => {
    const css = fs.readFileSync(cssPath, 'utf8');

    expect(css).toMatch(
      /\.workforce-section-body:has\(>\s*\.worklog-panel\)\s*\{[^}]*overflow:\s*hidden;/s,
    );
    expect(css).toMatch(
      /\.workforce-section-body\s*>\s*\.worklog-panel,\s*\.worklog-panel\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*flex:\s*1\s+1\s+0;[^}]*min-height:\s*0;[^}]*overflow:\s*hidden;/s,
    );
    expect(css).toMatch(
      /\.worklog-panel\s*>\s*\.kf-stats-row,\s*\.worklog-panel\s+\.kf-toolbar,\s*\.worklog-panel\s+\.kf-browser-filters\s*\{[^}]*flex:\s*0\s+0\s+auto;/s,
    );
    expect(css).toMatch(
      /\.worklog-panel\s+\.kf-browser\s*\{[^}]*flex:\s*1\s+1\s+0;[^}]*min-height:\s*0;[^}]*overflow:\s*hidden;/s,
    );
    expect(css).toMatch(
      /\.kf-browser-split\s*\{[^}]*flex:\s*1\s+1\s+auto;[^}]*min-height:\s*0;[^}]*overflow:\s*hidden;/s,
    );
    expect(css).toMatch(
      /\.kf-entry-list,\s*\.kf-entry-viewer\s*\{[^}]*overflow-y:\s*auto;[^}]*min-height:\s*0;/s,
    );
    expect(css).toMatch(
      /@media\s*\(max-width:\s*900px\)\s*\{[\s\S]*\.worklog-panel\s+\.kf-browser-split\s*\{[^}]*grid-template-columns:\s*1fr;/s,
    );
  });
});
